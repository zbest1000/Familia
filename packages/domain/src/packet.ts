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

/** The part that the records of a kind are in. */
export const PACKET_SECTION_OF = {
  allergy: "allergies",
  medication: "medications",
  condition: "conditions",
  immunization: "vaccines",
  encounter: "visits",
} as const satisfies Partial<Record<PacketItemKind, PacketSection>>;

/** The most records that one summary can have. */
export const MOST_PACKET_RECORDS = 2_000;
/**
 * The largest request for one, for the API and for the web server in front of it. It has room
 * to name each of the most records: about 100 bytes for each.
 */
export const MOST_PACKET_REQUEST_BYTES = 256 * 1024;

/**
 * A record or an answer. The API makes `id`, and makes another one once it is changed, so that
 * nobody gets printed what they have not seen.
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
  // More of them than records get the same answer as too many records: see the API.
  includeSensitive: z.array(PacketItemRef).default([]),
  /**
   * What the person was told is left out: all from `PacketChoices` that isn't chosen, of the
   * `sections` above. There is only a PDF if that is exactly what it lacks. Otherwise it would
   * lack something that they don't know of, or have something that they believe is left out.
   */
  leftOut: z.array(PacketItemRef).default([]),
  /** Whether they were told that the PDF has a line for their name. The same goes for this. */
  nameByHand: z.boolean().default(false),
});
export type PacketInput = z.input<typeof PacketInput>;

/** A sensitive item to choose, with what the PDF would say about it. */
export type PacketItem = PacketItemRef & {
  /** Without this section it isn't printed, also if it is chosen. Null: it has none. */
  section: PacketSection | null;
  name: string;
  details: string[];
  /** Can have several lines. Printed only with the section `notes`. */
  notes: string;
};

export type PacketChoices = {
  items: PacketItem[];
  /** Records that came from a document or another system and nobody has checked. They are never printed. */
  unchecked: PacketItemRef[];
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
