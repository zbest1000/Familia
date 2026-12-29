// What the phone is told to show, and when. Only rules, so that they can be tested without one.
//
// The API works out which reminders come next (`ReminderPlan`). Here they become notifications
// that say nothing about someone's health, and the ones that the phone has already are compared
// with them.

import { t } from "@familia/copy";
import {
  MOST_PLANNED,
  momentOf,
  type PlannedReminder,
  type ReminderKind,
  type ReminderPlan,
} from "@familia/domain";

/** When one comes. The phone keeps it with the notification: nothing of it says for what. */
export type When = {
  /** The moment, in UTC. */
  at: string;
  /** What the clock shows then: "2026-03-08T08:00". */
  local: string;
  /** Where the clock shows that. */
  zone: string;
};

/** One that the phone shows at a moment. */
export type Note = When & {
  /** The same for the same reminder at the same time. */
  id: string;
  title: string;
  body: string | null;
};

const DAY_KINDS: ReminderKind[] = ["checkup", "visit"];

/** Two of one kind at the same time say the same, so they are one. */
const idOf = ({ kind, local }: Pick<PlannedReminder, "kind" | "local">) => `${kind}@${local}`;

/** Whether what was tapped is one that they wrote, which they can only read in the app. */
export const isOwn = (id: string): boolean => id.startsWith("own@");

/**
 * The notifications for a plan. At most 64, as an iPhone keeps no more and drops the others
 * without a word. The last one that comes again and again asks them to open the app: nothing
 * would follow otherwise, and they would never know.
 */
export function notesOf({ planned, timeZone: zone }: ReminderPlan, now: Date): Note[] {
  const from = now.toISOString();
  const notes = new Map<string, Note>();
  let last: string | null = null;
  for (const one of planned) {
    const id = idOf(one);
    if (one.at <= from || notes.has(id) || notes.size >= MOST_PLANNED) continue;
    const { kind, at, local } = one;
    const body = kind === "own" ? t("en", "reminders.phone.own.body") : null;
    notes.set(id, { id, title: t("en", `email.reminder.${kind}`), body, at, local, zone });
    if (!DAY_KINDS.includes(kind)) last = id;
  }
  const end = last === null ? undefined : notes.get(last);
  if (end) end.body = t("en", "reminders.phone.last.body");
  return [...notes.values()];
}

/**
 * The same ones by the clock of another place, for when the phone has moved and there is no
 * connection to ask again. One whose time is over there already is left out.
 */
export const inZone = (notes: readonly Note[], zone: string, now: Date): Note[] =>
  notes
    .map((note) => ({ ...note, ...momentOf(note.local, zone), zone }))
    .filter(({ at }) => at > now.toISOString());

const isSame = (a: Note, b: Note | undefined): boolean =>
  b !== undefined && a.at === b.at && a.zone === b.zone && a.title === b.title && a.body === b.body;

/** What to change so that the phone has the `wanted` ones and no others. */
export function changesFrom(
  had: readonly Note[],
  wanted: readonly Note[],
): { remove: string[]; add: Note[] } {
  const before = new Map(had.map((note) => [note.id, note]));
  const add = wanted.filter((note) => !isSame(note, before.get(note.id)));
  const stays = new Set(wanted.filter((note) => !add.includes(note)).map(({ id }) => id));
  return { remove: had.map(({ id }) => id).filter((id) => !stays.has(id)), add };
}
