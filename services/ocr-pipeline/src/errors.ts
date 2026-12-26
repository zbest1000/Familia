// What the worker may say about a failure. Messages of other errors can quote a
// document's text or its place in storage, so they never reach a log or Redis.

/** A document was not read. `retry`: the next try may go better. */
export class ReadError extends Error {
  readonly retry: boolean;

  constructor(
    readonly errorClass: string,
    { retry = false } = {},
  ) {
    super(errorClass);
    this.name = "ReadError";
    this.retry = retry;
  }
}

/** For the log: a code such as ENOENT, or the error's name. Never its message. */
export function errorClass(err: unknown): string {
  if (err instanceof ReadError) return err.errorClass;
  if (!(err instanceof Error)) return "unknown";
  const { code } = err as { code?: unknown };
  return typeof code === "string" || typeof code === "number" ? `${err.name}/${code}` : err.name;
}
