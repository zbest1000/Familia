// The PDF for a doctor: what the page says is left out is exactly what is sent, and where the file goes.

import { t } from "@familia/copy";
import { PacketSection, type PacketChoices } from "@familia/domain";
import { Linking } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { onErrand } from "../src/lib/lock/away";
import { keepSummary } from "../src/lib/summary";
import { keepNoCopies } from "../src/records/picked";
import { PacketScreen } from "../src/screens/doctor/PacketScreen";

import { folders, onPhone } from "./files";
import {
  button,
  close,
  comeBack,
  field,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  type,
  words,
} from "./helpers";
import { alone } from "./navigation";
import { answers, forgetAll, sentTo } from "./server";
import { sheet } from "./sharing";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
const hearing = vi.hoisted(() => new Set<(token: string | null) => void>());
vi.mock("../src/lib/api", async () => ({
  api: (await import("./server")).api,
  signOut: vi.fn(),
  onAuthChange: (heard: (token: string | null) => void) => {
    hearing.add(heard);
    return () => hearing.delete(heard);
  },
  getUserId: () => "ada",
}));

const say = (key: Parameters<typeof t>[1], vars = {}) => t("en", key, vars);
const CHOICES = "GET exports/doctor-packet/sensitive";
const PDF = "POST exports/doctor-packet";
const MAKE = say("packet.make");
const SHARE = say("phone.packet.share");
const SENSITIVE = say("packet.sensitive");
const part = (section: PacketSection) =>
  `${say("packet.sections")}: ${say(`packet.section.${section}`)}`;

const CONDITION = {
  ...{ kind: "condition", id: "c1", section: "conditions", name: "Depression" },
  ...{ details: ["Since 2021"], notes: "Since the move" },
} as const;
const ALLERGY = {
  ...{ kind: "allergy", id: "a1", section: "allergies", name: "Latex", details: [], notes: "" },
} as const;
const ANSWER = {
  ...{ kind: "answer", id: "alcohol", section: null, name: "Alcohol", details: [], notes: "" },
} as const;
const choices = (some: Partial<Record<keyof PacketChoices, unknown>> = {}) => ({
  ...{ items: [CONDITION, ALLERGY, ANSWER], unchecked: [], nameByHand: false },
  ...some,
});
const ref = ({ kind, id }: { kind: string; id: string }) => ({ kind, id });
const went: [string, unknown][] = [];

beforeEach(() => {
  forgetAll();
  onPhone.clear();
  folders.clear();
  hearing.clear();
  went.length = 0;
  Object.assign(sheet, { isThere: true, fails: false, given: [], meanwhile: null });
  answers(CHOICES, [200, choices()]);
  answers(PDF, [200, { a: "made-up PDF" }]);
  alone.navigate = (name, params) => void went.push([name, params]);
});
afterEach(close);

const isThere = (label: string) => {
  try {
    return Boolean(button(label));
  } catch {
    return false;
  }
};
const open = () => show(<PacketScreen />);
const sentLast = () => sentTo(PDF).at(-1);

describe("what goes in", () => {
  it("is every part at first, and nothing sensitive, whose names are not in sight", async () => {
    await open();
    for (const section of PacketSection.options) {
      expect(button(part(section)).props.accessibilityState.checked).toBe(true);
    }
    expect(words()).not.toMatch(/Depression|Latex|Since the move/);
    expect(words()).toContain("3 sensitive items are left out.");
    expect(words()).toContain(say("packet.sensitive.allergyLeftOut"));
    await press(MAKE);
    expect(sentTo(PDF)).toEqual([
      {
        sections: [...PacketSection.options],
        includeSensitive: [],
        leftOut: [CONDITION, ALLERGY, ANSWER].map(ref),
        nameByHand: false,
      },
    ]);
  });

  it.each(PacketSection.options)("is exactly what the page shows without %s", async (section) => {
    await open();
    await press(SENSITIVE);
    await press("Condition: Depression, Since 2021\nNotes: Since the move");
    await press(part(section));
    await press(MAKE);
    const { sections, includeSensitive, leftOut } = sentLast() ?? {};
    expect(sections).toEqual(PacketSection.options.filter((one) => one !== section));
    expect(includeSensitive).toEqual(section === "conditions" ? [] : [ref(CONDITION)]);
    expect(leftOut).toEqual((section === "allergies" ? [ANSWER] : [ALLERGY, ANSWER]).map(ref));
  });

  it("says what it means to leave out the allergies, and that a part is off", async () => {
    await open();
    await press(SENSITIVE);
    await press(part("allergies"));
    expect(words()).toContain(say("packet.noAllergies"));
    expect(words()).not.toContain(say("packet.sensitive.allergyLeftOut"));
    const latex = button(`Allergy: Latex, ${say("packet.sensitive.sectionOff")}`);
    expect(latex.props.disabled).toBe(true);
    // Without their notes, the notes on a sensitive one are not shown either.
    await press(part("notes"));
    expect(words()).not.toContain("Since the move");
  });

  it("has the reason, the unchecked ones and whether the name is written by hand", async () => {
    const unchecked = [{ kind: "medication", id: "m1" }];
    answers(CHOICES, [200, choices({ items: [], unchecked, nameByHand: true })]);
    await open();
    expect(words()).toContain(say("packet.sensitive.none"));
    expect(words()).toContain(say("packet.unchecked"));
    expect(words()).toContain(say("packet.nameByHand"));
    await type(say("packet.reason"), " heart check ");
    await press(MAKE);
    expect(sentLast()).toMatchObject({
      reason: "heart check",
      leftOut: unchecked,
      nameByHand: true,
    });
    expect(words()).toContain(say("phone.packet.madeIncomplete"));
  });

  it("closes the sensitive ones when the page is not in front, and keeps what was chosen", async () => {
    await open();
    await press(SENSITIVE);
    await press("Allergy: Latex");
    expect(words()).toContain("Latex");
    await comeBack();
    expect(words()).not.toContain("Latex");
    expect(words()).toContain("2 sensitive items are left out.");
  });
});

describe("the file", () => {
  const made = async () => {
    await open();
    await press(MAKE);
  };

  it("is given to the sheet of the phone, with a name that says nothing about them", async () => {
    sheet.meanwhile = () => expect(onErrand()).toBe(true);
    answers(CHOICES, [200, choices({ items: [] })]);
    await made();
    const [given] = sheet.given;
    expect(given?.options).toMatchObject({ mimeType: "application/pdf" });
    expect(given?.uri).toMatch(/health-summary-\d{4}-\d\d-\d\d\.pdf$/);
    expect(given?.uri).not.toMatch(/ada/i);
    expect(given?.uri).toContain("Summary");
    expect(folders.size).toBe(1);
    // The answer itself, and it stays when the sheet has closed: another app may still read it.
    expect(new TextDecoder().decode([...onPhone.values()][0])).toBe('{"a":"made-up PDF"}');
    expect(words()).toContain(say("phone.packet.made"));
    expect(words()).toContain(say("phone.packet.about"));
    expect(onErrand()).toBe(false);
    await press(SHARE);
    expect(sheet.given).toHaveLength(2);
    expect(sentTo(PDF)).toHaveLength(1);
  });

  it("stays while they are in the other app, and is gone when they leave the page", async () => {
    await made();
    await comeBack();
    expect(onPhone.size).toBe(1);
    await close();
    expect(onPhone.size).toBe(0);
  });

  it("is gone before there is a new one, also if that fails", async () => {
    await made();
    expect(onPhone.size).toBe(1);
    answers(PDF, () => {
      expect(onPhone.size).toBe(0);
      return [500, {}];
    });
    await press(MAKE);
    expect(onPhone.size).toBe(0);
    expect(isThere(SHARE)).toBe(false);
    expect(words()).toContain(say("packet.failed"));
  });

  it("is gone at the start of the app, and when they sign out", async () => {
    onPhone.set("file:///cache/Summary/old.pdf", new Uint8Array([1]));
    keepNoCopies();
    expect(onPhone.size).toBe(0);
    await made();
    expect(onPhone.size).toBe(1);
    for (const heard of hearing) heard(null);
    expect(onPhone.size).toBe(0);
  });

  it("is never there if they left or signed out before the answer came", async () => {
    let give: (pdf: Blob) => void = () => {};
    keepNoCopies();
    const kept = keepSummary("a.pdf", () => new Promise<Blob>((resolve) => (give = resolve)));
    for (const heard of hearing) heard(null);
    give(new Blob(["late"]));
    expect(await kept).toBeNull();
    expect(onPhone.size).toBe(0);
  });

  it("can be read from a blob of React Native, which has no bytes of its own", async () => {
    vi.stubGlobal(
      "FileReader",
      class {
        result: ArrayBuffer | null = null;
        onload = () => {};
        readAsArrayBuffer() {
          this.result = new Uint8Array([7, 8]).buffer;
          setTimeout(() => this.onload());
        }
      },
    );
    await keepSummary("a.pdf", async () => ({ size: 2 }) as Blob);
    vi.unstubAllGlobals();
    expect([...onPhone.values()]).toEqual([new Uint8Array([7, 8])]);
  });

  it("can be shared again if the sheet didn't open", async () => {
    sheet.fails = true;
    await made();
    expect(words()).toContain(say("phone.packet.madeIncomplete"));
    expect(words()).toContain(say("phone.card.shareFailed"));
    sheet.fails = false;
    await press(SHARE);
    expect(words()).not.toContain(say("phone.card.shareFailed"));
  });

  it("is not offered any more once they change what goes in", async () => {
    await made();
    await press(part("visits"));
    expect(isThere(SHARE)).toBe(false);
    expect(words()).not.toContain(say("phone.packet.madeIncomplete"));
  });

  it("can't be made on a phone that can't share files: then the website does it", async () => {
    sheet.isThere = false;
    const opened = vi.spyOn(Linking, "openURL").mockResolvedValue(true);
    await open();
    expect(isThere(MAKE)).toBe(false);
    expect(words()).toContain(say("phone.packet.cantShare"));
    await press(say("phone.openWebsite"));
    expect(opened).toHaveBeenCalledExactlyOnceWith("http://localhost:3001/packet");
    opened.mockRestore();
  });
});

describe("no PDF", () => {
  const refuse = async (status: number, body: object) => {
    answers(PDF, [status, body]);
    await open();
    await press(MAKE);
    expect(onPhone.size).toBe(0);
    expect(sheet.given).toHaveLength(0);
  };

  it("says that the page failed, never that there is nothing sensitive, and tries again", async () => {
    answers(CHOICES, [400, {}]);
    await open();
    expect(words()).toContain(say("packet.loadFailed"));
    expect(words()).not.toContain(say("packet.sensitive.none"));
    expect(isThere(MAKE)).toBe(false);
    answers(CHOICES, [200, choices()]);
    await press(say("page.tryAgain"));
    expect(isThere(MAKE)).toBe(true);
  });

  it("asks who they are, and then makes the same one. Cancelling makes none", async () => {
    let isFresh = false;
    answers("POST auth/fresh", () => {
      isFresh = true;
      return [200, { ok: true }];
    });
    answers(PDF, () => {
      if (isFresh) return [200, {}];
      return [403, { error: "fresh_auth_required", methods: ["totp"] }];
    });
    await open();
    await press(part("visits"));
    await press(MAKE);
    expect(words()).toContain(say("fresh.title"));
    await press(say("action.cancel"));
    expect(words()).not.toContain(say("fresh.title"));
    expect(onPhone.size).toBe(0);
    // What they chose is still there.
    expect(button(part("visits")).props.accessibilityState.checked).toBe(false);
    await press(MAKE);
    await type(say("auth.secondStep.label"), "123456");
    await press(say("action.confirm"));
    expect(sheet.given).toHaveLength(1);
    expect(sentLast()?.sections).not.toContain("visits");
  });

  it("loads the choices again if something changed, and keeps what is still there", async () => {
    await open();
    await press(SENSITIVE);
    await press("Allergy: Latex");
    await press("Condition: Depression, Since 2021\nNotes: Since the move");
    answers(PDF, [409, { error: "packet_choice_changed" }]);
    answers(CHOICES, [200, choices({ items: [ALLERGY, ANSWER] })]);
    await press(MAKE);
    expect(words()).toContain(say("packet.choiceChanged"));
    expect(words()).not.toContain("Depression");
    answers(PDF, [200, {}]);
    await press(MAKE);
    expect(sentLast()).toMatchObject({
      includeSensitive: [ref(ALLERGY)],
      leftOut: [ref(ANSWER)],
    });
  });

  it("names the records with letters that it can't show, and leads to them", async () => {
    await refuse(422, {
      error: "packet_unprintable_text",
      places: [
        { kind: "medication", id: "m1", sensitive: false, field: "name" },
        { kind: "condition", id: "c1", sensitive: true, field: "notes" },
        { kind: "answer", id: null, sensitive: false, field: "note" },
        { kind: "reason", id: null, sensitive: false, field: "reason" },
      ],
    });
    expect(words()).toContain(say("packet.unprintable"));
    expect(words()).toContain(say("packet.unprintable.sensitive"));
    expect(words()).not.toContain("Depression");
    expect(words()).toContain(say("packet.unprintable.reason"));
    await press(say("packet.unprintable.answer"));
    await press("Medication: Name");
    expect(went).toEqual([
      ["Health", undefined],
      ["Medication", { kind: "medications", id: "m1" }],
    ]);
  });

  it.each([
    [413, {}, say("packet.tooLarge")],
    [429, { error: "too_many_packets" }, say("packet.oneAtATime")],
    [400, {}, say("packet.failed")],
  ])("says why after %i", async (status, body, why) => {
    await refuse(status, body);
    expect(words()).toContain(why);
    expect(words()).not.toContain("downloads");
  });

  it("is asked for only with a reason that fits", async () => {
    await open();
    await type(say("packet.reason"), "x".repeat(201));
    await press(MAKE);
    expect(sentTo(PDF)).toHaveLength(0);
    expect(words()).toContain("201");
    expect(field(say("packet.reason"))).toBeTruthy();
  });
});

it("has room and a name for all that can be pressed, also with large text", async () => {
  await open();
  await setPhone({ width: 360, height: 640, fontScale: 2 });
  await press(SENSITIVE);
  await press(MAKE);
  expect(pressablesWithoutNameOrRoom()).toEqual([]);
  expect(root()).toBeTruthy();
});
