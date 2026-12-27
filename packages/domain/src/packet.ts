// The PDF summary that a person makes for their doctor: what they choose, and what they are told.

import { TEXT_LIMITS } from "./limits.js";
import { z } from "./zod.js";

/** What can be left out as a whole. `notes` are those on the records of the other sections. */
export const PacketSection = z.enum([
  "allergies",
  "medications",
  "conditions",
  "vaccines",
  "visits",
  "smoking",
  "familyHistory",
  "basics",
  "notes",
]);
export type PacketSection = z.infer<typeof PacketSection>;

export const PacketItemKind = z.enum([
  "allergy",
  "medication",
  "condition",
  "immunization",
  "encounter",
  "answer",
]);
export type PacketItemKind = z.infer<typeof PacketItemKind>;

/** The most records that one summary can have. */
export const MOST_PACKET_RECORDS = 2_000;

/**
 * A sensitive item. `id` is the ID of a record. For an answer it is made by the API and is
 * another one once the person answers again, so that nobody gets printed what they have not seen.
 */
export const PacketItemRef = z.strictObject({
  kind: PacketItemKind,
  id: z.string().max(80),
});
export type PacketItemRef = z.infer<typeof PacketItemRef>;

/**
 * Strict: a client that asks to leave something out in another way must hear that it isn't.
 * Left out, `sections` is all of them, and nothing sensitive is chosen.
 */
export const PacketInput = z.strictObject({
  reason: z.string().max(TEXT_LIMITS.packetReason).optional(),
  sections: z.array(PacketSection).max(50).default(PacketSection.options),
  includeSensitive: z.array(PacketItemRef).max(MOST_PACKET_RECORDS).default([]),
});
export type PacketInput = z.input<typeof PacketInput>;

/** A sensitive item to choose, with what the PDF would say about it. */
export type PacketItem = PacketItemRef & {
  /** Without this section it isn't printed, also if it is chosen. Null: it has none. */
  section: PacketSection | null;
  name: string;
  details: string[];
};

export type PacketChoices = {
  items: PacketItem[];
  /** Records were read from a document and nobody has checked them. They are never printed. */
  uncheckedRecords: boolean;
  /** Their name has letters that the PDF can't show, so it has a line to write it on. */
  nameByHand: boolean;
};

/** Where the text is that the PDF can't show. Never what it says. */
export type UnprintablePlace = {
  kind: PacketItemKind | "reason";
  /** Of a record. */
  id: string | null;
  /** Then the page says "sensitive condition", and never its name. */
  sensitive: boolean;
  /** As the API calls it. */
  field: string;
};
