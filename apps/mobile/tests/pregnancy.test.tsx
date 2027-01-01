// "Week by week": starting it, the daily check-in, the lists that no doctor has reviewed, ending
// and deleting it, and that nothing of it is on Home unless the person turned that on.

import { t } from "@familia/copy";
import { PREGNANCY_WARNING_SIGNS } from "@familia/domain";
import { FamiliaClient } from "@familia/sdk";
import { AccessibilityInfo, BackHandler, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MainNavigator } from "../src/navigation/MainNavigator";
import { colors } from "../src/ui/looks";

import {
  button,
  close,
  keyboard,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  type as typeIn,
  words,
} from "./helpers";

import type { Pregnancy, PregnancyCheckIn } from "@familia/domain";
import type { PregnancyChange, PregnancyDates } from "@familia/sdk";

const { api } = vi.hoisted(() => ({
  api: {
    listPregnancies: vi.fn(),
    pregnancyOnHome: vi.fn(),
    startPregnancy: vi.fn(),
    updatePregnancy: vi.fn(),
    deletePregnancy: vi.fn(),
    listPregnancyCheckIns: vi.fn(),
    savePregnancyCheckIn: vi.fn(),
    markPregnancyCheckIn: vi.fn(),
    deletePregnancyCheckIn: vi.fn(),
    getCycleSettings: async () => ({ on: false, showOnHome: false }),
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
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));

const said = vi.spyOn(AccessibilityInfo, "announceForAccessibility");

/** 12 weeks and 3 days on 28 December 2026. */
const EARLY = "2027-07-09";
/** 30 weeks. */
const LATE = "2027-03-08";

let all: Pregnancy[];
let checkIns: PregnancyCheckIn[];

const pregnancy = (some: Partial<Pregnancy> = {}): Pregnancy => ({
  ...{ id: "p1", basis: "due_date", basisDate: EARLY, dueDate: EARLY, showOnHome: false },
  ...{ endedAt: null, endReason: null, updatedAt: "v1" },
  ...some,
});
const checkIn = (day: string, some: Partial<PregnancyCheckIn> = {}): PregnancyCheckIn => ({
  ...{ id: `c-${day}`, day, feeling: null, pains: [], pain: null, movement: null, note: null },
  ...{ tellDoctor: false, updatedAt: `v-${day}` },
  ...some,
});

/** An answer that is an error, as the client gives it. */
async function refusal(status: number, body: object = {}): Promise<unknown> {
  const client = new FamiliaClient({
    baseUrl: "https://api.example.com",
    fetch: async () => new Response(JSON.stringify(body), { status }),
  });
  return client.startPregnancy({ basis: "due_date", date: EARLY }).catch((err: unknown) => err);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T12:00:00") });
  all = [pregnancy()];
  checkIns = [];
  api.listPregnancies.mockImplementation(async () => all);
  api.pregnancyOnHome.mockImplementation(
    async () => all.find(({ showOnHome, endedAt }) => showOnHome && !endedAt) ?? null,
  );
  api.startPregnancy.mockImplementation(async ({ basis, date }: PregnancyDates) => {
    all = [pregnancy({ basis, basisDate: date })];
  });
  api.updatePregnancy.mockImplementation(async (id: string, change: PregnancyChange) => {
    const { end, showOnHome, dates } = change;
    all = all.map((one) =>
      one.id === id
        ? {
            ...one,
            ...(showOnHome !== undefined && { showOnHome }),
            ...(dates && { basis: dates.basis, basisDate: dates.date, dueDate: dates.date }),
            ...(end && { endedAt: "2026-12-28T12:00:00.000Z", endReason: end.reason }),
            ...(end === null && { endedAt: null, endReason: null }),
          }
        : one,
    );
  });
  api.deletePregnancy.mockImplementation(async (id: string) => {
    all = all.filter((one) => one.id !== id);
  });
  api.listPregnancyCheckIns.mockImplementation(async () => checkIns);
  api.savePregnancyCheckIn.mockResolvedValue({});
  api.markPregnancyCheckIn.mockImplementation(async (_: string, id: string, tellDoctor) => {
    checkIns = checkIns.map((one) => (one.id === id ? { ...one, tellDoctor } : one));
  });
  api.deletePregnancyCheckIn.mockImplementation(async (_: string, id: string) => {
    checkIns = checkIns.filter((one) => one.id !== id);
  });
});
afterEach(async () => {
  await close();
  vi.clearAllMocks();
  vi.useRealTimers();
});

const ROW = "Week by week, Follow a pregnancy, if you want to";
async function open(me: { testersOnly?: boolean } = {}) {
  await show(<MainNavigator />, { country: "US", ...me });
  await press("Records");
  await press(ROW);
}
const back = () =>
  act(async () => void (BackHandler as unknown as { press: () => boolean }).press());
const isOn = (label: string) => button(label).props.accessibilityState.checked === true;
async function typeDate(label: string, [year, month, day]: [string, string, string]) {
  await typeIn(`${label}: Year`, year);
  await typeIn(`${label}: Month`, month);
  await typeIn(`${label}: Day`, day);
}
/** What a screen reader says of the line of weeks, if there is one. */
const line = () =>
  root()
    .findAll((node) => String(node.type) === "View" && node.props.accessibilityRole === "image")
    .map((node) => String(node.props.accessibilityLabel))
    .filter((label) => label.includes("week"));
const texts = () => root().findAll((node) => String(node.type) === "Text");
const colorOf = (text: string) =>
  StyleSheet.flatten(texts().find(({ props }) => props.children === text)?.props.style)?.color;
const WORRY = "If something worries you, call your doctor.";

describe("following one", () => {
  it("starts with one date, and says what is wrong with it", async () => {
    all = [];
    await open();
    expect(words()).toContain("Only you can see this page.");
    expect(words()).toContain("Give one date.");
    expect(words()).toContain(WORRY);
    // Nothing is chosen for them, and the button says why nothing happened.
    expect(isOn("Which date do you know?: My due date")).toBe(false);
    expect(() => button("Due date: Year")).toThrow();
    await press("Start");
    expect(words()).toMatch(
      /Choose the date that you know\.[^]*Choose the date that you know\.\nStart/,
    );
    await press("Which date do you know?: My due date");
    await press("Start");
    expect(words()).toMatch(/Due date: Fill in the date\.\nStart/);
    await typeDate("Due date", ["2028", "7", "9"]);
    await press("Start");
    // At the field, and again in the foot, which stays above the keyboard.
    expect(words()).toMatch(
      /This due date is more than 40 weeks away\. Check it\.[^]*This due date is more than 40 weeks away\. Check it\.\nStart/,
    );
    // The date was for the other question.
    await press("Which date do you know?: The first day of my last period");
    await typeDate("First day of your last period", ["2027", "1", "1"]);
    await press("Start");
    expect(words()).toContain("This date is still to come. Check it.");
    await press("Which date do you know?: My due date");
    await typeDate("Due date", ["2027", "7", "9"]);
    expect(words()).toContain("July 9, 2027");
    expect(api.startPregnancy).not.toHaveBeenCalled();
    await press("Start");
    expect(api.startPregnancy).toHaveBeenCalledWith({ basis: "due_date", date: EARLY });
    expect(said).toHaveBeenLastCalledWith("Saved.");
    expect(words()).toContain(
      "Where you are today\nWeek 12\n12 weeks and 3 days. First trimester\nEstimated due date: July 9, 2027",
    );
    expect(words()).toContain("This is an estimate, not an exact date.");
  });

  it("says what is wrong with the date at its boxes alone, with large text and the keyboard", async () => {
    all = [];
    await setPhone({ width: 360, fontScale: 2 });
    await open();
    await press("Which date do you know?: My due date");
    await typeDate("Due date", ["2028", "7", "9"]);
    await keyboard("there");
    await press("Start");
    const WRONG = "This due date is more than 40 weeks away. Check it.";
    // Nothing between it and the button repeats it, or takes the room of the boxes.
    expect(words().split(WRONG)).toHaveLength(2);
    expect(words()).not.toContain("Look at:");
    expect(moved.focused.at(-1)).toMatch(/^Due date/);
    await keyboard("gone");
    expect(words()).toContain("Look at: Due date\nStart");
    expect(words()).toContain(WRONG);
  });

  it("shows the one that they follow already", async () => {
    all = [];
    await open();
    await press("Which date do you know?: My due date");
    await typeDate("Due date", ["2027", "7", "9"]);
    api.startPregnancy.mockRejectedValue(await refusal(409, { error: "already_tracking" }));
    all = [pregnancy()];
    await press("Start");
    expect(words()).toContain("You are already following one. We show it below.");
    expect(words()).toContain("12 weeks and 3 days");
  });

  it("keeps the date if it can't be saved", async () => {
    all = [];
    await open();
    await press("Which date do you know?: My due date");
    await typeDate("Due date", ["2027", "7", "9"]);
    api.startPregnancy.mockRejectedValue(await refusal(400));
    await press("Start");
    expect(words()).toContain("We couldn't save this. What you typed is still here.");
    expect(words()).toContain("July 9, 2027");
  });

  it("does not look as if there is none if it can't be loaded, and still says when to call", async () => {
    api.listPregnancies.mockRejectedValue(new Error("offline"));
    await open({ testersOnly: true });
    expect(words()).toContain("We couldn't load your weeks. Try again in a moment.");
    expect(words()).toContain(WORRY);
    for (const { id } of PREGNANCY_WARNING_SIGNS) {
      expect(words()).toContain(t("en", `pregnancy.sign.${id}`));
    }
    expect(() => button("Start")).toThrow();
    expect(words()).not.toMatch(/Give one date|weeks and/);
    // Also while it tries again, which can take long.
    let answer = (_: Pregnancy[]) => {};
    api.listPregnancies.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await press("Try again");
    expect(words()).not.toContain("We couldn't load your weeks.");
    expect(words()).toContain(WORRY);
    for (const { id } of PREGNANCY_WARNING_SIGNS) {
      expect(words()).toContain(t("en", `pregnancy.sign.${id}`));
    }
    await act(async () => answer(all));
    expect(words().split(WORRY)).toHaveLength(2);
    expect(words()).toContain("12 weeks and 3 days");
  });

  it("can change the date, and stops counting long after it", async () => {
    await open();
    await press("Change the date");
    // One dark button on the page, and that is the check-in.
    const groundOf = (label: string) => {
      const { style } = button(label).props;
      return Object.assign({}, ...style({ pressed: false }).flat(9)).backgroundColor;
    };
    expect(groundOf("How are you today?")).toBe(colors.act);
    expect(groundOf("Save the date")).toBe(colors.page);
    await typeIn("Due date: Month", "");
    await press("Save the date");
    expect(moved.focused.at(-1)).toMatch(/^Due date/);
    await typeDate("Due date", ["2027", "3", "8"]);
    await press("Save the date");
    expect(api.updatePregnancy).toHaveBeenCalledWith("p1", {
      dates: { basis: "due_date", date: LATE },
    });
    expect(words()).toContain("The date is saved.");
    expect(words()).toContain("Week 30\nThird trimester");
    all = [pregnancy({ dueDate: "2026-10-01" })];
    await open();
    expect(words()).toContain("We don't count the weeks any more.");
  });

  it("everything in it has a name and is large enough", async () => {
    checkIns = [checkIn("2026-12-27", { feeling: "good" })];
    await open({ testersOnly: true });
    await press("Change the date");
    await press("Stop following this");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("How are you today?");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

describe("ending and deleting it", () => {
  it("ends without a word about how they may feel, and can go on", async () => {
    checkIns = [checkIn("2026-12-27", { feeling: "good" })];
    await open({ testersOnly: true });
    await press("Stop following this");
    // Nothing is chosen for them.
    for (const reason of ["The baby was born", "The pregnancy ended", "I'd rather not say"]) {
      expect(isOn(`You can say why, if you want to.: ${reason}`)).toBe(false);
    }
    // Closing it answers no. It is no sheet: this can be taken back.
    await press("Stop following this");
    expect(words()).not.toContain("You can say why");
    await press("Stop following this");
    await press("You can say why, if you want to.: The pregnancy ended");
    await press("Stop following");
    expect(api.updatePregnancy).toHaveBeenCalledWith("p1", { end: { reason: "loss" } });
    expect(words()).toContain("The weeks are no longer counted. Your check-ins are still here.");
    expect(words()).toContain(
      "Followed until December 28, 2026\nFollow it again\nCheck-ins and choices",
    );
    expect(line()).toEqual([]);
    // Closed: nobody has to read it.
    expect(words()).not.toMatch(/12 weeks|Week 12|You chose|Feeling: Good|sorry|congrat/i);
    expect(words()).toContain("After a pregnancy: heavy bleeding");
    expect(words()).not.toContain("The baby's movement stops or slows down");
    await press("Check-ins and choices");
    expect(words()).toContain("You chose: The pregnancy ended");
    // Its days are closed rows, as on the page of one that goes on.
    expect(words()).not.toContain("Feeling: Good");
    await press("December 27, 2026, Good");
    expect(words()).toContain("Feeling: Good");
    await press("Follow it again");
    expect(api.updatePregnancy).toHaveBeenLastCalledWith("p1", { end: null });
    const AGAIN = t("en", "phone.body.again.done");
    expect(words()).toContain(AGAIN);
    // Until they leave the page.
    await press("How are you today?");
    await back();
    expect(words()).not.toContain(AGAIN);
    expect(words()).toContain("12 weeks and 3 days");
  });

  it.each([
    ["The baby was born", true],
    ["The pregnancy ended", true],
    // They may still be pregnant.
    ["I want to stop following it here", false],
    ["I'd rather not say", false],
    [null, false],
  ])("keeps the signs that need care open, and no new form (%s)", async (reason, isOver) => {
    await open({ testersOnly: true });
    await press("Stop following this");
    if (reason) await press(`You can say why, if you want to.: ${reason}`);
    await press("Stop following");
    const all = words();
    expect(all).toContain(
      "Signs that need care now\nNot yet reviewed by a doctor.\nThe CDC says these signs matter up to one year after a pregnancy.",
    );
    expect(() => button("Signs that need care now")).toThrow();
    for (const { id, when } of PREGNANCY_WARNING_SIGNS) {
      const sign = t("en", `pregnancy.sign.${id}`);
      expect(all.includes(sign), sign).toBe(!isOver || when !== "during");
    }
    expect(all).toContain(WORRY);
    // One closed row, below all of that.
    expect(all).not.toMatch(/Which date do you know|Give one date|\nStart\n/);
    expect(all.indexOf("Follow another pregnancy")).toBeGreaterThan(all.indexOf(WORRY));
    const [change] = api.updatePregnancy.mock.lastCall?.slice(1) ?? [];
    if (reason === null) expect(change).toEqual({ end: { reason: null } });
  });

  it("can follow another one after it, from a row that they open", async () => {
    all = [pregnancy({ endedAt: "2026-01-28T12:00:00.000Z", endReason: "birth" })];
    await open();
    expect(words()).toContain("Followed until January 28, 2026");
    await press("Follow another pregnancy");
    await press("Start");
    expect(words()).toContain("Choose the date that you know.");
    await press("Which date do you know?: My due date");
    await typeDate("Due date", ["2027", "7", "9"]);
    await press("Start");
    expect(api.startPregnancy).toHaveBeenCalledWith({ basis: "due_date", date: EARLY });
    expect(words()).toContain("Week 12");
  });

  it("goes on with the last one only, and has no way to it while another is followed", async () => {
    all = [
      pregnancy({ id: "p3", endedAt: "2026-12-01T12:00:00.000Z" }),
      pregnancy({ id: "p2", endedAt: "2025-12-01T12:00:00.000Z" }),
    ];
    await open();
    expect(words().split("Follow it again")).toHaveLength(2);
    await press("Follow it again");
    expect(api.updatePregnancy).toHaveBeenLastCalledWith("p3", { end: null });
    expect(words()).toContain("The weeks are counted again.");
    expect(words()).toContain("Followed until December 1, 2025");
    expect(words()).not.toMatch(/Follow it again|Follow another/);
  });

  it("is not shown any more if it was deleted, although they closed the question", async () => {
    await open();
    await press("Delete these weeks and check-ins");
    api.deletePregnancy.mockImplementationOnce(async () => {
      all = [];
      throw new Error("offline");
    });
    await press("Delete these weeks and check-ins");
    expect(words()).toContain("We don't know if it was deleted.");
    // Back closes it, as "Keep it" does.
    await back();
    expect(words()).toContain("Give one date.");
    expect(words()).not.toContain("12 weeks");
  });

  it("deletes all of it only after a second question", async () => {
    await open();
    await press("Delete these weeks and check-ins");
    expect(words()).toContain("are deleted for good.");
    expect(api.deletePregnancy).not.toHaveBeenCalled();
    api.deletePregnancy.mockRejectedValueOnce(new Error("offline"));
    await press("Delete these weeks and check-ins");
    // No answer came, so it may be deleted.
    expect(words()).toContain("We don't know if it was deleted.");
    expect(words()).not.toContain("We couldn't delete it.");
    await press("Look again");
    expect(words()).toContain("are deleted for good.");
    api.deletePregnancy.mockRejectedValueOnce(await refusal(400));
    await press("Delete these weeks and check-ins");
    expect(words()).toContain("We couldn't delete it. Try again in a moment.");
    await press("Delete these weeks and check-ins");
    expect(words()).toContain("The weeks and check-ins are deleted.");
    expect(words()).toContain("Give one date.");
  });
});

describe("where they are", () => {
  it.each([
    ["2027-07-09", "Week 12\n12 weeks and 3 days. First", "You are in week 12 of about 40."],
    // The first days, and a first day that is still tomorrow here.
    ["2027-10-02", "Less than 1 week\nFirst", "You are at the start of about 40 weeks."],
    ["2027-10-05", "Less than 1 week\nFirst", "You are at the start of about 40 weeks."],
    ["2026-12-28", "Week 40\nThird", "You are in week 40 of about 40."],
    ["2026-12-20", "Week 41\n41 weeks and 1 day", "You are in week 41. The line ends at week 40."],
  ])("is said and drawn (%s)", async (dueDate, inWords, spoken) => {
    all = [pregnancy({ dueDate })];
    await open();
    expect(words()).toContain(`Where you are today\n${inWords}`);
    expect(line()).toEqual([spoken]);
  });

  it("is not counted long after it, without a line", async () => {
    all = [pregnancy({ dueDate: "2026-10-01" })];
    await open();
    expect(words()).toContain(
      "We don't count the weeks any more. You can change the date or stop following this below.",
    );
    expect(words()).not.toMatch(/Where you are today|Week \d/);
    expect(line()).toEqual([]);
  });

  it("is the last thing that they need to know if the end may have worked", async () => {
    await open();
    await press("Stop following this");
    api.updatePregnancy.mockRejectedValueOnce(new Error("offline"));
    await press("Stop following");
    expect(words()).toContain("We don't know if this has stopped. Look again to see.");
    await press("Look again");
    expect(words()).toContain("It had not stopped when we looked just now");
    all = [pregnancy({ endedAt: "2026-12-28T12:00:00.000Z" })];
    await press("Look again");
    expect(words()).toContain("The weeks are no longer counted. Your check-ins are still here.");
    expect(api.updatePregnancy).toHaveBeenCalledTimes(1);
  });

  it("everything still has a name and room at 200 % on a small phone", async () => {
    await setPhone({ width: 360, fontScale: 2 });
    checkIns = [checkIn("2026-12-27", { feeling: "good" }), checkIn("2026-12-26", { pain: 2 })];
    await open({ testersOnly: true });
    await setPhone({ width: 360, fontScale: 2 });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    expect(words()).toContain("Week 12");
    await press("How are you today?");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

describe("what no doctor has reviewed", () => {
  it("is there in a test version, with its sources, and what is for now is open", async () => {
    await open({ testersOnly: true });
    expect(words()).toContain("Signs that need care now\nNot yet reviewed by a doctor.");
    // All of them, without opening anything.
    for (const { id } of PREGNANCY_WARNING_SIGNS) {
      expect(words()).toContain(t("en", `pregnancy.sign.${id}`));
    }
    expect(words()).toContain("Source: CDC, Hear Her campaign, Urgent Maternal Warning Signs");
    expect(words()).toContain(
      "Visits and tests that are often offered\nThis is general information, not advice for you.",
    );
    // In each part that is open, with the sources.
    expect(words()).toContain("First trimester\nAround now\nNot yet reviewed by a doctor.");
    expect(words()).toContain("Weeks 10 to 13. Around now");
    expect(words()).toContain("Source: ACOG, Prenatal Genetic Screening Tests");
    expect(words()).not.toContain("Glucose test");
    await press("Second trimester");
    expect(words()).toContain("Second trimester\nNot yet reviewed by a doctor.");
    expect(words()).toContain("Glucose test\nWeeks 24 to 28\n");
    await press("Second trimester");
    expect(words()).not.toContain("Glucose test");
  });

  it.each([false, undefined])("is nowhere in any other version (%s)", async (testersOnly) => {
    const none = /reviewed|Source:|Signs that need|often offered|call your doctor now/;
    all = [pregnancy({ dueDate: LATE })];
    await open({ testersOnly } as never);
    expect(words()).toContain("Week 30");
    expect(words()).toContain(WORRY);
    expect(words()).not.toMatch(none);
    await press("How are you today?");
    expect(words()).toContain("Did you feel the baby move today?");
    expect(words()).not.toMatch(none);
    all = [pregnancy({ endedAt: "2026-12-28T12:00:00.000Z", endReason: "birth" })];
    await open({ testersOnly } as never);
    expect(words()).not.toMatch(none);
  });
});

describe("the check-in", () => {
  /** The row of one that they left before it was saved. */
  const LEFT = "Your check-in isn't saved yet, Open it to save it.";
  const openCheckIn = async (me = {}) => {
    await open(me);
    await press("How are you today?");
  };

  it("saves what they answered for today, and says so", async () => {
    await openCheckIn();
    expect(words()).toMatch(/^How are you today\?\nFor December 28, 2026\./);
    // Not yet: it is too early for it.
    expect(words()).not.toContain("baby move");
    await press("Save check-in");
    expect(words()).toContain("Answer at least one question, or write a note.");
    await press("How do you feel?: Good");
    await press("Do you have pain? Tap where.: Legs");
    await press("Do you have pain? Tap where.: Head");
    await press("How strong is the pain?: 0 No pain");
    await typeIn("Anything else (optional)", " Slept well ");
    await press("I want to tell my doctor about this");
    await press("Save check-in");
    expect(api.savePregnancyCheckIn).toHaveBeenCalledWith("p1", {
      ...{ day: "2026-12-28", feeling: "good", pains: ["head", "legs"], pain: 0 },
      ...{ movement: null, note: "Slept well", tellDoctor: true, ifUpdatedAt: null },
    });
    // What they said, on one line, and what to do if something worries them.
    expect(words()).toContain(
      "Your check-in is saved.\nGood \u00b7 Pain 0 of 10 \u00b7 Head, Legs \u00b7 With a note\nDone\nCorrect it",
    );
    expect(words()).toContain(WORRY);
    await press("Done");
    expect(words()).toContain("12 weeks and 3 days");
  });

  it("can be corrected right after it, from what is saved", async () => {
    await openCheckIn();
    await press("How do you feel?: Good");
    await press("Save check-in");
    checkIns = [checkIn("2026-12-28", { feeling: "good" })];
    await press("Correct it");
    expect(isOn("How do you feel?: Good")).toBe(true);
    await press("How do you feel?: Okay");
    await press("Save check-in");
    expect(api.savePregnancyCheckIn.mock.lastCall?.[1]).toMatchObject({
      ...{ feeling: "okay", ifUpdatedAt: "v-2026-12-28" },
    });
    expect(words()).toContain("Your check-in is saved.\nOkay\n");
  });

  it("asks about movement later on, and says the same whatever the answer is", async () => {
    all = [pregnancy({ dueDate: LATE })];
    await openCheckIn({ testersOnly: true });
    const about = "If the baby's movement stops or gets less than before, call your doctor now.";
    expect(words()).toContain(`Not yet reviewed by a doctor.\n${about}\nSource: CDC`);
    const before = words();
    await press("Did you feel the baby move today?: No, not today");
    expect(words()).toBe(before);
  });

  it("begins with what is saved for today, and never replaces what they have not seen", async () => {
    checkIns = [checkIn("2026-12-28", { feeling: "okay", note: "Tired" })];
    await openCheckIn();
    expect(isOn("How do you feel?: Okay")).toBe(true);
    await press("How do you feel?: Bad");
    const theirs = checkIn("2026-12-28", { feeling: "good", updatedAt: "v9" });
    api.savePregnancyCheckIn.mockRejectedValueOnce(
      await refusal(409, { error: "changed_since", current: theirs }),
    );
    await press("Save check-in");
    expect(api.savePregnancyCheckIn.mock.lastCall?.[1]).toMatchObject({
      ifUpdatedAt: "v-2026-12-28",
    });
    expect(words()).toContain("This day's check-in was changed in another place");
    expect(words()).toContain("Saved somewhere else: Feeling: Good");
    expect(isOn("How do you feel?: Bad")).toBe(true);
    await press("Save check-in");
    expect(api.savePregnancyCheckIn.mock.lastCall?.[1]).toMatchObject({
      ...{ feeling: "bad", note: "Tired", ifUpdatedAt: "v9" },
    });
  });

  /** They answered "Bad", and this is refused because of `theirs`. */
  async function clash(theirs: PregnancyCheckIn) {
    await openCheckIn();
    await press("How do you feel?: Bad");
    api.savePregnancyCheckIn.mockRejectedValueOnce(
      await refusal(409, { error: "changed_since", current: theirs }),
    );
    await press("Save check-in");
  }
  const THEIRS = checkIn("2026-12-28", { feeling: "good", note: "Walked", updatedAt: "v9" });

  it("still asks which one is right after they left and came back", async () => {
    await clash(THEIRS);
    checkIns = [THEIRS];
    // Also if nothing of theirs is left in it meanwhile.
    await press("How do you feel?: Bad");
    expect(words()).toContain("Saved somewhere else: Feeling: Good. Walked");
    await press("How do you feel?: Okay");
    await back();
    // Above the button that leads to the same form.
    expect(words()).toContain(
      "Your check-in isn't saved yet\nOpen it to save it.\nHow are you today?",
    );
    await press(LEFT);
    expect(words()).toContain("This day's check-in was changed in another place");
    expect(words()).toContain("Saved somewhere else: Feeling: Good. Walked");
    // No other button that saves.
    expect(words().split("Save check-in")).toHaveLength(2);
    expect(isOn("How do you feel?: Okay")).toBe(true);
    await press("Save check-in");
    expect(api.savePregnancyCheckIn).toHaveBeenLastCalledWith("p1", {
      ...{ day: "2026-12-28", feeling: "okay", pains: [], pain: null, movement: null },
      ...{ note: null, tellDoctor: false, ifUpdatedAt: "v9" },
    });
  });

  it("takes what they were shown, also if nothing can be loaded", async () => {
    await clash(THEIRS);
    api.listPregnancies.mockRejectedValue(new Error("offline"));
    await press("Use what was saved");
    expect(isOn("How do you feel?: Good")).toBe(true);
    expect(words()).not.toContain("Saved somewhere else");
    await press("How do you feel?: Okay");
    await press("Save check-in");
    expect(api.savePregnancyCheckIn.mock.lastCall?.[1]).toMatchObject({
      ...{ feeling: "okay", note: "Walked", ifUpdatedAt: "v9" },
    });
  });

  it("goes to the field that is wrong also from the question at the top", async () => {
    await clash(THEIRS);
    await typeIn("Anything else (optional)", "a".repeat(5000));
    const sent = api.savePregnancyCheckIn.mock.calls.length;
    await press("Save check-in");
    expect(api.savePregnancyCheckIn).toHaveBeenCalledTimes(sent);
    // Beside the button, with the name of the field.
    const [card] = words().split("How do you feel?");
    expect(card).toMatch(/"Anything else" is too long.*5000/);
    expect(moved.focused.at(-1)).toBe("Anything else (optional)");
  });

  it("can take what was saved somewhere else instead", async () => {
    await openCheckIn();
    await press("How do you feel?: Bad");
    const theirs = checkIn("2026-12-28", { feeling: "good", note: "Walked", updatedAt: "v9" });
    checkIns = [theirs];
    api.savePregnancyCheckIn.mockRejectedValueOnce(
      await refusal(409, { error: "changed_since", current: theirs }),
    );
    await press("Save check-in");
    expect(words()).toContain("Saved somewhere else: Feeling: Good. Walked");
    await press("Use what was saved");
    expect(isOn("How do you feel?: Good")).toBe(true);
    expect(isOn("How do you feel?: Bad")).toBe(false);
    expect(words()).not.toContain("Saved somewhere else");
    await press("How do you feel?: Okay");
    await press("Save check-in");
    expect(api.savePregnancyCheckIn.mock.lastCall?.[1]).toMatchObject({
      ...{ feeling: "okay", note: "Walked", ifUpdatedAt: "v9" },
    });
  });

  it("keeps the answers if they are not saved, and says why", async () => {
    await openCheckIn();
    await press("How do you feel?: Good");
    api.savePregnancyCheckIn.mockRejectedValueOnce(new Error("offline"));
    await press("Save check-in");
    expect(words()).toContain("We don't know if your check-in was saved.");
    api.savePregnancyCheckIn.mockRejectedValueOnce(await refusal(409, { error: "tracking_ended" }));
    await press("Save check-in");
    expect(words()).toContain("This was ended or deleted in another place. Nothing was saved.");
    // Also while they look at another screen.
    await back();
    await press("How are you today?");
    expect(isOn("How do you feel?: Good")).toBe(true);
  });

  /** They save it. Nothing comes back until the test gives the answer. */
  async function saveSlowly() {
    let settle = { resolve: () => {}, reject: (_: unknown) => {} };
    api.savePregnancyCheckIn.mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          settle = { resolve: () => resolve({}), reject };
        }),
    );
    await press("How do you feel?: Good");
    await press("Save check-in");
    return {
      saved: () =>
        act(async () => {
          checkIns = [checkIn("2026-12-28", { feeling: "good" })];
          settle.resolve();
        }),
      failed: (err: unknown) => act(async () => settle.reject(err)),
    };
  }

  it("is in the list also if they left before it was saved", async () => {
    await openCheckIn();
    const { saved } = await saveSlowly();
    await back();
    expect(words()).toContain(
      "Your check-in isn't saved yet\nOpen it to save it.\nHow are you today?",
    );
    expect(words()).toContain("There are no check-ins yet.");
    await saved();
    await vi.waitFor(() => expect(words()).toContain("December 28, 2026\nGood"));
    expect(words()).toContain("Your check-in is saved.");
    expect(said).toHaveBeenLastCalledWith("Your check-in is saved.");
    expect(words()).not.toMatch(/isn't saved yet|no check-ins yet/);
  });

  it("says that it is not saved also if they left before that", async () => {
    await openCheckIn();
    const { failed } = await saveSlowly();
    await back();
    await failed(new Error("offline"));
    const why = "We don't know if your check-in was saved. You can save it again.";
    expect(words()).toContain(
      `Your check-in isn't saved yet\nOpen it to save it.\n${why}\nHow are you today?`,
    );
    expect(said).toHaveBeenLastCalledWith(why);
    // Nobody knows, so it is no mistake, and not in red.
    expect(colorOf(why)).toBe(colors.text);
    // Not what they answered: someone else may see the screen.
    expect(words()).not.toContain("Good");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press(LEFT);
    expect(isOn("How do you feel?: Good")).toBe(true);
    await press("Save check-in");
    expect(words()).toContain("Your check-in is saved.");
    await press("Done");
    expect(words()).not.toContain("isn't saved yet");
  });

  it("says that it is saved if they opened it again while it saved", async () => {
    await openCheckIn();
    const { saved } = await saveSlowly();
    await back();
    await press(LEFT);
    expect(button("How do you feel?: Good").props.disabled).toBe(true);
    await saved();
    // No empty form: saving that one would be refused, because of their own check-in.
    expect(words()).toContain("Your check-in is saved.");
    expect(words()).not.toContain("How do you feel?");
    await press("Done");
    expect(words()).toContain("December 28, 2026\nGood");
    await press("How are you today?");
    await press("How do you feel?: Bad");
    await press("Save check-in");
    expect(api.savePregnancyCheckIn.mock.lastCall?.[1]).toMatchObject({
      ...{ feeling: "bad", ifUpdatedAt: "v-2026-12-28" },
    });
  });

  it("says why it is not saved if they opened it again while it saved", async () => {
    await openCheckIn();
    const { failed } = await saveSlowly();
    await back();
    await press("How are you today?");
    await failed(await refusal(400));
    const why = "We couldn't save it. Try again in a moment.";
    expect(words()).toContain(why);
    expect(said).toHaveBeenLastCalledWith(why);
    expect(isOn("How do you feel?: Good")).toBe(true);
    await press("Save check-in");
    expect(words()).toContain("Your check-in is saved.");
  });

  it("is not called saved if they delete all of it meanwhile", async () => {
    await openCheckIn();
    await saveSlowly();
    await back();
    await press("Delete these weeks and check-ins");
    await press("Delete these weeks and check-ins");
    expect(words()).toContain("The weeks and check-ins are deleted.");
    expect(words()).not.toContain("isn't saved yet");
    expect(said).not.toHaveBeenCalledWith("Your check-in is saved.");
  });

  it("stays about the day it began, unless nothing is in it", async () => {
    await openCheckIn();
    await press("How do you feel?: Good");
    await back();
    vi.setSystemTime(new Date("2026-12-29T08:00:00"));
    await press("How are you today?");
    expect(words()).toContain("For December 28, 2026.");
    await press("How do you feel?: Good");
    // That was all, so there is nothing to keep of yesterday.
    expect(words()).toContain("For December 29, 2026.");
  });

  it("says so if there is nothing to check in for, or it can't be loaded", async () => {
    await open();
    all = [];
    await press("How are you today?");
    expect(words()).toContain("There is nothing to check in for.");
    await press("Back to week by week");
    all = [pregnancy()];
    await openCheckIn();
    expect(words()).toContain("How do you feel?");
    api.listPregnancyCheckIns.mockRejectedValue(new Error("offline"));
    await openCheckIn();
    expect(words()).toContain("We couldn't load your weeks.");
    expect(words()).toContain(WORRY);
    expect(words()).not.toContain("How do you feel?");
    // Also while it tries again, which can take long.
    api.listPregnancyCheckIns.mockReturnValue(new Promise(() => {}));
    await press("Try again");
    expect(words()).not.toContain("We couldn't load your weeks.");
    expect(words()).toContain(WORRY);
  });
});

describe("the list of check-ins", () => {
  const ONLY = "Show only what I want to tell my doctor";

  it("shows all of the choice at 200 %, and nothing that moves sideways", async () => {
    checkIns = [checkIn("2026-12-27", { feeling: "good" }), checkIn("2026-12-26", { pain: 2 })];
    await setPhone({ width: 360, fontScale: 2 });
    await open();
    expect(button(ONLY).props.accessibilityRole).toBe("checkbox");
    expect(root().findAll((node) => node.props.horizontal === true)).toEqual([]);
  });

  it("says what they answered, and can mark and delete one", async () => {
    checkIns = [
      checkIn("2026-12-27", {
        ...{ feeling: "not_good", pains: ["back", "legs"], pain: 0, movement: "less" },
        note: "Long day",
      }),
      checkIn("2026-12-26", { feeling: "good" }),
    ];
    await open();
    const SHORT =
      "December 27, 2026, Not so good, Pain 0 of 10, Back, Legs, Baby's movement: Yes, less than usual, With a note";
    expect(words()).toContain(
      "December 27, 2026\nNot so good \u00b7 Pain 0 of 10 \u00b7 Back, Legs \u00b7 Baby's movement: Yes, less than usual \u00b7 With a note\nDecember 26, 2026\nGood",
    );
    expect(words()).not.toContain("Long day");
    await press(SHORT);
    expect(words()).toContain(
      "December 27, 2026\nFeeling: Not so good\nPain in: Back, Legs\nPain: 0 of 10\nBaby's movement: Yes, less than usual\nLong day\nTell my doctor",
    );
    await press(ONLY);
    expect(words()).toContain("You haven't marked any check-in for your doctor.");
    await press(ONLY);
    await press(SHORT);
    await press("Tell my doctor: December 27, 2026");
    expect(api.markPregnancyCheckIn).toHaveBeenCalledWith("p1", "c-2026-12-27", true);
    await press(ONLY);
    expect(isOn(ONLY)).toBe(true);
    expect(words()).toContain("Long day");
    expect(words()).not.toContain("December 26, 2026");
    await press(`${SHORT}, To tell my doctor`);
    expect(words()).toContain("With a note \u00b7 To tell my doctor");
    await press(`${SHORT}, To tell my doctor`);
    await press("Delete the check-in of December 27, 2026");
    await press("Delete");
    expect(api.deletePregnancyCheckIn).toHaveBeenCalledWith("p1", "c-2026-12-27");
    expect(words()).toContain("The check-in is deleted.");
    expect(words()).not.toContain("Long day");
  });

  it("never begins a line with the dot between two things", async () => {
    checkIns = [checkIn("2026-12-27", { feeling: "good", pain: 3, note: "Long day" })];
    await open();
    // The dot can't be parted from what stands before it.
    expect(texts().map(({ props }) => props.children)).toContain(
      "Good\u00a0\u00b7 Pain 3 of 10\u00a0\u00b7 With a note",
    );
  });

  it("goes to the word that one is deleted, wherever they were in the list", async () => {
    checkIns = [checkIn("2026-12-27", { feeling: "good" }), checkIn("2026-12-26", { pain: 2 })];
    await open();
    await press("December 26, 2026, Pain 2 of 10");
    moved.y = 900;
    moved.scrolledTo = [];
    await press("Delete the check-in of December 26, 2026");
    expect(moved.scrolledTo).toEqual([]);
    await press("Delete");
    expect(words()).toContain("Your check-ins\nThe check-in is deleted.");
    expect(moved.scrolledTo.at(-1)).toBe(900 - 12);
  });

  it("is rows without a frame of their own once it ended", async () => {
    all = [pregnancy({ endedAt: "2026-12-28T12:00:00.000Z" })];
    checkIns = [
      checkIn("2026-12-27", { feeling: "good", note: "Long day", tellDoctor: true }),
      checkIn("2026-12-26", { pain: 2 }),
    ];
    await open();
    await press("Check-ins and choices");
    expect(words()).toContain(
      "December 27, 2026\nGood \u00b7 With a note \u00b7 To tell my doctor\nDecember 26, 2026\nPain 2 of 10",
    );
    expect(words()).not.toMatch(/Long day|Tell my doctor\n/);
    const frames = () =>
      root().findAll(
        ({ type, props }) =>
          String(type) === "View" && StyleSheet.flatten(props.style)?.overflow === "hidden",
      ).length;
    const before = frames();
    const DAY = "December 27, 2026, Good, With a note, To tell my doctor";
    expect(button(DAY).props.accessibilityState).toEqual({ expanded: false });
    await press(DAY);
    expect(words()).toContain("Feeling: Good\nLong day\nTell my doctor");
    await press("Check-ins and choices");
    // The one frame is that of the fold itself.
    expect(frames()).toBe(before);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("shows the newest first and the rest with one tap", async () => {
    checkIns = Array.from({ length: 9 }, (_, at) =>
      checkIn(`2026-12-${27 - at}`, { feeling: "okay" }),
    );
    await open();
    expect(words()).toContain("December 25, 2026");
    expect(words()).not.toContain("December 24, 2026");
    await press("Show all 9");
    expect(words()).toContain("December 19, 2026");
  });

  it("a closed day never looks empty, whatever they answered", async () => {
    checkIns = [
      checkIn("2026-12-27", { movement: "less" }),
      checkIn("2026-12-26", { note: "Long day" }),
    ];
    await open();
    expect(words()).toContain("December 27, 2026\nBaby's movement: Yes, less than usual\n");
    expect(words()).toContain("December 26, 2026\nWith a note\n");
  });

  it("a closed day always says the movement and that there is a note, whatever else they answered", async () => {
    checkIns = (["none", "usual"] as const).map((movement, at) =>
      checkIn(`2026-12-${27 - at}`, { feeling: "good", movement, note: "Long day" }),
    );
    await open();
    expect(words()).toContain(
      "December 27, 2026\nGood \u00b7 Baby's movement: No, not today \u00b7 With a note\n",
    );
    expect(words()).toContain(
      "December 26, 2026\nGood \u00b7 Baby's movement: Yes, as usual \u00b7 With a note\n",
    );
    expect(words()).not.toContain("Long day");
    expect(
      button("December 27, 2026, Good, Baby's movement: No, not today, With a note"),
    ).toBeTruthy();
  });

  it("says that there are none only if it knows that", async () => {
    await open();
    expect(words()).toContain("There are no check-ins yet.");
    api.listPregnancyCheckIns.mockRejectedValue(new Error("offline"));
    await open();
    expect(words()).toContain("We couldn't load your check-ins.");
    expect(words()).not.toContain("There are no check-ins yet.");
  });
});

describe("on Home", () => {
  it("is nothing, also if it can't be loaded, unless they turned it on", async () => {
    await show(<MainNavigator />);
    expect(words()).toContain("Hello, Ada");
    expect(words()).not.toMatch(/week|pregnan|due date/i);
    api.pregnancyOnHome.mockRejectedValue(new Error("offline"));
    await show(<MainNavigator />);
    expect(words()).not.toMatch(/week|pregnan|due date|couldn't/i);
  });

  it("is the week and the date if they turned it on, until they turn it off", async () => {
    await open();
    api.updatePregnancy.mockRejectedValueOnce(new Error("offline"));
    await press("Show on Home");
    expect(words()).toContain("We couldn't change this. Try again in a moment.");
    await press("Show on Home");
    expect(isOn("Show on Home")).toBe(true);
    await back();
    await press("Home");
    expect(words()).toContain("Week by week\nWeek 12\nEstimated due date: July 9, 2027");
    await press("Week by week");
    await press("Show on Home");
    // The API does not answer any more. The old card must not be there meanwhile.
    api.pregnancyOnHome.mockReturnValue(new Promise(() => {}));
    await back();
    expect(words()).toContain("Hello, Ada");
    expect(words()).not.toContain("12 weeks");
  });
});
