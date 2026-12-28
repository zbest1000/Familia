import { describe, expect, it } from "vitest";

import { byCareTeamOrder, isSameName, phoneLink, webAddress } from "../src/care-team.js";

describe("phoneLink", () => {
  it.each([
    ["(555) 010-0199", "tel:5550100199"],
    [" +1 555.010.0199 ", "tel:+15550100199"],
    ["555\u2013010\u20130199", "tel:5550100199"],
    ["+44 (0)20 7946 0000", "tel:+442079460000"],
    ["030/1234567", "tel:0301234567"],
    ["112", "tel:112"],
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
