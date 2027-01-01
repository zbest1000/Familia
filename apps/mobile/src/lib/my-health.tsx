// How much is in each list of records, for Home and Records, which share it. As on the website.

import { t } from "@familia/copy";
import {
  partOf,
  RECORD_KINDS,
  type AnswerKey,
  type Encounter,
  type HealthProfile,
  type RecordKind,
} from "@familia/domain";
import { useNavigation } from "@react-navigation/native";
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";

import { api } from "./api";
import { useLoad, type Loaded } from "./use-load";

export type Visit = Pick<
  Encounter,
  "id" | "status" | "startTime" | "startTimePrecision" | "sensitivity"
>;
export type Lists = Record<RecordKind, { status: string }[]> & { visits: Visit[] };

const LISTS: { [Kind in RecordKind]: () => Promise<Lists[Kind]> } = {
  conditions: () => api.listConditions(),
  medications: () => api.listMedications(),
  allergies: () => api.listAllergies(),
  vaccines: () => api.listImmunizations(),
  visits: () => api.listVisits(),
  results: () => api.listLabResults(),
};

export async function loadLists(): Promise<Lists> {
  // eslint-disable-next-line security/detect-object-injection -- one of six names
  const listed = RECORD_KINDS.map(async (kind) => [kind, await LISTS[kind]()] as const);
  return Object.fromEntries(await Promise.all(listed)) as Lists;
}

type MyHealth = {
  lists: Pick<Loaded<Lists>, "data" | "failed" | "reload" | "isOld">;
  /**
   * For "Try again" on Home: one lost connection is one problem, so it asks again for every part of
   * the page that failed, whichever button they press. `mine` is one that asks again itself.
   */
  reloadFailed: (mine?: () => void) => void;
  /** Another part of Home that may fail. `again` asks again, if it did. */
  alsoReload: (again: () => void) => () => void;
  /** Asks again, unless that was just done. */
  freshen: () => void;
  /** What they answered. Null if that isn't known: Me always has it, so nothing is said then. */
  profile: HealthProfile | null;
  /** Asks for it again, after they changed something about it here. */
  refreshProfile: () => void;
};
/** Without anything around it, nothing is known. */
const NOTHING: MyHealth = {
  lists: { data: null, failed: null, reload: async () => {}, isOld: false },
  reloadFailed: () => {},
  alsoReload: () => () => {},
  freshen: () => {},
  profile: null,
  refreshProfile: () => {},
};
const MyHealthContext = createContext<MyHealth>(NOTHING);

/**
 * Loads it for all the places in it, and again when they come back to one of them. In another one
 * it does nothing, so that a place that is shown alone has it too, and it is asked for only once.
 */
export function KnowsMyHealth({ children }: { children: ReactNode }) {
  return useMyHealth() === NOTHING ? <Loads>{children}</Loads> : children;
}

function Loads({ children }: { children: ReactNode }) {
  const askedAt = useRef(0);
  const others = useRef(new Set<() => void>());
  const lists = useLoad(
    () => {
      askedAt.current = Date.now();
      return loadLists();
    },
    t("en", "phone.home.listsFailed"),
  );
  const about = useLoad(() => api.getHealthProfile());
  const now = useRef({ lists, about });
  now.current = { lists, about };
  const ways = useMemo(
    () => ({
      reloadFailed: (mine?: () => void) => {
        const { lists, about } = now.current;
        if (lists.failed || lists.isOld) void lists.reload();
        if (about.failed || about.isOld) void about.reload();
        others.current.forEach((again) => again !== mine && again());
      },
      alsoReload: (again: () => void) => {
        others.current.add(again);
        return () => void others.current.delete(again);
      },
      refreshProfile: () => void now.current.about.refresh(),
      freshen: () => {
        if (Date.now() - askedAt.current < JUST_NOW) return;
        void now.current.lists.refresh();
        void now.current.about.refresh();
      },
    }),
    [],
  );
  return (
    <MyHealthContext value={{ lists, profile: about.data, ...ways }}>{children}</MyHealthContext>
  );
}

/** In milliseconds. */
const JUST_NOW = 1000;

/**
 * For one of the five places. What is around them hears when they come back from another screen, but
 * not when they go from one place to another, and by then the counts may be old.
 */
export function useFreshHealth(): void {
  const { freshen } = useMyHealth();
  const navigation = useNavigation();
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined;
    // After what is around them, which asks first if both hear it.
    const stop = navigation.addListener("focus", () => {
      wait = setTimeout(freshen, 0);
    });
    return () => {
      clearTimeout(wait);
      stop();
    };
  }, [freshen, navigation]);
}

export const useMyHealth = (): MyHealth => useContext(MyHealthContext);

/** They have written nothing down, and said nothing about allergies or medications. We know that. */
export function isNew(lists: Lists, profile: HealthProfile | null): boolean {
  if (!profile) return false;
  const said = (["allergies", "medications"] as const).some((kind) => saidNone(kind, profile));
  return !said && RECORD_KINDS.every((kind) => lists[kind].length === 0);
}

/** Whether they told us that they have none of a kind. */
function saidNone(kind: RecordKind, profile: HealthProfile | null): boolean {
  switch (kind) {
    case "conditions":
      return profile?.answers.noConditions?.state === "answered";
    case "medications":
      return profile?.answers.noMedications?.state === "answered";
    case "allergies":
      return profile?.answers.noAllergies?.state === "answered";
    default:
      return false;
  }
}

/** Whether there are any records of a kind, also those that are over. */
export type HasAny = Record<"allergies" | "medications" | "conditions", boolean>;

/** In how many of the seven groups of questions they said something, as the website counts it. */
export function countAnswered({
  profile: { answers, familyHistory },
  hasAny,
}: {
  profile: HealthProfile;
  hasAny: HasAny;
}): number {
  // eslint-disable-next-line security/detect-object-injection -- our own names
  const has = (...keys: AnswerKey[]) => keys.some((key) => answers[key] !== undefined);
  return [
    has("sexAtBirth", "organs", "heightCm", "weightKg"),
    hasAny.allergies || has("noAllergies"),
    hasAny.medications || has("noMedications"),
    hasAny.conditions || has("noConditions"),
    has("smoking"),
    has("hadCancer", "riskGene"),
    familyHistory.length > 0 || has("familyHistoryNone"),
  ].filter(Boolean).length;
}

/** What is in one list, in a few words. Never a number that could be taken for "I have none". */
export function countInWords(
  kind: RecordKind,
  records: { status: string }[],
  profile: HealthProfile | null,
): string {
  const { length } = records;
  if (length === 0) return t("en", saidNone(kind, profile) ? "home.noneKnown" : "home.nothingYet");
  const count = (part: string) => records.filter((record) => partOf(kind, record) === part).length;
  const current = count("current");
  switch (kind) {
    case "vaccines": {
      const notGiven = count("past");
      // As one on the list, it would look as if they had had it.
      return notGiven === length
        ? t("en", "home.notGiven", { count: notGiven })
        : t("en", "home.listed", { count: length - notGiven });
    }
    case "results":
      return t("en", "home.listed", { count: length });
    case "visits":
      return current > 0
        ? t("en", "home.comingUp", { count: current })
        : t("en", "home.listed", { count: length });
    default:
      // Those count too, but nobody said that they have or take them now.
      if (records.some(({ status }) => status === "unknown")) {
        return t("en", "home.listed", { count: length });
      }
      return current > 0 ? t("en", "home.current", { count: current }) : t("en", "home.noneNow");
  }
}
