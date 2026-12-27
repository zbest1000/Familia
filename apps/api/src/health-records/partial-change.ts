import { isInFuture, toStoredDate, today } from "./stored-date";

/** The standard code belongs to the name, and nobody sees it when they change that. */
export const NO_CODE = { code: null, codeSystem: null };

/** The end date that a record keeps when it goes on again: one that is still to come. */
export const endWhenBack = (end: Date | null) =>
  end && !isInFuture(end) ? toStoredDate(null) : undefined;

/** The end date of a record that ends now, if the one it has can't be right. */
export const endWhenOver = (end: Date | null) =>
  end && isInFuture(end) ? toStoredDate(today()) : undefined;

/**
 * How sensitive a record is after a change. A form knows only whether it is sensitive, so
 * sending that does not lower one that its source called highly sensitive.
 */
export const sensitivityToSave = (
  sent: "standard" | "sensitive" | undefined,
  stored: string,
): string | undefined => (sent === "sensitive" && stored === "highly_sensitive" ? undefined : sent);

/** Leaves out what was not sent, so that it stays as it is. */
export function stripUndef<T extends object>(obj: T) {
  const sent = Object.entries(obj).filter(([, value]) => value !== undefined);
  return Object.fromEntries(sent) as { [K in keyof T]?: Exclude<T[K], undefined> };
}
