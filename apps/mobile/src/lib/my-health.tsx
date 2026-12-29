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
import { createContext, useContext, type ReactNode } from "react";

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
  /** What they answered. Null if that isn't known: Me always has it, so nothing is said then. */
  profile: HealthProfile | null;
};
/** Without anything around it, nothing is known. */
const NOTHING: MyHealth = {
  lists: { data: null, failed: null, reload: async () => {}, isOld: false },
  profile: null,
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
  const lists = useLoad(loadLists, t("en", "home.loadFailed"));
  const { data: profile } = useLoad(() => api.getHealthProfile());
  return <MyHealthContext value={{ lists, profile }}>{children}</MyHealthContext>;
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
