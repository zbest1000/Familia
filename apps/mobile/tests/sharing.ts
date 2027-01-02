// The sheet of a phone that shares a file, without one.

/** What the phone can do, and what was given to it. A test changes it. */
export const sheet = {
  isThere: true,
  fails: false,
  given: [] as { uri: string; options: object }[],
  /** What happens while it is open. */
  meanwhile: null as (() => void) | null,
};

export const isAvailableAsync = async () => sheet.isThere;
export async function shareAsync(uri: string, options: object) {
  sheet.given.push({ uri, options });
  sheet.meanwhile?.();
  if (sheet.fails) throw new Error("no app for it");
}
