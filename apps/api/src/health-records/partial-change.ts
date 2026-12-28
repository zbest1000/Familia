import { isInFuture, toStoredDate, today } from "./stored-date";

import type { Prisma } from "@prisma/client";

/** The standard code belongs to the name, and nobody sees it when they change that. */
export const NO_CODE = { code: null, codeSystem: null };

/** The end date that a record keeps when it goes on again: one that is still to come. */
export const endWhenBack = (end: Date | null) =>
  end && !isInFuture(end) ? toStoredDate(null) : undefined;

/** The end date of a record that ends now, if the one it has can't be right. */
export const endWhenOver = (end: Date | null, start: Date | null) => {
  if (!end || !isInFuture(end)) return undefined;
  // It ends before it began, so there is no date that fits.
  return toStoredDate(start && isInFuture(start) ? null : today());
};

const HIGHLY = "highly_sensitive";

/**
 * How sensitive a record is after a change, and that the person chose it. A form knows only
 * whether it is sensitive. So sending that keeps the "highly sensitive" of a source, and
 * brings it back if the person had switched it off. See `keepOriginals`.
 */
export function sensitivityToSave(
  sent: "standard" | "sensitive" | undefined,
  stored: { sensitivity: string; originalValues: Prisma.JsonValue },
) {
  if (sent === undefined) return {};
  const original = (stored.originalValues as Prisma.JsonObject | null)?.sensitivity;
  const isHighly = stored.sensitivity === HIGHLY || original === HIGHLY;
  return {
    sensitivity: sent === "sensitive" && isHighly ? HIGHLY : sent,
    sensitivityChosen: true,
  };
}

/** Leaves out what was not sent, so that it stays as it is. */
export function stripUndef<T extends object>(obj: T) {
  const sent = Object.entries(obj).filter(([, value]) => value !== undefined);
  return Object.fromEntries(sent) as { [K in keyof T]?: Exclude<T[K], undefined> };
}
