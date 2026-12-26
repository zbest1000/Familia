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

  it("sends everything else either way", () => {
    expect(run("push.documentReady", false)).toEqual({ result: "sent", sent: 1 });
    expect(run("push.documentReady", true)).toEqual({ result: "sent", sent: 1 });
  });
});
