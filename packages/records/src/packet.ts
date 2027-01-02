// The PDF for a doctor: what goes in, what the person is told is left out, and why there is none.

import { type CopyKey, t } from "@familia/copy";
import {
  PACKET_SECTION_OF,
  type PacketChoices,
  type PacketInput,
  type PacketItem,
  type PacketItemKind,
  type PacketItemRef,
  PacketSection,
  type RecordKind,
  type UnprintablePlace,
} from "@familia/domain";

import { label } from "./kinds.js";

/** What goes into the PDF is what is not in `left`. Nothing sensitive is chosen beforehand. */
export type PacketDraft = { reason: string; left: PacketSection[]; chosen: string[] };
export const NO_PACKET: PacketDraft = { reason: "", left: [], chosen: [] };

/** One of the sensitive items, for `chosen`. */
export const itemKey = ({ kind, id }: { kind: string; id: string }): string => `${kind} ${id}`;
const refOf = ({ kind, id }: PacketItemRef): PacketItemRef => ({ kind, id });

/** Without its part of the PDF, an item isn't printed, also if it was chosen. */
export const isPrinted = (
  item: PacketItem,
  { left, chosen }: Pick<PacketDraft, "left" | "chosen">,
): boolean => chosen.includes(itemKey(item)) && !(item.section && left.includes(item.section));

/** Whether the PDF says that it may not be complete. */
export const isPacketIncomplete = ({ items, unchecked }: PacketChoices, draft: PacketDraft) =>
  draft.left.length > 0 || unchecked.length > 0 || !items.every((item) => isPrinted(item, draft));

/** Exactly what the page shows. */
export function packetToSend(
  { items, unchecked, nameByHand }: PacketChoices,
  draft: PacketDraft,
): PacketInput {
  const { left } = draft;
  const reason = draft.reason.trim();
  const isWanted = (section: PacketSection | null) => !section || !left.includes(section);
  const isIn = (item: PacketItem) => isPrinted(item, draft);
  return {
    ...(reason && { reason }),
    sections: PacketSection.options.filter((section) => !left.includes(section)),
    includeSensitive: items.filter(isIn).map(refOf),
    // What the page says is missing. Without exactly that by now, no PDF is made.
    leftOut: [
      ...items.filter((item) => !isIn(item) && isWanted(item.section)),
      ...unchecked.filter(
        // eslint-disable-next-line security/detect-object-injection -- one of five names
        ({ kind }) => kind !== "answer" && isWanted(PACKET_SECTION_OF[kind]),
      ),
    ].map(refOf),
    nameByHand,
  };
}

const RECORDS: Partial<Record<UnprintablePlace["kind"], RecordKind>> = {
  allergy: "allergies",
  medication: "medications",
  condition: "conditions",
  immunization: "vaccines",
  encounter: "visits",
} satisfies Partial<Record<PacketItemKind, RecordKind>>;

/** What each field is called in the form of its record. */
const FIELDS = new Map<string, CopyKey>([
  ["name", "field.name"],
  ["allergen", "field.allergen"],
  ["reaction", "field.reaction"],
  ["doseText", "field.dose"],
  ["doseUnit", "field.dose"],
  ["route", "field.route"],
  ["frequencyText", "field.frequency"],
  ["prescriber", "field.prescriber"],
  ["pharmacy", "field.pharmacy"],
  ["lotNumber", "field.lotNumber"],
  ["providerName", "field.providerName"],
  ["facilityName", "field.facilityName"],
  ["location", "field.location"],
  ["notes", "field.notes"],
]);
function fieldOf({ kind, field }: UnprintablePlace): string {
  if (field === "reason") {
    return t("en", kind === "encounter" ? "field.visitReason" : "field.reason");
  }
  const key = FIELDS.get(field);
  return key ? t("en", key) : "";
}

export type UnprintableRecord = { kind: RecordKind; id: string; text: string };

/** One line for each record. Of a sensitive one, it says that it is one, and never its name. */
export function unprintableRecords(places: UnprintablePlace[]): UnprintableRecord[] {
  const records = new Map<
    string,
    { kind: RecordKind; id: string; sensitive: boolean; fields: Set<string> }
  >();
  for (const place of places) {
    const kind = RECORDS[place.kind];
    if (!kind || !place.id) continue;
    const key = itemKey({ kind, id: place.id });
    const line = records.get(key) ?? {
      ...{ kind, id: place.id, sensitive: place.sensitive },
      fields: new Set<string>(),
    };
    line.fields.add(fieldOf(place));
    records.set(key, line);
  }
  return [...records.values()].map(({ kind, id, sensitive, fields }) => ({
    kind,
    id,
    text: t("en", "packet.unprintable.place", {
      kind: t("en", label(kind, sensitive ? "sensitive" : "one")),
      field: [...fields].join(", "),
    }),
  }));
}
