import { canBeSeen, hasHiddenCharacters } from "./limits.js";
import { z } from "./zod.js";

import type { CountryCode } from "./country.js";

// The emergency card: what a person chose to put on it, and what everyone sees who opens it.
// See section 7.6 of docs/superpowers/specs/2026-12-26-personal-health-core-design.md.

/**
 * The number to call in an emergency. Only for countries where one number is known to reach
 * help for an illness. For any other country the page says that it does not know the number,
 * because a wrong one costs time. Nobody has checked this list against each country's own
 * pages yet. Where a country has one number for all emergencies, that is the one. Elsewhere it
 * is the one for an ambulance.
 */
const NUMBERS: Record<string, readonly CountryCode[]> = {
  "911": ["US", "CA", "MX", "PR", "GU", "VI", "AS", "MP", "UM", "PH"],
  // The number of the European Union, and of those who took it over.
  // prettier-ignore
  "112": [
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT",
    "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
    "AX", "FO", "GF", "GI", "GL", "GP", "IS", "MF", "MQ", "RE", "SM", "VA", "YT", "TR", "GE",
    "IN",
  ],
  "999": ["GB", "GG", "IM", "JE", "HK", "MY", "BD"],
  "000": ["AU", "CC", "CX", "NF"],
  "111": ["NZ"],
  "119": ["JP", "KR", "TW"],
  "995": ["SG"],
  "120": ["CN"],
  "192": ["BR"],
  "131": ["CL"],
  "101": ["IL"],
  "1669": ["TH"],
  "115": ["VN"],
  // 112 reaches the police there, and an ambulance has its own number.
  "113": ["NO", "SJ"],
  "144": ["CH", "LI"],
  "103": ["UA"],
};

/** The emergency number of a country, or null if we don't know it. Never a guess. */
export function emergencyNumber(country: string | null): string | null {
  const found = Object.entries(NUMBERS).find(([, all]) =>
    (all as readonly string[]).includes(country ?? ""),
  );
  return found?.[0] ?? null;
}

export const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export const BloodType = z.enum(BLOOD_TYPES);
export type BloodType = z.infer<typeof BloodType>;

export const MOST_EMERGENCY_CONTACTS = 5;
/** Far more than anyone reads in an emergency. */
export const MOST_EMERGENCY_ITEMS = 100;

export const EMERGENCY_TEXT_LIMITS = { contactName: 100, relation: 40, phone: 30 } as const;

/** Digits, with what people write between them. An extension can follow, as in "x 12". */
const PHONE = /^\+?[0-9 ()./-]*(( ?(x|ext\.?) ?)[0-9]{1,6})?$/i;

/** Whether a phone can call it: at least three digits, and nothing but a number. */
export const isPhoneNumber = (text: string): boolean =>
  PHONE.test(text.trim()) && text.replace(/(x|ext).*$/i, "").replace(/\D/g, "").length >= 3;

/** What a link that calls the number has, without an extension: a person has to add that. */
export const toDial = (phone: string): string =>
  phone.replace(/(x|ext).*$/i, "").replace(/[^\d+]/g, "");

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

/** A current record of the person, which can go on the card. */
export type EmergencyCandidate = {
  kind: EmergencyItemKind;
  id: string;
  name: string;
  severity: string | null;
  status: string;
  isSensitive: boolean;
  createdAt: string;
};

/** Exactly what a stranger gets who opens the card. No IDs, no notes, no email address. */
export type EmergencyView = {
  name: string | null;
  /** Such as "1985-05-01". */
  birthDate: string | null;
  bloodType: string | null;
  allergies: {
    name: string;
    reaction: string | null;
    severity: string | null;
    status: string;
  }[];
  medications: {
    name: string;
    doseText: string | null;
    doseValue: number | null;
    doseUnit: string | null;
    route: string | null;
    frequency: string | null;
    status: string;
  }[];
  conditions: { name: string; status: string }[];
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
 * now. Conditions are chosen one by one, and so is everything sensitive.
 */
export const firstChoice = (candidates: EmergencyCandidate[]): EmergencyChoice => ({
  showName: true,
  showBirthDate: true,
  bloodType: null,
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
