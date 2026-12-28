// The people and places that care for a person: a doctor, a dentist, a pharmacy, a clinic. All
// of it is what the person typed. Nothing is looked up or checked anywhere.

import { Iso8601, RecordSource, Uuid } from "./common.js";
import { TEXT_LIMITS } from "./limits.js";
import { z } from "./zod.js";

/** The most characters in each field, after trimming. */
export const CARE_TEAM_LIMITS = {
  /** Fits into every field of a visit or a medicine that can name them. */
  name: Math.min(TEXT_LIMITS.visitProvider, TEXT_LIMITS.medicationSupplier),
  role: 100,
  /** A clinic, as in a visit. */
  practice: TEXT_LIMITS.visitFacility,
  phone: 60,
  address: TEXT_LIMITS.visitLocation,
  portalUrl: 500,
  notes: TEXT_LIMITS.recordNote,
} as const;

/** More than anybody types. They all come in one answer. */
export const MOST_CARE_TEAM = 200;

const optional = (limit: number) => z.string().max(limit).nullable();

export const CareTeamMember = z.object({
  id: Uuid,
  profileId: Uuid,
  /** Of a person or a place. */
  name: z.string().max(CARE_TEAM_LIMITS.name),
  /** Or specialty: "Family doctor", "Pharmacy". */
  role: optional(CARE_TEAM_LIMITS.role),
  /** Where they work. */
  practice: optional(CARE_TEAM_LIMITS.practice),
  /** As it was typed. See `phoneLink`. */
  phone: optional(CARE_TEAM_LIMITS.phone),
  address: optional(CARE_TEAM_LIMITS.address),
  /** Where the person signs in to see their records there. As `webAddress` gives it. */
  portalUrl: optional(CARE_TEAM_LIMITS.portalUrl),
  notes: optional(CARE_TEAM_LIMITS.notes),
  /** Whom they go to first. At most one of a person's care team. */
  isPrimary: z.boolean(),
  source: RecordSource,
  createdAt: Iso8601,
  updatedAt: Iso8601,
});
export type CareTeamMember = z.infer<typeof CareTeamMember>;

/** What the person says about one. */
export type CareTeamFields = Omit<
  CareTeamMember,
  "id" | "profileId" | "source" | "createdAt" | "updatedAt"
>;

/** "x12", "ext. 12", "extension 12" at the end. It can't be dialed in one go everywhere. */
const EXTENSION = /[\s,;]*(?:extension|ext|x)\.?:?\s*\d{1,8}$/i;

/**
 * The address behind a phone number that can be tapped, or null if it isn't clear which number
 * to dial. Then it is only shown. An extension is left out: the person sees it beside the link.
 *
 * Never `*` or `#`: a phone can take those for a command.
 */
export function phoneLink(phone: string): string | null {
  // "+44 (0)20 …": the zero is only for calls inside the country.
  const typed = phone
    .trim()
    .replace(EXTENSION, "")
    .replace(/^(\+.*?)\(0\)/, "$1");
  // A slash can be part of a number, "030/123456", or stand between two.
  if (!/^\+?[\d\s().\-\u2010-\u2015]+(?:\/[\d\s().\-\u2010-\u2015]+)?$/.test(typed)) return null;
  const [area = "", rest] = typed.split("/");
  const digits = typed.replace(/\D/g, "");
  if (rest !== undefined && area.replace(/\D/g, "").length > 5) return null;
  // The longest number in the world has 15.
  if (digits.length < 3 || digits.length > 15) return null;
  return `tel:${typed.startsWith("+") ? "+" : ""}${digits}`;
}

/**
 * The address of a website as a link can have it, or null if it isn't one. People leave out the
 * "https://". Nothing but a website: another kind of address could run something on our page.
 */
export function webAddress(typed: string): string | null {
  const text = typed.trim();
  const whole = /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  if (/\s/.test(whole) || !URL.canParse(whole)) return null;
  const url = new URL(whole);
  const isWebsite = url.protocol === "https:" || url.protocol === "http:";
  // A name before an "@" can make another site look like the one that they know.
  if (!isWebsite || url.username || url.password || !/[^.]\.[^.]/.test(url.hostname)) return null;
  return url.href;
}

const plain = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** Whether two names are the same, apart from spaces and capital letters. It never guesses. */
export const isSameName = (a: string, b: string): boolean =>
  plain(a) !== "" && plain(a) === plain(b);

/** Whom they go to first, and then the others by name. */
export const byCareTeamOrder = (
  a: Pick<CareTeamMember, "isPrimary" | "name">,
  b: Pick<CareTeamMember, "isPrimary" | "name">,
): number => Number(b.isPrimary) - Number(a.isPrimary) || a.name.localeCompare(b.name);
