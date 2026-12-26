import { expect, it } from "vitest";

import { thrownAt } from "../src/errors";

it("says where an error was thrown, without any line of its message", () => {
  const lines = thrownAt(new Error("cannot read\n    at the clinic of Dr. Secret\n  at noon"));
  expect(lines?.[0]).toMatch(/^\s+at .*errors\.test\.ts/);
  expect(lines?.join()).not.toMatch(/Secret|noon/);
});

it("says nothing when the message was changed later", () => {
  const err = new Error("first\n    at the clinic");
  void err.stack; // made when it is first read
  err.message = "second";
  expect(thrownAt(err)).toBeUndefined();
  expect(thrownAt("text")).toBeUndefined();
});
