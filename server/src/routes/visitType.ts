import { Router } from "express";
import { prisma } from "../db";

export const visitTypesRouter = Router();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const validName = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.trim().length <= 60;

const validDuration = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 5 && v <= 240;

// GET /api/visit-types
visitTypesRouter.get("/", async (_req, res) => {
  const visitTypes = await prisma.visitType.findMany({ orderBy: { name: "asc" } });
  res.json(visitTypes);
});

// POST /api/visit-types  { "name": "Telehealth check-in", "durationMinutes": 20 }
visitTypesRouter.post("/", async (req, res) => {
  const { name, durationMinutes } = req.body ?? {};
  if (!validName(name) || !validDuration(durationMinutes)) {
    return res.status(400).json({ error: "bad_request" });
  }

  const cleanName = name.trim();
  const duplicate = await prisma.visitType.findFirst({
    where: { name: { equals: cleanName, mode: "insensitive" } },
  });
  if (duplicate) return res.status(409).json({ error: "name_taken" });

  const visitType = await prisma.visitType.create({
    data: { name: cleanName, durationMinutes },
  });
  res.status(201).json(visitType);
});

// PATCH /api/visit-types/:id  (rename or change the duration)
visitTypesRouter.patch("/:id", async (req, res) => {
  const id = req.params.id;
  if (typeof id !== "string" || !UUID.test(id)) return res.status(404).json({ error: "not_found" });

  const { name, durationMinutes } = req.body ?? {};
  if (
    (name !== undefined && !validName(name)) ||
    (durationMinutes !== undefined && !validDuration(durationMinutes)) ||
    (name === undefined && durationMinutes === undefined)
  ) {
    return res.status(400).json({ error: "bad_request" });
  }

  const existing = await prisma.visitType.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "not_found" });

  if (name !== undefined) {
    const duplicate = await prisma.visitType.findFirst({
      where: { id: { not: id }, name: { equals: name.trim(), mode: "insensitive" } },
    });
    if (duplicate) return res.status(409).json({ error: "name_taken" });
  }

  const updated = await prisma.visitType.update({
    where: { id },
    data: {
      ...(name !== undefined && { name: name.trim() }),
      ...(durationMinutes !== undefined && { durationMinutes }),
    },
  });
  res.json(updated);
});