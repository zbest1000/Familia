import { describe, expect, it } from "vitest";

import { activityOf, type ActivitySource, oneForEach } from "../src/activity.js";
import { AuditEventType } from "../src/audit.js";
import { SHARED_KINDS } from "../src/sharing.js";

const of = (entry: Partial<ActivitySource>, familyEnabled = false) =>
  activityOf(
    { eventType: "record.read", toState: null, metadata: {}, ...entry },
    { familyEnabled },
  );

const SHARING = AuditEventType.options.filter(
  (type) =>
    /^(invite|consent|family|alert|comanager|sharing)\./.test(type) &&
    !["consent.access_evaluated", "consent.accepted", "consent.withdrawn"].includes(type),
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

  it("says what happened to the account and the agreements, with family features off too", () => {
    expect(of({ eventType: "account.details_changed" })).toBe("profileChanged");
    expect(of({ eventType: "account.restricted" })).toBe("accountRestricted");
    expect(of({ eventType: "consent.accepted" })).toBe("textAgreed");
    expect(of({ eventType: "consent.withdrawn" })).toBe("agreementWithdrawn");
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

  it("says which kind a family member looked at, and nothing of it with family features off", () => {
    const said = SHARED_KINDS.map((kind) =>
      of({ eventType: "sharing.viewed", metadata: { kind } }, true),
    );
    expect(new Set([...said, "sharedViewed"]).size).toBe(SHARED_KINDS.length + 1);
    for (const kind of ["sharing_choices", "sharing_preview"]) {
      expect(of({ metadata: { kind } }, true)).toMatch(/^sharing/);
      expect(of({ metadata: { kind } })).toBe("featureOff");
    }
  });

  it("says what happened to the second sign-in step", () => {
    const changed = (toState: string, metadata = {}) =>
      of({ eventType: "security.mfa_changed", toState, metadata });
    expect(changed("on", { sessionsEnded: 1 })).toBe("secondStepOn");
    expect(changed("off")).toBe("secondStepOff");
    expect(changed("off", { via: "undo_link", sessionsEnded: 1 })).toBe("secondStepUndone");
    expect(changed("something new")).toBe("signInChanged");
    const others = ["recovery_code_used", "recovery_codes_replaced", "second_step_guessed"];
    const said = others.map((name) => of({ eventType: `security.${name}`, metadata: { left: 9 } }));
    said.push(of({ eventType: "auth.identity_confirmed", metadata: { method: "email" } }));
    expect(new Set(said).size).toBe(4);
    expect(said).not.toContain("signInChanged");
  });

  it("falls back to a record of no particular kind", () => {
    for (const kind of [undefined, "blood_type", "constructor", 7]) {
      expect(of({ eventType: "record.read", metadata: { kind } })).toBe("recordsViewed");
      expect(of({ eventType: "record.created", metadata: { kind } })).toBe("recordAdded");
      expect(of({ eventType: "record.updated", metadata: { kind } })).toBe("recordChanged");
      expect(of({ eventType: "record.soft_deleted", metadata: { kind } })).toBe("recordEnded");
    }
  });

  it("never says what kind of record was deleted", () => {
    for (const kind of [undefined, "condition", "medication", "allergy"]) {
      expect(of({ eventType: "record.deleted", metadata: { kind } })).toBe("recordDeleted");
    }
  });
});

describe("oneForEach", () => {
  const entry = (eventType: string, subjectId = "a") => ({ eventType, subjectId });

  it("keeps one entry for an alert or an invite that took several steps", () => {
    // Written in one moment, so they can come in any order.
    const steps = ["alert.approved", "alert.sent", "alert.created", "alert.previewed"];
    expect(oneForEach(steps.map((type) => entry(type)))).toEqual([entry("alert.sent")]);
    expect(oneForEach(["invite.sent", "invite.created"].map((type) => entry(type)))).toEqual([
      entry("invite.created"),
    ]);
  });

  it("keeps the last step of an alert that was not sent", () => {
    const steps = [entry("alert.previewed"), entry("alert.created")];
    expect(oneForEach(steps)).toEqual([entry("alert.previewed")]);
  });

  it("keeps everything else, in the same order", () => {
    const others = [
      entry("alert.acknowledged"),
      entry("alert.delivered"),
      entry("alert.sent", "b"),
      entry("invite.accepted", "c"),
      entry("invite.created", "c"),
      entry("invite.created", "d"),
      entry("record.read"),
      entry("record.read"),
    ];
    expect(oneForEach(others)).toEqual(others);
  });
});
