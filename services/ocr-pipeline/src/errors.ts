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

/** The document's owner has withdrawn, is restricted, or has an account that is not finished. */
export class AccountNotReady extends Error {
  constructor() {
    super("AccountNotReady");
    this.name = "AccountNotReady";
  }
}

/**
 * For the log: the lines of the stack that say where the error was thrown. The stack
 * starts with the message, whose own lines can look the same.
 */
export function thrownAt(err: unknown): string[] | undefined {
  if (!(err instanceof Error) || !err.stack) return undefined;
  const start = err.stack.indexOf(err.message);
  // The message was changed after the stack was made.
  if (start === -1) return undefined;
  return err.stack
    .slice(start + err.message.length)
    .split("\n")
    .filter((line) => /^\s+at /.test(line));
}

/** For the log: a code such as ENOENT, or the error's name. Never its message. */
export function errorClass(err: unknown): string {
  if (err instanceof ReadError) return err.errorClass;
  if (!(err instanceof Error)) return "unknown";
  const { code } = err as { code?: unknown };
  return typeof code === "string" || typeof code === "number" ? `${err.name}/${code}` : err.name;
}
