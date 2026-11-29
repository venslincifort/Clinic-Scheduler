import { Prisma } from "@prisma/client";
import { Router } from "express";
import { DateTime } from "luxon";
import { prisma } from "../db";

export const appointmentsRouter = Router();

const STEP_MINUTES = 30; // keep in sync with slots.ts
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EDITABLE_STATUSES = ["SCHEDULED", "COMPLETED", "NO_SHOW"] as const;

const include = {
  patient: { select: { id: true, firstName: true, lastName: true } },
  visitType: { select: { id: true, name: true, durationMinutes: true } },
} satisfies Prisma.AppointmentInclude;

// Postgres rejects overlaps with the no_double_booking constraint from your migration.
function isDoubleBooking(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes("no_double_booking") || msg.includes("exclusion constraint");
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

type SlotResult =
  | { ok: true; startsAt: Date; endsAt: Date }
  | { ok: false; error: string };

// Checks that a start time falls inside the provider's working hours and on the slot grid.
// The database constraint still has the final say on overlaps.
async function checkSlot(
  providerId: string,
  timezone: string,
  durationMinutes: number,
  startsAt: unknown,
): Promise<SlotResult> {
  if (typeof startsAt !== "string") return { ok: false, error: "invalid_start" };

  const start = DateTime.fromISO(startsAt, { zone: timezone });
  if (!start.isValid) return { ok: false, error: "invalid_start" };
  if (start.toMillis() <= Date.now()) return { ok: false, error: "slot_in_past" };

  const end = start.plus({ minutes: durationMinutes });
  if (!end.hasSame(start, "day") || start.second !== 0 || start.millisecond !== 0) {
    return { ok: false, error: "not_available" };
  }

  const startM = start.hour * 60 + start.minute;
  const endM = end.hour * 60 + end.minute;
  const rules = await prisma.availabilityRule.findMany({
    where: { providerId, weekday: start.weekday % 7 }, // Luxon: 7 = Sunday, schema: 0 = Sunday
  });

  const fits = rules.some(
    (r) =>
      startM >= r.startMinutes &&
      endM <= r.endMinutes &&
      (startM - r.startMinutes) % STEP_MINUTES === 0,
  );
  if (!fits) return { ok: false, error: "not_available" };

  return { ok: true, startsAt: start.toJSDate(), endsAt: end.toJSDate() };
}

// POST /api/appointments  (send an Idempotency-Key header so retries don't double-book)
appointmentsRouter.post("/", async (req, res) => {
  const providerId = req.auth!.providerId;
  const { patientId, visitTypeId, startsAt, notes } = req.body ?? {};

  if (
    typeof patientId !== "string" || !UUID.test(patientId) ||
    typeof visitTypeId !== "string" || !UUID.test(visitTypeId) ||
    (notes !== undefined && typeof notes !== "string")
  ) {
    return res.status(400).json({ error: "bad_request" });
  }

  const rawKey = req.get("idempotency-key");
  if (rawKey !== undefined && (rawKey.length < 8 || rawKey.length > 100)) {
    return res.status(400).json({ error: "invalid_idempotency_key" });
  }
  const idempotencyKey = rawKey ? `${providerId}:${rawKey}` : null;

  if (idempotencyKey) {
    const existing = await prisma.appointment.findUnique({ where: { idempotencyKey }, include });
    if (existing) return res.status(200).json(existing); // a retry: return the original booking
  }

  const [provider, patient, visitType] = await Promise.all([
    prisma.provider.findUnique({ where: { id: providerId } }),
    prisma.patient.findUnique({ where: { id: patientId } }),
    prisma.visitType.findUnique({ where: { id: visitTypeId } }),
  ]);
  if (!provider) return res.status(401).json({ error: "unauthenticated" });
  if (!patient) return res.status(404).json({ error: "patient_not_found" });
  if (!visitType) return res.status(404).json({ error: "visit_type_not_found" });

  const slot = await checkSlot(providerId, provider.timezone, visitType.durationMinutes, startsAt);
  if (!slot.ok) return res.status(400).json({ error: slot.error });

  try {
    const appointment = await prisma.appointment.create({
      data: {
        providerId,
        patientId,
        visitTypeId,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        notes: notes?.trim() || null,
        idempotencyKey,
      },
      include,
    });
    return res.status(201).json(appointment);
  } catch (err) {
    if (isDoubleBooking(err)) return res.status(409).json({ error: "slot_taken" });
    if (idempotencyKey && isUniqueViolation(err)) {
      // Two identical requests arrived at once; return the one that won.
      const existing = await prisma.appointment.findUnique({ where: { idempotencyKey }, include });
      if (existing) return res.status(200).json(existing);
    }
    throw err;
  }
});

// GET /api/appointments?from=2026-11-30&to=2026-12-06  (dates are in the provider's time zone)
appointmentsRouter.get("/", async (req, res) => {
  const providerId = req.auth!.providerId;
  const { from, to, includeCancelled } = req.query;

  if (typeof from !== "string" || typeof to !== "string" || !DATE.test(from) || !DATE.test(to)) {
    return res.status(400).json({ error: "bad_request" });
  }

  const provider = await prisma.provider.findUnique({ where: { id: providerId } });
  if (!provider) return res.status(401).json({ error: "unauthenticated" });

  const start = DateTime.fromISO(from, { zone: provider.timezone }).startOf("day");
  const end = DateTime.fromISO(to, { zone: provider.timezone }).startOf("day").plus({ days: 1 });
  if (!start.isValid || !end.isValid || end.toMillis() <= start.toMillis() || end.diff(start, "days").days > 62) {
    return res.status(400).json({ error: "bad_range" });
  }

  const appointments = await prisma.appointment.findMany({
    where: {
      providerId,
      startsAt: { gte: start.toJSDate(), lt: end.toJSDate() },
      status: includeCancelled === "true" ? undefined : { not: "CANCELLED" },
    },
    include,
    orderBy: { startsAt: "asc" },
  });

  res.json({ timezone: provider.timezone, appointments });
});

// GET /api/appointments/:id
appointmentsRouter.get("/:id", async (req, res) => {
  const id = req.params.id;
  if (typeof id !== "string" || !UUID.test(id)) return res.status(404).json({ error: "not_found" });

  const appointment = await prisma.appointment.findFirst({
    where: { id, providerId: req.auth!.providerId }, // another provider's appointment looks like "not found"
    include: { ...include, intakeForm: true },
  });
  if (!appointment) return res.status(404).json({ error: "not_found" });

  res.json(appointment);
});

// PATCH /api/appointments/:id  (reschedule, edit notes, or mark completed / no-show)
appointmentsRouter.patch("/:id", async (req, res) => {
  const providerId = req.auth!.providerId;
  const id = req.params.id;
  if (typeof id !== "string" || !UUID.test(id)) return res.status(404).json({ error: "not_found" });

  const { startsAt, notes, status } = req.body ?? {};
  if (
    (notes !== undefined && typeof notes !== "string") ||
    (status !== undefined && !EDITABLE_STATUSES.includes(status))
  ) {
    return res.status(400).json({ error: "bad_request" });
  }

  const existing = await prisma.appointment.findFirst({
    where: { id, providerId },
    include: { visitType: true },
  });
  if (!existing) return res.status(404).json({ error: "not_found" });
  if (existing.status === "CANCELLED") return res.status(409).json({ error: "appointment_cancelled" });

  const data: Prisma.AppointmentUpdateInput = {};
  if (notes !== undefined) data.notes = notes.trim() || null;
  if (status !== undefined) data.status = status;

  if (startsAt !== undefined) {
    if (existing.status !== "SCHEDULED") return res.status(409).json({ error: "cannot_reschedule" });

    const provider = await prisma.provider.findUnique({ where: { id: providerId } });
    if (!provider) return res.status(401).json({ error: "unauthenticated" });

    const slot = await checkSlot(providerId, provider.timezone, existing.visitType.durationMinutes, startsAt);
    if (!slot.ok) return res.status(400).json({ error: slot.error });

    data.startsAt = slot.startsAt;
    data.endsAt = slot.endsAt;
  }

  if (Object.keys(data).length === 0) return res.status(400).json({ error: "nothing_to_update" });

  try {
    const updated = await prisma.appointment.update({ where: { id }, data, include });
    res.json(updated);
  } catch (err) {
    if (isDoubleBooking(err)) return res.status(409).json({ error: "slot_taken" });
    throw err;
  }
});

// DELETE /api/appointments/:id  (cancels; the row stays for history and the slot reopens)
appointmentsRouter.delete("/:id", async (req, res) => {
  const id = req.params.id;
  if (typeof id !== "string" || !UUID.test(id)) return res.status(404).json({ error: "not_found" });

  const existing = await prisma.appointment.findFirst({
    where: { id, providerId: req.auth!.providerId },
  });
  if (!existing) return res.status(404).json({ error: "not_found" });

  if (existing.status === "SCHEDULED") {
    await prisma.appointment.update({ where: { id }, data: { status: "CANCELLED" } });
  } else if (existing.status !== "CANCELLED") {
    return res.status(409).json({ error: "cannot_cancel" });
  }

  res.status(204).end();
});