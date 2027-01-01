// The check-in, the list of past ones with its summary, and one of them: read, corrected, deleted.

import { daysBefore, todayHere } from "@familia/domain";
import { FamiliaClient } from "@familia/sdk";
import { useState } from "react";
import { BackHandler, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notice } from "../src/lib/notice";
import { takeNext } from "../src/lib/say-next";
import { CheckInScreen } from "../src/screens/check-ins/CheckInScreen";
import { CorrectCheckInScreen } from "../src/screens/check-ins/CorrectCheckInScreen";
import { loadPeriod } from "../src/screens/check-ins/load";
import { OneCheckInScreen } from "../src/screens/check-ins/OneCheckInScreen";
import { PastCheckInsScreen } from "../src/screens/check-ins/PastCheckInsScreen";
import { colors } from "../src/ui";

import {
  button,
  close,
  comeBack,
  field,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  type,
  words,
} from "./helpers";
import { alone } from "./navigation";

import type { CheckIn as SavedCheckIn } from "@familia/domain";

const { api } = vi.hoisted(() => ({
  api: {
    submitCheckIn: vi.fn(),
    updateCheckIn: vi.fn(),
    listCheckIns: vi.fn(),
    getCheckIn: vi.fn(),
    deleteCheckIn: vi.fn(),
  },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));

const CheckIn = ({ fromList }: { fromList?: boolean }) => (
  <CheckInScreen route={{ params: fromList ? { fromList } : {} }} />
);
let openAnother = () => {};
/** The check-in, which can be left and opened once more, with everything that the app remembers. */
function Again() {
  const [at, setAt] = useState(0);
  openAnother = () => setAt(at + 1);
  return <CheckIn key={at} />;
}
const startAnother = () => act(async () => openAnother());
const one = { route: { params: { id: "one" } } };
const saved = (some: Partial<SavedCheckIn> = {}) =>
  ({
    ...{ id: "one", scoredAt: "2026-05-14T12:00:00.000Z", updatedAt: "2026-05-14T12:00:00.000Z" },
    ...{ physical: null, mental: null, energy: null, pain: 0, symptoms: [], freeText: null },
    ...some,
  }) as SavedCheckIn;
/** The error of a real client, for an API that answers with this. */
const refusal = (status: number, body: object) =>
  new FamiliaClient({
    baseUrl: "http://api.example.com",
    retry: 0,
    fetch: async () => Response.json(body, { status }),
  })
    .getCheckIn("one")
    .catch((err: unknown) => err);
/** The color of the text that begins like this. */
const colorOf = (begins: RegExp): unknown => {
  const [text] = root().findAll(
    ({ type, props }) => String(type) === "Text" && begins.test(String(props.children)),
  );
  return StyleSheet.flatten(text?.props.style).color;
};
const goTo = vi.spyOn(alone, "navigate");
const goBack = vi.spyOn(alone, "goBack");

beforeEach(() => {
  api.submitCheckIn.mockResolvedValue(saved());
  api.updateCheckIn.mockResolvedValue(saved());
  api.deleteCheckIn.mockResolvedValue(undefined);
  api.listCheckIns.mockResolvedValue([]);
  api.getCheckIn.mockResolvedValue(saved());
});
afterEach(async () => {
  await close();
  // Not all mocks: the one of helpers.tsx for coming back to the app has to stay.
  Object.values(api).forEach((mock) => mock.mockReset());
  vi.clearAllMocks();
});

describe("the check-in", () => {
  /** All that is chosen now. */
  const chosen = () =>
    root()
      .findAll(
        ({ type, props }) => String(type) === "Pressable" && props.accessibilityState?.checked,
      )
      .map(({ props }) => props.accessibilityLabel as string);
  /** Without what tells the API that a repeat is one. */
  const answers = () => {
    const { draftId: _id, draftTry: _try, ...said } = api.submitCheckIn.mock.calls[0]?.[0] ?? {};
    return said;
  };

  it("saves no answer that the person did not give", async () => {
    await show(<Again />);
    expect(chosen()).toEqual([]);
    expect(words()).not.toContain(" of 10");
    // With none at all there is nothing to save.
    await press("Save check-in");
    expect(api.submitCheckIn).not.toHaveBeenCalled();
    expect(words()).toContain("Answer at least one question, or write a note.");
    await act(async () =>
      root()
        .findByType("TextInput" as never)
        .props.onChangeText("Slept well"),
    );
    expect(words()).not.toContain("Answer at least one question");
    await press("Save check-in");
    expect(answers()).toEqual({ symptoms: [], freeText: "Slept well" });
    // And the next one starts without them.
    await startAnother();
    expect(root().findByType("TextInput" as never).props.value).toBe("");
  });

  describe("that a widget asks for", () => {
    let askAnew = () => {};
    function Asked() {
      const [asked, setAsked] = useState<number>();
      askAnew = () => setAsked((asked ?? 0) + 1);
      return <CheckInScreen route={{ params: asked === undefined ? {} : { asked } }} />;
    }
    const pressWidget = () => act(async () => askAnew());

    it("while one is being saved still says that it was saved, and only then begins anew", async () => {
      let answer = (_: SavedCheckIn) => {};
      api.submitCheckIn.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      await show(<Asked />);
      await press("Pain: 3");
      await press("Save check-in");
      await pressWidget();
      expect(chosen()).toEqual(["Pain: 3"]);
      await act(async () => answer(saved({ pain: 3 })));
      expect(() => button("Save check-in")).toThrow();

      await pressWidget();
      expect(button("Save check-in")).toBeTruthy();
      expect(chosen()).toEqual([]);
    });

    it("keeps what they have entered and not saved", async () => {
      await show(<Asked />);
      await press("Pain: 3");
      await pressWidget();
      expect(chosen()).toEqual(["Pain: 3"]);
    });
  });

  it("has a pain scale from 0 to 10, where 0 is an answer", async () => {
    await show(<CheckIn />);
    const labels = root()
      .findAll((node) => String(node.type) === "Pressable")
      .map((node) => node.props.accessibilityLabel as string | undefined);
    expect(labels.filter((label) => label?.startsWith("Pain: "))).toEqual([
      "Pain: 0 No pain",
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Pain: ${n}`),
      "Pain: 10 Worst pain imaginable",
    ]);
    expect(labels.filter((label) => label?.startsWith("Energy: "))).toHaveLength(10);
    // Both ends are explained before anything is chosen.
    expect(words()).toContain("10\nNo pain\nWorst pain imaginable");
    const zero = () => root().findByProps({ accessibilityLabel: "Pain: 0 No pain" });
    expect(zero().props.accessibilityState.checked).toBe(false);
    await act(async () => zero().props.onPress());
    expect(zero().props.accessibilityState.checked).toBe(true);
    expect(words()).toContain("Pain\n0 of 10\nClear");
    await press("Save check-in");
    expect(answers()).toEqual({ pain: 0, symptoms: [] });
  });

  const styleOf = ({ props }: ReturnType<typeof button>): Record<string, number> =>
    StyleSheet.flatten(
      typeof props.style === "function" ? props.style({ pressed: false }) : props.style,
    );
  /** The lines of numbers of a scale, each as the numbers in it. */
  const linesOf = (question: string) => {
    const lines = new Map<unknown, string[]>();
    for (const cell of root().findAll(
      ({ type, props }) =>
        String(type) === "Pressable" && props.accessibilityLabel?.startsWith(`${question}: `),
    )) {
      const label = String(cell.props.accessibilityLabel).slice(question.length + 2);
      lines.set(cell.parent, [...(lines.get(cell.parent) ?? []), label.split(" ")[0] ?? ""]);
    }
    return [...lines.values()];
  };

  it("has two even lines of numbers, wide enough to press on a narrow phone", async () => {
    await show(<CheckIn />);
    await setPhone({ width: 360 });
    expect(linesOf("Pain")).toEqual([
      ["0", "1", "2", "3", "4", "5"],
      ["6", "7", "8", "9", "10"],
    ]);
    expect(linesOf("Mood")).toEqual([
      ["1", "2", "3", "4", "5"],
      ["6", "7", "8", "9", "10"],
    ]);
    const cell = button("Pain: 3");
    const { gap = 0 } = styleOf(cell.parent as never);
    // They share what the sides of the page and the room between them leave.
    expect((360 - 2 * 16 - 5 * gap) / 6).toBeGreaterThanOrEqual(44);
    expect(styleOf(cell)).toMatchObject({ flexGrow: 1, flexBasis: 0, minWidth: 44 });
    expect(styleOf(cell).minHeight).toBeGreaterThanOrEqual(48);
  });

  it("gives every number the same room when the text is large, and the answer a line of its own", async () => {
    await show(<CheckIn />);
    await setPhone({ width: 360, fontScale: 2 });
    await press("Pain: 3");
    expect(linesOf("Pain")).toEqual([
      ["0", "1", "2", "3"],
      ["4", "5", "6", "7"],
      ["8", "9", "10"],
    ]);
    const all = words();
    expect(all.indexOf("3 of 10")).toBeGreaterThan(all.indexOf("Worst pain imaginable"));
    expect(all).toContain("0: No pain\n10: Worst pain imaginable\n");
  });

  it("has answers that are easy to press, and says which one is chosen", async () => {
    await show(<CheckIn />);
    const button = (label: string) => root().findByProps({ accessibilityLabel: label });
    const selected = (label: string) => button(label).props.accessibilityState.checked;
    await act(async () => button("Pain: 3").props.onPress());
    expect([1, 2, 3, 4].map((n) => selected(`Pain: ${n}`))).toEqual([false, false, true, false]);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await act(async () => button("Symptoms: Headache").props.onPress());
    expect(selected("Symptoms: Headache")).toBe(true);
    expect(selected("Symptoms: Nausea")).toBe(false);
  });

  it("keeps the answers if it can't be saved, and sends them under the same ID again", async () => {
    await show(<CheckIn />);
    await act(async () => root().findByProps({ accessibilityLabel: "Pain: 3" }).props.onPress());
    api.submitCheckIn.mockRejectedValueOnce(new Error("offline"));
    await press("Save check-in");
    expect(words()).toContain("We don't know if your check-in was saved. You can save it again.");
    expect(words()).toContain("3 of 10");
    await press("Save check-in");
    expect(words()).toContain("Your check-in is saved.");
    const [first, second] = api.submitCheckIn.mock.calls.map(([sent]) => sent);
    expect(second).toEqual({ ...first, draftTry: 2 });
  });

  describe("whose answer was lost", () => {
    const at = (day: number, hour: number, minute: number) =>
      vi.setSystemTime(new Date(2026, 11, day, hour, minute));
    beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
    afterEach(() => vi.useRealTimers());
    const sentIds = () => api.submitCheckIn.mock.calls.map(([sent]) => sent.draftId);
    async function loseFirst() {
      at(28, 23, 50);
      await show(<CheckIn />);
      await press("Pain: 3");
      api.submitCheckIn.mockRejectedValueOnce(new Error("offline"));
      await press("Save check-in");
    }

    it("is corrected by other answers a few minutes later", async () => {
      await loseFirst();
      at(28, 23, 55);
      await press("Pain: 4");
      await press("Save check-in");
      expect(new Set(sentIds()).size).toBe(1);
    });

    it("stays as it is when they answer again after midnight", async () => {
      await loseFirst();
      at(29, 0, 20);
      await press("Pain: 4");
      await press("Save check-in");
      expect(new Set(sentIds()).size).toBe(2);
      expect(api.submitCheckIn.mock.lastCall?.[0].draftTry).toBe(1);
    });

    it("is the same one after midnight with the same answers, in whatever order", async () => {
      await loseFirst();
      at(29, 0, 20);
      await press("Energy: 5");
      await press("Pain: 3");
      await press("Pain: 3");
      await press("Energy: 5");
      await press("Save check-in");
      expect(new Set(sentIds()).size).toBe(1);
    });

    it("is over once they take back every answer", async () => {
      await loseFirst();
      await press("Pain: 3");
      await press("Pain: 4");
      await press("Save check-in");
      expect(new Set(sentIds()).size).toBe(2);
    });
  });

  describe("that was saved before and corrected after that", () => {
    const later = "2026-05-15T12:00:00.000Z";
    const latest = "2026-05-16T12:00:00.000Z";
    const there = (some: Partial<SavedCheckIn> = {}) =>
      saved({ pain: 9, freeText: "From the website", updatedAt: later, ...some });
    const already = (current: SavedCheckIn) =>
      refusal(409, { error: "already_saved", id: "one", current });
    async function saveAgain(current = there()) {
      await show(<Again />);
      await press("Pain: 3");
      api.submitCheckIn.mockRejectedValueOnce(await already(current));
      await press("Save check-in");
    }
    const mine = { physical: null, mental: null, energy: null, pain: 3, symptoms: [] };

    it("shows the saved one, and replaces only that version", async () => {
      await saveAgain();
      expect(words()).toContain(
        "This check-in was already saved, and you corrected it after that.",
      );
      expect(words()).toContain("Pain 9 of 10\nNote: From the website");
      expect(words()).not.toContain("Save check-in");
      // The question is at the end of the page, so the page goes there.
      expect(moved.scrolledTo).toHaveLength(1);
      expect(api.updateCheckIn).not.toHaveBeenCalled();
      await press("Save what I entered");
      expect(api.updateCheckIn.mock.calls).toEqual([
        ["one", { ...mine, freeText: null, ifUpdatedAt: later }],
      ]);
      expect(words()).toContain("Your check-in is saved.");
      // The next one is a new one again.
      await startAnother();
      expect(words()).toContain("Save check-in");
    });

    it("asks again if it was corrected once more", async () => {
      await saveAgain();
      const current = there({ pain: 5, updatedAt: latest });
      api.updateCheckIn.mockRejectedValueOnce(
        await refusal(409, { error: "changed_since", current }),
      );
      await press("Save what I entered");
      expect(words()).toContain("Pain 5 of 10");
      await press("Save what I entered");
      expect(api.updateCheckIn.mock.lastCall?.[1].ifUpdatedAt).toBe(latest);
      expect(words()).toContain("Your check-in is saved.");
    });

    it("can stay as it was saved", async () => {
      await saveAgain();
      await press("Use what was saved");
      expect(api.updateCheckIn).not.toHaveBeenCalled();
      expect(words()).toContain("Your check-in is saved.");
      await startAnother();
      expect(words()).not.toContain("3 of 10");
      expect(words()).toContain("Save check-in");
    });

    it("is saved if it says the same", async () => {
      await saveAgain(there({ pain: 3, freeText: null }));
      expect(words()).toContain("Your check-in is saved.");
      expect(api.updateCheckIn).not.toHaveBeenCalled();
    });

    it("can be saved as a new one if it was deleted meanwhile", async () => {
      await saveAgain();
      api.updateCheckIn.mockRejectedValueOnce(await refusal(404, { error: "not_found" }));
      await press("Save what I entered");
      expect(words()).toContain("The saved check-in was deleted somewhere else.");
      // A clear no, although it is not the API that says it like this.
      expect(colorOf(/^The saved check-in was deleted/)).toBe(colors.alarm);
      expect(words()).toContain("3 of 10");
      await press("Save check-in");
      const [first, second] = api.submitCheckIn.mock.calls.map(([sent]) => sent.draftId);
      expect(second).not.toBe(first);
      expect(words()).toContain("Your check-in is saved.");
    });

    it("keeps the question if the answer to their choice is lost", async () => {
      await saveAgain();
      api.updateCheckIn.mockRejectedValueOnce(new Error("offline"));
      await press("Save what I entered");
      expect(words()).toContain("We don't know if your check-in was saved.");
      // That is no mistake of theirs.
      expect(colorOf(/^We don't know/)).toBe(colors.text);
      expect(words()).toContain("Pain 9 of 10");
      const current = there({ pain: 3, freeText: null, updatedAt: latest });
      api.updateCheckIn.mockRejectedValueOnce(
        await refusal(409, { error: "changed_since", current }),
      );
      await press("Save what I entered");
      expect(words()).toContain("Your check-in is saved.");
    });

    it("is no longer asked about once they take back every answer", async () => {
      await saveAgain();
      await press("Pain: 3");
      expect(words()).not.toContain("Which one do you want to keep?");
      expect(words()).toContain("Save check-in");
    });
  });

  it("leads to the past ones, unless they came from there", async () => {
    await show(<CheckIn />);
    await press("Past check-ins");
    expect(goTo).toHaveBeenLastCalledWith("PastCheckIns", undefined);
    await show(<CheckIn fromList />);
    expect(words()).not.toContain("Past check-ins");
  });

  it("saves the ones that they gave, and an answer can be taken back", async () => {
    await show(<CheckIn />);
    const choose = async (label: string) =>
      act(async () => root().findByProps({ accessibilityLabel: label }).props.onPress());
    await choose("Pain: 3");
    await choose("Energy: 8");
    await choose("Energy: 8");
    expect(words()).toContain("3 of 10");
    expect(chosen()).toEqual(["Pain: 3"]);
    await press("Save check-in");
    expect(answers()).toEqual({ pain: 3, symptoms: [] });
  });
});

describe("after a check-in", () => {
  const first = saved({ pain: 3, mental: 7, symptoms: ["headache"], freeText: "Secret" });
  async function save(screen = <CheckIn />) {
    api.submitCheckIn.mockResolvedValue(first);
    await show(screen);
    await press("Pain: 3");
    await press("Save check-in");
  }

  it("says that it is saved and what they answered, without praise", async () => {
    await save();
    expect(words()).toMatch(
      /^Your check-in is saved\.\nPain 3 of 10, Mood 7 of 10, Headache, With a note\nDone\nCorrect it\nPast check-ins\n$/,
    );
    expect(moved.scrolledTo).toEqual([0]);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Correct it");
    expect(goTo).toHaveBeenLastCalledWith("CorrectCheckIn", { id: "one" });
    await press("Past check-ins");
    expect(goTo).toHaveBeenLastCalledWith("PastCheckIns", undefined);
    await press("Done");
    expect(goTo).toHaveBeenLastCalledWith("Places", { screen: "Home" }, { pop: true });
  });

  it("never ends a line with a dot, and keeps each answer in one line", async () => {
    await save();
    const [answers] = root().findAll(
      ({ type, props }) => String(type) === "Text" && /^Pain/.test(String(props.children)),
    );
    expect(String(answers?.props.children).split(" ")).toEqual([
      "Pain\u00a03\u00a0of\u00a010,",
      "Mood\u00a07\u00a0of\u00a010,",
      ...["Headache,", "With", "a", "note"],
    ]);
  });

  it("leads back to the list that they came from", async () => {
    await save(<CheckIn fromList />);
    expect(words()).not.toContain("Past check-ins");
    await press("Done");
    expect(goBack).toHaveBeenCalledOnce();
  });

  it("shows what is saved once they have corrected it, or that it is gone", async () => {
    await save();
    api.getCheckIn.mockResolvedValue({ ...first, pain: 5, updatedAt: "2026-05-14T13:00:00.000Z" });
    await comeBack();
    expect(words()).toContain("Pain 5 of 10");
    expect(words()).not.toContain("This may be out of date.");
    // They may have corrected it once more, so it says that this may be old.
    api.getCheckIn.mockRejectedValue(new Error("offline"));
    await comeBack();
    expect(words()).toMatch(/Pain 5 of 10.*\nThis may be out of date\.\nDone/);
    api.getCheckIn.mockRejectedValue(await refusal(403, { error: "forbidden" }));
    await comeBack();
    expect(words()).toContain("This may be out of date.");
    api.getCheckIn.mockRejectedValue(await refusal(404, { error: "not_found" }));
    await comeBack();
    expect(words()).toContain("We can't find this check-in.");
    expect(words()).not.toMatch(/is saved|Correct it/);
  });
});

describe("past check-ins", () => {
  it("say so when there are none, and lead to a new one", async () => {
    await show(<PastCheckInsScreen />);
    expect(words()).toContain("You have no check-ins yet.");
    expect(words()).not.toContain("Summary");
    await press("Start a check-in");
    expect(goTo).toHaveBeenCalledWith("CheckIn", { fromList: true });
  });

  it("say so when they can't be loaded, and can try again", async () => {
    api.listCheckIns.mockRejectedValueOnce(new Error("offline"));
    await show(<PastCheckInsScreen />);
    expect(words()).toContain("We couldn't load your past check-ins.");
    expect(words()).not.toContain("You have no check-ins yet.");
    api.listCheckIns.mockResolvedValue([saved()]);
    await press("Try again");
    expect(words()).toMatch(/ at .*\nPain 0\n/);
  });

  it("are in order by day, without what a note says", async () => {
    api.listCheckIns.mockResolvedValue([
      saved({ pain: 3, mental: 7, symptoms: ["low mood", "from a watch"], freeText: "Secret" }),
      saved({ id: "two", scoredAt: "2026-05-14T09:00:00.000Z" }),
      saved({ id: "three", scoredAt: "2026-05-12T12:00:00.000Z" }),
    ]);
    await show(<PastCheckInsScreen />);
    const { format } = new Intl.DateTimeFormat("en-GB", { timeStyle: "short" });
    const at = (utc: string) => format(new Date(`2026-05-${utc}:00.000Z`));
    expect(words().match(/^(May 2026|1[24] May.*)$/gm)).toEqual([
      ...["May 2026", `${day("14")} at ${at("14T12:00")}`, `${day("14")} at ${at("14T09:00")}`],
      `${day("12")} at ${at("12T12:00")}`,
    ]);
    // The numbers, and below them the rest, without a dot that could end a line.
    const lines = ["Pain\u00a03, Mood\u00a07", "Low mood, from a watch, With a note"];
    expect(words()).toContain(lines.join("\n").replaceAll("\u00a0", " "));
    // All of both can be read, also where larger text needs a third line.
    const shown = root().findAll(
      ({ type, props }) => String(type) === "Text" && lines.includes(props.children),
    );
    expect(shown.map(({ props }) => props.numberOfLines)).toEqual([undefined, undefined]);
    // A screen reader hears how far the numbers go.
    const full = "Pain 3 of 10, Mood 7 of 10, Low mood, from a watch, With a note";
    const [first] = root().findAll(
      ({ type, props }) =>
        String(type) === "Pressable" && /With a note/.test(props.accessibilityLabel),
    );
    expect(String(first?.props.accessibilityLabel).replace(/\u00a0/g, " ")).toBe(
      `${day("14")} at ${at("14T12:00")}, ${full}`,
    );
    expect(words()).not.toContain("Secret");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  /** With the year only if it is another one. */
  const day = (of: string) => `${of} May${todayHere().startsWith("2026") ? "" : " 2026"}`;

  const sixty = Array.from({ length: 60 }, (_, i) =>
    saved({ id: String(i), scoredAt: new Date(Date.UTC(2026, 4, 14) - i * 864e5).toISOString() }),
  );
  const days = () => words().match(/^\d+ \w+( 2026)? at /gm)?.length;

  it("say at their end that older ones can't be loaded, and can try again there", async () => {
    api.listCheckIns.mockImplementation(async (limit: number) => sixty.slice(0, limit));
    await show(<PastCheckInsScreen />);
    api.listCheckIns.mockRejectedValue(new Error("offline"));
    await press("Show older check-ins");
    expect(days()).toBe(50);
    // Nothing but this after the last row, and only once.
    expect(words()).toMatch(/ at .*\n.*\nWe couldn't load your past check-ins\.\nTry again\n$/);
    expect(words().match(/We couldn't load your past check-ins/g)).toHaveLength(1);
    expect(words()).toContain("This may be out of date.");
    // Still without an answer it stays there, and then the older ones come.
    await press("Try again");
    expect(words()).toMatch(/Try again\n$/);
    api.listCheckIns.mockImplementation(async (limit: number) => sixty.slice(0, limit));
    await press("Try again");
    expect(days()).toBe(60);
    expect(words()).not.toMatch(/couldn't load|out of date|Show older/);
  });

  it("show older ones, also if two are of the same moment", async () => {
    api.listCheckIns.mockImplementation(async (limit: number) => sixty.slice(0, limit));
    await show(<PastCheckInsScreen />);
    expect(days()).toBe(50);
    await press("Show older check-ins");
    expect(days()).toBe(60);
    expect(words()).not.toContain("Show older check-ins");
  });
});

it("a period with more than the API gives at once is loaded in parts, each check-in once", async () => {
  const all = Array.from({ length: 450 }, (_, i) =>
    // Pairs of the same moment.
    saved({ id: String(i), scoredAt: new Date(1.8e12 - Math.floor(i / 2) * 6e4).toISOString() }),
  );
  api.listCheckIns.mockImplementation(async (limit: number, { until }: { until: string }) =>
    all.filter(({ scoredAt }) => scoredAt <= until).slice(0, limit),
  );
  const found = await loadPeriod({ first: "2026-01-01", last: "2028-01-01" });
  expect(found.map(({ id }) => id)).toEqual(all.map(({ id }) => id));
});

describe("the summary", () => {
  const now = new Date().toISOString();

  it("counts, and quotes the ends, and never says what they mean", async () => {
    api.listCheckIns.mockResolvedValue([
      saved({ scoredAt: now, mental: 4, symptoms: ["nausea"], freeText: "Slept well" }),
    ]);
    await show(<PastCheckInsScreen />);
    for (const line of [
      "Days with a check-in\n1\nof 14 days",
      "Pain\n0 of 10\n1 of 14 days",
      "Mood\n4 of 10\n1 of 14 days",
      "Nausea\n1 of 14 days",
      "Note\n1 of 14 days",
      "It doesn't say what it means.",
    ])
      expect(words()).toContain(line);
    expect(words()).not.toContain("Slept well");
    await press("Which days?: Last 30 days");
    expect(words()).toContain("Days with a check-in\n1\nof 30 days");
  });

  it("says the lowest and the highest of pain too", async () => {
    api.listCheckIns.mockResolvedValue([
      saved({ scoredAt: now, pain: 6, physical: 5 }),
      saved({ id: "two", scoredAt: now, pain: 0, physical: 8 }),
    ]);
    await show(<PastCheckInsScreen />);
    expect(words()).toContain("Pain\n0 to 6 of 10\n1 of 14 days");
    expect(words()).toContain("Body\n5 to 8 of 10\n1 of 14 days");
  });

  it("says the ends of several answers, and that pain was not recorded", async () => {
    api.listCheckIns.mockResolvedValue([
      saved({ scoredAt: now, pain: null, mental: 4 }),
      saved({ id: "two", scoredAt: now, pain: null, mental: 8 }),
    ]);
    await show(<PastCheckInsScreen />);
    expect(words()).toContain("Pain\nNot recorded\nMood\n4 to 8 of 10\n1 of 14 days");
  });

  it("says so when there was none in that time, or it can't be loaded", async () => {
    api.listCheckIns.mockImplementation(async (_: number, { from }: { from?: string }) => {
      if (from) return [];
      return [saved()];
    });
    await show(<PastCheckInsScreen />);
    expect(words()).toContain("You saved no check-ins in this time.");
    api.listCheckIns.mockRejectedValue(new Error("offline"));
    await press("Which days?: Last 7 days");
    expect(words()).toContain("We couldn't load your past check-ins.");
    expect(words()).not.toContain("You saved no check-ins in this time.");
  });

  it("takes dates of their own, once they can be right", async () => {
    api.listCheckIns.mockResolvedValue([saved({ scoredAt: now })]);
    await show(<PastCheckInsScreen />);
    expect(words()).not.toContain("First day");
    await press("Choose the dates");
    await press("Show summary");
    // Of both at once, and the page goes to the first of them.
    expect(words().match(/Fill in the date\./g)).toHaveLength(2);
    expect(moved.focused).toEqual(["First day: Day"]);
    const write = async (label: string, day: string) => {
      const [year = "", month = "", of = ""] = day.split("-");
      await type(`${label}: Year`, year);
      await type(`${label}: Month`, month);
      await type(`${label}: Day`, of);
    };
    await write("First day", todayHere());
    // What is wrong with the other one stays until that is repaired.
    expect(words().match(/Fill in the date\./g)).toHaveLength(1);
    await write("Last day", "3202-01-02");
    await press("Show summary");
    expect(words()).toContain("This year can't be right. Check it.");
    expect(words()).not.toMatch(/four digits|Fill in/);
    expect(moved.focused.at(-1)).toBe("Last day: Year");
    await write("Last day", daysBefore(todayHere(), -2));
    await press("Show summary");
    expect(words()).toContain("This date is still to come.");
    await write("Last day", daysBefore(todayHere(), 2));
    await press("Show summary");
    expect(words()).toContain("The last day is before the first day.");
    await write("Last day", todayHere());
    // Until then it says which days it is about.
    expect(words()).toContain("Days with a check-in\n1\nof 14 days");
    moved.scrolledTo = [];
    moved.y = 500;
    await press("Show summary");
    expect(words()).toContain("Days with a check-in\n1\nof 1 day\n");
    expect(words()).not.toContain("First day");
    // The page has got shorter, and goes to the dates and what stands below them.
    expect(moved.scrolledTo.at(-1)).toBe(488);
    // None of the others is chosen while these are.
    expect(button("Which days?: Last 14 days").props.accessibilityState.checked).toBe(false);
    // The same dates once more are an answer to a press too.
    await press("Choose the dates, " + words().match(/^\d+ \w+ \d{4} to \d+ \w+ \d{4}$/m)?.[0]);
    for (const label of ["First day", "Last day"]) await write(label, todayHere());
    moved.scrolledTo = [];
    await press("Show summary");
    expect(moved.scrolledTo.at(-1)).toBe(488);
    // The last days stand above it, where they press for them: the page stays.
    moved.scrolledTo = [];
    await press("Which days?: Last 7 days");
    expect(moved.scrolledTo).toEqual([]);
  });
});

describe("one check-in", () => {
  it("says what the ends mean, and that no answer is not a 0", async () => {
    api.getCheckIn.mockResolvedValue(saved({ energy: 10, freeText: "Slept well" }));
    await show(<OneCheckInScreen {...one} />);
    expect(words()).toMatch(
      /Pain\n0 of 10 \(No pain\)\nMood\nNot answered\nEnergy\n10 of 10 \(Very/,
    );
    expect(words()).toContain("Note\nSlept well");
    // The day is the title, and the only one.
    const headers = root().findAll(
      ({ type, props }) => String(type) === "Text" && props.accessibilityRole === "header",
    );
    expect(headers.map(({ props }) => props.children)).toEqual([
      expect.stringMatching(/^14 May/),
      "Note",
    ]);
    // Nobody is asked it any more.
    expect(words()).not.toContain("Body");
  });

  it("says so when it was deleted, or can't be loaded", async () => {
    api.getCheckIn.mockRejectedValue(await refusal(404, { error: "not_found" }));
    await show(<OneCheckInScreen {...one} />);
    expect(words()).toContain("We can't find this check-in.");
    api.getCheckIn.mockRejectedValue(new Error("offline"));
    await show(<OneCheckInScreen {...one} />);
    expect(words()).toContain("We couldn't load this check-in.");
  });

  it("doesn't ask whether to delete it while nobody knows if it is gone", async () => {
    await show(<OneCheckInScreen {...one} />);
    api.deleteCheckIn.mockRejectedValueOnce(new Error("offline"));
    api.getCheckIn.mockRejectedValueOnce(new Error("offline"));
    await press("Delete");
    await press("Delete it for good");
    expect(words()).toContain("Is it gone?");
    expect(words()).not.toContain("Delete this check-in?");
  });

  it("is deleted only after a question, which Back takes away", async () => {
    await show(<OneCheckInScreen {...one} />);
    await press("Delete");
    expect(words()).toContain("Delete this check-in?");
    await act(async () => void (BackHandler as unknown as { press: () => boolean }).press());
    expect(words()).not.toContain("Delete this check-in?");
    expect(api.deleteCheckIn).not.toHaveBeenCalled();
    await press("Delete");
    await press("Delete it for good");
    expect(api.deleteCheckIn).toHaveBeenCalledExactlyOnceWith("one");
    expect(goBack).toHaveBeenCalledOnce();
    // The page they go back to shows it, and reads it aloud.
    expect(takeNext()).toBe("The check-in is deleted.");
  });

  it("only says that it is deleted if that is certain", async () => {
    api.deleteCheckIn.mockRejectedValue(new Error("offline"));
    await show(<OneCheckInScreen {...one} />);
    await press("Delete");
    await press("Delete it for good");
    expect(words()).toContain("It was still here when we looked just now");
    api.getCheckIn.mockRejectedValue(new Error("offline"));
    await press("Look again");
    expect(words()).toContain("We don't know if it was deleted.");
    expect(goBack).not.toHaveBeenCalled();
    api.getCheckIn.mockRejectedValue(await refusal(404, { error: "not_found" }));
    await press("Look again");
    expect(goBack).toHaveBeenCalledOnce();
  });
});

describe("deleting one, when they left the screen meanwhile", () => {
  async function leaveAndFail(err: unknown) {
    const said = vi.spyOn(notice, "show").mockClear();
    let fail = (_: unknown) => {};
    api.deleteCheckIn.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await show(<OneCheckInScreen {...one} />);
    await press("Delete");
    await press("Delete it for good");
    await close();
    await act(async () => {
      fail(err);
      await new Promise<void>((resolve) => setTimeout(resolve, 5));
    });
    return said.mock.calls;
  }

  it("says that it is still there if it was refused", async () => {
    expect(await leaveAndFail(await refusal(403, { error: "forbidden" }))).toEqual([
      ["We couldn't delete the check-in. It's still there."],
    ]);
  });

  it("says that nobody knows if the answer was lost, unless it is gone", async () => {
    const unsure = "We don't know if the check-in was deleted. Look at it again to be sure.";
    expect(await leaveAndFail(new Error("offline"))).toEqual([[unsure]]);
    api.getCheckIn.mockRejectedValue(new Error("offline"));
    api.getCheckIn.mockResolvedValueOnce(saved());
    expect(await leaveAndFail(new Error("offline"))).toEqual([[unsure]]);
    api.getCheckIn.mockRejectedValue(await refusal(404, { error: "not_found" }));
    api.getCheckIn.mockResolvedValueOnce(saved());
    expect(await leaveAndFail(new Error("offline"))).toEqual([]);
  });

  it("says nothing once they are signed out", async () => {
    expect(await leaveAndFail(await refusal(401, {}))).toEqual([]);
  });
});

describe("correcting one", () => {
  const nothing = { physical: null, mental: null, energy: null, pain: null, freeText: null };

  it("sends all of it, with the version that it corrects", async () => {
    api.getCheckIn.mockResolvedValue(saved({ physical: 5, symptoms: ["from a watch"] }));
    await show(<CorrectCheckInScreen {...one} />);
    // It was answered, so it can be corrected.
    expect(words()).toContain("How your body feels");
    await press("Pain: 4");
    await press("Clear your answer about How your body feels");
    await press("Symptoms: from a watch");
    await press("Save");
    const { updatedAt } = saved();
    expect(api.updateCheckIn.mock.calls).toEqual([
      ["one", { ...nothing, pain: 4, symptoms: [], ifUpdatedAt: updatedAt }],
    ]);
    expect(goBack).toHaveBeenCalledOnce();
  });

  it("sends nothing without a change, and doesn't save an empty one", async () => {
    await show(<CorrectCheckInScreen {...one} />);
    await press("Save");
    expect(goBack).toHaveBeenCalledOnce();
    await press("Pain: 0 No pain");
    await press("Save");
    expect(words()).toContain("Leave at least one answer or a note.");
    expect(api.updateCheckIn).not.toHaveBeenCalled();
  });

  const later = "2026-05-15T12:00:00.000Z";
  async function correctAndClash() {
    await show(<CorrectCheckInScreen {...one} />);
    await press("Pain: 4");
    const now = saved({ pain: 9, freeText: "From the website", updatedAt: later });
    api.getCheckIn.mockResolvedValue(now);
    api.updateCheckIn.mockRejectedValueOnce(
      await refusal(409, { error: "changed_since", current: now }),
    );
    await press("Save");
  }

  it("asks which one to keep if it was changed somewhere else", async () => {
    await correctAndClash();
    expect(words()).toContain("Which one do you want to keep?");
    expect(words()).toContain("Pain 9 of 10\nNote: From the website");
    await press("Save what I entered");
    expect(api.updateCheckIn).toHaveBeenLastCalledWith(
      "one",
      expect.objectContaining({ pain: 4, ifUpdatedAt: later }),
    );
    expect(goBack).toHaveBeenCalledOnce();
  });

  it("can take what was saved there instead", async () => {
    await correctAndClash();
    await press("Use what was saved");
    expect(field("Anything else (optional)").props.value).toBe("From the website");
    expect(words()).not.toContain("Which one do you want to keep?");
  });

  it("keeps what they typed to be read if it was deleted somewhere else", async () => {
    await show(<CorrectCheckInScreen {...one} />);
    await type("Anything else (optional)", "Slept well");
    api.updateCheckIn.mockRejectedValueOnce(await refusal(404, { error: "not_found" }));
    await press("Save");
    expect(words()).toContain("This check-in was deleted somewhere else");
    expect(field("Anything else (optional)").props.value).toBe("Slept well");
    expect(words()).not.toMatch(/^Save$/m);
  });
});
