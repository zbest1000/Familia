// How much is in each list of records, for Home. As on the website.

import { t } from "@familia/copy";
import { partOf, RECORD_KINDS, type HealthProfile, type RecordKind } from "@familia/domain";

import { api } from "./api";

export type Lists = Record<RecordKind, { status: string }[]>;

const LISTS: Record<RecordKind, () => Promise<{ status: string }[]>> = {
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
