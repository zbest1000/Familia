// What stays planned on the phone: after a change, in another time zone, without a connection,
// and after signing out.

import { Platform } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forget, keptNow, refresh, turnedOn } from "../src/lib/reminders/keep";
import { OpensReminder, PlansReminders } from "../src/lib/reminders/KeepReminders";
import { permission } from "../src/lib/reminders/phone";
import { MainNavigator } from "../src/navigation/MainNavigator";

import { close, comeBack, show } from "./helpers";
import { alone } from "./navigation";
import { phone } from "./notifications";

import type { PlannedReminder, ReminderPlan } from "@familia/domain";

const { api, saved } = vi.hoisted(() => ({
  api: {
    ...{ getReminderPlan: vi.fn(), getReminders: vi.fn(), getHealthProfile: vi.fn() },
    // Home shows how many doses are left.
    getMedicationDay: vi.fn(async () => ({ doses: [], medications: [] })),
  },
  saved: new Set<() => void>(),
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({
  api: new Proxy(api, { get: (all, call) => Reflect.get(all, call) ?? (async () => []) }),
  signOut: vi.fn(),
  onSaved: (fn: () => void) => {
    saved.add(fn);
    return () => saved.delete(fn);
  },
}));

const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
const goTo = (timeZone: string) =>
  zone.mockReturnValue({ timeZone, locale: "en-US" } as Intl.ResolvedDateTimeFormatOptions);

const water = (day: number): PlannedReminder => ({
  ...{ id: `w@${day}`, reminderId: "w", kind: "water", text: null },
  ...{ at: `2999-01-0${day}T13:00:00.000Z`, local: `2999-01-0${day}T08:00` },
});
const plan = (...planned: PlannedReminder[]): ReminderPlan => ({
  ...{ timeZone: "America/New_York", until: "2999-02-01T00:00:00.000Z", planned },
});
const locals = () => [...phone.scheduled.values()].map(({ content }) => content.data.local);

beforeEach(() => {
  phone.reset();
  phone.may = { status: "granted", canAskAgain: true };
  goTo("America/New_York");
  api.getReminderPlan.mockResolvedValue(plan(water(1), water(2)));
  api.getReminders.mockResolvedValue({ timeZone: "America/New_York", reminders: [] });
  api.getHealthProfile.mockResolvedValue({ answers: {}, familyHistory: [] });
});
afterEach(async () => {
  await close();
  await forget();
  vi.clearAllMocks();
  Platform.OS = "ios";
});

describe("the phone", () => {
  it("has the next ones, by the clock on the wall of an iPhone", async () => {
    await refresh();
    expect(api.getReminderPlan).toHaveBeenCalledWith({
      ...{ timeZone: "America/New_York", days: 14, onceDays: 365 },
    });
    expect(locals()).toEqual(["2999-01-01T08:00", "2999-01-02T08:00"]);
    expect(phone.scheduled.get("water@2999-01-01T08:00")?.trigger).toEqual({
      ...{ type: "calendar", year: 2999, month: 1, day: 1, hour: 8, minute: 0, second: 0 },
      repeats: false,
    });
    expect(keptNow()).toBe("set");
  });

  it("has them by the moment on Android, in a channel of their own", async () => {
    Platform.OS = "android";
    await refresh();
    expect(phone.channels).toEqual(["reminders"]);
    const { trigger } = phone.scheduled.get("water@2999-01-01T08:00") ?? {};
    const date = new Date("2999-01-01T13:00:00.000Z");
    expect(trigger).toEqual({ type: "date", date, channelId: "reminders" });
  });

  it("drops the ones that are not in the new plan", async () => {
    await refresh();
    api.getReminderPlan.mockResolvedValue(plan(water(2), water(3)));
    await refresh();
    expect(locals()).toEqual(["2999-01-02T08:00", "2999-01-03T08:00"]);
    api.getReminderPlan.mockResolvedValue({ ...plan(), until: null });
    await refresh();
    expect(locals()).toEqual([]);
  });

  it("keeps the ones it has without a connection", async () => {
    await refresh();
    api.getReminderPlan.mockRejectedValue(new TypeError("Network request failed"));
    await refresh();
    expect(locals()).toHaveLength(2);
    expect(keptNow()).toBe("failed");
  });

  it("moves them to another time zone, also without a connection", async () => {
    Platform.OS = "android";
    await refresh();
    goTo("Asia/Tokyo");
    api.getReminderPlan.mockRejectedValue(new TypeError("Network request failed"));
    await refresh();
    expect(locals()).toEqual(["2999-01-01T08:00", "2999-01-02T08:00"]);
    expect(phone.scheduled.get("water@2999-01-01T08:00")?.trigger.date).toEqual(
      new Date("2998-12-31T23:00:00.000Z"),
    );
  });

  it("isn't asked for a plan while they have turned off only the reminders on Android", async () => {
    await refresh();
    phone.channels.push("reminders");
    phone.isChannelOff = true;
    // An iPhone has no such setting.
    expect(await permission()).toBe("allowed");
    Platform.OS = "android";
    expect(await permission()).toBe("refused");
    await refresh();
    expect(api.getReminderPlan).toHaveBeenCalledTimes(1);
    expect(keptNow()).toBe("off");
    phone.isChannelOff = false;
    await refresh();
    expect(keptNow()).toBe("set");
  });

  it("isn't asked for a plan that it may not show", async () => {
    phone.may = { status: "undetermined", canAskAgain: true };
    await refresh();
    expect(api.getReminderPlan).not.toHaveBeenCalled();
    expect(phone.asked).toBe(0);
    expect(keptNow()).toBe("off");
  });

  it.each(["undetermined", "denied"] as const)(
    "asks once if it says %s at first",
    async (status) => {
      // An iPhone says the first one before it has asked, and Android 13 the other one.
      phone.may = { status, canAskAgain: true };
      await turnedOn();
      expect(phone.asked).toBe(1);
      expect(locals()).toHaveLength(2);
      await turnedOn();
      expect(phone.asked).toBe(1);
    },
  );

  it("doesn't ask again after a no", async () => {
    phone.may = { status: "undetermined", canAskAgain: true };
    phone.says = { status: "denied", canAskAgain: false };
    await turnedOn();
    await turnedOn();
    expect(phone.asked).toBe(1);
    expect(locals()).toEqual([]);
  });
});

describe("signing out", () => {
  it("leaves nothing, also of what is on the lock screen", async () => {
    await refresh();
    phone.shown = 1;
    await forget();
    expect(locals()).toEqual([]);
    expect(phone.shown).toBe(0);
    expect(keptNow()).toBeNull();
  });

  it("leaves nothing while a plan is on its way", async () => {
    let answer = (_: ReminderPlan) => {};
    api.getReminderPlan.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const asking = refresh();
    await vi.waitFor(() => expect(api.getReminderPlan).toHaveBeenCalled());
    const leaving = forget();
    answer(plan(water(1), water(2)));
    await Promise.all([asking, leaving]);
    expect(locals()).toEqual([]);
    expect(keptNow()).toBeNull();
  });

  it("leaves nothing while they are being set", async () => {
    let goOn = () => {};
    phone.slow = () => new Promise((resolve) => (goOn = resolve));
    const setting = refresh();
    await vi.waitFor(() => expect(String(goOn)).toContain("native code"));
    const leaving = forget();
    phone.slow = async () => {};
    goOn();
    await Promise.all([setting, leaving]);
    expect(locals()).toEqual([]);
  });

  it("doesn't keep the next person from theirs", async () => {
    const leaving = forget();
    await Promise.all([leaving, refresh()]);
    expect(locals()).toHaveLength(2);
  });
});

describe("while the app is open", () => {
  const App = () => (
    <>
      <MainNavigator />
      <PlansReminders />
      <OpensReminder />
    </>
  );

  it("plans when it opens, when it comes back, and after something was saved", async () => {
    await show(<App />);
    expect(api.getReminderPlan).toHaveBeenCalledTimes(1);
    await comeBack();
    expect(api.getReminderPlan).toHaveBeenCalledTimes(2);
    // Two at once are asked for once.
    await act(async () => [...saved, ...saved].forEach((tell) => tell()));
    await vi.waitFor(() => expect(api.getReminderPlan).toHaveBeenCalledTimes(3));
    await close();
    expect(saved.size).toBe(0);
  });

  it("opens the reminders after a tap on one that they wrote, also if that starts the app", async () => {
    const goes = vi.spyOn(alone, "navigate");
    phone.tap("own@2026-03-02T08:00", { at: "", zone: "UTC", local: "2026-03-02T08:00" });
    await show(<App />);
    expect(goes.mock.calls).toEqual([["Reminders", { local: "2026-03-02T08:00", zone: "UTC" }]]);
    // The next start doesn't do it again.
    expect(phone.tapped).toBeNull();
    await act(async () => phone.tap("dose@2026-03-02T09:00", {}));
    expect(goes).toHaveBeenCalledTimes(1);
  });
});
