// Until people can choose what to share, connecting two people shares nothing, and
// no text may say otherwise. See docs/superpowers/specs, "Family: requirements".

import { expect, it } from "vitest";

import { en, t } from "../src/index.js";

const all = Object.entries(en);

it("no text offers or describes access to someone's records", () => {
  const offers =
    /who sees what|(they|someone|others|\}) (can|will|will be able to) see your (?!name)|access to|what you share|care bundle|full record|revoke/i;
  expect(all.filter(([, text]) => offers.test(text))).toEqual([]);
});

it("the places where people connect say that it shares no health records", () => {
  for (const key of ["family.connecting", "family.proposed.intro"] as const) {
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
