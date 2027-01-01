// Siri's shortcuts. Apple reads their titles and phrases from the code, so they stand in the Swift file
// and not in Words.generated.swift. What is asked and said comes from SiriWords.swift, which the tests
// in Swift look at.

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const { en, APP_NAME } = await import("@familia/copy");
const read = (name) => readFileSync(new URL(`../native/ios/${name}`, import.meta.url), "utf8");
/** Without the lines that are only for whoever reads the file. */
const code = (name) =>
  read(name)
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
const shortcuts = code("FamiliaShortcuts.swift");
const textsIn = (some) =>
  [...some.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(([, text]) =>
    text.replaceAll("\\(.applicationName)", APP_NAME),
  );
/** What stands between the start of a type and the next one. */
const typeIn = (name) => {
  const [, rest] = shortcuts.split(`struct ${name}: `);
  expect(rest, name).toBeDefined();
  return rest.split(/\n(?:struct|enum) /)[0];
};
const openings = ["StartCheckIn", "OpenCard", "OpenDoses", "OpenApp"];

describe("the shortcuts of Siri", () => {
  it("are three, each with all its phrases and its title from packages/copy", () => {
    const [, ...all] = typeIn("FamiliaShortcuts").split("AppShortcut(");
    const made = all.map((one) => {
      const [phrases, rest] = one.split("phrases: [")[1].split("]");
      expect(phrases.split("\\(.applicationName)")).toHaveLength(textsIn(phrases).length + 1);
      return {
        intent: /intent: (\w+)\(\)/.exec(one)[1],
        phrases: textsIn(phrases),
        title: /shortTitle: "([^"]+)"/.exec(rest)[1],
      };
    });
    const wanted = Object.entries({
      LogDose: "siri.dose",
      StartCheckIn: "siri.checkIn",
      OpenCard: "siri.card",
    }).map(([intent, key]) => ({
      intent,
      phrases: Object.keys(en)
        .filter((one) => one.startsWith(`${key}.phrase.`))
        .map((one) => en[one]),
      title: en[key],
    }));
    expect(made).toEqual(wanted);
  });

  it("have the titles of packages/copy, and no words of their own", () => {
    const titles = {
      LogDose: "siri.dose",
      StartCheckIn: "siri.checkIn",
      OpenCard: "siri.card",
      OpenDoses: "doses.home.open",
      OpenApp: "siri.dose.open",
    };
    for (const [name, key] of Object.entries(titles)) {
      const [, title] = /title: LocalizedStringResource = "([^"]+)"/.exec(typeIn(name));
      expect(title, name).toBe(en[key]);
    }
    const symbols = [...shortcuts.matchAll(/systemImageName: "([^"]+)"/g)].map(([, name]) => name);
    const files = ["whose", "doses"];
    const words = new Set([...Object.values(en), ...symbols, ...files]);
    expect(textsIn(shortcuts).filter((text) => !words.has(text))).toEqual([]);
    expect(textsIn(code("SiriCard.swift"))).toEqual([]);
    expect(textsIn(code("shared/SiriWords.swift")).sort()).toEqual(
      [
        " ",
        ", ",
        "\\(Words.siriDoseWhich) \\(Words.siriDoseWhichTimes(times: times, last: last))",
      ].sort(),
    );
  });

  it("log a dose only on an unlocked iPhone, and keep it only after a yes", () => {
    const log = typeIn("LogDose");
    // Without "local", an unlocked watch would be enough for a locked iPhone.
    expect(log).toContain("IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication");
    expect(log).toContain("openAppWhenRun = false");
    expect(log.split("await log(choice")).toHaveLength(2);
    expect(log).toContain("return said == .yes ? await log(choice, for: owner) : .no");
    // What someone may have put into their own shortcut is never an answer.
    expect(log).not.toMatch(/(?:\bself\.| )answer == /);
    expect(shortcuts.split("GlanceStore.take(")).toHaveLength(2);
  });

  it("open the app for the rest, at the addresses that it knows", () => {
    for (const name of openings) expect(typeIn(name)).toContain("openAppWhenRun = true");
    for (const [name, address] of [
      ["StartCheckIn", "checkIn"],
      ["OpenCard", "card"],
      ["OpenDoses", "doses"],
    ]) {
      expect(typeIn(name)).toContain(`GlanceStore.open(Address.${address})`);
    }
    // Only for the button of the card.
    for (const name of ["OpenDoses", "OpenApp"]) {
      expect(typeIn(name)).toContain("isDiscoverable = false");
    }
  });
});
