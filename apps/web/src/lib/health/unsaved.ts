// What someone changed in the health questions and has not saved, on whatever screen.

import { useAllDrafts } from "@/lib/drafts";
import { caughtUp, type Draft } from "@/lib/health/form";
import {
  ANSWERED_BY_RECORDS,
  type AnsweringKind,
  type Records,
  STATEMENT_OF,
  useHealth,
} from "@/lib/health/use-health";
import { useSession } from "@/lib/session";

import type { Opened } from "@/lib/health/questions";
import type { HealthProfile } from "@familia/domain";

/**
 * Changed answers of one screen, or a form on it that they began to fill in: a record or a
 * relative.
 */
export type Unsaved = { key: string; screen: number } & (
  | { entry: null; draft: Draft }
  | { entry: Opened }
);

export const answersKey = (screen: number) => `health:${screen}`;

/**
 * Without the statements that something else has settled since. A record ends the question if
 * there are any. "Yes, I'll add them" is done with any that they add, also one that is over: or
 * the page would ask for another, and push towards "none". And what was said about all relatives is not said about the others: once one
 * is listed, or none any more, they are asked again.
 */
function withoutSettled(
  { aboutOthers, ...draft }: Draft,
  { records, all, profile }: { records: Records; all: Records; profile: HealthProfile },
): Draft {
  const kinds = ANSWERED_BY_RECORDS.filter((kind) => {
    /* eslint-disable security/detect-object-injection -- one of three names */
    const isAdded = all[kind].some(({ id }) => !draft.known?.includes(id));
    return records[kind].length > 0 || (draft[STATEMENT_OF[kind]] === "yes" && isAdded);
    /* eslint-enable security/detect-object-injection */
  });
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const settled = new Set<string>(kinds.map((kind) => STATEMENT_OF[kind]));
  const isSome = profile.familyHistory.length > 0;
  if (aboutOthers !== isSome) settled.add("familyHistoryNone");
  const { known, ...rest }: Draft = Object.fromEntries(
    Object.entries(draft).filter(([key]) => !settled.has(key)),
  );
  if (known && Object.values(rest).includes("yes")) return { ...rest, known };
  return rest.familyHistoryNone === undefined ? rest : { ...rest, aboutOthers: isSome };
}

/** What they changed, beside what is saved now: see `withoutSettled` and `caughtUp`. */
export const upToDate = (
  draft: Draft,
  health: { records: Records; all: Records; profile: HealthProfile },
  units: "metric" | "imperial",
): Draft => caughtUp(withoutSettled(draft, health), health.profile.answers, units);

/** Only a ready account has them, and RequireSession lets no other in here. */
export function useUnits(): "metric" | "imperial" {
  const { user } = useSession();
  return user.accountState === "ready" ? user.preferredUnits : "metric";
}

/** The form that a key belongs to, if it is one of those inside the screens. */
function entryOf(key: string): { screen: number; entry: Opened } | null {
  const [, relative] = /^relative:(.+)$/s.exec(key) ?? [];
  if (relative) {
    return { screen: 7, entry: { form: "relative", id: relative === "new" ? null : relative } };
  }
  const [, name, slot = ""] = /^record:([a-z]+):(.*)$/s.exec(key) ?? [];
  const at = ANSWERED_BY_RECORDS.indexOf(name as AnsweringKind);
  // eslint-disable-next-line security/detect-object-injection -- a place that we looked up
  const kind = ANSWERED_BY_RECORDS[at];
  if (!kind) return null;
  if (slot === "new") return { screen: at + 2, entry: { form: "record", kind } };
  const [, from] = /^from:(.*)$/s.exec(slot) ?? [];
  if (from) return { screen: 6, entry: { form: "record", kind, slot, name: from } };
  // The form of a saved one, which is the same as on the record's own page.
  return { screen: at + 2, entry: { form: "record", kind, changes: slot } };
}

/** In the order of the screens. */
export function useUnsaved(): Unsaved[] {
  const { typed } = useAllDrafts();
  const health = useHealth();
  const units = useUnits();
  return [...typed]
    .flatMap(([key, value]): Unsaved[] => {
      const [, screen] = /^health:(\d)$/.exec(key) ?? [];
      if (!screen) {
        const found = entryOf(key);
        return found ? [{ key, ...found }] : [];
      }
      const draft = upToDate(value as Draft, health, units);
      const isEmpty = Object.keys(draft).length === 0;
      return isEmpty ? [] : [{ key, screen: Number(screen), entry: null, draft }];
    })
    .sort((a, b) => a.screen - b.screen);
}
