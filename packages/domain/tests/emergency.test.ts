import { describe, expect, it } from "vitest";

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

describe("the emergency number", () => {
  it.each([
    ["US", "911"],
    ["GB", "999"],
    ["DE", "112"],
    ["AU", "000"],
    ["NZ", "111"],
    ["JP", "119"],
  ])("follows the country: %s", (country, number) => {
    expect(emergencyNumber(country)).toBe(number);
  });

  it("is never a guess", () => {
    for (const country of [null, "", "AQ", "XX", "us"]) expect(emergencyNumber(country)).toBeNull();
  });
});

describe("a phone number", () => {
  it.each(["+1 (555) 010-2030", "112", "555.010.2030", "030/1234567", "555 0100 x 12"])(
    "can be %s",
    (text) => expect(isPhoneNumber(text)).toBe(true),
  );
  it.each(["", "12", "call me", "+", "555-CALL", "tel:5550100", "555;0100"])(
    "can't be %s",
    (text) => expect(isPhoneNumber(text)).toBe(false),
  );
  it("is dialled without what stands between, and without the extension", () => {
    expect(toDial("+1 (555) 010-2030 ext. 12")).toBe("+15550102030");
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
    const choice = firstChoice(records);
    expect(choice.items.map(({ id }) => id)).toEqual([ID(1), ID(3)]);
    expect(choice.items.every(({ sensitive }) => !sensitive)).toBe(true);
    expect(EmergencyChoice.safeParse(choice).success).toBe(true);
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
