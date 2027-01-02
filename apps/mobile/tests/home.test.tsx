// Home at each time of the day: for someone with records, for someone new, and when something fails.

import { t } from "@familia/copy";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { features } from "../src/features";
import { notice } from "../src/lib/notice";
import { HomeScreen } from "../src/screens/HomeScreen";

import {
  button,
  close,
  comeBack,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  words,
} from "./helpers";
import { alone } from "./navigation";

import type { DayDose } from "@familia/domain";

const { api, askAgain } = vi.hoisted(() => ({
  api: {
    listConditions: vi.fn(),
    listMedications: vi.fn(),
    listAllergies: vi.fn(),
    listImmunizations: vi.fn(),
    listVisits: vi.fn(),
    listLabResults: vi.fn(),
    getHealthProfile: vi.fn(),
    getMedicationDay: vi.fn(),
    pregnancyOnHome: vi.fn(),
    getCycleSettings: vi.fn(),
    getCycle: vi.fn(),
    changeHealthProfile: vi.fn(),
    endSensitiveNotice: vi.fn(),
    listNotices: vi.fn(),
    unreadAlerts: vi.fn(),
    listFamilies: vi.fn(),
  },
  askAgain: vi.fn(),
}));
vi.mock("../src/lib/account", () => ({ askAgain }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));

const LISTS = [
  api.listConditions,
  api.listMedications,
  api.listAllergies,
  api.listImmunizations,
  api.listVisits,
  api.listLabResults,
];
const record = (some: object = {}) => ({
  ...{ id: "r", name: "Secretol", status: "active", source: "manual", sensitivity: "standard" },
  ...{ verificationStatus: "confirmed", reason: "Secretitis", providerName: "Dr. Secret" },
  ...some,
});
/** `at` is by the clock where the visit is, which is the one of this phone. */
function visit(at: string, some: object = {}) {
  const minutes = -new Date(at).getTimezoneOffset();
  const two = (number: number) => String(Math.floor(number)).padStart(2, "0");
  const offset = `${minutes < 0 ? "-" : "+"}${two(Math.abs(minutes) / 60)}:${two(Math.abs(minutes) % 60)}`;
  return record({
    ...{ id: "v", status: "planned", startTime: `${at}:00${offset}`, startTimePrecision: "time" },
    ...some,
  });
}
const dose = (clock: string, some: Partial<DayDose> = {}): DayDose => ({
  ...{ medicationId: "m", at: `2026-06-01T${clock}`, asNeeded: false, state: "open" },
  ...{ markId: null },
  ...some,
});
const MEDICATION = { id: "m", name: "Secretol", isCurrent: true, refill: null };
const setDay = (doses: DayDose[], some: object = {}) =>
  api.getMedicationDay.mockResolvedValue({
    ...{ now: "2026-06-01T12:00", doses, medications: [MEDICATION] },
    ...some,
  });
/** Monday, 1 June 2026, on the clock of the phone. */
const at = (hour: number, minute = 0) => vi.setSystemTime(new Date(2026, 5, 1, hour, minute));
const goTo = vi.spyOn(alone, "navigate");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(12);
  for (const list of LISTS) list.mockResolvedValue([]);
  api.listMedications.mockResolvedValue([record()]);
  api.getHealthProfile.mockResolvedValue({ answers: {}, familyHistory: [] });
  api.pregnancyOnHome.mockResolvedValue(null);
  api.listNotices.mockResolvedValue({ unseen: 0, notices: [] });
  api.unreadAlerts.mockResolvedValue({ unread: 0, urgent: false });
  api.listFamilies.mockResolvedValue([]);
  api.getCycleSettings.mockResolvedValue({ on: false, showOnHome: false });
  setDay([dose("08:00", { state: "taken" }), dose("08:00", { state: "skipped" }), dose("11:00")]);
});
afterEach(async () => {
  await close();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("today", () => {
  it.each([
    [6, "Now\n06:00\n08:00\n2 marked\n11:00\n1 later"],
    [12, "08:00\n2 marked\n11:00\n1 to mark\nNow\n12:00"],
    [19, "08:00\n2 marked\n11:00\n1 to mark\nNow\n19:00"],
    [23, "08:00\n2 marked\n11:00\n1 to mark\nNow\n23:00"],
  ])("at %i o'clock says what was due, what comes and where they are", async (hour, line) => {
    at(hour);
    await show(<HomeScreen />);
    expect(words()).toContain("Monday 1 June");
    expect(words()).toContain("Today\n2 of 3 marked\n");
    expect(words()).toContain(line);
  });

  it("counts neither what is taken as needed, nor marks anything here", async () => {
    setDay([dose("08:00"), dose("09:15", { asNeeded: true, state: "taken" })]);
    await show(<HomeScreen />);
    expect(words()).toContain("0 of 1 marked");
    expect(words()).not.toContain("09:15");
    expect(() => button("Taken")).toThrow();
  });

  it("moves on by itself, each minute", async () => {
    // A little before eleven, and the clock goes on for real.
    vi.setSystemTime(new Date(2026, 5, 1, 10, 59, 59, 900));
    const wait = vi.spyOn(globalThis, "setTimeout");
    await show(<HomeScreen />);
    expect(words()).toContain("Now\n10:59\n11:00\n1 later");
    const [next] = wait.mock.calls.filter(([, ms]) => ms === 100);
    wait.mockRestore();
    at(11);
    await act(async () => void (next?.[0] as () => void)());
    expect(words()).toContain("11:00\n1 to mark\nNow\n11:00");
  });

  it("never shows what was due yesterday as if it were today", async () => {
    await show(<HomeScreen />);
    expect(words()).toContain("2 of 3 marked");
    api.getMedicationDay.mockRejectedValue(new Error("offline"));
    vi.setSystemTime(new Date(2026, 5, 2, 7));
    await comeBack();
    expect(words()).toContain("Tuesday 2 June");
    expect(words()).not.toMatch(/\d marked|to mark/);
    expect(words()).toContain("We couldn't load today's medications.");
  });

  it("says that it may be old if it can't be asked again on the same day", async () => {
    await show(<HomeScreen />);
    api.getMedicationDay.mockRejectedValue(new Error("offline"));
    await comeBack();
    expect(words()).toContain("2 of 3 marked");
    expect(words()).toContain("This may be out of date.");
  });

  it("folds what is over if there are many times, and says that something is left", async () => {
    const times = ["06:00", "07:00", "08:00", "09:00", "18:00", "21:00"];
    setDay(times.map((time) => dose(time, { state: time < "09:00" ? "taken" : "open" })));
    await show(<HomeScreen />);
    expect(words()).toContain("4 earlier times\n1 to mark\nNow");
    expect(words()).not.toContain("07:00");
    await press("4 earlier times, 1 to mark");
    expect(words()).toContain("07:00\n1 marked");
  });

  it("has a visit of today as a time, and a sensitive one never", async () => {
    api.listVisits.mockResolvedValue([visit("2026-06-01T15:30")]);
    await show(<HomeScreen />);
    expect(words()).toContain("12:00\n15:30\nVisit");
    expect(words()).not.toContain("Your next visit");
    await press("Open the visit");
    expect(goTo).toHaveBeenLastCalledWith(expect.any(String), { kind: "visits", id: "v" });
    api.listVisits.mockResolvedValue([
      visit("2026-06-01T15:30", { sensitivity: "highly_sensitive" }),
    ]);
    await show(<HomeScreen />);
    expect(words()).not.toMatch(/15:30|\nVisit\n/);
    expect(words()).toContain(t("en", "home.nextVisit.sensitive"));
  });

  it("says that a refill is due, and not of what", async () => {
    const refill = { kind: "date", on: "2026-06-02", refillOn: "2026-06-02", daysLeft: 1 };
    setDay([], { medications: [{ ...MEDICATION, refill }] });
    await show(<HomeScreen />);
    expect(words()).toContain("No dose times today.");
    // After the button, which has to be seen first on a low phone.
    expect(words()).toContain(`Open today's medications\n${t("en", "doses.home.refill")}`);
  });
});

it("says when the next visit is, near as we say it", async () => {
  api.listVisits.mockResolvedValue([visit("2026-06-02T09:30")]);
  await show(<HomeScreen />);
  expect(words()).toContain("Your next visit\nTomorrow at 09:30\nOpen the visit");
  await press(t("en", "home.nextVisit.packet"));
  expect(goTo).toHaveBeenLastCalledWith("Packet", undefined);
});

it("names no record, no condition and no doctor", async () => {
  for (const list of LISTS) list.mockResolvedValue([record(), record({ id: "s" })]);
  api.listVisits.mockResolvedValue([
    visit("2026-06-01T15:30"),
    visit("2026-06-03T10:00", { id: "w" }),
  ]);
  await show(<HomeScreen />, { familyEnabled: true });
  expect(words()).toContain("Your next visit");
  // Also nothing that only a screen reader says.
  const said = root()
    .findAll((node) => typeof node.type === "string")
    .map(({ props }) => `${props.accessibilityLabel} ${props.accessibilityHint}`);
  expect(`${words()}${said.join()}`).not.toMatch(/secret/i);
});

it("asks how they are and starts a check-in with one press, before and after anything loads", async () => {
  let answer = () => {};
  api.listVisits.mockReturnValue(new Promise((resolve) => (answer = () => resolve([]))));
  await show(<HomeScreen />);
  for (let loaded = 0; loaded < 2; loaded++) {
    expect(words()).toContain("How are you today?\nStart a check-in\n");
    await press("Start a check-in");
    expect(goTo.mock.lastCall?.[0]).toBe("CheckIn");
    await act(async () => answer());
  }
});

it("one Try again asks for all that failed, not only for the part it stands in", async () => {
  api.listVisits.mockRejectedValue(new Error("offline"));
  api.getMedicationDay.mockRejectedValue(new Error("offline"));
  await show(<HomeScreen />);
  api.listVisits.mockResolvedValue([]);
  setDay([dose("11:00")]);
  api.getMedicationDay.mockClear();
  await press("Try again");
  expect(() => button("Try again")).toThrow();
  expect(api.getMedicationDay).toHaveBeenCalledOnce();
  expect(words()).toContain("0 of 1 marked");
});

it("keeps the place of the lists while they load, and names nothing that would move", async () => {
  let arrive = (_: unknown) => {};
  api.listVisits.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
  await show(<HomeScreen />);
  // The next visit comes above "My health", so neither is there before both are.
  expect(words()).not.toContain("My health");
  await act(async () => arrive([]));
  expect(words()).toContain("My health\n");
});

describe("for someone new", () => {
  beforeEach(() => {
    api.listMedications.mockResolvedValue([]);
    setDay([], { medications: [] });
  });

  it("has a good start, and no list of zeros", async () => {
    await show(<HomeScreen />);
    expect(words()).toContain("A good start");
    expect(words()).not.toMatch(/My health\n|Nothing yet|Today\n/);
    await press("Add a medication");
    expect(goTo).toHaveBeenLastCalledWith(expect.any(String), { kind: "medications" });
    await press("Make your emergency card");
    expect(goTo).toHaveBeenLastCalledWith("Emergency", undefined);
    expect(button("Finish setting up, 0 of 7 answered")).toBeTruthy();
  });

  it("is over with the first record, and is never said if that isn't known", async () => {
    await show(<HomeScreen />);
    api.listAllergies.mockResolvedValue([record()]);
    await comeBack();
    expect(words()).not.toContain("A good start");
    expect(words()).toContain("Allergies\n1 now");
    api.listAllergies.mockRejectedValue(new Error("offline"));
    await show(<HomeScreen />);
    expect(words()).not.toContain("A good start");
    api.listAllergies.mockResolvedValue([]);
    api.getHealthProfile.mockRejectedValue(new Error("offline"));
    await show(<HomeScreen />);
    expect(words()).not.toContain("A good start");
  });
});

it("says of the period calendar in a few words that there is no estimate", async () => {
  api.getCycleSettings.mockResolvedValue({ on: true, showOnHome: true });
  api.getCycle.mockResolvedValue({ on: true, days: [] });
  await show(<HomeScreen />);
  // What it needs for one stands in the calendar.
  expect(button("Period calendar, No estimate yet.")).toBeTruthy();
  expect(words()).not.toContain("full cycles");
});

it("asks no more to finish setting up once they closed that", async () => {
  api.getHealthProfile.mockResolvedValue({
    ...{ answers: {}, familyHistory: [], promptDismissedAt: "2026-01-01T00:00:00Z" },
  });
  await show(<HomeScreen />);
  expect(words()).not.toContain("Finish setting up");
});

describe("finish setting up", () => {
  const DISMISS = "Don't show this again";

  it("goes for good once they say so, and a notice says where the questions are", async () => {
    const says = vi.spyOn(notice, "show");
    api.changeHealthProfile.mockResolvedValue({});
    await show(<HomeScreen />);
    expect(words()).toContain("Finish setting up");
    await press(DISMISS);
    expect(api.changeHealthProfile).toHaveBeenCalledExactlyOnceWith({ dismissPrompt: true });
    expect(words()).not.toContain("Finish setting up");
    expect(() => button(DISMISS)).toThrow();
    expect(says).toHaveBeenCalledExactlyOnceWith(t("en", "home.setUp.dismissed"));
    notice.clear();
  });

  it("stays if that didn't work, and says so", async () => {
    api.changeHealthProfile.mockRejectedValue(new Error("offline"));
    await show(<HomeScreen />);
    await press(DISMISS);
    expect(words()).toContain("Finish setting up");
    expect(words()).toContain(t("en", "home.setUp.dismissFailed"));
    api.changeHealthProfile.mockResolvedValue({});
    await press(DISMISS);
    expect(words()).not.toContain(t("en", "home.setUp.dismissFailed"));
    notice.clear();
  });
});

it("says that an answer has ended, and not which one", async () => {
  await show(<HomeScreen />);
  expect(words()).not.toContain(t("en", "home.ended"));
  api.getHealthProfile.mockResolvedValue({
    ...{ answers: {}, familyHistory: [], endedAnswers: ["noAllergies"] },
  });
  await show(<HomeScreen />);
  expect(words()).toContain(t("en", "home.ended"));
  expect(words()).not.toMatch(/allerg\w* (has|have) ended/i);
  await press(t("en", "home.endedLink"));
  expect(goTo).toHaveBeenLastCalledWith("Health", undefined);
});

describe("that records were marked as sensitive", () => {
  const SAYS = t("en", "sensitive.notice");
  const marked = { sensitiveNoticeAt: "2026-05-01T00:00:00Z" };

  it("is only said to someone for whom that was done", async () => {
    await show(<HomeScreen />, { sensitiveNoticeAt: null });
    expect(words()).not.toContain(SAYS);
  });

  it("goes at once when they close it, also if nobody heard, and comes back another time", async () => {
    api.endSensitiveNotice.mockRejectedValue(new Error("offline"));
    await show(<HomeScreen />, marked);
    expect(words()).toContain(SAYS);
    await press("Close");
    expect(words()).not.toContain(SAYS);
    expect(api.endSensitiveNotice).toHaveBeenCalledOnce();
    expect(askAgain).not.toHaveBeenCalled();
    await show(<HomeScreen />, marked);
    expect(words()).toContain(SAYS);
  });

  it("goes too when they look at their records", async () => {
    api.endSensitiveNotice.mockResolvedValue(undefined);
    await show(<HomeScreen />, marked);
    await press(t("en", "sensitive.noticeLink"));
    expect(goTo).toHaveBeenLastCalledWith("Places", { screen: "Records" }, { pop: true });
    expect(words()).not.toContain(SAYS);
    expect(api.endSensitiveNotice).toHaveBeenCalledOnce();
    expect(askAgain).toHaveBeenCalledOnce();
  });
});

it("each part fails for itself, and says nothing of the calendar or a pregnancy", async () => {
  for (const call of Object.values(api)) call.mockRejectedValue(new Error("offline"));
  await show(<HomeScreen />);
  expect(words()).toContain("Hello, Ada");
  expect(button("Start a check-in")).toBeTruthy();
  expect(words()).toContain("We couldn't load today's medications.");
  expect(words()).toContain("We couldn't load your health records.");
  expect(words()).not.toMatch(/period|week|pregnan|Nothing yet|\d marked/i);
});

it("keeps bringing in numbers of the phone, whatever is shown", async () => {
  const card = features.find(({ key }) => key === "healthApps")?.HomeCard;
  const isMounted = () => root().findAll((node) => node.type === card).length;
  expect(card).toBeTruthy();
  await show(<HomeScreen />);
  expect(isMounted()).toBe(1);
  api.listMedications.mockResolvedValue([]);
  await show(<HomeScreen />);
  expect(isMounted()).toBe(1);
  for (const call of Object.values(api)) call.mockRejectedValue(new Error("offline"));
  await show(<HomeScreen />);
  expect(isMounted()).toBe(1);
});

it("has the way to the family only if there are any", async () => {
  await show(<HomeScreen />, { familyEnabled: true });
  await press("Family, Connect with relatives, and send each other family alerts.");
  await show(<HomeScreen />, { familyEnabled: false });
  expect(words()).not.toMatch(/famil/i);
});

it("can be read and used at 200 % on a small phone", async () => {
  api.listVisits.mockResolvedValue([visit("2026-06-02T09:30")]);
  api.getHealthProfile.mockResolvedValue({
    ...{ answers: {}, familyHistory: [], endedAnswers: ["noAllergies"] },
  });
  await show(<HomeScreen />, { familyEnabled: true, sensitiveNoticeAt: "2026-05-01T00:00:00Z" });
  await setPhone({ width: 360, height: 740, fontScale: 2 });
  expect(pressablesWithoutNameOrRoom()).toEqual([]);
  const cut = root().findAll((node) => String(node.type) === "Text" && node.props.numberOfLines);
  expect(cut).toEqual([]);
});
