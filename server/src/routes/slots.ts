import { Router } from "express";
import { DateTime } from "luxon";
import { prisma } from "../db";

export const slotsRouter = Router();

const STEP_MINUTES = 30; // how often a slot can start (keep in sync with appointments.ts)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/slots?date=2026-12-01&visitTypeId=<uuid>
slotsRouter.get("/", async (req, res) => {
  const { date, visitTypeId } = req.query;
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    typeof visitTypeId !== "string" ||
    !UUID.test(visitTypeId)
  ) {
    return res.status(400).json({ error: "bad_request" });
  }

  const providerId = req.auth!.providerId; // set by requireSession

  const [provider, visitType] = await Promise.all([
    prisma.provider.findUnique({ where: { id: providerId } }),
    prisma.visitType.findUnique({ where: { id: visitTypeId } }),
  ]);
  if (!provider) return res.status(401).json({ error: "unauthenticated" });
  if (!visitType) return res.status(404).json({ error: "visit_type_not_found" });

  // Work in the provider's time zone, so "9:00" means 9:00 on their clock.
  const day = DateTime.fromISO(date, { zone: provider.timezone });
  if (!day.isValid) return res.status(400).json({ error: "bad_request" });

  const dayStart = day.startOf("day");
  const dayEnd = dayStart.plus({ days: 1 });
  const weekday = dayStart.weekday % 7; // Luxon: 1 = Mon ... 7 = Sun. Schema: 0 = Sun.

  const [rules, booked] = await Promise.all([
    prisma.availabilityRule.findMany({
      where: { providerId, weekday },
      orderBy: { startMinutes: "asc" },
    }),
    prisma.appointment.findMany({
      where: {
        providerId,
        status: { not: "CANCELLED" },
        startsAt: { lt: dayEnd.toJSDate() },
        endsAt: { gt: dayStart.toJSDate() },
      },
      select: { startsAt: true, endsAt: true },
    }),
  ]);

  // Setting hour and minute (not adding minutes) keeps daylight saving days correct.
  const atMinutes = (m: number) => dayStart.set({ hour: Math.floor(m / 60), minute: m % 60 });
  const nowMs = Date.now();
  const slots: { startsAt: string; endsAt: string }[] = [];

  for (const rule of rules) {
    const windowEndMs = atMinutes(rule.endMinutes).toMillis();
    let start = atMinutes(rule.startMinutes);

    while (true) {
      const end = start.plus({ minutes: visitType.durationMinutes });
      if (end.toMillis() > windowEndMs) break;

      const startMs = start.toMillis();
      const endMs = end.toMillis();
      const taken = booked.some(
        (b) => startMs < b.endsAt.getTime() && endMs > b.startsAt.getTime(),
      );

      if (!taken && startMs > nowMs) {
        slots.push({
          startsAt: start.toJSDate().toISOString(),
          endsAt: end.toJSDate().toISOString(),
        });
      }
      start = start.plus({ minutes: STEP_MINUTES });
    }
  }

  res.json({
    date,
    timezone: provider.timezone,
    durationMinutes: visitType.durationMinutes,
    slots,
  });
});