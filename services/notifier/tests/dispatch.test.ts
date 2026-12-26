import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { dispatch, type NotificationJob } from "../src/dispatch.js";

const job = (copyKey: string): NotificationJob => ({
  channel: "push",
  recipientUserId: "someone",
  copyKey,
});

const FAMILY = ["push.alertReceived", "push.twoKeyApproval", "push.consentExpiring"];

function run(copyKey: string, familyEnabled: boolean) {
  const send = vi.fn();
  return { result: dispatch(job(copyKey), { familyEnabled, send }), sent: send.mock.calls.length };
}

describe("dispatch", () => {
  // A job can wait in the queue from before the setting was turned off.
  it.each(FAMILY)("drops %s while family features are off", (copyKey) => {
    expect(run(copyKey, false)).toEqual({ result: "dropped", sent: 0 });
  });

  it.each(FAMILY)("sends %s while they are on", (copyKey) => {
    expect(run(copyKey, true)).toEqual({ result: "sent", sent: 1 });
  });

  it.each(["push.documentReady", "push.weeklySummary", "push.securityEvent"])(
    "sends %s either way",
    (copyKey) => {
      expect(run(copyKey, false)).toEqual({ result: "sent", sent: 1 });
      expect(run(copyKey, true)).toEqual({ result: "sent", sent: 1 });
    },
  );

  it("drops a kind that it doesn't know while family features are off", () => {
    for (const copyKey of ["push.addedLater", "", "constructor"]) {
      expect(run(copyKey, false)).toEqual({ result: "dropped", sent: 0 });
      expect(run(copyKey, true)).toEqual({ result: "sent", sent: 1 });
    }
  });

  it("the command for a test message uses a kind that is not about family", () => {
    const source = readFileSync(new URL("../src/enqueue.ts", import.meta.url), "utf8");
    const [, byDefault = ""] = /\?\? "(push\.\w+)"/.exec(source) ?? [];
    expect(run(byDefault, false).result).toBe("sent");
  });
});
