// People choose what to share on a page of its own (features/family-sharing.ts). Being connected
// shares nothing, and no text may say otherwise. See docs/superpowers/specs, "Family: requirements".

import { expect, it } from "vitest";

import { BLOCK_LIMITS, en, LEGAL, t } from "../src/index.js";

const all = Object.entries(en);

it("no text offers or describes access to someone's records", () => {
  const offers =
    /who sees what|(they|someone|others|\}) (can|will|will be able to) see your (?!name)|access to|what you share|care bundle|full record|revoke/i;
  // But the pages where they choose it, and the log about them.
  const others = all.filter(([key]) => !/^(sharing|shared|activity\.shar\w+)(\.|$)/.test(key));
  expect(others.filter(([, text]) => offers.test(text))).toEqual([]);
});

it("nothing about families, links or blocks says that people see each other's records", () => {
  const texts = [
    ...all.filter(([key]) => /^(family|join|block|blocked|home)\./.test(key)).map(([, one]) => one),
    ...LEGAL.family_name_age.body,
    ...BLOCK_LIMITS,
  ];
  expect(texts.length).toBeGreaterThan(100);
  const things = "(health|records?|conditions?|medications?|check-ins?|documents?)";
  const promises = new RegExp(
    `(see|sees|share|shares|show|shows) (each other's|their|your|the family's|its)( \\w+)? ${things}\\b`,
    "i",
  );
  expect("You see each other's health records").toMatch(promises);
  const sentences = texts.flatMap((text) => text.split(/(?<=[.?!]) /));
  const saysNo = /^nobody\b|\b(not|no|never)\b|n't\b/i;
  expect(sentences.filter((one) => promises.test(one) && !saysNo.test(one))).toEqual([]);
});

it("a block says both of its limits before someone confirms it, and in full below", () => {
  const first = t("en", "block.limit.others", { name: "Ben" });
  expect(first).toMatch(/may mention either of you/);
  expect(first).toMatch(/work out that someone is missing/);
  const full = BLOCK_LIMITS.join(" ");
  expect(full).toMatch(/Other members may still mention either of you/);
  expect(full).toMatch(/compares the number of people .* may notice that a person is missing/);
});

it("the places where people connect say that it shares no health records", () => {
  for (const key of ["family.intro", "join.whoSees", "family.proposed.intro"] as const) {
    expect(t("en", key)).toMatch(/shares no health records/);
  }
});

it("no text says that a relative is told at once, since nothing is sent to them", () => {
  const alerts = all.filter(([key]) => /^(alert|family|inbox)\./.test(key));
  expect(alerts.length).toBeGreaterThan(20);
  for (const [key, text] of alerts) {
    expect(text, key).not.toMatch(/immediately|right away|we've let them know|we'll let/i);
  }
  expect(t("en", "family.alert.howItArrives")).toMatch(/don't send notifications/);
});

it("no message to a relative refers to something that they don't get", () => {
  const used = all.filter(([key]) =>
    /^alert\.(spouse|caregiver|adult|general|emerg|hered)/.test(key),
  );
  expect(used.length).toBe(6);
  for (const [key, text] of used) expect(text, key).not.toMatch(/below|attached|read more/i);
});

it("no text says for someone else that a relative is not affected by a risk", () => {
  expect(
    all.filter(([, text]) => /not suggesting|not (be )?affected|not at risk/i.test(text)),
  ).toEqual([]);
});

it("the activity log's introduction says that family matters are in it", () => {
  // What someone does with a family is in their own log too.
  expect(t("en", "audit.byMeNoteFamily")).not.toMatch(/not here|their log/);
});

it("no text offers the invites that connected two people", () => {
  const offers = /make an invite|invite a relative|accept (an|the) invite|new invite/i;
  expect(all.filter(([, text]) => offers.test(text))).toEqual([]);
});

it("the page for choosing what to share says that it is nothing by default, and what can't be undone", () => {
  expect(t("en", "sharing.intro")).toMatch(/^Nobody .* until you choose it here/);
  expect(t("en", "sharing.takeBack")).toMatch(/can't take back what someone has already read/);
  expect(t("en", "sharing.never")).toMatch(/period calendar, a pregnancy, .* can't be shared/);
  // Whoever reads what was shared must not take it for everything.
  expect(t("en", "shared.from.about")).toMatch(/may not be everything/);
  expect(t("en", "shared.empty")).not.toMatch(/\b(no|none)\b/i);
});
