// Which visits and medications say the name of someone on the care team. They have it as text,
// so nothing is linked: only the same name counts, and we never guess.

import { type CareTeamMember, isSameName } from "@familia/domain";

import { type RecordKind, type SavedRecord, textOf } from "@/lib/records/kinds";

/** The fields of a record that can name a person or a place. */
export const NAMING: Partial<Record<RecordKind, string[]>> = {
  visits: ["providerName", "facilityName"],
  medications: ["prescriber", "pharmacy"],
};

/** What stands in those fields. */
export const namesIn = (kind: RecordKind, record: object): string[] =>
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  (NAMING[kind] ?? []).map((field) => textOf(record, field)).filter((name) => name.trim() !== "");

export const namedIn = (
  kind: RecordKind,
  record: object,
  { name }: Pick<CareTeamMember, "name">,
): boolean => namesIn(kind, record).some((one) => isSameName(one, name));

export const recordsOf = (kind: RecordKind, records: SavedRecord[], member: CareTeamMember) =>
  records.filter((record) => namedIn(kind, record, member));

/**
 * The texts of a visit or a medication with this one in `field`. For whom they saw, also the
 * clinic and the address, if nothing stands there yet.
 */
export function withMember(
  texts: Record<string, string>,
  field: string,
  { name, practice, address }: CareTeamMember,
): Record<string, string> {
  if (field !== "providerName") return { ...texts, [field]: name };
  return {
    ...texts,
    providerName: name,
    facilityName: texts.facilityName?.trim() ? texts.facilityName : (practice ?? ""),
    location: texts.location?.trim() ? texts.location : (address ?? ""),
  };
}
