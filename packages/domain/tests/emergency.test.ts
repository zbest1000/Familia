import { describe, expect, it } from "vitest";

import { CountryCode } from "../src/country.js";
import {
  addedSince,
  type EmergencyCandidate,
  EmergencyChoice,
  emergencyNumber,
  firstChoice,
  isOnCard,
  isPhoneNumber,
  onlyWithCandidates,
  toDial,
} from "../src/emergency.js";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const candidate = (n: number, more: Partial<EmergencyCandidate>): EmergencyCandidate => ({
  kind: "condition",
  id: ID(n),
  name: "x",
  severity: null,
  status: "active",
  isSensitive: false,
  createdAt: "2026-01-02T00:00:00.000Z",
  ...more,
});
const EMPTY: EmergencyChoice = {
  showName: true,
  showBirthDate: false,
  bloodType: null,
  contacts: [],
  items: [],
};

const TEST = { isTestVersion: true };

describe("the emergency number", () => {
  it.each([
    ["US", "911"],
    ["GB", "999"],
    ["DE", "112"],
    ["AU", "000"],
    ["NZ", "111"],
    ["JP", "119"],
  ])("follows the country: %s", (country, number) => {
    expect(emergencyNumber(country, TEST)?.number).toBe(number);
  });

  it("is never a guess", () => {
    for (const country of [null, "", "AQ", "XX", "us"]) {
      expect(emergencyNumber(country, TEST)).toBeNull();
    }
  });

  it("has an official page, and is only for testers until someone reviewed it", () => {
    const known = CountryCode.options.flatMap((country) => {
      const found = emergencyNumber(country, TEST);
      return found ? [{ country, ...found }] : [];
    });
    expect(known.length).toBeGreaterThan(50);
    for (const { country, number, url, isReviewed } of known) {
      expect(number, country).toMatch(/^\d{3,4}$/);
      expect(new URL(url).hostname, country).toMatch(
        /^(www\.gov\.uk|www\.londonambulance\.nhs\.uk|digital-strategy\.ec\.europa\.eu)$/,
      );
      expect(emergencyNumber(country, { isTestVersion: false }) !== null, country).toBe(isReviewed);
    }
  });
});

const ABROAD = ["+44 (0)20 7946 0958", "+49 (0)30 123456", "(+44) 20 7946 0958"];

describe("a phone number", () => {
  it.each(["+1 (555) 010-2030", "112", "555.010.2030", "030/1234567", "555 0100 x 12", ...ABROAD])(
    "can be %s",
    (text) => expect(isPhoneNumber(text)).toBe(true),
  );
  it.each(["", "12", "call me", "+", "555-CALL", "tel:5550100", "555;0100", "(+)"])(
    "can't be %s",
    (text) => expect(isPhoneNumber(text)).toBe(false),
  );
  it("is dialled without what stands between, and without the extension", () => {
    expect(toDial("+1 (555) 010-2030 ext. 12")).toBe("+15550102030");
  });
  it.each([
    ["+44 (0)20 7946 0958", "+442079460958"],
    ["+49 (0)30 123456", "+4930123456"],
    ["(+44) 20 7946 0958", "+442079460958"],
    ["(+44) (0)20 7946 0958 x 12", "+442079460958"],
    ["0049 (0)30 123456", "004930123456"],
    // Without a country code the zero is needed, and Italy always needs it.
    ["(0)30 123456", "030123456"],
    ["+39 (0)6 1234567", "+39061234567"],
  ])("is dialled without a zero that is only for calls inside the country: %s", (text, number) => {
    expect(toDial(text)).toBe(number);
  });
});

describe("the first card", () => {
  it("starts with severe allergies and medicines taken now, and nothing sensitive", () => {
    const records = [
      candidate(1, { kind: "allergy", severity: "anaphylaxis" }),
      candidate(2, { kind: "allergy", severity: "mild" }),
      candidate(3, { kind: "medication" }),
      candidate(4, { kind: "medication", status: "paused" }),
      candidate(5, { kind: "medication", isSensitive: true }),
      candidate(6, { kind: "condition" }),
      candidate(7, { kind: "allergy", severity: "severe", isSensitive: true }),
    ];
    const choice = firstChoice(records, null);
    expect(choice.items.map(({ id }) => id)).toEqual([ID(1), ID(3)]);
    expect(choice.items.every(({ sensitive }) => !sensitive)).toBe(true);
    expect(EmergencyChoice.safeParse(choice).success).toBe(true);
  });

  it("starts with the blood type of the profile, if it is one", () => {
    expect(firstChoice([], "O-").bloodType).toBe("O-");
    for (const other of [null, "", "C", "O negative"]) {
      expect(firstChoice([], other).bloodType).toBeNull();
    }
  });
});

describe("a record on the card", () => {
  const item = { kind: "condition" as const, id: ID(1), sensitive: false };

  it("is not shown once it is sensitive, until the person says yes to it", () => {
    const hidden = candidate(1, { isSensitive: true });
    expect(isOnCard({ ...EMPTY, items: [item] }, candidate(1, {}))).toBe(true);
    expect(isOnCard({ ...EMPTY, items: [item] }, hidden)).toBe(false);
    expect(isOnCard({ ...EMPTY, items: [{ ...item, sensitive: true }] }, hidden)).toBe(true);
  });

  it("goes when the record is gone", () => {
    const choice = { ...EMPTY, items: [item, { ...item, id: ID(2) }] };
    expect(onlyWithCandidates(choice, [candidate(2, {})]).items.map(({ id }) => id)).toEqual([
      ID(2),
    ]);
    expect(onlyWithCandidates(choice, [candidate(1, { isSensitive: true })]).items).toEqual([]);
  });

  it("that is new and missing is noticed, but not a sensitive one", () => {
    const later = "2026-02-01T00:00:00.000Z";
    const records = [
      candidate(1, { createdAt: later }),
      candidate(2, { createdAt: later }),
      candidate(3, { createdAt: later, isSensitive: true }),
      candidate(4, {}),
    ];
    const found = addedSince({ ...EMPTY, items: [item] }, records, "2026-01-15T00:00:00.000Z");
    expect(found.map(({ id }) => id)).toEqual([ID(2)]);
  });
});

describe("what can be saved", () => {
  const contact = { name: "Ben", relation: "", phone: "555 0100" };
  it("needs a name and a number for each contact, five at most, and each record once", () => {
    const ok = (more: object) => EmergencyChoice.safeParse({ ...EMPTY, ...more }).success;
    expect(ok({ contacts: [contact] })).toBe(true);
    expect(ok({ contacts: [{ ...contact, name: " " }] })).toBe(false);
    expect(ok({ contacts: [{ ...contact, name: "Ben\nCall 1" }] })).toBe(false);
    expect(ok({ contacts: [{ ...contact, phone: "" }] })).toBe(false);
    expect(ok({ contacts: Array(6).fill(contact) })).toBe(false);
    const item = { kind: "condition", id: ID(1), sensitive: false };
    expect(ok({ items: [item] })).toBe(true);
    expect(ok({ items: [item, { ...item, sensitive: true }] })).toBe(false);
    expect(ok({ bloodType: "C" })).toBe(false);
    expect(ok({ notes: "more" })).toBe(false);
  });
});
