import { describe, expect, it } from "vitest";

import {
  byCareTeamOrder,
  isSameName,
  phoneLink,
  recordsNaming,
  webAddress,
  withCareTeamMember,
} from "../src/care-team.js";

describe("phoneLink", () => {
  it.each([
    ["(555) 010-0199", "tel:5550100199"],
    [" +1 555.010.0199 ", "tel:+15550100199"],
    ["555\u2013010\u20130199", "tel:5550100199"],
    ["+44 (0)20 7946 0000", "tel:+442079460000"],
    ["030/1234567", "tel:0301234567"],
    ["112", "tel:112"],
    ["(+1) 555 010 0199", "tel:+15550100199"],
    ["(+44) (0)20 7946 0000", "tel:+442079460000"],
    ["0044 (0)20 7946 0000", "tel:00442079460000"],
    ["001 555 010 0199", "tel:0015550100199"],
    ["+39 06 1234567", "tel:+39061234567"],
    ["1-555-010-0199", "tel:15550100199"],
    ["01 23 45 67 89", "tel:0123456789"],
    ["030 12345-0", "tel:030123450"],
    ["0176 12345678", "tel:017612345678"],
    ["555-010-0199 ext. 12", "tel:5550100199"],
    ["555-010-0199 x12", "tel:5550100199"],
    ["555-010-0199, extension 12", "tel:5550100199"],
  ])("%s can be tapped", (typed, link) => expect(phoneLink(typed)).toBe(link));

  it.each([
    "",
    "12",
    "ask Mia",
    "555-0100 or 555-0101",
    "555-0100/555-0101",
    "555-0100, 555-0101",
    "1-800-DENTIST",
    "*21*5550100#",
    "+1 555 +1 556",
    "555-0100 555-0101",
    "555-0100 - 555-0101",
    "555-010-0199 12",
    "555-0199 12",
    "+1 555-010-0199 123",
    "0301234567 12",
    "+39 (0)6 1234567",
    "0039 (0)6 1234567",
    "1234567890123456",
    "javascript:alert(1)",
  ])("%j is only shown", (typed) => expect(phoneLink(typed)).toBeNull());
});

describe("webAddress", () => {
  it.each([
    ["portal.example.org", "https://portal.example.org/"],
    [" https://portal.example.org/a?b=1 ", "https://portal.example.org/a?b=1"],
    ["HTTP://Example.org", "http://example.org/"],
    ["example.org:8443/x", "https://example.org:8443/x"],
  ])("%j is a website", (typed, address) => {
    expect(webAddress(typed)).toBe(address);
    expect(webAddress(address)).toBe(address);
  });

  it.each([
    "",
    "my clinic",
    "portal",
    "javascript:alert(1)",
    "javascript://example.org/%0aalert(1)",
    "data:text/html,x",
    "mailto:a@example.org",
    "https://bank.example@evil.example/",
    "ftp://example.org",
  ])("%j is not", (typed) => expect(webAddress(typed)).toBeNull());
});

it("two names are the same only if they say the same", () => {
  expect(isSameName(" Dr.  Mia CHEN", "dr. mia chen")).toBe(true);
  expect(isSameName("Dr. Mia Chen", "Mia Chen")).toBe(false);
  expect(isSameName("", " ")).toBe(false);
});

it("whom they go to first is first, and the others go by name", () => {
  const all = ["Zed", "Ömer", "Ana"].map((name) => ({ name, isPrimary: name === "Zed" }));
  expect(all.sort(byCareTeamOrder).map(({ name }) => name)).toEqual(["Zed", "Ana", "Ömer"]);
});

describe("the records that say a name", () => {
  const chen = { name: "Dr. Mia Chen" };
  const standard = { sensitivity: "standard" };

  it("are those with exactly this name, in a field for names", () => {
    const visits = [
      { ...standard, providerName: "dr. mia  chen" },
      { ...standard, facilityName: "Dr. Mia Chen" },
      { ...standard, providerName: "Mia Chen" },
      { ...standard, notes: "Dr. Mia Chen" },
    ];
    expect(recordsNaming("visits", visits, chen)).toEqual(visits.slice(0, 2));
    expect(recordsNaming("allergies", visits, chen)).toEqual([]);
  });

  it("are never sensitive", () => {
    const mine = { ...standard, prescriber: "Dr. Mia Chen" };
    const hidden = { ...mine, sensitivity: "sensitive" };
    expect(recordsNaming("medications", [hidden, mine], chen)).toEqual([mine]);
    const visit = { sensitivity: "sensitive", facilityName: "Dr. Mia Chen" };
    expect(recordsNaming("visits", [visit], chen)).toEqual([]);
  });
});

describe("picking someone for a visit", () => {
  const a = { name: "Dr. A", practice: "A Clinic", address: "1 A Street" };
  const b = { name: "Dr. B", practice: "B Clinic", address: "2 B Street" };
  const bare = { name: "Dr. C", practice: null, address: null };
  const known = [a, b, bare];
  const visit = (providerName: string, facilityName: string, location: string) => ({
    ...{ providerName, facilityName, location },
    notes: "mine",
  });
  const pick = (
    texts: Record<string, string>,
    member: typeof a | typeof bare,
    last?: typeof a | typeof bare,
  ) => withCareTeamMember(texts, "providerName", member, { known, last });
  const withA = visit("Dr. A", "A Clinic", "1 A Street");
  const withB = visit("Dr. B", "B Clinic", "2 B Street");

  it("fills in the clinic and the address if both are empty", () => {
    expect(pick(visit("", "", " "), a)).toEqual(withA);
  });

  it("then another one: nothing of the first is left", () => {
    expect(pick(withA, b, a)).toEqual(withB);
    expect(pick(withA, bare, a)).toEqual(visit("Dr. C", "", ""));
    expect(pick(pick(withA, bare, a), b, bare)).toEqual(withB);
  });

  it("also in a saved visit, or if the name was changed by hand", () => {
    expect(pick(withA, b)).toEqual(withB);
    expect(pick({ ...withA, providerName: "Dr. Q" }, b, a)).toEqual(withB);
  });

  it("leaves what they wrote themselves, and puts no address beside another clinic", () => {
    const hospital = visit("", "City Hospital", "");
    expect(pick(hospital, b)).toEqual({ ...hospital, providerName: "Dr. B" });
    const moved = visit("Dr. A", "A Clinic", "9 New Street");
    expect(pick(moved, b, a)).toEqual({ ...moved, providerName: "Dr. B" });
    const written = visit("", "B Clinic", "Room 5");
    expect(pick(written, b)).toEqual({ ...written, providerName: "Dr. B" });
  });

  it("adds the address if they wrote the same clinic", () => {
    expect(pick(visit("", "b clinic", ""), b)).toEqual(visit("Dr. B", "b clinic", "2 B Street"));
  });

  it("only fills in the name in another field", () => {
    const texts = { prescriber: "", pharmacy: "" };
    expect(withCareTeamMember(texts, "prescriber", a)).toEqual({ ...texts, prescriber: "Dr. A" });
  });
});
