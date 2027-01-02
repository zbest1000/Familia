// The period calendar: turning it on, the month, writing a day down, past cycles, and that nothing
// of it is where the person did not ask for it.

import { CountryCode } from "@familia/domain";
import { FamiliaClient } from "@familia/sdk";
import { AccessibilityInfo, BackHandler, Platform, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MainNavigator } from "../src/navigation/MainNavigator";
import { unsavedDays } from "../src/screens/cycle/drafts";
import { EstimateLead, useRange } from "../src/screens/cycle/Estimates";
import { hasNote, looksOf, marksOf, placeOf, weekStartIn } from "../src/screens/cycle/month-looks";
import { fitsWeek, Meaning, MonthHead, Text, Week, Weeks } from "../src/ui";
import { colors } from "../src/ui/looks";
import { grownBy } from "../src/ui/phone";

import {
  button,
  close,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  show,
  turnOn,
  words,
} from "./helpers";
import { NodeLocale } from "./like-the-phone";

import type { CycleAnswers, CycleCalendar, CycleDay } from "@familia/domain";
import type { ReactTestInstance } from "react-test-renderer";

const { api, window } = vi.hoisted(() => ({
  api: {
    getCycle: vi.fn(),
    getCycleSettings: vi.fn(),
    changeCycleSettings: vi.fn(),
    saveCycleDay: vi.fn(),
    deleteCycleDay: vi.fn(),
    deleteAllCycleDays: vi.fn(),
    pregnancyOnHome: async () => null,
    getHealthProfile: async () => ({ answers: {}, familyHistory: [] }),
    getMedicationDay: async () => ({ doses: [], medications: [] }),
    ...Object.fromEntries(
      [
        "listConditions",
        "listMedications",
        "listAllergies",
        "listImmunizations",
        "listVisits",
        "listLabResults",
      ].map((list) => [list, async () => []]),
    ),
  },
  window: { width: 390, height: 844, scale: 3, fontScale: 1 },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));
vi.mock("react-native", async (original) => ({
  ...(await original<object>()),
  useWindowDimensions: () => window,
}));

const said = vi.spyOn(AccessibilityInfo, "announceForAccessibility");

/** What there is at the API. The calls below change it, as the real ones do. */
let there: CycleCalendar;
let version = 0;

const day = (date: string, some: Partial<CycleAnswers> = {}): CycleDay => ({
  ...{ id: `id-${date}`, date, updatedAt: `v${++version}` },
  ...{ bleeding: null, body: [], mood: [], pain: null, ...some },
});
const put = (one: CycleDay) => {
  there.days = [...there.days.filter(({ date }) => date !== one.date), one];
  there.hasDays = true;
  return one;
};
/** The first and the last day of three periods, 28 days apart. */
const THREE_PERIODS = [
  ...["2026-10-17", "2026-10-21", "2026-11-14", "2026-11-18", "2026-12-12", "2026-12-16"],
].map((date) => day(date, { bleeding: "medium" }));

/** An answer that is an error, as the client gives it. */
async function refusal(status: number, body: object = {}): Promise<unknown> {
  const client = new FamiliaClient({
    baseUrl: "https://api.example.com",
    fetch: async () => new Response(JSON.stringify(body), { status }),
  });
  return client.changeCycleSettings({}).catch((err: unknown) => err);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T12:00:00") });
  Object.assign(window, { width: 390, fontScale: 1 });
  there = { on: true, showOnHome: false, days: [], hasDays: false };
  api.getCycle.mockImplementation(async () => ({ ...there, days: there.on ? there.days : [] }));
  api.getCycleSettings.mockImplementation(async () => there);
  api.changeCycleSettings.mockImplementation(async (change) => Object.assign(there, change));
  api.saveCycleDay.mockImplementation(async ({ ifUpdatedAt: _, date, ...answers }) =>
    put(day(date, answers)),
  );
  api.deleteCycleDay.mockImplementation(async (id) => {
    there.days = there.days.filter((one) => one.id !== id);
  });
  api.deleteAllCycleDays.mockImplementation(async () => {
    there.days = [];
    there.hasDays = false;
  });
});
afterEach(async () => {
  await close();
  vi.clearAllMocks();
  vi.useRealTimers();
});

const ROW = "Period calendar";
/** Opens it from Records. */
async function open(me: { country?: "US" | "GB"; testersOnly?: boolean } = {}) {
  await show(<MainNavigator />, { country: "US", ...me });
  await press("Records");
  await press(ROW);
}
const back = () =>
  act(async () => void (BackHandler as unknown as { press: () => boolean }).press());
const isOn = (label: string) => button(label).props.accessibilityState.checked === true;
/** Everything that a screen reader says of the days, in the order of the screen. */
const labels = () =>
  root()
    .findAll((node) => typeof node.type === "string" && node.props.accessibilityLabel)
    .map((node) => String(node.props.accessibilityLabel));

describe("turning it on and off", () => {
  it("is off until they turn it on, and says that nobody else sees it", async () => {
    there.on = false;
    await open();
    expect(words()).toContain("Do you want a period calendar?");
    expect(words()).toContain("Only you see this.");
    expect(words()).not.toMatch(/Estimates|December 2026|Delete all/);
    await press("Turn it on");
    expect(api.changeCycleSettings).toHaveBeenCalledWith({ on: true });
    expect(words()).toContain("December 2026");
    expect(words()).toContain("There is no estimate yet.");
    expect(words()).toContain("Estimates can be wrong. Don't use them as birth control.");
  });

  it("can be turned off again, which keeps the entries and hides them", async () => {
    THREE_PERIODS.forEach(put);
    await open();
    await press("Settings");
    await press("Turn off the calendar");
    expect(words()).toContain("Your earlier entries are still saved.");
    expect(words()).not.toContain("December 2026");
  });

  it("says so if a change can't be saved", async () => {
    await open();
    await press("Settings");
    api.changeCycleSettings.mockRejectedValue(new Error("offline"));
    await press("Show it on Home");
    expect(words()).toContain("We couldn't change this. Try again.");
    expect(isOn("Show it on Home")).toBe(false);
    api.changeCycleSettings.mockResolvedValue({});
    there.showOnHome = true;
    await press("Show it on Home");
    expect(isOn("Show it on Home")).toBe(true);
    expect(words()).not.toContain("We couldn't change this.");
  });

  it("deletes everything only after a second question, also what was not saved", async () => {
    THREE_PERIODS.forEach(put);
    await open();
    await press("Add something for today");
    await press("Mood: Sad");
    await back();
    expect(words()).toContain("December 20 isn't saved yet\nOpen it to save it.");
    await press("Settings");
    await press("Delete all entries");
    expect(words()).toContain("Delete everything in this calendar?");
    expect(api.deleteAllCycleDays).not.toHaveBeenCalled();
    // Back answers no, and stays on the screen.
    await back();
    expect(words()).not.toContain("Delete everything in this calendar?");
    expect(words()).toContain("December 2026");
    await press("Delete all entries");
    api.deleteAllCycleDays.mockRejectedValueOnce(new Error("offline"));
    await press("Delete all entries");
    // No answer came: they may be deleted, so it doesn't say that they are not.
    expect(words()).toContain("We don't know if it was deleted.");
    expect(words()).not.toContain("We couldn't delete it.");
    api.deleteAllCycleDays.mockRejectedValueOnce(await refusal(400));
    await press("Delete all entries");
    expect(words()).toContain("We couldn't delete it. Try again.");
    expect(() => button("Look again")).toThrow();
    await press("Delete all entries");
    expect(words()).toContain("All entries are deleted.");
    expect(words()).not.toMatch(/isn't saved yet|Delete all entries/);
  });

  it("says only what was done last, in one line at the top", async () => {
    const DELETED = "All entries are deleted.";
    const SAVED = "December 20 is saved.";
    const saveToday = async () => {
      await press("Add something for today");
      await press("Mood: Sad");
      await press("Save this day");
    };
    const deleteAll = async () => {
      await press("Settings");
      await press("Delete all entries");
      await press("Delete all entries");
    };
    await open();
    await saveToday();
    expect(words()).toContain(SAVED);
    said.mockClear();
    await deleteAll();
    expect(words()).toMatch(/Only you see this\.\nAll entries are deleted\./);
    expect(words()).not.toContain("is saved");
    expect(said.mock.calls).toEqual([[DELETED]]);
    await saveToday();
    expect(words()).toMatch(/Only you see this\.\nDecember 20 is saved\./);
    expect(words()).not.toContain(DELETED);
    // Until they leave the page, and not again after that.
    await deleteAll();
    await press("Add something for today");
    said.mockClear();
    await back();
    expect(words()).not.toMatch(/is saved|are deleted/);
    expect(said).not.toHaveBeenCalled();
  });

  it("does not say again that a day is saved when it is turned off", async () => {
    await open();
    await press("Add something for today");
    await press("Mood: Sad");
    await press("Save this day");
    said.mockClear();
    await press("Settings");
    await press("Turn off the calendar");
    expect(words()).toContain("Do you want a period calendar?");
    expect(words()).not.toContain("is saved.");
    expect(said).not.toHaveBeenCalledWith("December 20 is saved.");
  });

  it("says so if it can't be loaded, and never that it is off or empty", async () => {
    api.getCycle.mockRejectedValue(new Error("offline"));
    await open();
    expect(words()).toContain("We couldn't load your calendar.");
    expect(words()).not.toMatch(/Do you want|December 2026/);
    api.getCycle.mockResolvedValue(there);
    await press("Try again");
    expect(words()).toContain("December 2026");
  });
});

describe("the month", () => {
  it("says each day with its day of the week and all that it shows", async () => {
    THREE_PERIODS.forEach(put);
    put(day("2026-12-18", { mood: ["calm"] }));
    await open({ testersOnly: true });
    expect(labels()).toContain("Saturday, December 12, 2026, period");
    expect(labels()).toContain("Friday, December 18, 2026, you added something");
    expect(labels()).toContain("Sunday, December 20, 2026, today");
    expect(labels()).toContain(
      "Monday, December 21, 2026, estimated day you may be able to get pregnant",
    );
    // A day to come can be read, but not opened.
    expect(() => button("Friday, December 25, 2026")).toThrow();
    await press("Month after");
    expect(said).toHaveBeenLastCalledWith("January 2027");
    expect(labels()).toContain("Saturday, January 9, 2027, estimated period");
    expect(labels()).toContain("Wednesday, January 13, 2027, estimated period");
    expect(labels()).toContain("Thursday, January 14, 2027");
    await press("Go to today");
    expect(words()).toContain("December 2026");
  });

  it("begins the week as in their country", async () => {
    const firstOf = () =>
      root().find(
        (node) =>
          node.props.importantForAccessibility === "no-hide-descendants" &&
          node.findAllByType("Text" as never).length === 7,
      );
    const letters = () =>
      firstOf()
        .findAllByType("Text" as never)
        .map((node) => String(node.props.children))
        .join("");
    await open({ country: "US" });
    expect(letters()).toBe("SMTWTFS");
    await open({ country: "GB" });
    expect(letters()).toBe("MTWTFSS");
  });

  it("everything in it has a name and is large enough", async () => {
    THREE_PERIODS.forEach(put);
    await open();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Saturday, December 12, 2026, period");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  /** The days that are drawn, week by week: each with its number and the styles of its ground. */
  const flat = (style: unknown): Record<string, unknown> =>
    Array.isArray(style)
      ? Object.assign({}, ...style.map(flat))
      : ((style as Record<string, unknown> | null) ?? {});
  const drawn = (label: string) => {
    const [cell] = root().findAll(
      (node) => typeof node.type === "string" && node.props.accessibilityLabel === label,
    );
    const [ground] = cell?.findAll((node) => typeof node.type === "string" && node !== cell) ?? [];
    return flat(ground?.props.style);
  };

  it("draws each sign in a form of its own, and days beside each other as one band", async () => {
    THREE_PERIODS.forEach(put);
    for (const date of ["2026-12-13", "2026-12-14", "2026-12-15"]) {
      put(day(date, { bleeding: "medium" }));
    }
    await open({ testersOnly: true });
    // A Saturday ends its week, and the band goes on in the next one.
    const alone = drawn("Saturday, December 12, 2026, period");
    expect(alone.borderRadius).toBeGreaterThan(0);
    const [first, middle, last] = [
      "Sunday, December 13",
      "Monday, December 14",
      "Wednesday, December 16",
    ].map((name) => drawn(`${name}, 2026, period`));
    expect(first?.borderTopLeftRadius).toBeGreaterThan(0);
    expect(first).toMatchObject({ marginRight: 0 });
    expect(first?.borderTopRightRadius).toBeUndefined();
    expect(middle).toMatchObject({ marginHorizontal: 0 });
    expect(last?.borderTopRightRadius).toBeGreaterThan(0);
    expect(last).toMatchObject({ marginLeft: 0 });
    // Without a color: a solid ground, a solid edge, and a dashed one.
    expect(first?.borderWidth).toBeUndefined();
    const fertile = drawn(
      "Monday, December 21, 2026, estimated day you may be able to get pregnant",
    );
    expect(fertile).toMatchObject({ borderWidth: 1 });
    expect(fertile.borderStyle).toBeUndefined();
    await press("Month after");
    const estimated = drawn("Saturday, January 9, 2027, estimated period");
    expect(estimated).toMatchObject({ borderStyle: "dashed", borderWidth: 1.5 });
    expect(estimated.backgroundColor).toBeUndefined();
  });

  /** The disc of today with its number, inside of the day with this name. */
  const sunIn = (label: string) =>
    root()
      .findAll((node) => typeof node.type === "string" && node.props.accessibilityLabel === label)
      .flatMap((cell) => cell.findAll((node) => typeof node.type === "string"))
      .map((node) => flat(node.props.style))
      .find(({ backgroundColor }) => backgroundColor === colors.sun);

  it("draws both edges of a day that is estimated for both", async () => {
    // Cycles of 60 and 21 days: so unequal that both estimates meet.
    for (const date of ["2026-09-20", "2026-11-19", "2026-12-10"]) {
      put(day(date, { bleeding: "medium" }));
    }
    await open({ testersOnly: true });
    await press("Month after");
    const both = labels().filter((label) => /estimated period, estimated day you may/.test(label));
    expect(both).not.toEqual([]);
    const label = String(both[0]);
    expect(drawn(label)).toMatchObject({ borderStyle: "dashed", borderWidth: 1.5 });
    const [cell] = root().findAll(
      (node) => typeof node.type === "string" && node.props.accessibilityLabel === label,
    );
    const within = cell
      ?.findAll((node) => typeof node.type === "string")
      .map((node) => flat(node.props.style))
      .find(({ position }) => position === "absolute");
    // A solid edge, clear of the dashed one on every side.
    expect(within).toMatchObject({ borderWidth: 1, top: 2, bottom: 2, left: 2, right: 2 });
    expect(within?.borderStyle).toBeUndefined();
  });

  it("draws today as a disc with a ring, dark on a plain day and white on a period", async () => {
    await open();
    const plain = "Sunday, December 20, 2026, today";
    expect(sunIn(plain)).toMatchObject({ borderWidth: 2, borderColor: colors.sunRing });
    expect(sunIn("Saturday, December 19, 2026")).toBeUndefined();
    put(day("2026-12-20", { bleeding: "medium" }));
    await open();
    const onPeriod = `${plain}, period`;
    expect(sunIn(onPeriod)).toMatchObject({ borderWidth: 2, borderColor: colors.page });
    // Behind it the day is still solid, without an edge.
    expect(drawn(onPeriod).borderWidth).toBeUndefined();
    expect(drawn(onPeriod).backgroundColor).toBeTruthy();
  });

  it("has one sun on the page: what the signs mean shows only its ring", async () => {
    await open();
    const suns = root()
      .findAll((node) => typeof node.type === "string")
      .filter(({ props }) => flat(props.style).backgroundColor === colors.sun);
    expect(suns).toHaveLength(1);
    const [today] = root().findAll((node) => node.type === Meaning && node.props.look.isToday);
    const ring = today
      ?.findAll((node) => typeof node.type === "string")
      .map(({ props }) => flat(props.style))
      .find(({ borderColor }) => borderColor === colors.sunRing);
    expect(ring?.borderWidth).toBe(2);
    expect(ring?.backgroundColor).toBeUndefined();
  });

  it("says what a tap does, and draws the days to come softer, which can't be chosen", async () => {
    await open();
    expect(words()).toContain("Tap a day to add something.");
    expect(() => button("Monday, December 21, 2026")).toThrow();
    const numberOf = (label: string) => {
      const [cell] = root().findAll(
        (node) => typeof node.type === "string" && node.props.accessibilityLabel === label,
      );
      return flat(cell?.findAllByType("Text" as never)[0]?.props.style).color;
    };
    expect(numberOf("Monday, December 21, 2026")).toBe(colors.textSoft);
    expect(numberOf("Saturday, December 19, 2026")).not.toBe(colors.textSoft);
    expect(numberOf("Sunday, December 20, 2026, today")).not.toBe(colors.textSoft);
  });

  it.each([0.85, 1, 1.25])(
    "has the same room for the way back in each month (%s)",
    async (scale) => {
      Object.assign(window, { width: 360, fontScale: scale });
      await open();
      const room = () =>
        root()
          .findByType(MonthHead)
          .findAll((node) => typeof node.type === "string")
          .map((node) => flat(node.props.style))
          // The arrows have a height, and no least one.
          .find(({ minHeight }) => minHeight !== undefined)?.minHeight;
      const here = room();
      // The words of the button, the room above and below them, and the line under them.
      expect(here).toBeGreaterThanOrEqual(Math.max(48, 24 * scale + 17));
      await press("Month before");
      expect(button("Go to today")).toBeTruthy();
      expect(room()).toBe(here);
    },
  );

  it("has the way back below the days with large text, where it moves none of them", async () => {
    Object.assign(window, { width: 360, fontScale: 1.29999995 });
    await open();
    const head = () =>
      root()
        .findByType(MonthHead)
        .findAllByType("Pressable" as never);
    expect(head()).toHaveLength(2);
    await press("Month before");
    expect(head()).toHaveLength(2);
    expect(words().indexOf("Go to today")).toBeGreaterThan(words().indexOf("30"));
    await press("Go to today");
    expect(() => button("Go to today")).toThrow();
  });

  it("is always six weeks high, so that nothing moves from month to month", async () => {
    await open();
    /** How high the room for the weeks is at least, and each week in it. */
    const heights = () => {
      const [room, ...inside] = root()
        .findByType(Weeks)
        .findAll((node) => typeof node.type === "string")
        .map(({ props: { style } }) => (typeof style === "function" ? style({}) : style))
        .map((style) => flat(style).minHeight);
      const days = [...new Set(inside.filter((high) => high !== undefined))];
      return {
        room: Number(room),
        days: days.map(Number),
        weeks: root().findAllByType(Week).length,
      };
    };
    const before = heights().room;
    const weeks = new Set<number>();
    // February 2026 has four or five weeks, and August 2026 has six.
    for (let month = 12; month > 1; month--) {
      const now = heights();
      expect(now.room).toBe(before);
      // Every day is as high as the others, and six weeks of them fit into the room.
      expect(now.days).toEqual([before / 6]);
      weeks.add(now.weeks);
      await press("Month before");
    }
    expect(Math.max(...weeks)).toBe(6);
    expect(weeks.size).toBeGreaterThan(1);
  });

  it("stands close enough for the week of today to be above the button on a small phone", async () => {
    Object.assign(window, { width: 360 });
    // Today is in the fifth week.
    vi.setSystemTime(new Date("2026-12-29T12:00:00"));
    THREE_PERIODS.forEach(put);
    await open();
    const gapOf = (node: ReactTestInstance | null | undefined) =>
      Number(flat(node?.props.style).gap ?? 0);
    /** The nearest part of the page around it that has room between what is in it. */
    const around = (node: ReactTestInstance | null): ReactTestInstance | null =>
      !node || (typeof node.type === "string" && gapOf(node) > 0) ? node : around(node.parent);
    const head = root().findByType(MonthHead);
    const month = around(head.parent);
    const all = around(month?.parent ?? null);
    const lead = root().findByType(EstimateLead);
    const inLead = lead.findAll((node) => typeof node.type === "string")[0];
    const weeks = around(root().findByType(Weeks).parent);
    const room = Number(
      head
        .findAll((node) => typeof node.type === "string")
        .map((node) => flat(node.props.style).minHeight)
        .find((high) => high !== undefined),
    );
    // The bars above it, the title with its line, and then the page, by the heights of its letters.
    const clock = 24 + 56;
    const title = 16 + 34 + 8 + 24 + 20;
    const estimate = 24 + 4 + 42 + gapOf(inLead) + 2 * 24;
    const top = clock + title + estimate + gapOf(all) + 48 + room - 8 - 4;
    const days = top + Number(flat(weeks?.props.style).marginTop) + 18 + 4;
    // A phone 808 high, without the button and the line for going back.
    expect(days + 5 * 52).toBeLessThanOrEqual(808 - 101);
  });

  describe("when it opens, and when they come back from a day", () => {
    /** Draws it on a phone that shows so much of it, and says how far it moved by itself. */
    async function place(
      {
        week,
        legend,
        head = 100,
        ...tops
      }: {
        week: number;
        legend: number;
        head?: number;
        /** Where these begin, if they are there. */
        said?: number;
        notSaved?: number;
        lead?: number;
        month?: number;
      },
      seen: number,
    ) {
      const inFront = (type: string) =>
        root()
          .findAll((node) => String(node.type) === type)
          .filter(({ props }) => props.onLayout);
      const nameOf = ({ children }: Record<string, unknown>) =>
        (children as { type?: { name?: string } } | undefined)?.type?.name;
      const { said: saidTop = 120, notSaved = 120, lead = 120, month = 280 } = tops;
      const places = new Map<string | undefined, [number, number]>([
        ["Legend", [legend - 60, 60]],
        ["Days", [week - 52, 52]],
        ["Said", [saidTop, 48]],
        ["Rows", [notSaved, 64]],
        ["EstimateLead", [lead, 140]],
        ["MonthHead", [month, 90]],
      ]);
      moved.placeOf = (props) => places.get(nameOf(props)) ?? [16, 34];
      moved.scrolledTo = [];
      await act(async () => {
        const page = root().findByType(MonthHead);
        let at = page.parent;
        while (at && String(at.type) !== "ScrollView") at = at.parent;
        const heads = at?.findAll(
          (node) => String(node.type) === "View" && node.props.style?.[0]?.marginBottom === 20,
        );
        heads?.[0]?.props.onLayout({ nativeEvent: { layout: { y: 0, height: head } } });
        at?.props.onLayout({ nativeEvent: { layout: { height: seen } } });
        at?.props.onContentSizeChange();
      });
      expect(inFront("ScrollView").length).toBeGreaterThan(0);
      return moved.scrolledTo.at(-1) ?? 0;
    }

    it("has the week of today in sight, with what the signs mean if there is room", async () => {
      THREE_PERIODS.forEach(put);
      await open();
      // Everything has room.
      expect(await place({ week: 500, legend: 580 }, 600)).toBe(0);
      // It has if the title goes, all of it. The header says it then.
      expect(await place({ week: 570, legend: 640 }, 600)).toBe(100);
      // What the signs mean would take too much. The week is in sight already.
      expect(await place({ week: 570, legend: 800 }, 600)).toBe(0);
      // The title isn't enough: from the beginning of the estimate, with what it is about.
      expect(await place({ week: 720, legend: 800, lead: 160 }, 600)).toBe(160 - 12);
      // Nor is that: from the name of the month, and never from the middle of the estimate.
      expect(await place({ week: 850, legend: 1000 }, 600)).toBe(280 - 12);
      // On a very low screen not even that. The week itself is what they come for.
      expect(await place({ week: 900, legend: 1000 }, 600)).toBe(900 - 52);
    });

    it("never moves past what was just saved, also if the week of today has no room then", async () => {
      await open();
      await press("Saturday, December 19, 2026");
      await press("Light");
      await press("Save this day");
      expect(words()).toContain("December 19 is saved.");
      // The head is enough, and what was saved is below it.
      expect(await place({ week: 690, legend: 900 }, 600)).toBe(100);
      // At 200 %, with today in the fifth week.
      expect(await place({ week: 850, legend: 1000, lead: 230, month: 400 }, 600)).toBe(0);
      // A month of six weeks, on a small phone.
      expect(await place({ week: 719, legend: 800, lead: 190, month: 330 }, 600)).toBe(0);
    });

    it("never moves past a day that is not saved", async () => {
      await open();
      await press("Saturday, December 19, 2026");
      await press("Light");
      await back();
      expect(words()).toContain("December 19 isn't saved yet");
      expect(await place({ week: 850, legend: 1000, lead: 230, month: 400 }, 600)).toBe(0);
    });

    it("stays where they moved it", async () => {
      await open();
      await act(async () => {
        for (const { props } of root().findAll((node) => String(node.type) === "ScrollView")) {
          props.onScrollBeginDrag?.();
        }
      });
      expect(await place({ week: 900, legend: 1000 }, 600)).toBe(0);
    });

    it("stays at its title for someone who listens", async () => {
      await open();
      await turnOn("screenReaderChanged");
      expect(await place({ week: 900, legend: 1000 }, 600)).toBe(0);
    });

    it("goes there again after a day is saved", async () => {
      await open();
      await place({ week: 570, legend: 640 }, 600);
      // Long after it opened.
      vi.setSystemTime(Date.now() + 60_000);
      await press("Saturday, December 19, 2026");
      await press("Light");
      moved.scrolledTo = [];
      await press("Save this day");
      expect(words()).toContain("December 19 is saved.");
      expect(moved.scrolledTo.at(-1)).toBe(100);
    });
  });

  it("has what the signs mean close below the last week, and the empty room after it", async () => {
    await open();
    const [room] = root()
      .findByType(Weeks)
      .findAll((node) => typeof node.type === "string");
    const parts = () =>
      (room?.children ?? []).filter((one): one is ReactTestInstance => typeof one !== "string");
    const has = (one: ReactTestInstance | undefined, type: unknown) =>
      (one?.findAllByType(type as never).length ?? 0) > 0;
    // December 2026 has five weeks: then the signs, and the room of one week.
    expect(
      parts().map((one) => (has(one, Week) ? "week" : has(one, Meaning) ? "signs" : "")),
    ).toEqual([...Array<string>(5).fill("week"), "signs", ""]);
    const high = Number(flat(room?.props.style).minHeight) / 6;
    expect(flat(parts().at(-1)?.props.style).height).toBe(high);
  });

  it("the disc of today never touches the edge of a period, with any size of text", async () => {
    put(day("2026-12-20", { bleeding: "medium" }));
    for (const fontScale of [1, 1.3, 2]) {
      Object.assign(window, { width: 360, fontScale });
      await open();
      const { width } = sunIn("Sunday, December 20, 2026, today, period") ?? {};
      // The block has 1 dp less at its ends than the day.
      expect(Number(width)).toBeLessThanOrEqual((360 - 16) / 7 - 1 - 2 * 3);
      expect(Number(width)).toBeGreaterThanOrEqual(30);
      await close();
    }
  });

  it.each([
    ["ios", 26],
    ["android", 33],
    ["android", 36],
  ])("the number of today fits in its disc on %s %s", async (os, version) => {
    const before = { ...Platform };
    Object.assign(Platform, { OS: os, Version: version });
    try {
      for (const width of [324, 360, 375, 390]) {
        for (const fontScale of [1, 1.3, 2, 2.14]) {
          Object.assign(window, { width, fontScale });
          if (!fitsWeek(width, fontScale)) continue;
          await open();
          const label = "Sunday, December 20, 2026, today";
          const { width: disc, borderWidth } = sunIn(label) ?? {};
          const [cell] = root().findAll(
            (node) => typeof node.type === "string" && node.props.accessibilityLabel === label,
          );
          const letters = Number(
            flat(cell?.findAllByType("Text" as never)[0]?.props.style).fontSize,
          );
          // "29" in Mona Sans SemiBold is 1.189 times as wide as its letters are high.
          expect(1.19 * grownBy(fontScale, letters)).toBeLessThanOrEqual(
            Number(disc) - 2 * Number(borderWidth),
          );
          // Still nearly as large as the others.
          expect(letters).toBeGreaterThanOrEqual(13);
          await close();
        }
      }
    } finally {
      Object.assign(Platform, before);
    }
  });

  it("explains only the signs of this month", async () => {
    THREE_PERIODS.forEach(put);
    await open({ testersOnly: true });
    expect(words()).toContain("Period you entered");
    expect(words()).toContain("Estimated days you may be able to get pregnant");
    expect(words()).not.toMatch(/Estimated next period|You added something/);
    await press("Month after");
    expect(words()).toContain("Estimated next period");
    expect(words()).not.toMatch(/Period you entered|Estimated days|You added something/);
    await press("Month after");
    expect(words()).not.toMatch(/Estimated next period|Period you entered/);
  });

  it("begins with the estimate, and what it is not good for stands directly below", async () => {
    THREE_PERIODS.forEach(put);
    await open();
    expect(words()).toContain(
      "Your next period may start around\nJanuary 9\nEstimates can be wrong. Don't use them as birth control.",
    );
    expect(labels()).toContain("Your next period may start around January 9");
    expect(words().indexOf("birth control")).toBeLessThan(words().indexOf("December 2026"));
  });

  it("is still a grid at 200 % on a small phone, with the month on two lines", async () => {
    Object.assign(window, { width: 360, fontScale: 2 });
    THREE_PERIODS.forEach(put);
    await open();
    expect(words()).toContain("December\n2026");
    expect(button("Saturday, December 12, 2026, period")).toBeTruthy();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("is a list in words when the text is too large for seven days in a row", async () => {
    Object.assign(window, { fontScale: 3 });
    THREE_PERIODS.forEach(put);
    await open();
    expect(words()).toMatch(
      /newest first\nSunday, December 20, 2026\ntoday\nSaturday, December 19/,
    );
    expect(words()).toContain("Saturday, December 12, 2026\nperiod");
    expect(words()).not.toContain("December 21, 2026");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Month after");
    expect(words()).toContain("None of these days is here yet.");
    await press("Month before");
    await press("Saturday, December 12, 2026, period");
    expect(isOn("Bleeding: Medium")).toBe(true);
  });
});

describe("what no doctor has reviewed", () => {
  it("is there in a test version, with its source", async () => {
    THREE_PERIODS.forEach(put);
    await open({ testersOnly: true });
    expect(labels()).toContain("Your next period may start around January 9");
    expect(words()).toContain(
      "You may be able to get pregnant from December 21 to 28, 2026.\nEstimates can be wrong. Don't use them as birth control.",
    );
    expect(words()).toContain("Not yet reviewed by a doctor.");
    expect(words()).toContain("World Health Organization");
    expect(words()).toContain("Estimated days you may be able to get pregnant");
  });

  // Undefined: an API that doesn't know the question yet.
  it.each([false, undefined])("is nowhere in any other version (%s)", async (testersOnly) => {
    THREE_PERIODS.forEach(put);
    await open({ testersOnly } as never);
    expect(labels()).toContain("Your next period may start around January 9");
    expect(words()).not.toMatch(/pregnant|reviewed|World Health/);
    expect(labels().join()).not.toContain("pregnant");
    await press("Your cycles, What your entries add up to");
    expect(words()).toContain("Your next period may be from January 9 to 13, 2027.");
    expect(words()).not.toMatch(/pregnant|reviewed|World Health/);
  });
});

describe("one day", () => {
  it("is written down, changed and deleted", async () => {
    await open();
    await press("Saturday, December 12, 2026");
    expect(words()).toMatch(/^Saturday\nDecember 12, 2026\n/);
    await press("Save this day");
    expect(words()).toContain("Nothing is chosen yet.");
    expect(api.saveCycleDay).not.toHaveBeenCalled();
    for (const one of ["Mood: Sad", "Mood: Calm", "Body: Tired", "Bleeding: Medium"]) {
      await press(one);
    }
    // One answer about bleeding, and a second tap takes one back.
    await press("Bleeding: Heavy");
    expect(isOn("Bleeding: Medium")).toBe(false);
    await press("Body: Tired");
    await press("Pain, from 0 to 10: 0 No pain");
    await press("Save this day");
    expect(api.saveCycleDay).toHaveBeenCalledWith({
      ...{ date: "2026-12-12", bleeding: "heavy", body: [], mood: ["calm", "sad"], pain: 0 },
      ifUpdatedAt: null,
    });
    // Back at the month, which has it.
    expect(said).toHaveBeenLastCalledWith("December 12 is saved.");
    expect(words()).toMatch(/Only you see this\.\nDecember 12 is saved\./);
    expect(words()).toContain("December 2026");
    // With all that it shows: the band and the dot.
    await press("Saturday, December 12, 2026, period, you added something");
    expect(isOn("Bleeding: Heavy") && isOn("Mood: Sad")).toBe(true);
    // Spotting is not a period.
    await press("Bleeding: Spotting");
    const seen = there.days[0]?.updatedAt;
    await press("Save this day");
    expect(api.saveCycleDay).toHaveBeenLastCalledWith(
      expect.objectContaining({ bleeding: "spotting", ifUpdatedAt: seen }),
    );
    await press("Saturday, December 12, 2026, you added something");
    await press("Delete this day");
    expect(words()).toContain("Delete what you added for this day?");
    await press("Delete this day");
    // On the page of a whole month "this day" would say nothing.
    expect(said).toHaveBeenLastCalledWith("What you added for December 12 is deleted.");
    expect(words()).toContain("What you added for December 12 is deleted.");
    expect(button("Saturday, December 12, 2026")).toBeTruthy();
  });

  it("has a name in the header of the page, also when its title is far up", async () => {
    await open();
    await press("Saturday, December 12, 2026");
    expect(words()).toMatch(/^Saturday\n/);
    const page = root()
      .findAll((node) => String(node.type) === "ScrollView" && node.props.onContentSizeChange)
      .at(-1);
    await act(async () => {
      page?.props.onContentSizeChange();
      page?.props.onScroll({ nativeEvent: { contentOffset: { y: 300 } } });
    });
    expect(words()).toMatch(/^December 12\nSaturday\n/);
  });

  it("is not called deleted or kept while nobody knows, and can be looked for again", async () => {
    put(day("2026-12-20", { bleeding: "light" }));
    await open();
    await press("Add something for today");
    await press("Delete this day");
    // Back answers no, and the day stays open.
    await back();
    expect(words()).not.toContain("Delete what you added for this day?");
    expect(isOn("Bleeding: Light")).toBe(true);
    await press("Delete this day");
    api.deleteCycleDay.mockRejectedValueOnce(new Error("offline"));
    await press("Delete this day");
    expect(words()).toContain("We don't know if it was deleted.");
    expect(words()).toContain("Delete what you added for this day?");
    // It is still there.
    await press("Look again");
    expect(words()).toContain("Delete what you added for this day?");
    expect(said).not.toHaveBeenLastCalledWith("What you added for December 20 is deleted.");
    // Closed while nobody knows: the page asks again, and says so if it gets no answer.
    api.getCycle.mockRejectedValueOnce(new Error("offline"));
    await press("Not now");
    expect(words()).toContain("We couldn't load your calendar.");
    expect(words()).toContain("This may be out of date.");
    await press("Try again");
    expect(words()).not.toContain("This may be out of date.");
    await press("Delete this day");
    api.deleteCycleDay.mockRejectedValueOnce(new Error("offline"));
    await press("Delete this day");
    // Now it is not, so nothing is sent again.
    there.days = [];
    await press("Look again");
    expect(api.deleteCycleDay).toHaveBeenCalledTimes(2);
    expect(said).toHaveBeenLastCalledWith("What you added for December 20 is deleted.");
    expect(words()).toContain("December 2026");
  });

  it("is not shown any more if it was deleted, although they closed the question", async () => {
    put(day("2026-12-20", { bleeding: "light" }));
    await open();
    await press("Add something for today");
    await press("Delete this day");
    api.deleteCycleDay.mockImplementationOnce(async () => {
      there.days = [];
      throw new Error("offline");
    });
    await press("Delete this day");
    expect(words()).toContain("We don't know if it was deleted.");
    await press("Not now");
    expect(isOn("Bleeding: Light")).toBe(false);
    expect(() => button("Delete this day")).toThrow();
  });

  it("says that nothing is chosen where they press Save, and how to delete the day", async () => {
    put(day("2026-12-20", { bleeding: "light" }));
    await open();
    await press("Add something for today");
    expect(words()).toMatch(/^Today, Sunday\nDecember 20, 2026\n/);
    await press("Bleeding: Light");
    await press("Save this day");
    expect(words()).toContain("Nothing is chosen. To take this day away, use “Delete this day”");
    expect(api.saveCycleDay).not.toHaveBeenCalled();
  });

  it("keeps what is not saved while they look at other days, and says for which", async () => {
    await open();
    await press("Saturday, December 12, 2026");
    await press("Mood: Happy");
    await back();
    // Before anything else, or they would believe that it is saved.
    expect(words()).toMatch(
      /Only you see this\.\nDecember 12 isn't saved yet\nOpen it to save it\.\nThere is no estimate/,
    );
    // The day has a sign of its own, and the month says what it means.
    const [date] = root().findAll(
      ({ type, props }) =>
        String(type) === "Pressable" &&
        props.accessibilityLabel === "Saturday, December 12, 2026, not saved yet",
    );
    const rings = date?.findAll(
      ({ type, props }) =>
        String(type) === "View" && StyleSheet.flatten(props.style)?.borderWidth === 1.5,
    );
    expect(rings).toHaveLength(1);
    expect(words()).toContain("Not saved yet");
    await press("Saturday, December 12, 2026, not saved yet");
    expect(isOn("Mood: Happy")).toBe(true);
    // As it was: then there is nothing to save.
    await press("Mood: Happy");
    await back();
    expect(words()).not.toContain("isn't saved yet");
    expect(words()).not.toContain("Not saved yet");
  });

  it("keeps what they chose if it could not be saved, or nobody knows", async () => {
    await open();
    await press("Add something for today");
    await press("Mood: Happy");
    api.saveCycleDay.mockRejectedValueOnce(new Error("offline"));
    await press("Save this day");
    expect(words()).toContain("We don't know if this day was saved.");
    api.saveCycleDay.mockRejectedValueOnce(await refusal(400));
    await press("Save this day");
    expect(words()).toContain("We couldn't save this day.");
    expect(isOn("Mood: Happy")).toBe(true);
  });

  it("never replaces what they have not seen, and lets them choose", async () => {
    await open();
    await press("Add something for today");
    await press("Mood: Happy");
    const theirs = put(day("2026-12-20", { bleeding: "light", pain: 4 }));
    api.saveCycleDay.mockRejectedValueOnce(
      await refusal(409, { error: "changed_since", current: theirs }),
    );
    await press("Save this day");
    expect(words()).toContain("This day was changed somewhere else.");
    expect(words()).toContain("Saved somewhere else: Light, Pain 4 of 10");
    // One question at the top, with the only button that saves.
    expect(words().indexOf("Saved somewhere else")).toBeLessThan(words().indexOf("Bleeding"));
    expect(words().split("Save this day")).toHaveLength(2);
    expect(isOn("Mood: Happy")).toBe(true);
    // Saving again is now on purpose.
    api.saveCycleDay.mockRejectedValueOnce(await refusal(500));
    await press("Save this day");
    expect(api.saveCycleDay).toHaveBeenLastCalledWith(
      expect.objectContaining({ mood: ["happy"], ifUpdatedAt: theirs.updatedAt }),
    );
    await press("Use what was saved");
    expect(isOn("Mood: Happy")).toBe(false);
    expect(isOn("Bleeding: Light")).toBe(true);
    expect(words()).not.toContain("Saved somewhere else");
  });

  it("does not say in red that nobody knows, also beside the question", async () => {
    await clash();
    await press("Save this day");
    const unsure = "We don't know if this day was saved.";
    api.saveCycleDay.mockRejectedValueOnce(new Error("offline"));
    await press("Save this day");
    expect(words()).toContain(unsure);
    const [text] = root().findAll(
      ({ type, props }) => String(type) === "Text" && String(props.children).startsWith(unsure),
    );
    expect(StyleSheet.flatten(text?.props.style)?.color).toBe(colors.text);
  });

  /** They chose "Happy", and what is there now was saved somewhere else meanwhile. */
  async function clash() {
    await open();
    await press("Add something for today");
    await press("Mood: Happy");
    const theirs = put(day("2026-12-20", { bleeding: "light" }));
    const refused = await refusal(409, { error: "changed_since", current: theirs });
    api.saveCycleDay.mockRejectedValueOnce(refused);
    return { theirs, refused };
  }

  it("still asks which one is right after they left and came back", async () => {
    const { theirs } = await clash();
    await press("Save this day");
    // Also if what they choose meanwhile is the same as what is there, or nothing.
    await press("Mood: Happy");
    await press("Bleeding: Light");
    expect(words()).toContain("Saved somewhere else: Light");
    await press("Bleeding: Heavy");
    await back();
    expect(words()).toContain("December 20 isn't saved yet\nOpen it to save it.");
    await press("Add something for today");
    expect(words()).toContain("This day was changed somewhere else.");
    expect(words()).toContain("Saved somewhere else: Light");
    // No other button that saves.
    expect(words().split("Save this day")).toHaveLength(2);
    expect(isOn("Bleeding: Heavy")).toBe(true);
    await press("Save this day");
    expect(api.saveCycleDay).toHaveBeenLastCalledWith({
      ...{ date: "2026-12-20", bleeding: "heavy", body: [], mood: [], pain: null },
      ifUpdatedAt: theirs.updatedAt,
    });
  });

  it("takes what they were shown, also if it can't be loaded", async () => {
    await clash();
    api.getCycle.mockRejectedValue(new Error("offline"));
    await press("Save this day");
    await press("Use what was saved");
    expect(isOn("Bleeding: Light")).toBe(true);
    expect(isOn("Mood: Happy")).toBe(false);
  });

  it("is saved as a new one if it was deleted somewhere else", async () => {
    put(day("2026-12-20", { bleeding: "light" }));
    await open();
    await press("Add something for today");
    await press("Bleeding: Heavy");
    there.days = [];
    api.saveCycleDay.mockRejectedValueOnce(await refusal(404));
    await press("Save this day");
    expect(words()).toContain("This day was deleted somewhere else.");
    expect(() => button("Delete this day")).toThrow();
    await press("Save this day");
    expect(api.saveCycleDay).toHaveBeenLastCalledWith(
      expect.objectContaining({ bleeding: "heavy", ifUpdatedAt: null }),
    );
  });

  it("says that it is not saved if the calendar was turned off somewhere else", async () => {
    await open();
    await press("Add something for today");
    await press("Bleeding: Heavy");
    there.on = false;
    api.saveCycleDay.mockRejectedValueOnce(await refusal(409, { error: "cycle_off" }));
    await press("Save this day");
    expect(words()).toContain("The calendar was turned off somewhere else");
    await back();
    expect(words()).toContain("Do you want a period calendar?");
  });

  it("is in the month also if they left before it was saved", async () => {
    await open();
    await press("Add something for today");
    await press("Bleeding: Heavy");
    let answer = () => {};
    api.saveCycleDay.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(put(day("2026-12-20", { bleeding: "heavy" })));
        }),
    );
    await press("Save this day");
    expect(button("Bleeding: Heavy").props.disabled).toBe(true);
    await back();
    await act(async () => answer());
    await vi.waitFor(() => button("Sunday, December 20, 2026, today, period"));
    expect(words()).not.toContain("isn't saved yet");
  });
});

describe("past cycles", () => {
  const openPast = async () => {
    await open();
    await press("Your cycles, What your entries add up to");
  };

  it("are listed, with what is usual for this person", async () => {
    THREE_PERIODS.forEach(put);
    await openPast();
    expect(words()).toMatch(/^Your cycles\n/);
    expect(words()).toContain("Usual cycle length\n28\ndays\nUsual period length\n5\ndays");
    expect(words()).toContain("Last period started\nDecember 12, 2026");
    expect(words()).toMatch(
      /November 14 to December 11, 2026\nPeriod: 5 days\n28 days\nOctober 17/,
    );
    // Said as a sentence, with what each length is.
    expect(labels()).toContain("November 14 to December 11, 2026. Cycle: 28 days. Period: 5 days.");
  });

  it("say why one is not used, and nothing about the person", async () => {
    put(day("2026-01-01", { bleeding: "light" }));
    put(day("2026-08-01", { bleeding: "light" }));
    await openPast();
    expect(words()).toContain("This one is longer than 90 days.");
    expect(words()).toContain("Shown after two full cycles");
  });

  it("say that there are none yet, or that it is off, or that they can't be loaded", async () => {
    await openPast();
    expect(words()).toContain("No full cycle yet.");
    expect(words()).toContain("No period entered yet");
    // The three values stand in the same place: below their names, because two have no room beside.
    for (const value of ["Shown after two full cycles", "No period entered yet"]) {
      const texts = root().findAll(
        ({ type, props }) => String(type) === "Text" && props.children === value,
      );
      expect(texts.length).toBeGreaterThan(0);
      for (const { props } of texts) {
        expect(StyleSheet.flatten(props.style)?.textAlign).toBeUndefined();
      }
    }
    there.on = false;
    await back();
    expect(words()).toContain("Do you want a period calendar?");
    there.on = true;
    await openPast();
    api.getCycle.mockRejectedValue(await refusal(403));
    await back();
    expect(words()).toContain("We couldn't load your calendar.");
  });
});

describe("on Home", () => {
  it("is nothing, also if it can't be loaded, unless they turned it on", async () => {
    THREE_PERIODS.forEach(put);
    await show(<MainNavigator />, { country: "US" });
    expect(words()).toContain("Hello, Ada");
    expect(words()).not.toMatch(/period/i);
    // It does not even ask for the days.
    expect(api.getCycle).not.toHaveBeenCalled();
    api.getCycleSettings.mockRejectedValue(new Error("offline"));
    await show(<MainNavigator />, { country: "US" });
    expect(words()).not.toMatch(/period|couldn't/i);
  });

  it("is the estimate if they turned it on, until they turn it off", async () => {
    THREE_PERIODS.forEach(put);
    there.showOnHome = true;
    await show(<MainNavigator />, { country: "US", testersOnly: true });
    expect(words()).toContain("Your next period may start around January 9.");
    expect(words()).toContain("Don't use them as birth control.");
    expect(words()).not.toContain("pregnant");
    // The whole sentence can be read, and is what a screen reader says of the row.
    const [row] = labels().filter((label) => label.startsWith("Period calendar, "));
    expect(row).toContain("birth control");
    await press(String(row));
    await press("Settings");
    await press("Show it on Home");
    // The API does not answer any more. The old card must not be there meanwhile.
    api.getCycleSettings.mockReturnValue(new Promise(() => {}));
    await back();
    expect(words()).toContain("Hello, Ada");
    expect(words()).not.toMatch(/period/i);
  });
});

describe("two days in words", () => {
  function Said({ start, end }: { start: string; end: string }) {
    const range = useRange()({ start, end });
    return <Text>{`${range.start} to ${range.end}`}</Text>;
  }
  it.each([
    ["US", "2027-01-06", "2027-01-14", "January 6 to 14, 2027"],
    ["GB", "2027-01-06", "2027-01-14", "6 to 14 January 2027"],
    ["US", "2027-01-28", "2027-02-02", "January 28 to February 2, 2027"],
    ["GB", "2027-01-28", "2027-02-02", "28 January to 2 February 2027"],
    ["US", "2026-12-28", "2027-01-02", "December 28, 2026 to January 2, 2027"],
  ] as const)("say nothing twice that both share (%s, %s)", async (country, start, end, said) => {
    await show(<Said start={start} end={end} />, { country });
    expect(words()).toContain(said);
  });
});

describe("the rules of the month", () => {
  const estimate = {
    period: { start: "2026-12-10", end: "2026-12-12" },
    fertile: { start: "2026-12-12", end: "2026-12-14" },
    isOver: false,
  };

  it("what was entered wins over an estimate", () => {
    expect(looksOf("2026-12-12", undefined, estimate)).toEqual(["estimatedPeriod", "fertile"]);
    expect(looksOf("2026-12-12", day("2026-12-12", { bleeding: "none" }), estimate)).toEqual([
      "fertile",
    ]);
    expect(looksOf("2026-12-12", day("2026-12-12", { bleeding: "light" }), estimate)).toEqual([
      "period",
    ]);
    expect(looksOf("2026-12-12", undefined, { ...estimate, isOver: true })).toEqual([]);
    expect(looksOf("2026-12-13", undefined, { ...estimate, fertile: null })).toEqual([]);
  });

  it("every look has words", () => {
    expect(
      marksOf(["estimatedPeriod", "fertile"], { isToday: true, hasDot: true, isUnsaved: true }),
    ).toEqual([
      ...["cycle.mark.today", "cycle.mark.estimatedPeriod", "cycle.mark.fertile"],
      ...["phone.body.mark.entry", "cycle.mark.unsaved"],
    ]);
    expect(marksOf(["period"], { isToday: false, hasDot: false, isUnsaved: false })).toEqual([
      "cycle.mark.period",
    ]);
  });

  it("a period has a dot only if they wrote more than how much they bleed", () => {
    expect(hasNote(undefined)).toBe(false);
    expect(hasNote(day("2026-12-12", { bleeding: "heavy" }))).toBe(false);
    expect(hasNote(day("2026-12-12", { bleeding: "heavy", pain: 0 }))).toBe(true);
    expect(hasNote(day("2026-12-12", { bleeding: "spotting" }))).toBe(true);
    expect(hasNote(day("2026-12-12", { mood: ["calm"] }))).toBe(true);
  });

  it("a day knows its place in a band", () => {
    expect(placeOf(false, false)).toBe("alone");
    expect(placeOf(false, true)).toBe("first");
    expect(placeOf(true, true)).toBe("middle");
    expect(placeOf(true, false)).toBe("last");
  });

  it("weeks start on a day that is right for each country that people can choose", () => {
    type Known = Intl.Locale & { getWeekInfo?: () => { firstDay: number } };
    const wrong = CountryCode.options.filter((country) => {
      const known = (new NodeLocale(`en-${country}`) as Known).getWeekInfo?.().firstDay;
      return known !== undefined && known % 7 !== weekStartIn(country);
    });
    expect(wrong).toEqual([]);
  });

  it("is a grid only where each day is wide enough to press and to read", () => {
    expect(fitsWeek(390, 1)).toBe(true);
    // The largest text of an Android phone, on a usual one.
    expect(fitsWeek(360, 2)).toBe(true);
    expect(fitsWeek(300, 1)).toBe(false);
    // Seven of 44 points and 8 at each side need 324.
    expect(fitsWeek(323, 1)).toBe(false);
    expect(fitsWeek(324, 1)).toBe(true);
    expect(fitsWeek(390, 3.1)).toBe(false);
  });

  it("only what says something else than what is saved counts as not saved", () => {
    const saved = day("2026-12-01", { mood: ["calm", "sad"] });
    const answers = { bleeding: null, body: [], mood: [], pain: null };
    const drafts = new Map([
      ["cycle-day:2026-12-03", { values: { ...answers, pain: 0 } }],
      ["cycle-day:2026-12-01", { values: { ...answers, mood: ["sad", "calm"] } }],
      ["cycle-day:2026-12-02", { values: answers }],
      ["cycle-day:2026-12-04", { problem: null }],
      ["check-in:new", { values: { pain: 1 } }],
    ]);
    expect(unsavedDays(drafts, [saved])).toEqual(["2026-12-03"]);
  });
});
