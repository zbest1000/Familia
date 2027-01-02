// One family as its page shows it, and why something about a family didn't work.

import { t } from "@familia/copy";
import { shownName } from "@familia/domain";
import { SHOWN_BY_FAMILY, WHY_NO_FAMILY } from "@familia/records";
import {
  familyProblem,
  isNotFound,
  type Family,
  type FamilyLink,
  type FamilyPerson,
  type JoinRequest,
} from "@familia/sdk";
import { useCallback, useRef } from "react";

import { api } from "../api";
import { useLoad } from "../use-load";
import { whyNotSurelySaved } from "../why-failed";

export type OneFamily = {
  family: Family;
  people: FamilyPerson[];
  /** Only for whoever manages it, and empty for anyone else. */
  requests: JoinRequest[];
  /** The one that works now. Null if there is none, and for anyone who doesn't manage it. */
  link: FamilyLink | null;
  /** What was new about it before it was loaded, so the page shows it. */
  news: string[];
};

export const fullName = ({
  firstName,
  lastName,
}: {
  firstName: string;
  lastName: string | null;
}): string => shownName([firstName, lastName].filter(Boolean).join(" "));

export function ageInWords(age: number): string {
  return age === 1 ? t("en", "family.person.oneYear") : t("en", "family.person.age", { age });
}

/** Null if there is none that works. */
export async function linkOf(id: string): Promise<FamilyLink | null> {
  try {
    return await api.familyLink(id);
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

/** Without an answer, nothing is new: the page is there all the same. */
async function newsOf(id: string): Promise<string[]> {
  try {
    const { notices } = await api.listNotices();
    return notices
      .filter(
        ({ seenAt, familyId, kind }) =>
          !seenAt && familyId === id && SHOWN_BY_FAMILY.includes(kind),
      )
      .map((notice) => notice.id);
  } catch {
    return [];
  }
}

/** Null if this person is not in the family, or not any more. */
async function loadFamily(id: string, isSecondTry = false): Promise<OneFamily | null> {
  // First, so that it is never newer than what the page shows.
  const news = await newsOf(id);
  const family = (await api.listFamilies()).find((one) => one.id === id);
  if (!family) return null;
  try {
    const [people, requests, link] = await Promise.all([
      api.familyPeople(id),
      family.isCreator ? api.joinRequests(id) : [],
      family.isCreator ? linkOf(id) : null,
    ]);
    return { family, people, requests, link, news };
  } catch (err) {
    // It ended, or changed hands, between the two. The list says which.
    if (isNotFound(err) && !isSecondTry) return loadFamily(id, true);
    throw err;
  }
}

/** Why something can't be done any more, going by how things are now. */
export type Truth = (now: OneFamily) => string;

export const orNotManager =
  (truth: Truth): Truth =>
  (now) =>
    now.family.isCreator ? truth(now) : t("en", "family.one.notManager");

export const orHasLeft = ({ userId, firstName: name }: FamilyPerson, truth: Truth): Truth =>
  orNotManager((now) =>
    now.people.some((one) => one.userId === userId && one.state === "member")
      ? truth(now)
      : t("en", "family.remove.hasLeft", { name }),
  );

/**
 * A family, which can be loaded again. `all` is null if this person is not in it. `whyMissing` is for
 * when the API didn't find what something was about: then the page was out of date. It gets how things
 * are now and says why, or null if they are not in the family, which the page says itself. Without an
 * answer to that either, it fails with the same error.
 */
export function useFamily(id: string) {
  const last = useRef<OneFamily | null | undefined>(undefined);
  const wasIn = useRef(false);
  const loaded = useLoad(
    async () => {
      const all = await loadFamily(id);
      last.current = all;
      if (all) wasIn.current = true;
      return { all };
    },
    t("en", "family.loadFailed"),
  );
  const { refresh } = loaded;
  const whyMissing = useCallback(
    async (err: unknown, truth: Truth): Promise<string | null> => {
      if (!isNotFound(err)) throw err;
      last.current = undefined;
      await refresh();
      if (last.current === undefined) throw err;
      return last.current && truth(last.current);
    },
    [refresh],
  );
  return { loaded, wasIn: () => wasIn.current, whyMissing };
}

/** What to say about an error, in words that are ready. For a question that stays open: `AskFirst`. */
export class Told extends Error {}

/**
 * Why the API refused something about a family, or else `failed`. Without an answer nobody knows
 * whether it worked.
 */
export async function whyNoFamily(err: unknown, failed: string, unsure?: string): Promise<string> {
  if (err instanceof Told) return err.message;
  const problem = await familyProblem(err);
  if (problem === "text_changed") return t("en", "phone.agree.changed");
  // eslint-disable-next-line security/detect-object-injection -- one of a few names
  if (problem) return t("en", WHY_NO_FAMILY[problem]);
  return whyNotSurelySaved(err, { failed, unsure: unsure ?? t("en", "privacy.withdraw.unsure") });
}

/** The same for `why` of `AskFirst`, for an error that `whyNoFamily` has nothing of its own for. */
export const whyOf =
  (failed: string) =>
  (err: unknown): string =>
    err instanceof Told
      ? err.message
      : whyNotSurelySaved(err, { failed, unsure: t("en", "privacy.withdraw.unsure") });
