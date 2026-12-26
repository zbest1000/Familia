// Settings that more than one server reads, so that all of them read them alike.

/**
 * Whether family features exist, from FAMILY_ENABLED. On unless it is set to 0.
 * The API, the web server and the notifier each read it when they start. Anything
 * unclear is an error, because a wrong guess would show or hide them.
 */
export function familyEnabled(value: string | undefined): boolean {
  if (value === undefined || ["", "1", "true"].includes(value)) return true;
  if (["0", "false"].includes(value)) return false;
  throw new Error("Refusing to start: FAMILY_ENABLED must be 1 or 0");
}
