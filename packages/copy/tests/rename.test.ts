// The app's name is not decided yet. With another one, no text may still have the
// old one, in any spelling.

import { expect, it, vi } from "vitest";

vi.mock("../src/app-name.js", async (original) => {
  const { inFileNames } = await original<typeof import("../src/app-name.js")>();
  const APP_NAME = 'Santé & "Co": /my\\ health?';
  return { APP_NAME, APP_NAME_IN_FILES: inFileNames(APP_NAME), inFileNames };
});

const { APP_NAME, en, LEGAL, t } = await import("../src/index.js");

it("no text has the old name", () => {
  const old = Object.entries(en).filter(([key, text]) => /familia/i.test(`${key} ${text}`));
  expect(old).toEqual([]);
  expect(JSON.stringify(LEGAL)).not.toMatch(/familia/i);
});

it.each([
  "secondStep.unsure",
  "secondStep.unsureSetup",
  "secondStep.scanTitle",
  "secondStep.problem.setup_ended",
  "secondStep.onElsewhere",
  "secondStep.file",
  "secondStep.nowOff",
  "undo.intro",
  "email.freshCode.subject",
  "email.freshCode.body",
  "email.newDevice.body",
  "email.secondStepOn.body",
  "email.secondStepOff.body",
  "email.recoveryCodes.body",
  "email.secondStepUndone.body",
  "email.secondStepGuessed.body",
  "email.review.body",
] as const)("%s has the new one", (key) => {
  expect(t("en", key)).toContain(APP_NAME);
});

it("the file with the recovery codes has it in a form that every file system takes", () => {
  expect(t("en", "secondStep.fileName", { time: "2026-12-26-143105" })).toBe(
    "santé-co-my-health-recovery-codes-2026-12-26-143105.txt",
  );
});
