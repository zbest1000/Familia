// What the next page says at its top, once: "The condition was removed." So whatever they save or
// delete ends in the same way, also where they go back to a list.

/** They are there by then. After that, it would be about something else. In milliseconds. */
const SOON = 3000;

let next: { text: string; at: number } | null = null;

/**
 * Call it just before going back, or on. The page says it below its title, with a tick, and reads it
 * aloud, so don't announce it too. Others can see that page: no name of anything sensitive.
 */
export function sayNext(text: string): void {
  next = { text, at: Date.now() };
}

/** For the navigator, when a page comes to the front. */
export function takeNext(): string | null {
  const said = next && Date.now() - next.at < SOON ? next.text : null;
  next = null;
  return said;
}
