// What the app has to say when no screen is there for it, such as after signing out: `Notices` shows
// it over everything. In place of the window that the phone itself draws.

export type Notice = { title: string; text?: string | undefined };

let waiting: Notice[] = [];
/** How many sheets are open. A phone shows only one at a time, and would drop the other. */
let sheets = 0;
const hearing = new Set<() => void>();

function change(next: () => void): void {
  next();
  hearing.forEach((heard) => heard());
}

export const notice = {
  /** Someone else may look at the phone by then, so it says nothing about their health. */
  show(title: string, text?: string): void {
    change(() => (waiting = [...waiting, { title, text }]));
  },
  /** They have read the one that is there. */
  close(): void {
    change(() => (waiting = waiting.slice(1)));
  },
  /** None that is there or still waits is for someone else who signs in. */
  clear(): void {
    if (waiting.length > 0) change(() => (waiting = []));
  },
  /** A sheet is there. Until it is gone, a notice waits. */
  sheetOpens(): () => void {
    change(() => sheets++);
    return () => change(() => sheets--);
  },
  now: (): Notice | null => (sheets === 0 ? (waiting[0] ?? null) : null),
  subscribe(heard: () => void): () => void {
    hearing.add(heard);
    return () => void hearing.delete(heard);
  },
};
