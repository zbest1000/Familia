// The people and places that care for a person: a doctor, a dentist, a pharmacy, a clinic. All
// of it is what the person typed. Nothing is looked up or checked anywhere.

import { isSensitive, Iso8601, RecordSource, Uuid } from "./common.js";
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
/** "(+1) 555 …" is "+1 555 …". */
const COUNTRY_IN_BRACKETS = /^\(\s*((?:\+|00)\d{1,3})\s*\)/;
/** "+44 (0)20 …" or "0044 (0)20 …": the zero is only for calls inside the country. */
const ZERO_AT_HOME = /^((?:\+|00)(\d{1,3})[\s.-]*)\(0\)/;
/** Where the zero is part of the number, also from abroad: Italy, San Marino and a few others. */
const KEEPS_ZERO = ["39", "378", "225", "242"];

/** Whether so many digits can be one number that is called inside its country. */
const isOneAtHome = (groups: string[]): boolean => {
  const digits = groups.join("").length;
  // Mobile numbers in Germany have 12, with the zero: "0176 12345678".
  return digits <= 11 || (digits === 12 && /^0\d{2,4} ?\d{7,9}$/.test(groups.join(" ")));
};

/**
 * The address behind a phone number that can be tapped, or null if it isn't clear which number
 * to dial. Then it is only shown. An extension is left out: the person sees it beside the link.
 *
 * Never `*` or `#`: a phone can take those for a command.
 */
export function phoneLink(phone: string): string | null {
  const whole = phone.trim().replace(EXTENSION, "").replace(COUNTRY_IN_BRACKETS, "$1");
  if (KEEPS_ZERO.includes(ZERO_AT_HOME.exec(whole)?.[2] ?? "")) return null;
  const typed = whole.replace(ZERO_AT_HOME, "$1");
  // A slash can be part of a number, "030/123456", or stand between two.
  if (!/^\+?[\d\s().\-\u2010-\u2015]+(?:\/[\d\s().\-\u2010-\u2015]+)?$/.test(typed)) return null;
  const [area = "", rest] = typed.split("/");
  if (rest !== undefined && area.replace(/\D/g, "").length > 5) return null;
  // "555-0199 12": the end can be an extension, or anything else.
  if (/\d{4}\s+\d{1,2}$/.test(typed)) return null;

  const groups = typed.match(/\d+/g) ?? [];
  const digits = groups.join("");
  const isFromAbroad = typed.startsWith("+") || digits.startsWith("00");
  if (isFromAbroad) {
    const number = typed.startsWith("+") ? digits : digits.slice(2);
    // The longest number in the world has 15. Those that begin with 1 all have 11.
    if (number.startsWith("1") ? number.length !== 11 : number.length > 15) return null;
  } else if (!isOneAtHome(groups)) return null;
  if (digits.length < 3) return null;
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

/** The fields of a visit and of a medication that can name a person or a place. */
const NAMING = new Map([
  ["visits", ["providerName", "facilityName"]],
  ["medications", ["prescriber", "pharmacy"]],
]);

/** What stands in those fields. They are only text: nothing is linked. */
export const careTeamNamesIn = (kind: string, record: object): string[] =>
  (NAMING.get(kind) ?? [])
    .map((field) => Reflect.get(record, field) as unknown)
    .filter((name): name is string => typeof name === "string" && name.trim() !== "");

/** Whether a visit or a medication says the name of this one. */
export const namesMember = (
  kind: string,
  record: object,
  { name }: Pick<CareTeamMember, "name">,
): boolean => careTeamNamesIn(kind, record).some((one) => isSameName(one, name));

/**
 * Those that say the name of this one, for the page about them. Never a sensitive one: there
 * its place alone would say who prescribed it, or whom they saw.
 */
export const recordsNaming = <R extends { sensitivity: string }>(
  kind: string,
  records: R[],
  member: Pick<CareTeamMember, "name">,
): R[] => records.filter((one) => !isSensitive(one) && namesMember(kind, one, member));

type Picked = Pick<CareTeamMember, "name" | "practice" | "address">;

/**
 * The texts of a visit or a medication with `member` in `field`. For whom they saw, also the
 * clinic and its address. Those two belong together, so they are replaced together, and only if
 * nothing stands there but what came from the one before. What someone wrote themselves stays.
 *
 * The one before is whoever of `known` has the name that stands there, or `last`: the one who
 * was picked before in this form, also if the name was changed by hand since.
 */
export function withCareTeamMember(
  texts: Record<string, string>,
  field: string,
  member: Picked,
  { known = [], last }: { known?: Picked[]; last?: Picked | undefined } = {},
): Record<string, string> {
  const next = { ...texts, [field]: member.name };
  if (field !== "providerName") return next;
  const { providerName = "", facilityName = "", location = "" } = texts;
  const isFree = (text: string, filled?: string | null) =>
    text.trim() === "" || isSameName(text, filled ?? "");
  const before = [last, ...known.filter(({ name }) => isSameName(name, providerName))];
  // With nobody before, both are free if they are empty.
  const isOurs = [...before, undefined].some(
    (one) => isFree(location, one?.address) && isFree(facilityName, one?.practice),
  );
  const pair = { facilityName: member.practice ?? "", location: member.address ?? "" };
  if (isOurs) return { ...next, ...pair };
  // They wrote the same clinic themselves, so its address belongs there.
  const isThere = isSameName(facilityName, pair.facilityName);
  const isAddressFree = [...before, undefined].some((one) => isFree(location, one?.address));
  return isThere && isAddressFree ? { ...next, location: pair.location } : next;
}
