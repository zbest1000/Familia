// Tells an error of renewing the session from one of the request itself. Both can have an answer of
// the API in them, but the first one says nothing about what was asked.

const errors = new WeakSet<object>();

/** For api.ts: the request was refused as too old, and the session could not be renewed. */
export function noteNotRenewed(err: unknown): void {
  if (typeof err === "object" && err !== null) errors.add(err);
}
export const isNotRenewed = (err: unknown): boolean =>
  typeof err === "object" && err !== null && errors.has(err);
