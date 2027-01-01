// The screens under Me to make and change reminders, and to turn them on.

import { FamiliaClient } from "@familia/sdk";
import { AccessibilityInfo, Linking, Platform, StyleSheet } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notice } from "../src/lib/notice";
import { forget } from "../src/lib/reminders/keep";
import { takeNext } from "../src/lib/say-next";
import { MainNavigator } from "../src/navigation/MainNavigator";
import { ReminderFormScreen } from "../src/screens/reminders/ReminderFormScreen";
import { RemindersScreen } from "../src/screens/reminders/RemindersScreen";
import { Problem } from "../src/ui";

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
  typeAtOnce,
  words,
} from "./helpers";
import { alone } from "./navigation";
import * as Notifications from "./notifications";
import { phone } from "./notifications";

import type { Reminder, Reminders } from "@familia/domain";

const { api } = vi.hoisted(() => ({
  api: {
    getReminders: vi.fn(),
    getReminderPlan: vi.fn(),
    addReminder: vi.fn(),
    changeReminder: vi.fn(),
    deleteReminder: vi.fn(),
    switchAutomaticReminder: vi.fn(),
    changeReminderSettings: vi.fn(),
    getHealthProfile: vi.fn(),
    // Home shows how many doses are left.
    getMedicationDay: vi.fn(async () => ({ doses: [], medications: [] })),
  },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({
  api: new Proxy(api, { get: (all, call) => Reflect.get(all, call) ?? (async () => []) }),
  signOut: vi.fn(),
}));

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const one = (some: Partial<Reminder> = {}): Reminder => ({
  ...{ id: "a", kind: "walk", text: null, isOn: true, byEmail: false, next: null },
  schedule: { kind: "times", times: ["08:00", "20:30"], weekdays: EVERY_DAY },
  ...some,
});
const all = (...reminders: Reminder[]): Reminders => ({ timeZone: zone, reminders });
/** The name of its switch. The row beside it begins with "Change:". */
const WALK = "Take a walk, Every day at 08:00 and 20:30";

/** The error of the API, as the SDK gives it. */
async function refusal(status: number, body: object = {}): Promise<unknown> {
  const fetch = async () => Response.json(body, { status });
  const client = new FamiliaClient({ baseUrl: "http://api.example.com/", fetch });
  return client.deleteReminder("a").catch((err: unknown) => err);
}
const DONT_RELY = "Don't rely on it alone for an important medication.";
const Screen = ({ local = null, at = zone }: { local?: string | null; at?: string }) => (
  <RemindersScreen route={{ params: { local, zone: at } }} />
);

beforeEach(() => {
  phone.reset();
  phone.may = { status: "granted", canAskAgain: true };
  api.getReminders.mockResolvedValue(all());
  api.getReminderPlan.mockResolvedValue({ timeZone: zone, until: null, planned: [] });
  api.getHealthProfile.mockResolvedValue({ answers: {}, familyHistory: [] });
});
afterEach(async () => {
  await close();
  await forget();
  vi.clearAllMocks();
  Platform.OS = "ios";
});

describe("the list", () => {
  it("says that there are none, and offers the automatic ones, which are off", async () => {
    await show(<Screen />);
    expect(words()).toContain("You have no reminders yet.");
    for (const name of ["Dose times", "Checkups", "Visits"]) {
      expect(button(name).props.accessibilityState.checked).toBe(false);
    }
    expect(phone.asked).toBe(0);
    // Nothing has to be opened to read it.
    expect(words()).toContain(DONT_RELY);
  });

  it("says between which times one comes again and again, and on which days", async () => {
    const schedule = {
      ...{ kind: "every" as const, minutes: 90, from: "09:00", to: "17:00", weekdays: [1, 2] },
    };
    api.getReminders.mockResolvedValue(all(one({ schedule })));
    await show(<Screen />);
    expect(words()).toMatch(
      /Take a walk\nEvery 90 minutes\n09:00 to 17:00, Mon and Tue\nNext: .+\n/,
    );
  });

  it("has room for the largest text", async () => {
    api.getReminders.mockResolvedValue(all(one()));
    await show(<Screen />);
    const large = { width: 360, fontScale: 2 };
    const lookOfRow = () =>
      StyleSheet.flatten(button("Take a walk").props.style({ pressed: false }));
    expect(lookOfRow()).toMatchObject({ flex: 1 });
    // `show` begins with a phone as it is sold.
    await setPhone(large);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    // The switch is below the words now, which have the whole width.
    expect(lookOfRow()).not.toHaveProperty("flex");
    await show(<ReminderFormScreen route={{ params: { id: "a" } }} />);
    await setPhone(large);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("says what each is and when it comes next", async () => {
    api.getReminders.mockResolvedValue(all(one(), one({ id: "b", kind: "water", isOn: false })));
    await show(<Screen />);
    expect(words()).toMatch(
      /Take a walk\n08:00 and 20:30\nEvery day\nNext: (Today|Tomorrow) at (08:00|20:30)\n/,
    );
    // The switch shows that it is off.
    expect(words()).toMatch(/Drink water\n08:00 and 20:30\nEvery day\n(?!Next|This)/);
    // All of it in one sentence for a screen reader.
    const said = "Change: Drink water, Every day at 08:00 and 20:30, This reminder is off.";
    expect(button(said)).toBeTruthy();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("also tells a screen reader that one comes by email", async () => {
    api.getReminders.mockResolvedValue(all(one({ isOn: false, byEmail: true })));
    await show(<Screen />);
    const email = "This one comes by email too.";
    expect(words()).toContain(email);
    expect(button(`Change: ${WALK}, This reminder is off., ${email}`)).toBeTruthy();
  });

  it("can fail, and be loaded again", async () => {
    api.getReminders.mockRejectedValueOnce(new TypeError("Network request failed"));
    await show(<Screen />);
    expect(words()).toContain("We couldn't load your reminders.");
    expect(words()).not.toContain("You have no reminders yet.");
    expect(words()).toContain(DONT_RELY);
    await press("Try again");
    expect(words()).toContain("You have no reminders yet.");
  });

  it("shows what they wrote after a tap on its notification", async () => {
    const own = one({ kind: "own", text: "Call Ben" });
    const later = { kind: "times" as const, times: ["09:00"], weekdays: EVERY_DAY };
    api.getReminders.mockResolvedValue(
      all(own, one({ id: "b", kind: "own", text: "Read", schedule: later }), one({ id: "c" })),
    );
    await show(<Screen local="2026-03-02T08:00" />);
    expect(words()).toContain("You asked to be reminded\nCall Ben\nYour reminders\n");
  });

  it("shows it also for a time that the clocks skipped, which came later", async () => {
    const at = (time: string) => ({ kind: "times" as const, times: [time], weekdays: EVERY_DAY });
    api.getReminders.mockResolvedValue(
      all(one({ kind: "own", text: "Call Ben", schedule: at("02:30") })),
    );
    await show(<Screen local="2026-03-08T03:30" at="America/New_York" />);
    expect(words()).toContain("You asked to be reminded\nCall Ben\nYour reminders\n");
  });

  it("says so if the one they tapped was changed or deleted since", async () => {
    const gone = "This reminder was changed or deleted";
    api.getReminders.mockResolvedValue(all(one({ kind: "own", text: "Call Ben" })));
    await show(<Screen local="2026-03-02T09:00" />);
    expect(words()).toContain(gone);
    await show(<Screen />);
    expect(words()).not.toContain(gone);
    expect(words()).not.toContain("You asked to be reminded");
  });

  it("tells people with Android to open the app after they travelled", async () => {
    const about = "When you travel to another time zone";
    await show(<Screen />);
    await press("How this phone keeps them");
    expect(words()).toContain("When you sign out, this phone stops reminding you.");
    expect(words()).toContain("a notification never says what is in your records");
    expect(words()).toContain("A checkup is due from 60 days before its date");
    expect(words()).not.toContain(about);
    expect(words()).not.toContain("On a new phone");
    Platform.OS = "android";
    await show(<Screen />);
    await press("How this phone keeps them");
    expect(words()).toContain(about);
    expect(words()).toContain(
      "On a new phone, sign in once. Your reminders are then planned there.",
    );
  });
});

describe("a switch", () => {
  it("turns one off and on, and only then the phone asks", async () => {
    phone.may = { status: "undetermined", canAskAgain: true };
    api.getReminders.mockResolvedValue(all(one({ isOn: false })));
    api.changeReminder.mockResolvedValueOnce(all(one()));
    await show(<Screen />);
    await press(WALK);
    expect(api.changeReminder).toHaveBeenCalledWith("a", { isOn: true });
    expect(phone.asked).toBe(1);
    expect(button(WALK).props.accessibilityState.checked).toBe(true);
    api.changeReminder.mockResolvedValueOnce(all(one({ isOn: false })));
    await press(WALK);
    expect(button(`Change: ${WALK}, This reminder is off.`)).toBeTruthy();
    expect(phone.asked).toBe(1);
  });

  it("turns on one that goes by the records, and says nothing of them", async () => {
    const next = { at: "2999-01-01T09:00:00.000Z", local: "2999-01-01T09:00" };
    const dose = one({ id: "d", kind: "dose", schedule: null, next });
    api.switchAutomaticReminder.mockResolvedValue(all(dose));
    await show(<Screen />);
    await press("Dose times");
    expect(api.switchAutomaticReminder).toHaveBeenCalledWith({
      ...{ kind: "dose", timeZone: zone, isOn: true },
    });
    expect(words()).toMatch(/Next: .*2999 at 09:00/);
    expect(api.getReminderPlan).toHaveBeenCalled();
  });

  it("says why it couldn't be changed", async () => {
    api.getReminders.mockResolvedValue(all(one()));
    await show(<Screen />);
    for (const [err, text] of [
      [await refusal(404), "This reminder isn't there any more."],
      [await refusal(400), "We couldn't save this. Please try again."],
      [new TypeError("Network request failed"), "We don't know if this was saved."],
    ] as const) {
      api.changeReminder.mockRejectedValueOnce(err);
      await press(WALK);
      expect(words()).toContain(text);
      const said = root()
        .findAllByType(Problem)
        .filter(({ props }) => props.text);
      expect(said.map(({ props }) => props.isUnsure)).toEqual([err instanceof TypeError]);
      expect(button(WALK).props.accessibilityState.checked).toBe(true);
    }
  });
});

describe("a phone that may not show any", () => {
  it("says so only if one is on, and asks", async () => {
    const title = "This phone doesn't show your reminders yet";
    phone.may = { status: "undetermined", canAskAgain: true };
    await show(<Screen />);
    expect(words()).not.toContain(title);
    api.getReminders.mockResolvedValue(all(one()));
    await comeBack();
    expect(words()).toContain(title);
    expect(phone.asked).toBe(0);
    await press("Allow notifications");
    expect(phone.asked).toBe(1);
    expect(words()).not.toContain(title);
  });

  it("leads to the settings after a no, and notices when they come back", async () => {
    phone.may = { status: "denied", canAskAgain: false };
    api.getReminders.mockResolvedValue(all(one()));
    const settings = vi.spyOn(Linking, "openSettings");
    await show(<Screen />);
    await press("Open the settings");
    expect(settings).toHaveBeenCalled();
    phone.may = { status: "granted", canAskAgain: true };
    await comeBack();
    expect(words()).not.toContain("Notifications are turned off");
  });

  it("says so if the settings can't be opened", async () => {
    phone.may = { status: "denied", canAskAgain: false };
    api.getReminders.mockResolvedValue(all(one()));
    vi.spyOn(Linking, "openSettings").mockRejectedValueOnce(new Error("no"));
    await show(<Screen />);
    // It is above the list.
    expect(words().split("Your reminders")[0]).toContain("Notifications are turned off");
    await press("Open the settings");
    expect(words()).toContain("We couldn't open the settings.");
  });

  it("notices on Android that only the reminders are turned off", async () => {
    Platform.OS = "android";
    phone.channels.push("reminders");
    phone.isChannelOff = true;
    api.getReminders.mockResolvedValue(all(one()));
    await show(<Screen />);
    expect(words()).toContain("Notifications are turned off for this app, or only the reminders");
    expect(button("Open the settings")).toBeTruthy();
  });

  const NOT_SHOWN = "Won't show until you allow notifications.";
  const isDrawnOn = (name: string) => button(name).props.accessibilityState.checked as boolean;

  it("promises no time, and no switch looks on", async () => {
    const next = { at: "2999-01-01T09:00:00.000Z", local: "2999-01-01T09:00" };
    const both = all(one(), one({ id: "d", kind: "dose", schedule: null, next }));
    api.getReminders.mockResolvedValue(both);
    for (const canAskAgain of [true, false]) {
      phone.may = { status: "denied", canAskAgain };
      await show(<Screen />);
      expect(words()).not.toContain("Next:");
      expect(words().split(NOT_SHOWN)).toHaveLength(3);
      expect(button(`Change: ${WALK}, ${NOT_SHOWN}`)).toBeTruthy();
      expect([isDrawnOn(WALK), isDrawnOn("Dose times")]).toEqual([false, false]);
      expect(pressablesWithoutNameOrRoom()).toEqual([]);
    }
    // They allowed it in the settings, and what they chose is still there.
    phone.may = { status: "granted", canAskAgain: true };
    await comeBack();
    expect(words()).not.toContain(NOT_SHOWN);
    expect(words().split("Next:")).toHaveLength(3);
    expect([isDrawnOn(WALK), isDrawnOn("Dose times")]).toEqual([true, true]);
    expect(api.changeReminder).not.toHaveBeenCalled();
  });

  it("takes the promise back when they stop allowing it", async () => {
    api.getReminders.mockResolvedValue(all(one()));
    await show(<Screen />);
    expect(isDrawnOn(WALK)).toBe(true);
    Platform.OS = "android";
    phone.channels.push("reminders");
    phone.isChannelOff = true;
    await comeBack();
    expect(words()).toContain(NOT_SHOWN);
    expect(isDrawnOn(WALK)).toBe(false);
  });

  it("asks the phone after a press on such a switch, and changes nothing else", async () => {
    phone.may = { status: "undetermined", canAskAgain: true };
    api.getReminders.mockResolvedValue(all(one()));
    await show(<Screen />);
    await press(WALK);
    expect(phone.asked).toBe(1);
    expect(isDrawnOn(WALK)).toBe(true);
    expect(words()).toMatch(/Next: .+/);
    expect(api.changeReminder).not.toHaveBeenCalled();
  });

  it("leads to the settings from the switch after a no, and can still turn it off", async () => {
    phone.may = { status: "denied", canAskAgain: false };
    api.getReminders.mockResolvedValue(all(one()));
    api.changeReminder.mockResolvedValue(all(one({ isOn: false })));
    await show(<Screen />);
    await press(WALK);
    expect(words()).toContain("This phone doesn't show this reminder");
    await press("Not now");
    expect(api.changeReminder).not.toHaveBeenCalled();
    await press(WALK);
    await press("Turn it off");
    expect(api.changeReminder).toHaveBeenCalledExactlyOnceWith("a", { isOn: false });
    expect(words()).not.toContain(NOT_SHOWN);
  });

  it("says so at once if one is turned on after a no", async () => {
    phone.may = { status: "denied", canAskAgain: false };
    api.getReminders.mockResolvedValue(all(one({ isOn: false })));
    api.changeReminder.mockResolvedValue(all(one()));
    const said = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
    await show(<Screen />);
    await press(WALK);
    expect(words()).toContain(NOT_SHOWN);
    expect(isDrawnOn(WALK)).toBe(false);
    await vi.waitFor(() => expect(said).toHaveBeenCalledWith(NOT_SHOWN));
  });

  it("leaves the switch on for one that comes by email, and still promises nothing here", async () => {
    phone.may = { status: "denied", canAskAgain: false };
    api.getReminders.mockResolvedValue(all(one({ byEmail: true })));
    await show(<Screen />);
    expect(isDrawnOn(WALK)).toBe(true);
    expect(words()).toContain(NOT_SHOWN);
    expect(words()).toContain("This one comes by email too.");
  });

  it("doesn't promise anything if the phone doesn't say", async () => {
    vi.spyOn(Notifications, "getPermissionsAsync").mockRejectedValueOnce(new Error("no"));
    api.getReminders.mockResolvedValue(all(one()));
    await show(<Screen />);
    expect(words()).toContain("We don't know if this phone shows it.");
    expect(words()).not.toContain("Next:");
  });

  it("says when the phone still has the old ones", async () => {
    api.getReminders.mockResolvedValue(all(one({ isOn: false })));
    api.changeReminder.mockResolvedValue(all(one()));
    api.getReminderPlan.mockRejectedValueOnce(new TypeError("Network request failed"));
    await show(<Screen />);
    await press(WALK);
    expect(words()).toContain("This phone may still remind you as before your last change.");
    expect(words()).toContain("This phone may not have this one yet.");
    await press("Try again");
    expect(words()).not.toContain("This phone may still remind you");
  });
});

it("asks before it deletes one, and says if nobody knows whether it is gone", async () => {
  api.getReminders.mockResolvedValue(all(one()));
  await show(<ReminderFormScreen route={{ params: { id: "a" } }} />);
  await press("Delete");
  expect(api.deleteReminder).not.toHaveBeenCalled();
  expect(words()).toContain("It's deleted for good. You can't undo this.");
  await press("Keep it");
  expect(api.deleteReminder).not.toHaveBeenCalled();
  await press("Delete");
  const went = vi.spyOn(alone, "goBack");
  for (const [err, text] of [
    [await refusal(400), "We couldn't remove"],
    [new TypeError("Network request failed"), "We don't know if it was removed."],
  ] as const) {
    api.deleteReminder.mockRejectedValueOnce(err);
    await press("Delete");
    expect(words()).toContain(text);
  }
  expect(button("Look again")).toBeTruthy();
  expect(went).not.toHaveBeenCalled();
  api.deleteReminder.mockResolvedValue(all());
  await press("Delete");
  expect(api.deleteReminder).toHaveBeenLastCalledWith("a");
  expect(went).toHaveBeenCalledOnce();
  // The list says it at its top.
  expect(takeNext()).toBe("The reminder is deleted.");
});

describe("the email", () => {
  const EMAIL = "Email me: Checkups";
  const checkup = (some: Partial<Reminder> = {}) =>
    one({ id: "c", kind: "checkup", schedule: null, ...some });

  it("of an automatic one is below it while that is on, and is sent alone", async () => {
    await show(<Screen />);
    expect(() => button(EMAIL)).toThrow();
    api.getReminders.mockResolvedValue(all(checkup()));
    await show(<Screen />);
    expect(button(EMAIL).props.accessibilityState.checked).toBe(false);
    api.switchAutomaticReminder.mockResolvedValue(all(checkup({ byEmail: true })));
    await press(EMAIL);
    expect(api.switchAutomaticReminder).toHaveBeenCalledExactlyOnceWith({
      ...{ kind: "checkup", timeZone: zone, byEmail: true },
    });
    expect(button(EMAIL).props.accessibilityState.checked).toBe(true);
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("can be turned off while the reminder is off, and says if that failed", async () => {
    api.getReminders.mockResolvedValue(all(checkup({ isOn: false, byEmail: true })));
    await show(<Screen />);
    api.switchAutomaticReminder.mockRejectedValue(await refusal(400));
    await press(EMAIL);
    expect(words()).toContain("We couldn't save this. Please try again.");
    expect(button(EMAIL).props.accessibilityState.checked).toBe(true);
  });
});

describe("the time zone", () => {
  const CHANGE = "Use the time zone of this device";
  const other = { timeZone: "Pacific/Apia", reminders: [] };

  it("is not named while it is the one of the phone", async () => {
    await show(<Screen />);
    expect(words()).not.toMatch(/time zone/);
  });

  it("can be changed to the one of the phone", async () => {
    api.getReminders.mockResolvedValue(other);
    await show(<Screen />);
    expect(words()).toContain("Reminder emails go by the time in Pacific/Apia.");
    expect(words()).toContain(`This device is in another time zone: ${zone}.`);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    api.changeReminderSettings.mockRejectedValueOnce(new TypeError("Network request failed"));
    await press(CHANGE);
    expect(words()).toContain("We don't know if this was saved.");
    api.changeReminderSettings.mockResolvedValue(all());
    const said = vi.spyOn(notice, "show");
    await press(CHANGE);
    expect(api.changeReminderSettings).toHaveBeenLastCalledWith({ timeZone: zone });
    expect(said).toHaveBeenCalledExactlyOnceWith("The time zone is changed.");
    expect(() => button(CHANGE)).toThrow();
  });
});

describe("the form", () => {
  const chosen = (label: string) => button(label).props.accessibilityState.checked;

  it("makes one, from the list under Me and back", async () => {
    api.addReminder.mockResolvedValue(all(one()));
    await show(<MainNavigator />);
    await press("Me");
    await press("Reminders");
    await press("Add a reminder");
    expect(words()).toContain("New reminder");
    await press("What should we remind you of?: Take a walk");
    await type("Time", "8:00 am");
    expect(field("Time").props.accessibilityHint).toBe("This says 08:00.");
    // Nothing is said twice, and the line stays, so that nothing moves.
    await type("Time", "08:00");
    expect(field("Time").props.accessibilityHint).toBe("Such as 20:30");
    await press("Add another time");
    await type("Time 2", "8:30 PM");
    await press("On which days?: Sunday");
    api.getReminders.mockResolvedValue(all(one()));
    await press("Save");
    expect(api.addReminder).toHaveBeenCalledWith({
      draftId: expect.any(String),
      timeZone: zone,
      reminder: {
        ...{ kind: "walk", text: null, isOn: true, byEmail: false },
        schedule: { kind: "times", times: ["08:00", "20:30"], weekdays: [1, 2, 3, 4, 5, 6] },
      },
    });
    expect(words()).toMatch(/Take a walk\n08:00 and 20:30\nEvery day\nNext: .+/);
    // Above the list, so that they know without looking for it.
    expect(words().split("Your reminders")[0]).toContain("The reminder is saved.");
    // And not between the two sentences that belong together.
    expect(words()).toContain(`late, or not at all.\n${DONT_RELY}\nThe reminder is saved.\n`);
  });

  it("keeps what two times say before it is drawn again", async () => {
    await show(<MainNavigator />);
    await press("Me");
    await press("Reminders");
    await press("Add a reminder");
    await press("Add another time");
    await typeAtOnce(["Time 1", "08:00"], ["Time 2", "20:30"]);
    expect([field("Time 1").props.value, field("Time 2").props.value]).toEqual(["08:00", "20:30"]);
  });

  it("asks the phone when the first one is saved", async () => {
    // As Android 13 says it before the first question.
    phone.may = { status: "denied", canAskAgain: true };
    api.addReminder.mockResolvedValue(all(one()));
    await show(<ReminderFormScreen route={{ params: {} }} />);
    await press("What should we remind you of?: Drink water");
    await press("When?: Every so often, between two times");
    await type("How many minutes between two reminders?", "90");
    expect(phone.asked).toBe(0);
    await press("Save");
    expect(phone.asked).toBe(1);
    expect(api.addReminder.mock.calls[0]?.[0].reminder.schedule).toEqual({
      ...{ kind: "every", minutes: 90, from: "09:00", to: "17:00", weekdays: EVERY_DAY },
    });
  });

  it("says what is missing, at its field", async () => {
    await show(<ReminderFormScreen route={{ params: {} }} />);
    await press("Save");
    expect(words()).toContain("Choose what we should remind you of.");
    await press("What should we remind you of?: Something else");
    expect(words()).toContain("The notification doesn't show this text");
    await press("Save");
    expect(words()).toContain("Write what we should remind you of.");
    await type("Your text", "Call Ben");
    await press("Save");
    expect(words()).toContain("Write a time, such as 20:30.");
    expect(api.addReminder).not.toHaveBeenCalled();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    // It goes to the time that is wrong, and not to the first one.
    await type("Time", "8:00");
    await press("Add another time");
    await press("Save");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(moved.focused.at(-1)).toBe("Time 2");
  });

  it("has the email, which is off until they turn it on, and says what it shows", async () => {
    api.addReminder.mockResolvedValue(all(one()));
    await show(<ReminderFormScreen route={{ params: {} }} />);
    await press("What should we remind you of?: Take a walk");
    await type("Time", "8:00");
    expect(chosen("Email me")).toBe(false);
    expect(words()).not.toContain("The email doesn't show this text");
    await press("What should we remind you of?: Something else");
    expect(words()).toContain("The email doesn't show this text");
    await press("What should we remind you of?: Take a walk");
    await press("Email me");
    await press("Save");
    expect(api.addReminder.mock.calls[0]?.[0].reminder).toMatchObject({ byEmail: true });
  });

  it("changes one, and leaves its email as it is", async () => {
    const saved = one({ kind: "own", text: "Call Ben", isOn: false, byEmail: true });
    api.getReminders.mockResolvedValue(all(saved));
    api.changeReminder.mockResolvedValue(all(saved));
    await show(<ReminderFormScreen route={{ params: { id: "a" } }} />);
    expect(chosen("What should we remind you of?: Something else")).toBe(true);
    await type("Your text", "Call Eve");
    await press("Remove time 2");
    await press("Save");
    expect(api.changeReminder).toHaveBeenCalledWith("a", {
      ...{ kind: "own", text: "Call Eve", isOn: false, byEmail: true },
      schedule: { kind: "times", times: ["08:00"], weekdays: EVERY_DAY },
    });
    // It is still off.
    expect(phone.asked).toBe(0);
  });

  it("says if the one to change is gone", async () => {
    await show(<ReminderFormScreen route={{ params: { id: "a" } }} />);
    expect(words()).toContain("This reminder isn't there any more.");
  });

  it("says why it couldn't be saved, and sends the same one again as the same", async () => {
    await show(<ReminderFormScreen route={{ params: {} }} />);
    await press("What should we remind you of?: Stand up");
    await type("Time", "8:00 AM");
    for (const [err, text] of [
      [new TypeError("Network request failed"), "We don't know if this was saved."],
      [await refusal(409, { error: "too_many" }), "You have 30 reminders."],
      [await refusal(409, { error: "already_saved" }), "saved before, with other answers"],
      [await refusal(400), "We couldn't save this."],
    ] as const) {
      api.addReminder.mockRejectedValueOnce(err);
      await press("Save");
      expect(words()).toContain(text);
    }
    const [first, second, third, fourth] = api.addReminder.mock.calls.map(([sent]) => sent.draftId);
    expect([second, third]).toEqual([first, first]);
    // That one was saved, so the next try is another one.
    expect(fourth).not.toBe(first);
  });
});
