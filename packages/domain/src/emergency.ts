import { canBeSeen, hasHiddenCharacters } from "./limits.js";
import { z } from "./zod.js";

import type { CountryCode } from "./country.js";

// The emergency card: what a person chose to put on it, and what everyone sees who opens it.
// See section 7.6 of docs/superpowers/specs/2026-12-26-personal-health-core-design.md.

/** Who says so. Their names are in @familia/copy, as `emergency.source.…`. */
export type EmergencySource = "eu" | "ukForeignOffice" | "londonAmbulance";

export type EmergencyNumber = {
  number: string;
  source: EmergencySource;
  /** The official page that has the number. */
  url: string;
};

type Listed = EmergencyNumber & {
  countries: readonly CountryCode[];
  /** True only once a person has compared the number with the country's own page. */
  isReviewed: boolean;
};

const byForeignOffice = (
  number: string,
  page: string,
  countries: readonly CountryCode[],
): Listed => ({
  ...{ number, countries, source: "ukForeignOffice", isReviewed: false },
  url: `https://www.gov.uk/foreign-travel-advice/${page}/getting-help`,
});

/**
 * The number to call in an emergency. Only for countries where an official page gives one that
 * reaches help for an illness. For any other country the page says that it does not know the
 * number, because a wrong one costs time. Where a country has one number for all emergencies,
 * that is the one. Elsewhere it is the one for an ambulance.
 *
 * The numbers were found on these pages with a search in December 2026. No person has reviewed
 * them yet, so they are for the test version only.
 */
const NUMBERS: readonly Listed[] = [
  {
    number: "112",
    source: "eu",
    url: "https://digital-strategy.ec.europa.eu/en/policies/112",
    // "Everywhere in the EU", so also in the parts of Finland and France that are far away.
    // prettier-ignore
    countries: [
      "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT",
      "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
      "AX", "GF", "GP", "MF", "MQ", "RE", "YT",
    ],
    isReviewed: false,
  },
  {
    number: "999",
    source: "londonAmbulance",
    url: "https://www.londonambulance.nhs.uk/calling-us/calling-999/",
    countries: ["GB"],
    isReviewed: false,
  },
  // The page for the USA is also about these territories.
  byForeignOffice("911", "usa", ["US", "PR", "GU", "VI", "AS", "MP"]),
  byForeignOffice("911", "canada", ["CA"]),
  byForeignOffice("911", "mexico", ["MX"]),
  byForeignOffice("911", "philippines", ["PH"]),
  byForeignOffice("112", "iceland", ["IS"]),
  byForeignOffice("112", "turkey", ["TR"]),
  byForeignOffice("112", "georgia", ["GE"]),
  byForeignOffice("112", "india", ["IN"]),
  byForeignOffice("999", "hong-kong", ["HK"]),
  byForeignOffice("999", "malaysia", ["MY"]),
  byForeignOffice("999", "bangladesh", ["BD"]),
  byForeignOffice("000", "australia", ["AU"]),
  byForeignOffice("111", "new-zealand", ["NZ"]),
  byForeignOffice("119", "japan", ["JP"]),
  byForeignOffice("119", "south-korea", ["KR"]),
  byForeignOffice("119", "taiwan", ["TW"]),
  byForeignOffice("995", "singapore", ["SG"]),
  byForeignOffice("120", "china", ["CN"]),
  byForeignOffice("192", "brazil", ["BR"]),
  byForeignOffice("131", "chile", ["CL"]),
  // The health page of the same office says 100, which is the police. To be settled in review.
  byForeignOffice("101", "israel", ["IL"]),
  byForeignOffice("1669", "thailand", ["TH"]),
  byForeignOffice("115", "vietnam", ["VN"]),
  // 112 reaches the police there, and an ambulance has its own number.
  byForeignOffice("113", "norway", ["NO"]),
  byForeignOffice("144", "switzerland", ["CH"]),
  byForeignOffice("103", "ukraine", ["UA"]),
];

/**
 * The emergency number of a country, or null if we don't know it. Never a guess. Outside the
 * test version, one that nobody has reviewed counts as not known.
 */
export function emergencyNumber(
  country: string | null,
  { isTestVersion }: { isTestVersion: boolean },
): (EmergencyNumber & { isReviewed: boolean }) | null {
  const found = NUMBERS.find(({ countries }) =>
    (countries as readonly string[]).includes(country ?? ""),
  );
  if (!found || (!found.isReviewed && !isTestVersion)) return null;
  const { number, source, url, isReviewed } = found;
  return { number, source, url, isReviewed };
}

export const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export const BloodType = z.enum(BLOOD_TYPES);
export type BloodType = z.infer<typeof BloodType>;

export const MOST_EMERGENCY_CONTACTS = 5;
/** Far more than anyone reads in an emergency. */
export const MOST_EMERGENCY_ITEMS = 100;

export const EMERGENCY_TEXT_LIMITS = { contactName: 100, relation: 40, phone: 30 } as const;

/**
 * Digits, with what people write between them. It can begin with "+44" or "(+44)". An extension
 * can follow, as in "x 12".
 */
const PHONE = /^\(?\+?[0-9 ()./-]*(( ?(x|ext\.?) ?)[0-9]{1,6})?$/i;

/** Whether a phone can call it: at least three digits, and nothing but a number. */
export const isPhoneNumber = (text: string): boolean =>
  PHONE.test(text.trim()) && text.replace(/(x|ext).*$/i, "").replace(/\D/g, "").length >= 3;

const dialled = (text: string) => text.replace(/[^\d+]/g, "");

/**
 * What a link that calls the number has, without an extension: a person has to add that.
 *
 * The "(0)" in "+44 (0)20 7946 0958" is only for calls inside the country, so it goes after a
 * country code. Italy keeps its zero in calls from abroad too.
 */
export function toDial(phone: string): string {
  const number = phone.replace(/(x|ext).*$/i, "");
  const dropsZero = /^(\+|00)(?!39)/.test(dialled(number));
  return dialled(dropsZero ? number.replace(/\( *0 *\)/, "") : number);
}

const line = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((text) => !hasHiddenCharacters(text), { message: "hidden characters" });

export const EmergencyContact = z.strictObject({
  name: line(EMERGENCY_TEXT_LIMITS.contactName).refine(canBeSeen, { message: "name needed" }),
  relation: line(EMERGENCY_TEXT_LIMITS.relation),
  phone: line(EMERGENCY_TEXT_LIMITS.phone).refine(isPhoneNumber, { message: "phone needed" }),
});
export type EmergencyContact = z.infer<typeof EmergencyContact>;

export const EmergencyItemKind = z.enum(["allergy", "medication", "condition"]);
export type EmergencyItemKind = z.infer<typeof EmergencyItemKind>;

/** A record on the card. `sensitive`: the person said yes to this one although it is sensitive. */
export const EmergencyItem = z.strictObject({
  kind: EmergencyItemKind,
  id: z.uuid(),
  sensitive: z.boolean(),
});
export type EmergencyItem = z.infer<typeof EmergencyItem>;

/** What is on the card. The records themselves are looked up each time that it is shown. */
export const EmergencyChoice = z.strictObject({
  showName: z.boolean(),
  showBirthDate: z.boolean(),
  bloodType: BloodType.nullable(),
  contacts: z.array(EmergencyContact).max(MOST_EMERGENCY_CONTACTS),
  items: z
    .array(EmergencyItem)
    .max(MOST_EMERGENCY_ITEMS)
    .refine((items) => new Set(items.map(({ id }) => id)).size === items.length, {
      message: "an item is there twice",
    }),
});
export type EmergencyChoice = z.infer<typeof EmergencyChoice>;

/** `since`: `updatedAt` of the card that the person changed, or null for the first one. */
export const EmergencyCardInput = z.strictObject({
  choice: EmergencyChoice,
  since: z.iso.datetime().nullable(),
});
export type EmergencyCardInput = z.infer<typeof EmergencyCardInput>;

/**
 * Said only of a record that a doctor wrote through a visit share: see `isFromClinician`. Older
 * copies of a card don't have it.
 */
type Origin = { fromClinician?: true };

/** A current record of the person, which can go on the card. */
export type EmergencyCandidate = {
  kind: EmergencyItemKind;
  id: string;
  name: string;
  severity: string | null;
  status: string;
  isSensitive: boolean;
  createdAt: string;
} & Origin;

/**
 * Current records that came from elsewhere and that the person has not checked. None of them can
 * be on the card. `chosen`: those that were on it, and changed there since.
 */
export type EmergencyToCheck = { total: number; chosen: number };

/** Exactly what a stranger gets who opens the card. No IDs, no notes, no email address. */
export type EmergencyView = {
  name: string | null;
  /** Such as "1985-05-01". */
  birthDate: string | null;
  bloodType: string | null;
  allergies: ({
    name: string;
    reaction: string | null;
    severity: string | null;
    status: string;
  } & Origin)[];
  medications: ({
    name: string;
    doseText: string | null;
    doseValue: number | null;
    doseUnit: string | null;
    route: string | null;
    frequency: string | null;
    status: string;
  } & Origin)[];
  conditions: ({ name: string; status: string } & Origin)[];
  contacts: EmergencyContact[];
  /** The one that the person lives in. It gives the emergency number. */
  country: string | null;
  updatedAt: string;
};

const SEVERE = ["severe", "anaphylaxis"];

const isMine = (item: EmergencyItem, { kind, id }: EmergencyCandidate) =>
  item.kind === kind && item.id === id;

/**
 * What a first card starts with: name, birth date, severe allergies and the medicines taken
 * now, and the blood type that their profile has. Conditions are chosen one by one, and so is
 * everything sensitive.
 */
export const firstChoice = (
  candidates: EmergencyCandidate[],
  bloodType: string | null,
): EmergencyChoice => ({
  showName: true,
  showBirthDate: true,
  bloodType: BloodType.safeParse(bloodType).data ?? null,
  contacts: [],
  items: candidates
    .filter(
      ({ kind, severity, status, isSensitive }) =>
        !isSensitive &&
        ((kind === "allergy" && SEVERE.includes(severity ?? "")) ||
          (kind === "medication" && status === "active")),
    )
    .slice(0, MOST_EMERGENCY_ITEMS)
    .map(({ kind, id }) => ({ kind, id, sensitive: false })),
});

/** Whether the card shows it. One that became sensitive is not shown until they say yes to it. */
export const isOnCard = (choice: EmergencyChoice, candidate: EmergencyCandidate): boolean =>
  choice.items.some(
    (item) => isMine(item, candidate) && (item.sensitive || !candidate.isSensitive),
  );

/** `choice` without the records that are gone, over, or sensitive now without a yes. */
export const onlyWithCandidates = (
  choice: EmergencyChoice,
  candidates: EmergencyCandidate[],
): EmergencyChoice => ({
  ...choice,
  items: choice.items.filter((item) =>
    candidates.some((one) => isMine(item, one) && isOnCard({ ...choice, items: [item] }, one)),
  ),
});

/** The records that came after the card was saved and are not on it, without sensitive ones. */
export const addedSince = (
  choice: EmergencyChoice,
  candidates: EmergencyCandidate[],
  savedAt: string,
): EmergencyCandidate[] =>
  candidates.filter(
    (one) =>
      !one.isSensitive && Date.parse(one.createdAt) > Date.parse(savedAt) && !isOnCard(choice, one),
  );
