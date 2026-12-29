import { Reading } from "@familia/domain";

import { firstMoment } from "../health-records/stored-date";

import type { Measurement } from "@familia/domain";
import type { Prisma } from "@prisma/client";

export const MEASUREMENT_SELECT = {
  ...{ id: true, profileId: true, kind: true, value: true, secondValue: true, unit: true },
  ...{ measuredOn: true, notes: true, source: true, createdAt: true, updatedAt: true },
  changedByUserAt: true,
} satisfies Prisma.MeasurementSelect;
type Row = Prisma.MeasurementGetPayload<{ select: typeof MEASUREMENT_SELECT }>;

/** The columns that hold a reading. */
export function toColumns(reading: Reading) {
  const { kind } = reading;
  if (kind === "weight") {
    return { kind, value: reading.typed.value, secondValue: null, unit: reading.typed.unit };
  }
  if (kind === "heart_rate") {
    return { kind, value: reading.perMinute, secondValue: null, unit: "/min" };
  }
  return { kind, value: reading.systolic, secondValue: reading.diastolic, unit: "mmHg" };
}

function toReading({ kind, value, secondValue, unit }: Row): Reading {
  if (kind === "weight") return Reading.parse({ kind, typed: { value, unit } });
  if (kind === "heart_rate") return Reading.parse({ kind, perMinute: value });
  return Reading.parse({ kind, systolic: value, diastolic: secondValue });
}

export const toMeasurement = (row: Row): Measurement => ({
  id: row.id,
  profileId: row.profileId,
  reading: toReading(row),
  measuredOn: row.measuredOn.toISOString().slice(0, 10),
  notes: row.notes,
  source: row.source as Measurement["source"],
  changedByUser: row.changedByUserAt !== null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

/** A day as the database has it. */
export const toStoredDay = (day: string): Date => firstMoment(day);
