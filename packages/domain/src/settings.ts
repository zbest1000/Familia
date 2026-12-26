// Settings that more than one server reads, so that all of them read them alike.

/**
 * Whether family features exist, from FAMILY_ENABLED. Off unless it is set to 1.
 * The API, the web server and the notifier each read it when they start. Anything
 * unclear is an error, because a wrong guess would show or hide sharing.
 */
export function familyEnabled(value: string | undefined): boolean {
  if (value === undefined || ["", "0", "false"].includes(value)) return false;
  if (["1", "true"].includes(value)) return true;
  throw new Error("Refusing to start: FAMILY_ENABLED must be 1 or 0");
}
