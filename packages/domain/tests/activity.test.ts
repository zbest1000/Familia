import { describe, expect, it } from "vitest";

import { activityOf, type ActivitySource } from "../src/activity.js";
import { AuditEventType } from "../src/audit.js";

const of = (entry: Partial<ActivitySource>, familyEnabled = false) =>
  activityOf(
    { eventType: "record.read", toState: null, metadata: {}, ...entry },
    { familyEnabled },
  );

const SHARING = AuditEventType.options.filter(
  (type) => /^(invite|consent|alert|comanager)\./.test(type) && type !== "consent.access_evaluated",
);

describe("activityOf", () => {
  it("knows every event type that there is", () => {
    for (const eventType of AuditEventType.options) {
      expect(of({ eventType }, true), eventType).not.toBe("other");
    }
  });

  it("has a general answer for any other", () => {
    for (const eventType of ["auth.something_new", "", "constructor", "__proto__"]) {
      expect(of({ eventType })).toBe("other");
    }
  });

  it.each(SHARING)("says only that a feature that is off was used, for %s", (eventType) => {
    expect(of({ eventType })).toBe("featureOff");
    expect(of({ eventType }, true)).not.toBe("featureOff");
  });

  it("says something different for each step of an alert", () => {
    const steps = ["created", "previewed", "approved", "queued", "sent", "delivered"];
    const said = steps.map((step) => of({ eventType: `alert.${step}` }, true));
    expect(new Set(said).size).toBe(steps.length);
  });

  it("says which records were viewed, and when a look was refused", () => {
    const look = (scope: string, toState: string) =>
      of({ eventType: "consent.access_evaluated", toState, metadata: { scope } });
    expect(look("medications", "allow")).toBe("medicationsViewed");
    expect(look("conditions", "allow")).toBe("conditionsViewed");
    expect(look("allergies", "allow")).toBe("recordsViewed");
    expect(look("medications", "deny")).toBe("viewRefused");
    expect(look("medications", "allow_emergency")).toBe("medicationsViewed");
  });

  it("falls back to a record of no particular kind", () => {
    for (const kind of [undefined, "blood_type", "constructor", 7]) {
      expect(of({ eventType: "record.read", metadata: { kind } })).toBe("recordsViewed");
      expect(of({ eventType: "record.created", metadata: { kind } })).toBe("recordAdded");
      expect(of({ eventType: "record.updated", metadata: { kind } })).toBe("recordChanged");
      expect(of({ eventType: "record.soft_deleted", metadata: { kind } })).toBe("recordEnded");
    }
  });
});
