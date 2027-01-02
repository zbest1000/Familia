// What someone shares, in whole sentences. As on the website.

import { t } from "@familia/copy";
import {
  sharedWith,
  type EffectiveSharing,
  type SharedKind,
  type SharingChoices,
} from "@familia/domain";
import { inOneList, kindsInWords, notesInWords } from "@familia/records";

import { fullName } from "../../../lib/family/family";

import type { Kind } from "../../../ui";
import type { FamilyPerson } from "@familia/sdk";

/** The icon of each, the same as where this person has their own. */
export const KIND_OF: Record<SharedKind, Kind> = {
  ...{ conditions: "conditions", medications: "medications", allergies: "allergies" },
  ...{ vaccines: "vaccines", visits: "visits", lab_results: "results" },
  ...{ measurements: "measurements", check_ins: "checkIns", emergency_card: "emergency" },
};

export type FamilyChoice = SharingChoices["families"][number];

export const namesOf = (people: FamilyPerson[]): string => inOneList(people.map(fullName));

/** What everyone in a family gets, unless something else was chosen for them. */
export const familyGets = (choice: FamilyChoice | undefined): string =>
  choice && choice.kinds.length > 0
    ? `${t("en", "sharing.family.sees", {
        kinds: kindsInWords({ kinds: choice.kinds, someOf: [] }),
      })} ${t("en", choice.notes ? "sharing.withNotes" : "sharing.withoutNotes")}`
    : t("en", "sharing.family.nothing");

/** All kinds of which someone sees anything. */
export const kindsOf = ({ kinds, someOf }: EffectiveSharing) => [...kinds, ...someOf];

/** What one person gets, whichever choice it comes from. */
export function personGets(
  { userId, firstName: name }: FamilyPerson,
  choices: SharingChoices,
): string {
  const now = sharedWith(userId, choices);
  return kindsOf(now).length > 0
    ? `${t("en", "sharing.person.sees", { name, kinds: kindsInWords(now) })} ${notesInWords(now)}`
    : t("en", "sharing.person.nothing", { name });
}
