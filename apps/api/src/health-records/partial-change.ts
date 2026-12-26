import { isInFuture, toStoredDate, today } from "./stored-date";

import type { Prisma } from "@prisma/client";

/** The standard code belongs to the name, and nobody sees it when they change that. */
export const NO_CODE = { code: null, codeSystem: null };

/** The end date that a record keeps when it goes on again: one that is still to come. */
export const endWhenBack = (end: Date | null) =>
  end && !isInFuture(end) ? toStoredDate(null) : undefined;

/** The end date of a record that ends now, if the one it has can't be right. */
export const endWhenOver = (end: Date | null) =>
  end && isInFuture(end) ? toStoredDate(today()) : undefined;

/** The same for a record that someone removes, which also needs an end date. */
export const endWhenRemoved = (end: Date | null) =>
  end && !isInFuture(end) ? toStoredDate(undefined) : toStoredDate(today());

/** Leaves out what was not sent, so that it stays as it is. */
export function stripUndef<T extends Record<string, unknown>>(obj: T): Prisma.JsonObject {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v;
  return out as Prisma.JsonObject;
}
