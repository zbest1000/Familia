import { t } from "@familia/copy";
import { BackHandler, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addressToRead, everyInWords, timesInWords } from "../src/lib/me/checkups";
import { datesIn } from "../src/lib/me/dates";
import { MainNavigator } from "../src/navigation/MainNavigator";
import { Lines } from "../src/screens/me/care-parts";
import { CheckupsScreen } from "../src/screens/me/CheckupsScreen";
import { HealthScreen } from "../src/screens/me/HealthScreen";
import { OneChoice, Problem, Said, Tag } from "../src/ui";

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
import { DETAILS, offline, refuse } from "./me";
import { alone } from "./navigation";

import type { Checkup, Checkups } from "@familia/domain";
import type { ReactTestInstance } from "react-test-renderer";

const { api } = vi.hoisted(() => ({
  api: {
    getCheckups: vi.fn(),
    addCheckup: vi.fn(),
    addCheckupDate: vi.fn(),
    changeCheckup: vi.fn(),
    chooseCheckups: vi.fn(),
    deleteCheckup: vi.fn(),
    deleteCheckupDate: vi.fn(),
    getHealthProfile: vi.fn(),
    changeHealthProfile: vi.fn(),
    addFamilyHistory: vi.fn(),
    changeFamilyHistory: vi.fn(),
    deleteFamilyHistory: vi.fn(),
    listAllergies: vi.fn(),
    listMedications: vi.fn(),
    listConditions: vi.fn(),
    getMedicationDay: vi.fn(async () => ({ doses: [], medications: [] })),
  },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
// The five places ask for more, and get nothing.
vi.mock("../src/lib/api", () => ({
  api: new Proxy(api, { get: (all, call) => Reflect.get(all, call) ?? (async () => []) }),
  signOut: vi.fn(),
}));

const SOURCE = {
  organization: "A made up organization",
  title: "A made up text",
  url: "https://www.example.org/made-up",
  date: "2021-04-27",
};
const checkup = (some: Partial<Checkup>): Checkup => ({
  ...{ id: "own", rule: null, name: "Eye test", isSensitive: false, section: "own" },
  ...{ status: "no_schedule", next: null, nextFrom: null, every: null, done: [] },
  ...{ ownIntervalMonths: null, ownNextOn: null, isHidden: false, reasons: [], missing: [] },
  ...{ tests: [], sources: [], isReviewed: true },
  ...some,
});
const BY_RULE = checkup({
  ...{ id: "blood_pressure", rule: "blood_pressure" as never, name: null, section: "general" },
  ...{ status: "due", every: { from: 12, to: 12 }, sources: [SOURCE], isReviewed: false },
  missing: [{ fact: "bmi", answer: "not_answered" }],
});
const all = (checkups: Checkup[], some: Partial<Checkups> = {}): Checkups => ({
  suggestions: "shown",
  hasUnreviewed: true,
  sexualHealth: { isOn: false, isSexuallyActive: null, hasHigherChance: null },
  checkups,
  ...some,
});

/** The lines of the list. The review sentence and the source come only after they open one. */
const PRESSURE = "Blood pressure check, Due";
const EYES = "Eye test, No date yet";
const isExpanded = (label: string) => button(label).props.accessibilityState.expanded as boolean;
const tags = () =>
  root()
    .findAllByType(Tag)
    .map(({ props }) => [props.text, props.look]);

/** The list as they reach it, so that the page to add one opens over it. */
async function openCheckups() {
  // Home comes first, and has nothing to say.
  for (const list of [api.listAllergies, api.listMedications, api.listConditions]) {
    list.mockResolvedValue([]);
  }
  api.getHealthProfile.mockResolvedValue({ answers: {}, familyHistory: [] });
  await show(<MainNavigator />, DETAILS);
  await press("Me");
  await press("Checkups");
}
/** The arrow of the header, and the swipe of an iPhone. The page isn't asked, as on a phone. */
async function goBack() {
  const pages = root().findAllByType(CheckupsScreen);
  await act(async () => pages.at(-1)?.props.navigation.goBack());
}

/** How much of the page is seen. Before that, it goes nowhere else than to what is asked for. */
const seen = (height: number) =>
  act(async () =>
    root()
      .findAll(({ type }) => String(type) === "ScrollView")
      .at(-1)
      ?.props.onLayout({ nativeEvent: { layout: { height } } }),
  );
const drawn = () => act(async () => new Promise((resolve) => setTimeout(resolve, 200)));
/** The line of the green "Saved." is at 900, a question at 800, and what they belong to at 700. */
const placeOf = ({ children, onFocus }: Record<string, unknown>): [number, number] => {
  if (typeof children === "string") return [10, 30];
  if ((children as { type?: unknown } | undefined)?.type === Said) return [900, 48];
  return onFocus ? [800, 200] : [700, 400];
};

beforeEach(() => void api.getCheckups.mockResolvedValue(all([BY_RULE, checkup({})])));
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

describe("the checkups", () => {
  it("say beside every rule where it is from, and that no doctor reviewed it", async () => {
    await show(<CheckupsScreen />, DETAILS);
    // Above all of them, before anything is open.
    const above = words().split("Due now")[0];
    expect(above).toContain("Not yet reviewed by a doctor.");
    expect(above).toContain("If something feels wrong, don't wait. Call your doctor.");
    await press(PRESSURE);
    expect(words()).toMatch(/www\.example\.org\/made-up\nNot yet reviewed by a doctor\./);
    // A screen reader gets the address without the places where a line may end.
    const source = root().find(
      ({ type, props }) =>
        String(type) === "Text" && /^Source: A made up/.test(props.accessibilityLabel ?? ""),
    );
    expect(source.props.accessibilityLabel).toMatch(/2021 www\.example\.org\/made-up$/);
    // Only as text: nothing leads to another site.
    expect(root().findAll((node) => node.props.accessibilityRole === "link")).toEqual([]);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    expect(words()).not.toMatch(/family|healthy/i);
  });

  it("without suggestions still have what the person added", async () => {
    api.getCheckups.mockResolvedValue(
      all([checkup({})], { suggestions: "not_reviewed", hasUnreviewed: false }),
    );
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).toContain("Eye test");
    expect(words()).not.toContain("Not yet reviewed");
  });

  it("don't look empty when they can't be loaded", async () => {
    api.getCheckups.mockImplementation(offline);
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).not.toContain("Add a checkup");
    api.getCheckups.mockResolvedValue(all([checkup({})]));
    await press("Try again");
    expect(words()).toContain("Eye test");
  });

  it("lead to the question that is missing", async () => {
    const went = vi.spyOn(alone, "navigate");
    await show(<CheckupsScreen />, DETAILS);
    await press(PRESSURE);
    await press("Answer the question");
    expect(went).toHaveBeenCalledExactlyOnceWith("Health", undefined);
  });

  it("name a sensitive one only after they open it", async () => {
    const secret = checkup({ name: "Secret test", isSensitive: true });
    api.getCheckups.mockResolvedValue(all([secret]));
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).not.toContain("Secret test");
    await press("Show this checkup");
    expect(words()).toContain("Secret test");
  });

  it("say nothing else about a sensitive one either, and cover it when they leave the app", async () => {
    const done = [{ id: "d", on: { value: "2020-03", precision: "month" as const }, test: null }];
    const secret = checkup({
      ...{ name: "Secret test", isSensitive: true, status: "upcoming", next: "2090-01-02", done },
    });
    api.getCheckups.mockResolvedValue(all([secret]));
    await show(<CheckupsScreen />, DETAILS);
    const covered = words();
    expect(covered).not.toMatch(/Secret|2090|2020|Coming up/);
    expect(tags()).toEqual([]);
    await press("Show this checkup");
    await press("I had this done: Secret test");
    await type("When did you have it?: Year", "2021");
    await comeBack();
    expect(words()).toBe(covered);
    // What they typed is still there, but only after they ask for it again.
    await press("Show this checkup");
    expect(field("When did you have it?: Year").props.value).toBe("2021");
    await press("Cancel");
    await press("Secret test, 2 January 2090");
    expect(words()).toBe(covered);
  });

  it("don't tell the status of a sensitive one by where it stands", async () => {
    const pages = new Set<string>();
    for (const some of [
      ...(["due", "overdue", "upcoming", "up_to_date", "not_applicable"] as const).map(
        (status) => ({ status }),
      ),
      { isHidden: true },
    ]) {
      const secret = checkup({ id: "secret", name: "Secret test", isSensitive: true, ...some });
      api.getCheckups.mockResolvedValue(all([BY_RULE, secret, checkup({})]));
      await show(<CheckupsScreen />, DETAILS);
      pages.add(words());
      expect(words()).not.toMatch(/Secret|Hidden by you|Not suggested/);
      expect(words()).toMatch(/Later\nEye test\n[^]*Sensitive checkup/);
    }
    expect(pages.size).toBe(1);
  });

  it("say where a sensitive one is after it was hidden", async () => {
    const secret = checkup({ name: "Secret test", isSensitive: true });
    api.getCheckups.mockResolvedValue(all([secret]));
    await show(<CheckupsScreen />, DETAILS);
    await press("Show this checkup");
    await press("Dates and changes: Secret test, Show");
    api.changeCheckup.mockResolvedValue(all([{ ...secret, isHidden: true }]));
    await press("Hide this checkup: Secret test");
    expect(words()).toContain("You find it below, with your sensitive checkups.");
    expect(words()).not.toMatch(/Secret|Hidden by you/);
    await press("Show this checkup");
    await press("Dates and changes: Secret test, Show");
    expect(button("Show it again: Secret test")).toBeTruthy();
  });

  it("stand under due, later and not suggested, and none is red", async () => {
    const other = (id: string, some: Partial<Checkup>) =>
      checkup({ id, name: `Test ${id}`, ...some });
    api.getCheckups.mockResolvedValue(
      all([
        other("a", { status: "up_to_date" }),
        other("b", { status: "due" }),
        other("c", { status: "overdue", next: "2020-01-02" }),
        other("d", { status: "upcoming", next: "2090-01-02" }),
        other("e", { status: "not_applicable" }),
        other("f", { status: "due", isHidden: true }),
        other("g", { status: "discuss" }),
        other("h", {
          status: "needs_info",
          missing: [{ fact: "bmi", answer: "not_answered" }],
        }),
      ]),
    );
    await show(<CheckupsScreen />, DETAILS);
    const inOrder = () =>
      words().match(
        /^(Due now|We need an answer first|Later|(Not suggested for|Hidden by) you.*|Test .)$/gm,
      );
    expect(inOrder()).toEqual([
      ...["Due now", "Test c", "Test b", "We need an answer first", "Test h"],
      ...["Later", "Test d", "Test g", "Test a"],
      ...["Not suggested for you (1)", "Hidden by you (1)"],
    ]);
    expect(tags()).toEqual([
      ...[
        ["Overdue", "soon"],
        ["Due", "soon"],
        ["2 January 2090", "quiet"],
      ],
      ...[
        ["Ask your doctor", "quiet"],
        ["Not due yet", "quiet"],
      ],
    ]);
    await press("Not suggested for you (1)");
    // The title says it, so the lines below it don't say it again.
    expect(tags()).toHaveLength(5);
    await press("Hidden by you (1)");
    expect(inOrder()?.slice(-4)).toEqual([
      ...["Not suggested for you (1)", "Test e", "Hidden by you (1)", "Test f"],
    ]);
    expect(tags().map(([, look]) => look)).not.toContain("severe");
  });

  it("have a whole date on one line, below the name where that needs the room", async () => {
    const LATER = { next: "2090-12-29", status: "upcoming" as const, ownNextOn: "2090-12-29" };
    api.getCheckups.mockResolvedValue(all([checkup({ name: "Blood pressure check", ...LATER })]));
    await show(<CheckupsScreen />, DETAILS);
    await setPhone({ width: 360 });
    const flat = (one: ReactTestInstance | null | undefined) =>
      StyleSheet.flatten(one?.props.style) as Record<string, unknown>;
    const isView = (one: ReactTestInstance) => String(one.type) === "View";
    /** What is around it on the phone, from the inside. */
    const around = (one: ReactTestInstance | undefined) => {
      const found: ReactTestInstance[] = [];
      for (let at = one?.parent; at; at = at.parent) if (isView(at)) found.push(at);
      return found;
    };
    const tag = root().findAllByType(Tag)[0];
    const [beside, line] = around(tag);
    // It takes all the room it needs, and the line goes on below.
    expect(flat(beside)).toMatchObject({ flexShrink: 0, maxWidth: "100%" });
    expect(flat(line)).toMatchObject({ flexDirection: "row", flexWrap: "wrap" });
    const [name] = (line?.children ?? []) as ReactTestInstance[];
    // The name has room for its longest word at least.
    expect(flat(name)).toMatchObject({ flexGrow: 1, flexBasis: 124 });
  });

  it("say that they don't know, and not that someone can wait, while an answer is missing", async () => {
    const went = vi.spyOn(alone, "navigate");
    const unknown = { ...BY_RULE, status: "needs_info" as const };
    api.getCheckups.mockResolvedValue(all([unknown]));
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).toMatch(
      /Due now\nNothing that we know of is due now\.\nWe need an answer first\nWe don't know yet if these are due\.\nAnswer now\nBlood pressure check\n/,
    );
    expect(words()).not.toMatch(/^Later$|Nothing on this list/m);
    await press("Answer now");
    expect(went).toHaveBeenLastCalledWith("Health", undefined);
    // Something hidden is not counted, and that is still said.
    api.getCheckups.mockResolvedValue(all([unknown, checkup({ isSensitive: true })]));
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).toContain(
      "Nothing that we know of is due now. This doesn't count what is sensitive or hidden below.",
    );
  });

  it.each(["unknown", "declined"] as const)(
    "don't press for an answer that they gave: %s",
    async (answer) => {
      const status = "needs_info" as const;
      const theirs = { ...BY_RULE, status, missing: [{ fact: "bmi" as const, answer }] };
      api.getCheckups.mockResolvedValue(all([theirs]));
      await show(<CheckupsScreen />, DETAILS);
      expect(words()).toMatch(
        /Due now\nNothing that we know of is due now\.\nWe can't tell if these are due\n.*That is fine\. Ask your doctor about these\.\nBlood pressure check\n/,
      );
      await press("Blood pressure check");
      expect(words()).not.toMatch(/We need an answer|Answer needed|^Later$/m);
      for (const label of ["Answer now", "Answer the question"]) {
        expect(() => button(label)).toThrow();
      }
      // Where something else is still open, they can do something, so it is asked for.
      const open = { fact: "ever_smoked" as const, answer: "not_answered" as const };
      const mixed = { ...theirs, id: "mixed", missing: [...theirs.missing, open] };
      api.getCheckups.mockResolvedValue(all([theirs, mixed]));
      await show(<CheckupsScreen />, DETAILS);
      expect(words()).toMatch(
        /We need an answer first\n[^]*Blood pressure check\nWe can't tell if these are due\n[^]*Blood pressure check\n/,
      );
      expect(button("Answer now")).toBeTruthy();
      // Among those about sexual health and the hidden ones there is no such title, only the tag.
      api.getCheckups.mockResolvedValue(all([{ ...theirs, isHidden: true }]));
      await show(<CheckupsScreen />, DETAILS);
      await press("Hidden by you (1)");
      expect(tags()).toEqual([["Ask your doctor", "quiet"]]);
    },
  );

  it("ask for an answer about sexual health that is missing, which is on this page", async () => {
    const missing = [{ fact: "higher_chance" as const, answer: "not_answered" as const }];
    api.getCheckups.mockResolvedValue(all([{ ...BY_RULE, status: "needs_info", missing }]));
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).toContain("We need an answer first");
    expect(() => button("Answer now")).toThrow();
  });

  it("open one at a time, and say to a screen reader which is open", async () => {
    await show(<CheckupsScreen />, DETAILS);
    expect([isExpanded(PRESSURE), isExpanded(EYES)]).toEqual([false, false]);
    await press(PRESSURE);
    await press(EYES);
    expect([isExpanded(PRESSURE), isExpanded(EYES)]).toEqual([false, true]);
    await press(EYES);
    expect(isExpanded(EYES)).toBe(false);
  });

  it("say that nothing is due, but not where there are no suggestions", async () => {
    api.getCheckups.mockResolvedValue(all([]));
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).toContain("Nothing on this list is due now.");
    api.getCheckups.mockResolvedValue(all([], { suggestions: "other_country" }));
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).not.toContain("is due now.");
    expect(words()).toContain(t("en", "checkups.otherCountry"));
  });

  it("don't say that nothing is due while something hidden is or may be", async () => {
    const sexualHealth = { isOn: true, isSexuallyActive: null, hasHigherChance: null };
    const theirs = { id: "s", name: "Made up test" };
    const said = async (checkups: Checkup[], some: Partial<Checkups> = {}) => {
      api.getCheckups.mockResolvedValue(all(checkups, some));
      await show(<CheckupsScreen />, DETAILS);
      expect(words()).not.toContain("Nothing on this list is due now.");
      expect(words()).toContain(t("en", "phone.care.dueNone.others"));
      expect(words()).not.toContain("Made up test");
      return words();
    };
    const sexual = (status: Checkup["status"]) =>
      said([checkup({ ...theirs, section: "sexual", status })], { sexualHealth });
    // The same words whatever is in there, so they tell nothing.
    expect(await sexual("due")).toBe(await sexual("up_to_date"));
    await said([checkup({ ...theirs, isSensitive: true, status: "overdue" })]);
    await said([checkup({ ...theirs, isHidden: true, status: "due" })]);
  });

  it.each(["not_reviewed", "other_country"] as const)(
    "say that there are none, and offer to add one: %s",
    async (suggestions) => {
      const none = all([], { suggestions, hasUnreviewed: false });
      api.getCheckups.mockResolvedValue(none);
      await openCheckups();
      expect(words()).toContain("You haven't added a checkup yet.\nAdd a checkup\n");
      expect(words()).not.toMatch(/^(Later|Due now|Add)$/m);
      await press("Add a checkup");
      expect(words()).not.toContain("You haven't added a checkup yet.");
      await type("Name", "Skin check");
      const { suggestions: _, ...rest } = all([checkup({ name: "Skin check" })]);
      const some = { ...none, checkups: rest.checkups };
      api.addCheckup.mockResolvedValue(some);
      api.getCheckups.mockResolvedValue(some);
      await press("Save");
      expect(words()).toContain("The checkup was added.");
      expect(words()).toMatch(/^Later\nSkin check$/m);
      expect(button("Add a checkup")).toBeTruthy();
    },
  );

  it("have no title above nothing", async () => {
    api.getCheckups.mockResolvedValue(all([BY_RULE, checkup({ status: "not_applicable" })]));
    await show(<CheckupsScreen />, DETAILS);
    expect(words()).not.toMatch(/^Later$/m);
    expect(words()).toContain("Not suggested for you (1)");
  });

  it("have room for the largest text", async () => {
    await show(<CheckupsScreen />, DETAILS);
    await setPhone({ width: 360, fontScale: 2 });
    await press(PRESSURE);
    await press("I had this done: Blood pressure check");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Cancel");
    await press("Dates and changes: Blood pressure check, Show");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("are asked about before one is deleted, and say if nobody knows whether it was", async () => {
    await show(<CheckupsScreen />, DETAILS);
    await press(EYES);
    await press("Dates and changes: Eye test, Show");
    await press("Delete: Eye test");
    expect(api.deleteCheckup).not.toHaveBeenCalled();
    api.deleteCheckup.mockImplementation(offline);
    await press("Delete");
    expect(words()).toContain("We don't know if it was removed.");
    const asked = api.getCheckups.mock.calls.length;
    await press("Look again");
    expect(api.getCheckups).toHaveBeenCalledTimes(asked + 1);
    expect(words()).not.toContain("We don't know if it was removed.");
    await press("Delete: Eye test");
    // They know that this one didn't work, so there is nothing to look for.
    api.deleteCheckup.mockImplementation(() => refuse(400, {}));
    await press("Delete");
    expect(() => button("Look again")).toThrow();
    api.deleteCheckup.mockResolvedValue(all([BY_RULE]));
    await press("Delete");
    expect(words()).toContain("The checkup was deleted.");
    expect(words()).not.toContain("Eye test");
  });

  it("can be looked at again if nobody knows whether a date was deleted", async () => {
    const on = { value: "2020-03", precision: "month" as const };
    const done = [{ id: "d", on, test: null }];
    api.getCheckups.mockResolvedValue(all([checkup({ done })]));
    await show(<CheckupsScreen />, DETAILS);
    await press(EYES);
    await press("Dates and changes: Eye test, Show");
    await press(t("en", "checkups.done.removeFor", { date: "March 2020", name: "Eye test" }));
    api.deleteCheckupDate.mockImplementation(offline);
    await press(t("en", "checkups.done.remove"));
    expect(words()).toContain("We don't know if it was removed.");
    api.getCheckups.mockResolvedValue(all([checkup({})]));
    await press("Look again");
    expect(words()).not.toContain("March 2020");
  });

  it("can be hidden, and say where it is then", async () => {
    await show(<CheckupsScreen />, DETAILS);
    await press(EYES);
    await press("Dates and changes: Eye test, Show");
    api.changeCheckup.mockResolvedValue(all([BY_RULE, checkup({ isHidden: true })]));
    await press("Hide this checkup: Eye test");
    expect(api.changeCheckup).toHaveBeenCalledExactlyOnceWith({ checkup: "own", isHidden: true });
    expect(words()).toContain(t("en", "checkups.hidden"));
    expect(words()).not.toContain("Eye test");
    await press("Hidden by you (1)");
    expect(words()).toContain("Eye test");
  });
});

describe("a date", () => {
  const date = async (year: string, month = "", day = "") => {
    await type("When did you have it?: Year", year);
    await type("When did you have it?: Month", month);
    await type("When did you have it?: Day", day);
  };

  it("is saved with as much as they know, and not in the future", async () => {
    await show(<CheckupsScreen />, DETAILS);
    await press(EYES);
    await press("I had this done: Eye test");
    await press("Save");
    expect(api.addCheckupDate).not.toHaveBeenCalled();
    await date("2999");
    await press("Save");
    expect(api.addCheckupDate).not.toHaveBeenCalled();
    await date("2020", "03");
    const done = [{ id: "d", on: { value: "2020-03", precision: "month" as const }, test: null }];
    api.addCheckupDate.mockResolvedValue(all([checkup({ done })]));
    await press("Save");
    expect(api.addCheckupDate.mock.calls).toEqual([
      [
        {
          ...{ checkup: "own", on: { value: "2020-03", precision: "month" }, test: null },
          draftId: expect.any(String),
        },
      ],
    ]);
    expect(words()).toContain("March 2020");
    expect(words()).toContain("Saved.");
  });

  it("can be today with one press, and its form comes into view", async () => {
    await show(<CheckupsScreen />, DETAILS);
    await press(EYES);
    moved.y = 900;
    await press("I had this done: Eye test");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(moved.scrolledTo.length).toBeGreaterThan(0);
    await press("When did you have it?: Today");
    api.addCheckupDate.mockResolvedValue(all([checkup({})]));
    await press("Save");
    const today = new Date().toLocaleDateString("sv");
    expect(api.addCheckupDate.mock.lastCall?.[0].on).toEqual({ value: today, precision: "day" });
  });

  it("is saved in sight of the name of the checkup, each time", async () => {
    await show(<CheckupsScreen />, DETAILS);
    await seen(700);
    await press(EYES);
    await press("I had this done: Eye test");
    await press("When did you have it?: Today");
    const on = { value: "2020-03-01", precision: "day" as const };
    const done = ["a", "b"].map((id) => ({ id, on, test: null }));
    api.addCheckupDate.mockResolvedValue(all([checkup({ done })]));
    moved.placeOf = placeOf;
    moved.scrolledTo = [];
    await press("Save");
    await drawn();
    expect(words()).toMatch(/Eye test\nNo date yet\nSaved\./);
    // 12 dp above the name, and not above "Saved."
    expect(moved.scrolledTo.at(-1)).toBe(688);
    // Two dates are removed one after the other: the same words, but the page goes to them again.
    await press("Dates and changes: Eye test, Show");
    for (const [at, left] of [done.slice(1), []].entries()) {
      api.deleteCheckupDate.mockResolvedValue(all([checkup({ done: left })]));
      moved.scrolledTo = [];
      const remove = t("en", "checkups.done.removeFor", { date: "1 March 2020", name: "Eye test" });
      const [first] = root().findAll(
        ({ type, props }) => String(type) === "Pressable" && props.accessibilityLabel === remove,
      );
      await act(async () => first?.props.onPress());
      await press(t("en", "checkups.done.remove"));
      await drawn();
      expect(moved.scrolledTo.at(-1), `${at}`).toBe(688);
    }
  });

  it("has a form that says which checkup it is for, also when something is wrong", async () => {
    await show(<CheckupsScreen />, DETAILS);
    await seen(700);
    await press(EYES);
    await press("I had this done: Eye test");
    expect(words()).toMatch(/Eye test\nI had this done\nWhen did you have it\?/);
    const heading = root().find(
      ({ type, props }) =>
        String(type) === "Text" && props.accessibilityLabel === "I had this done: Eye test",
    );
    expect(heading.props.accessibilityRole).toBe("header");
    moved.placeOf = placeOf;
    await press("Save");
    await drawn();
    expect(words()).toContain("Fill in at least the year.");
    expect(moved.scrolledTo.at(-1)).toBe(688);
  });

  it("says if nobody knows whether it was saved, and keeps what was typed", async () => {
    api.addCheckupDate.mockImplementation(offline);
    await show(<CheckupsScreen />, DETAILS);
    await press(EYES);
    await press("I had this done: Eye test");
    await date("2020");
    await press("Save");
    expect(words()).toMatch(/We don't know if/);
    expect(field("When did you have it?: Year").props.value).toBe("2020");
  });

  it("says why the API refuses it, and keeps what was typed", async () => {
    api.addCheckupDate.mockImplementation(() => refuse(409, { error: "already_saved" }));
    await show(<CheckupsScreen />, DETAILS);
    await press(EYES);
    await press("I had this done: Eye test");
    await date("2020");
    await press("Save");
    expect(words()).toContain(t("en", "checkups.done.already"));
    expect(words()).toContain("I had this done");
  });
});

it("a next date that changes elsewhere stays while they type how often", async () => {
  await show(<CheckupsScreen />, DETAILS);
  await press(EYES);
  await press("Dates and changes: Eye test, Show");
  await press("What your doctor told you: Eye test");
  await type("Every how many months?", "6");
  const newer = checkup({ ownNextOn: "2090-01-02" });
  api.getCheckups.mockResolvedValue(all([newer]));
  await comeBack();
  expect(field("Every how many months?").props.value).toBe("6");
  api.changeCheckup.mockResolvedValue(all([{ ...newer, ownIntervalMonths: 6 }]));
  await press("Save");
  expect(api.changeCheckup).toHaveBeenCalledExactlyOnceWith({ checkup: "own", intervalMonths: 6 });
});

it("one of their own can be added, and only its name is needed", async () => {
  await openCheckups();
  await press("Add a checkup");
  await press("Save");
  expect(api.addCheckup).not.toHaveBeenCalled();
  await type("Name", " Skin check ");
  await type("Every how many months?", "0");
  await press("Save");
  expect(api.addCheckup).not.toHaveBeenCalled();
  await type("Every how many months?", "12");
  const skin = all([checkup({ name: "Skin check" })]);
  api.addCheckup.mockResolvedValue(skin);
  api.getCheckups.mockResolvedValue(skin);
  await press("Save");
  expect(api.addCheckup).toHaveBeenCalledExactlyOnceWith({
    ...{ name: "Skin check", intervalMonths: 12, nextOn: null, draftId: expect.any(String) },
  });
  expect(words()).toContain("Skin check");
});

it("a new one has a page of its own, and is said at the new one", async () => {
  await openCheckups();
  await press("Add a checkup");
  expect(words()).toMatch(/^Add your own checkup\n/);
  expect(words()).not.toContain("Eye test");
  await press("Cancel");
  expect(words()).toContain("Eye test");
  await press("Add a checkup");
  await type("Name", "Skin check");
  const skin = checkup({ id: "new", name: "Skin check" });
  api.addCheckup.mockResolvedValue(all([BY_RULE, checkup({}), skin]));
  // The answer to the change is enough, also if the list can't be loaded again.
  api.getCheckups.mockImplementation(offline);
  await press("Save");
  expect(isExpanded("Skin check, No date yet")).toBe(true);
  expect(words()).toMatch(/Skin check\nNo date yet\nThe checkup was added\./);
});

it("a new one that is sensitive is not opened or named", async () => {
  await openCheckups();
  await press("Add a checkup");
  await type("Name", "Secret test");
  const secret = checkup({ id: "new", name: "Secret test", isSensitive: true });
  api.addCheckup.mockResolvedValue(all([checkup({}), secret]));
  api.getCheckups.mockResolvedValue(all([checkup({}), secret]));
  await press("Save");
  expect(words()).toContain("The checkup was added.");
  expect(words()).not.toContain("Secret test");
  expect(button("Show this checkup")).toBeTruthy();
});

it("the questions about sexual health begin with no answer, and one can be taken back", async () => {
  const asked = "Are you sexually active?";
  const sexualHealth = { isOn: true, isSexuallyActive: null, hasHigherChance: null };
  api.getCheckups.mockResolvedValue(all([], { sexualHealth }));
  await show(<CheckupsScreen />, DETAILS);
  await press("Show: Sexual health");
  const chosen = () =>
    root().findAll(
      ({ type, props }) =>
        typeof type === "string" &&
        props.accessibilityRole === "radio" &&
        Boolean(props.accessibilityState?.checked),
    );
  expect(chosen()).toEqual([]);
  expect(() => button(`Take back my answer: ${asked}`)).toThrow();
  const yes = all([], { sexualHealth: { ...sexualHealth, isSexuallyActive: true } });
  api.chooseCheckups.mockResolvedValue(yes);
  await press(`${asked}: Yes`);
  expect(api.chooseCheckups).toHaveBeenLastCalledWith({ isSexuallyActive: true });
  expect(chosen()).toHaveLength(1);
  api.chooseCheckups.mockResolvedValue(all([], { sexualHealth }));
  await press(`Take back my answer: ${asked}`);
  expect(api.chooseCheckups).toHaveBeenLastCalledWith({ isSexuallyActive: null });
  expect(chosen()).toEqual([]);
});

it("an answer about sexual health is saved in sight of its question, below all the tests", async () => {
  const [active, chance] = [
    t("en", "checkups.sexual.active"),
    t("en", "checkups.sexual.chance"),
  ] as const;
  const theirs = checkup({ id: "s", name: "Made up test", section: "sexual", status: "due" });
  const none = { isOn: true, isSexuallyActive: null, hasHigherChance: null };
  const one = { ...none, isSexuallyActive: true };
  api.getCheckups.mockResolvedValue(all([theirs], { sexualHealth: none }));
  await show(<CheckupsScreen />, DETAILS);
  await seen(700);
  await press("Show: Sexual health");
  // The card begins at 100, and its questions stand far below, at 1500 and 1800.
  moved.placeOf = ({ children }) => {
    if ((children as { type?: unknown } | undefined)?.type === Said) return [1950, 48];
    const [first] = (Array.isArray(children) ? children : []) as {
      type?: unknown;
      props?: { label?: string };
    }[];
    if (first?.type !== OneChoice) return [100, 2400];
    return first.props?.label === chance ? [1800, 250] : [1500, 250];
  };
  const answers = [
    [`${active}: Yes`, one, active, 1488],
    [`${chance}: No`, { ...one, hasHigherChance: false }, chance, 1788],
    [`Take back my answer: ${chance}`, one, chance, 1788],
  ] as const;
  for (const [label, sexualHealth, asked, top] of answers) {
    api.chooseCheckups.mockResolvedValue(all([theirs], { sexualHealth }));
    moved.scrolledTo = [];
    await press(label);
    await drawn();
    expect(moved.scrolledTo.at(-1), label).toBe(top);
    // Once, below the question that was answered, and not above the tests.
    const parts = words().split(t("en", "checkups.sexual.saved"));
    expect(parts, label).toHaveLength(2);
    expect(parts[0]?.includes(chance), label).toBe(asked === chance);
    expect(parts[0], label).toContain(active);
  }
});

it("what was typed for a new one is covered when they leave, and kept", async () => {
  await openCheckups();
  await press("Add a checkup");
  await type("Name", "Secret test");
  const typed = () =>
    root().findAll(({ props }) => props.value === "Secret test" && props.onChangeText).length > 0;
  expect(typed()).toBe(true);
  await comeBack();
  expect(typed()).toBe(false);
  expect(words()).not.toContain("Add your own checkup");
  // It is the list, and not the page before it.
  expect(words()).toContain("Eye test");
  await press("Add a checkup");
  expect(field("Name").props.value).toBe("Secret test");
});

it("the arrow of the header leads from a new one back to the list, and keeps what was typed", async () => {
  await openCheckups();
  const androidBack = () =>
    act(async () => void (BackHandler as unknown as { press: () => boolean }).press());
  for (const back of [goBack, androidBack]) {
    await press("Add a checkup");
    await type("Name", "Skin check");
    await back();
    expect(words()).not.toContain("Add your own checkup");
    expect(words()).toMatch(/Tests and visits that can find a problem early\.[^]*Eye test/);
    await press("Add a checkup");
    expect(field("Name").props.value).toBe("Skin check");
    // Only this forgets it.
    await press("Cancel");
    await press("Add a checkup");
    expect(field("Name").props.value).toBe("");
    await goBack();
  }
  // From the list, the same arrow leads to the page before it.
  await goBack();
  expect(words()).not.toContain("Tests and visits that can find a problem early.");
});

it("the last line of an open group has no line of its own on the frame", async () => {
  const other = (id: string) => checkup({ id, name: `Test ${id}`, status: "not_applicable" });
  api.getCheckups.mockResolvedValue(all([other("a"), other("b")]));
  await show(<CheckupsScreen />, DETAILS);
  await press("Not suggested for you (2)");
  const [first, second] = root()
    .findByType(Lines)
    .findAll(({ type, props }) => String(type) === "View" && "style" in props)
    .filter(({ parent }) => parent?.type === Lines || parent?.parent?.type === Lines)
    .map(({ props }) => StyleSheet.flatten(props.style) ?? {});
  expect(first).toEqual({});
  expect(second).toMatchObject({ borderTopWidth: 1 });
  expect(second).not.toHaveProperty("borderBottomWidth");
});

it("a change that nobody knows of is not shown as a mistake, but a clear no is", async () => {
  await show(<CheckupsScreen />, DETAILS);
  await press(EYES);
  await press("Dates and changes: Eye test, Show");
  for (const [fails, isUnsure] of [
    [offline, true],
    [() => refuse(400, {}), false],
  ] as const) {
    api.changeCheckup.mockImplementation(fails);
    await press("Hide this checkup: Eye test");
    const said = root()
      .findAllByType(Problem)
      .filter(({ props }) => props.text);
    expect(said.map(({ props }) => props.isUnsure)).toEqual([isUnsure]);
  }
});

it("sexual health is not there until they turn it on", async () => {
  const theirs = checkup({ id: "s", name: "Made up test", section: "sexual", status: "due" });
  api.getCheckups.mockResolvedValue(all([theirs]));
  await show(<CheckupsScreen />, DETAILS);
  expect(words()).not.toContain("Made up test");
  const sexualHealth = { isOn: true, isSexuallyActive: null, hasHigherChance: null };
  api.chooseCheckups.mockResolvedValue(all([theirs], { sexualHealth }));
  await press("Show sexual health checkups");
  expect(api.chooseCheckups).toHaveBeenLastCalledWith({ isOn: true });
  expect(words()).toContain("Made up test");
  // Covered again when someone else may hold the phone, and when it is opened another time.
  await comeBack();
  expect(words()).not.toContain("Made up test");
  expect(words()).not.toContain("Are you sexually active?");
  api.getCheckups.mockResolvedValue(all([theirs], { sexualHealth }));
  await show(<CheckupsScreen />, DETAILS);
  expect(words()).toContain("Hidden, so that nobody next to you can read it.");
  expect(words()).not.toContain("Made up test");
  expect(tags()).toEqual([]);
  await press("Show: Sexual health");
  expect(words()).toContain("Made up test");
  api.chooseCheckups.mockImplementation(offline);
  await press("Are you sexually active?: Yes");
  expect(words()).toContain("We don't know if this was changed.");
  await press("Hide: Sexual health");
  expect(words()).not.toContain("Made up test");
});

// Most tests of the health questions are in me-account.test.tsx.
describe("the health questions", () => {
  const at = "2026-01-01T00:00:00.000Z";
  const mother = { id: "m", relative: "mother", condition: "breast", ageAtDiagnosis: 50 };
  const profile = (some: object = {}) => ({
    ...{ profileId: "p", answers: {}, familyHistory: [], seenScreens: [] },
    ...{ promptDismissedAt: null, endedAnswers: [] },
    ...some,
  });
  const CANCER = t("en", "health.cancer");
  const RELATIVES = t("en", "health.relatives");
  beforeEach(() => {
    api.getHealthProfile.mockResolvedValue(profile());
    for (const list of [api.listAllergies, api.listMedications, api.listConditions]) {
      list.mockResolvedValue([]);
    }
  });

  it("are seven rows that say what was answered, and one opens at a time", async () => {
    const smoking = { state: "answered", value: { status: "never" }, at };
    api.getHealthProfile.mockResolvedValue(profile({ answers: { smoking } }));
    await show(<HealthScreen />, DETAILS);
    const folds = () =>
      root()
        .findAll(({ type, props }) => String(type) === "Pressable" && !!props.accessibilityState)
        .filter(({ props }) => props.accessibilityState.expanded !== undefined);
    expect(folds()).toHaveLength(7);
    const open = () => folds().filter(({ props }) => props.accessibilityState.expanded);
    expect(open()).toHaveLength(1);
    const row = folds().find(({ props }) =>
      props.accessibilityLabel.startsWith(t("en", "health.smoking")),
    )?.props.accessibilityLabel as string;
    expect(row).not.toContain("Not answered");
    expect(words()).toContain("Not answered");
    await press(row);
    expect(open()).toHaveLength(1);
    expect(words()).not.toContain("Weight");
  });

  it("say nothing about cancer and relatives, not even whether they were answered", async () => {
    await show(<HealthScreen />, DETAILS);
    const nothing = words().split(CANCER)[1];
    const hadCancer = { state: "answered", value: "yes", at };
    api.getHealthProfile.mockResolvedValue(
      profile({ answers: { hadCancer }, familyHistory: [mother] }),
    );
    await show(<HealthScreen />, DETAILS);
    expect(words().split(CANCER)[1]).toBe(nothing);
  });

  it.each([
    ["Do you have any allergies?", "allergies", "AddAllergy", "Allergies"],
    ["Do you take any medications?", "medications", "AddMedication", "Medications"],
    ["Do you have any conditions?", "conditions", "AddCondition", "Conditions"],
  ] as const)(
    "begin with yes, which leads to where it is said: %s",
    async (asked, kind, add, list) => {
      const went = vi.spyOn(alone, "navigate");
      await show(<HealthScreen />, DETAILS);
      await press(`Answer: ${asked}`);
      // Before the other answers, and with what it does.
      const [before = ""] = words().split(t("en", `health.${kind}.none`));
      expect(before).toMatch(/Yes, I have some to add\nIf you [^]*That answers this question\.\n$/);
      await press("Yes, I have some to add");
      expect(went).toHaveBeenLastCalledWith(add, { kind });
      // Once there are some, their own list has more to say than the page with all of them.
      const some = { status: "active", verificationStatus: "confirmed" };
      for (const load of [api.listAllergies, api.listMedications, api.listConditions]) {
        load.mockResolvedValue([some, some]);
      }
      await show(<HealthScreen />, DETAILS);
      await press(`${list}, 2 in your records`);
      await press("Open my records");
      expect(went).toHaveBeenLastCalledWith(list, { kind });
    },
  );

  it("say what to do if nothing is chosen, at the answers and not as a reproach", async () => {
    await show(<HealthScreen />, DETAILS);
    for (const [label, needed] of [
      ["Sex at birth", "Choose an answer."],
      ["Organs you have", "Choose an answer."],
      ["Height", "Write a number, or choose one of the answers below."],
      ["Do you have any allergies?", "Choose an answer."],
    ]) {
      await press(`Answer: ${label}`);
      await press("Save");
      expect(words()).toContain(needed);
      expect(words()).not.toContain("You haven't changed anything.");
    }
    // Another unit is no answer either.
    await press("Allergies");
    await press("The basics, Not answered");
    await press("Answer: Height");
    await press("Use feet and inches");
    await press("Save");
    expect(words()).toContain("Write a number, or choose");
    expect(api.changeHealthProfile).not.toHaveBeenCalled();
  });

  it("just close if the saved answer stays as it is", async () => {
    const smoking = { state: "answered", value: { status: "never" }, at };
    api.getHealthProfile.mockResolvedValue(profile({ answers: { smoking } }));
    await show(<HealthScreen />, DETAILS);
    await press("Smoking, Never");
    await press("Change: Do you smoke, or did you?");
    await press("Save");
    expect(() => button("Save")).toThrow();
    expect(words()).not.toContain("You haven't changed anything.");
    expect(api.changeHealthProfile).not.toHaveBeenCalled();
  });

  it("say what is wrong with a height once, below feet and inches", async () => {
    await show(<HealthScreen />, { ...DETAILS, preferredUnits: "imperial" });
    await press("Answer: Height");
    expect(field("Feet").props.keyboardType).toBe("decimal-pad");
    expect(field("Feet").props.accessibilityHint).toBe("Height");
    await type("Feet", "9");
    await type("Inches", "30");
    await press("Save");
    const wrong = "Write a height from 1 ft 8 in to 9 ft 2 in.";
    expect(words().split(wrong)).toHaveLength(2);
    expect(field("Inches").props.accessibilityHint).toMatch(/^Write a height from 1.ft.8.in to/);
  });

  it("offer both ways out of a date in the same way", async () => {
    await show(<HealthScreen />, DETAILS);
    await press("Answer: Do you smoke, or did you?");
    await press("Do you smoke, or did you?: I used to");
    const out = ["I don't know", "I'd rather not say"].map((one) => `When did you stop?: ${one}`);
    const states = () => out.map((one) => button(one).props.accessibilityState.checked);
    for (const one of out) expect(button(one).props.accessibilityRole).toBe("checkbox");
    await press(out[0]!);
    expect(states()).toEqual([true, false]);
    await press(out[1]!);
    expect(states()).toEqual([false, true]);
  });

  it("ask only for the others once a relative is listed, and that can be left out", async () => {
    api.getHealthProfile.mockResolvedValue(profile({ familyHistory: [mother] }));
    await show(<HealthScreen />, DETAILS);
    await press(`Show: ${RELATIVES}`);
    expect(words()).toContain("And the others?\nYou can leave this out.");
    expect(words().split(RELATIVES)[1]).not.toMatch(/Has a parent|Not answered/);
    await press("Answer: And the others?");
    expect(button("And the others?: I don't know about the others")).toBeTruthy();
    api.getHealthProfile.mockResolvedValue(profile());
    await show(<HealthScreen />, DETAILS);
    await press(`Show: ${RELATIVES}`);
    expect(words()).toMatch(/Has a parent[^]*Not answered/);
  });

  it("cover them again when they leave the app", async () => {
    api.getHealthProfile.mockResolvedValue(profile({ familyHistory: [mother] }));
    await show(<HealthScreen />, DETAILS);
    await press(`Show: ${RELATIVES}`);
    expect(words()).toContain("Mother");
    await comeBack();
    expect(words()).not.toContain("Mother");
    expect(button(`Show: ${RELATIVES}`)).toBeTruthy();
  });

  it("ask before a relative is removed, and stay open after it", async () => {
    api.getHealthProfile.mockResolvedValue(profile({ familyHistory: [mother] }));
    await show(<HealthScreen />, DETAILS);
    await press(`Show: ${RELATIVES}`);
    const [change] = root().findAll(
      ({ type, props }) =>
        String(type) === "Pressable" && /^Change.*Mother/.test(props.accessibilityLabel ?? ""),
    );
    await press(change?.props.accessibilityLabel);
    const [remove] = root().findAll(
      ({ type, props }) =>
        String(type) === "Pressable" && /^Remove.*Mother/.test(props.accessibilityLabel ?? ""),
    );
    const labels = {
      change: t("en", "health.relatives.changeOne", { entry: "Mother: Breast cancer" }),
      remove: remove?.props.accessibilityLabel as string,
    };
    await press(labels.remove);
    // A short question, and below it what happens.
    expect(words()).toContain("Remove this entry?\nIt's deleted for good. You can't undo this.\n");
    expect(api.deleteFamilyHistory).not.toHaveBeenCalled();
    api.deleteFamilyHistory.mockImplementation(offline);
    await press("Remove");
    expect(words()).toContain(t("en", "health.relatives.removeUnsure"));
    const asked = api.getHealthProfile.mock.calls.length;
    await press("Look again");
    expect(api.getHealthProfile).toHaveBeenCalledTimes(asked + 1);
    expect(words()).not.toContain(t("en", "health.relatives.removeUnsure"));
    // It is still there, so they ask once more.
    await press(labels.change);
    await press(labels.remove);
    api.deleteFamilyHistory.mockResolvedValue(undefined);
    api.getHealthProfile.mockResolvedValue(profile());
    await press("Remove");
    expect(api.deleteFamilyHistory).toHaveBeenLastCalledWith("m");
    expect(words()).toContain(t("en", "health.relatives.removed"));
    expect(words()).not.toContain("Mother");
  });

  it("begin where the rows of other lists begin, also with very large text", async () => {
    await show(<HealthScreen />, DETAILS);
    const side = () =>
      StyleSheet.flatten(button(`Show: ${CANCER}`).props.style({ pressed: false }))
        .paddingHorizontal;
    expect(side()).toBe(16);
    await setPhone({ width: 360, fontScale: 1.6 });
    expect(side()).toBe(12);
  });

  it("have room for the largest text", async () => {
    api.getHealthProfile.mockResolvedValue(profile({ familyHistory: [mother] }));
    await show(<HealthScreen />, DETAILS);
    await setPhone({ width: 360, fontScale: 2 });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Answer: Height");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press(`Show: ${RELATIVES}`);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

describe("an answer about health", () => {
  it("is saved in sight of its question", async () => {
    const profile = { profileId: "p", answers: {}, familyHistory: [], endedAnswers: [] };
    api.getHealthProfile.mockResolvedValue(profile);
    for (const list of [api.listAllergies, api.listMedications, api.listConditions]) {
      list.mockResolvedValue([]);
    }
    await show(<HealthScreen />, DETAILS);
    await seen(700);
    await press("Answer: Do you smoke, or did you?");
    await press("Do you smoke, or did you?: Never");
    await drawn();
    api.changeHealthProfile.mockResolvedValue(profile);
    moved.placeOf = placeOf;
    moved.scrolledTo = [];
    await press("Save");
    await drawn();
    expect(words()).toContain("Saved.");
    expect(moved.scrolledTo.at(-1)).toBe(688);
  });
});

describe("the words", () => {
  const dates = datesIn("GB");
  it("say how often, and that a long time ago is no judgement", () => {
    expect(everyInWords(null, false)).toBeNull();
    expect(everyInWords({ from: 12, to: 12 }, false)).toMatch(/year/);
    expect(everyInWords({ from: 36, to: 60 }, false)).toMatch(/3.*5/);
  });
  it("break an address after a sign, and never inside of a word", () => {
    const address = "aao.org/adult-eye-evaluation";
    expect(addressToRead(address).split("\u200b")).toEqual([
      ...["aao.org/", "adult-", "eye-", "evaluation"],
    ]);
  });
  it("say when it was last and when it is next", () => {
    const on = { value: "2019", precision: "year" as const };
    const lines = timesInWords(
      checkup({ done: [{ id: "a", on, test: null }], next: "2999-01-02", nextFrom: "own_date" }),
      dates,
    );
    expect(lines[0]).toContain("2019");
    expect(lines[1]).toContain("2 January 2999");
    expect(lines).toHaveLength(3);
    expect(timesInWords(checkup({ status: "not_applicable" }), dates)).toEqual([]);
  });
});
