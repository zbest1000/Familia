// The screen about health apps, what it brings in and what it deletes.

import { APP_NAME } from "@familia/copy";
import { FamiliaClient } from "@familia/sdk";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetAll } from "../src/lib/at-sign-out";
import { HealthSync, healthSyncOf, PAUSE } from "../src/lib/health-sync";
import { BringInOnOpen } from "../src/screens/health-apps/BringInOnOpen";
import { BroughtInScreen } from "../src/screens/health-apps/BroughtInScreen";
import { HealthAppsScreen } from "../src/screens/health-apps/HealthAppsScreen";
import { Problem } from "../src/ui";

import { emptyPhone, nativeHealth, phone } from "./health-source";
import {
  ADA,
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
import { kept, setItemAsync } from "./secure-store";

import type { HealthSource, NewNumbers } from "../src/lib/health-source";

const { api, signedIn } = vi.hoisted(() => ({
  api: {
    ingestWearableSamples: vi.fn(async (_: object[]): Promise<unknown> => undefined),
    importMeasurements: vi.fn(),
    broughtIn: vi.fn(),
    deleteBroughtIn: vi.fn(async (): Promise<unknown> => undefined),
  },
  signedIn: { userId: "" as string | null },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/native-health", () => import("./health-source"));
vi.mock("../src/lib/api", () => ({ api, getUserId: () => signedIn.userId, signOut: vi.fn() }));

const ID = "7b0c1f9e-3a53-4b9a-9a43-0f3cf5b0b0a1";
const STEPS: NewNumbers = {
  days: [{ day: "2026-05-14", metric: "steps", value: 5120 }],
  measurements: [],
};
const WEIGHT: NewNumbers = {
  days: [],
  measurements: [
    {
      id: ID,
      measuredOn: "2026-05-14",
      reading: { kind: "weight", typed: { value: 70.25, unit: "kg" } },
    },
  ],
};
const NOT_ALLOWED = `Your phone doesn't let ${APP_NAME} read this.`;
/** Another person each time, since what is on is kept for each of them. */
let people = 0;
let me: { id: string };
const keptOfMe = () => JSON.parse(kept.get(`familia.health.${me.id}`) ?? "{}");
/** Fails as the real client does when the API refuses. */
const refuse = (status: number, error: string) => () =>
  new FamiliaClient({
    baseUrl: "http://api.example.com",
    fetch: async () => Response.json({ error }, { status }),
    retry: 0,
  }).deleteBroughtIn();

beforeEach(() => {
  me = { id: `${ADA.id}-${++people}` };
  signedIn.userId = me.id;
  kept.clear();
  emptyPhone();
  for (const call of Object.values(api)) call.mockReset().mockResolvedValue({ count: 1 });
  phone.has = { steps: STEPS, weight: WEIGHT };
});
afterEach(async () => {
  await close();
  vi.useRealTimers();
});

/** Turns steps on, and goes to the page with the numbers. */
const showNumbers = async () => {
  await showScreen();
  await press("Steps");
  const steps = { source: "google_health_connect", ...STEPS.days[0] };
  api.broughtIn.mockImplementation(async () =>
    api.deleteBroughtIn.mock.settledResults.some(({ type }) => type === "fulfilled")
      ? { days: [], measurements: [] }
      : { days: [steps], measurements: [] },
  );
  await show(<BroughtInScreen />, me);
};
/** The name of each switch is only what it brings in. A screen reader says if it is on. */
const KINDS = ["Steps", "Sleep", "Heart rate", "Blood oxygen", "Weight", "Blood pressure"];
const isOn = (kind: string) => button(kind).props.accessibilityState.checked as boolean;
const showScreen = () => show(<HealthAppsScreen />, me);

describe("the screen", () => {
  it("explains first, and asks the phone only after a press", async () => {
    await showScreen();
    expect(words()).toContain("Nothing comes in until you turn it on.");
    await press("How it works");
    expect(words()).toContain("It never adds, changes or deletes anything in Health Connect.");
    expect(words()).toContain("Nobody else can see them unless you share them yourself.");
    expect(words()).toContain("Nothing is read while it's closed.");
    expect(nativeHealth.ask).not.toHaveBeenCalled();
    expect(nativeHealth.read).not.toHaveBeenCalled();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    for (const kind of KINDS) expect(isOn(kind)).toBe(false);

    await press("Steps");
    expect(nativeHealth.ask.mock.calls).toEqual([["steps"]]);
    expect(nativeHealth.read.mock.calls.map(([type]) => type)).toEqual(["steps"]);
    expect(api.ingestWearableSamples.mock.calls).toEqual([
      [
        [
          {
            ...{ day: "2026-05-14", metric: "steps", value: 5120, unit: "steps" },
            source: "google_health_connect",
            capturedAt: expect.any(String),
          },
        ],
      ],
    ]);
    expect(words()).toMatch(/Brought in last: \d+ \w+ \d{4}/);
    expect(KINDS.filter(isOn)).toEqual(["Steps"]);
    // How far it was read is kept, and no number.
    expect(keptOfMe()).toEqual({ steps: { last: { at: expect.any(String) } } });
    expect(JSON.stringify([...kept])).not.toContain("5120");
  });

  it("says that each kind has to be turned on again after signing in again", async () => {
    await showScreen();
    await press("How it works");
    expect(words()).toContain("After you sign in again, turn on each kind that you want.");
  });

  it("says so if the phone doesn't allow it", async () => {
    phone.saysYes = false;
    await showScreen();
    await press("Weight");
    expect(words()).toContain(NOT_ALLOWED);
    expect(isOn("Weight")).toBe(false);
    expect(nativeHealth.read).not.toHaveBeenCalled();
    // It is what they chose, so it isn't drawn as if something broke. The way out is right there.
    expect(
      root()
        .findAllByType(Problem)
        .filter(({ props }) => props.text),
    ).toEqual([]);
    expect(words()).toMatch(/allow it in Health Connect\.\nOpen Health Connect\nBlood pressure\n/);
    nativeHealth.ask.mockRejectedValueOnce(new Error("no"));
    await press("Weight");
    expect(words()).toContain("That didn't work. Try again.");
    expect(isOn("Weight")).toBe(false);
  });

  it("is on only after the phone has said yes, and shows that it waits until then", async () => {
    let answer = (_: boolean) => {};
    nativeHealth.ask.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await showScreen();
    await press("Steps");
    expect(button("Steps").props.accessibilityState).toEqual({
      ...{ checked: false, disabled: true, busy: true },
    });
    phone.allowed = ["steps"];
    await act(async () => answer(true));
    await vi.waitFor(() => expect(button("Steps").props.accessibilityState.busy).toBe(false));
    expect(isOn("Steps")).toBe(true);
  });

  it("has room for the largest text", async () => {
    await showScreen();
    await setPhone({ width: 360, fontScale: 2 });
    await press("Steps");
    phone.allowed = [];
    await comeBack();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("says so if the health app can't be opened", async () => {
    nativeHealth.open.mockRejectedValueOnce(new Error("no"));
    await showScreen();
    await press("Open Health Connect");
    expect(words()).toContain("We couldn't open Health Connect.");
  });

  it("goes on from the last time, and stops when a kind is turned off", async () => {
    await showScreen();
    await press("Steps");
    await press("Weight");
    expect(api.importMeasurements).toHaveBeenCalledTimes(1);
    nativeHealth.read.mockClear();
    await press("Steps");
    expect(isOn("Steps")).toBe(false);
    const { weight } = keptOfMe();
    await press("Bring in new numbers now");
    expect(nativeHealth.read.mock.calls).toEqual([
      ["weight", { last: weight.last, now: expect.any(Date), weightUnit: "kg" }],
    ]);
    expect(Object.keys(keptOfMe())).toEqual(["weight"]);
  });

  it.each([
    ["US", "metric", "kg"],
    ["GB", "imperial", "lb"],
  ] as const)("asks for weights in the unit they chose: %s, %s", async (country, units, unit) => {
    await show(<HealthAppsScreen />, { ...me, country, preferredUnits: units });
    await press("Weight");
    expect(nativeHealth.read.mock.calls[0]?.[1].weightUnit).toBe(unit);
  });

  it("takes the new unit at once if they choose another one", () => {
    const of = (weightUnit: "kg" | "lb") =>
      healthSyncOf(nativeHealth as HealthSource, { userId: me.id, weightUnit });
    const mine = of("kg");
    expect(of("lb")).toBe(mine);
    expect(mine.person.weightUnit).toBe("lb");
  });

  it("says that deleting a number in the health app may not remove it here", async () => {
    await showScreen();
    await press("How it works");
    expect(words()).toContain("If you delete something in Health Connect, what came in before can");
  });

  it("shows what the phone no longer allows, and doesn't read it", async () => {
    await showScreen();
    await press("Steps");
    phone.allowed = [];
    nativeHealth.read.mockClear();
    await comeBack();
    expect(words()).toContain(NOT_ALLOWED);
    // It doesn't come in, so the switch doesn't say that it does.
    expect(isOn("Steps")).toBe(false);
    await press("Bring in new numbers now");
    expect(nativeHealth.read).not.toHaveBeenCalled();
    await press("Allow again: Steps");
    expect(words()).not.toContain(NOT_ALLOWED);
    expect(isOn("Steps")).toBe(true);
    expect(nativeHealth.read).toHaveBeenCalledTimes(1);
  });

  it("says it once if the phone allows none of them any more", async () => {
    await showScreen();
    for (const kind of KINDS) await press(kind);
    phone.allowed = [];
    await comeBack();
    expect(words().split("Your phone doesn't let")).toHaveLength(2);
    expect(words()).toContain(
      "read these: Steps, Sleep, Heart rate, Blood oxygen, Weight and Blood pressure. You can allow them in Health Connect.\nOpen Health Connect\nSteps\n",
    );
    expect(words().split("Open Health Connect")).toHaveLength(2);
    expect(KINDS.filter(isOn)).toEqual([]);
    for (const kind of KINDS) {
      expect(button(`Allow again: ${kind}`)).toBeTruthy();
      expect(button(`Leave it off: ${kind}`)).toBeTruthy();
    }
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    // After a press the answer is also there, where they look.
    phone.saysYes = false;
    await press("Allow again: Weight");
    expect(words().split(NOT_ALLOWED)).toHaveLength(2);
    expect(words().split("Open Health Connect")).toHaveLength(2);
    // The last one says it in its row again.
    for (const kind of KINDS.slice(1)) await press(`Leave it off: ${kind}`);
    expect(words()).not.toContain("read these");
    expect(words()).toMatch(
      /Steps\n[^]*allow it in Health Connect\.\n[^]*Open Health Connect\nSleep\n/,
    );
    expect(words().split("Open Health Connect")).toHaveLength(2);
    await press("Leave it off: Steps");
    expect(words()).not.toContain("Your phone doesn't let");
    expect(words().split("Open Health Connect")).toHaveLength(2);
  });

  it("can turn off one that the phone no longer allows, without asking it", async () => {
    await showScreen();
    await press("Steps");
    phone.allowed = [];
    await comeBack();
    nativeHealth.ask.mockClear();
    expect(words()).not.toMatch(/^Turn off$/m);
    await press("Leave it off: Steps");
    expect(nativeHealth.ask).not.toHaveBeenCalled();
    expect(keptOfMe()).toEqual({});
    expect(words()).not.toContain(NOT_ALLOWED);
  });

  it("says that Apple doesn't tell if they said no", async () => {
    Object.assign(nativeHealth, { app: "apple_health", tellsRefusal: false });
    await showScreen();
    expect(words()).not.toContain("Apple doesn't tell us");
    await press("Steps");
    expect(words()).toContain("Apple doesn't tell us if you said no.");
    await press("Open Apple Health");
    expect(nativeHealth.open).toHaveBeenCalledTimes(1);
  });

  it("offers nothing to turn on without Health Connect", async () => {
    phone.state = "missing";
    await showScreen();
    expect(words()).toContain("This phone has no Health Connect");
    expect(() => button("Steps")).toThrow();
    phone.state = "needs_update";
    await comeBack();
    await press("Get Health Connect");
    expect(nativeHealth.open).toHaveBeenCalledTimes(1);
  });

  it("offers to try again if the phone can't say what is on", async () => {
    nativeHealth.find.mockRejectedValueOnce(new Error("broken"));
    await showScreen();
    expect(words()).toContain("We couldn't read on this phone what is turned on.");
    await press("Try again");
    expect(isOn("Steps")).toBe(false);
  });
});

describe("if it can't be saved", () => {
  it("says so, and sends the same again the next time", async () => {
    api.ingestWearableSamples.mockRejectedValueOnce(new Error("no connection"));
    await showScreen();
    await press("Steps");
    expect(words()).toMatch(/couldn't|connection/);
    expect(keptOfMe()).toEqual({ steps: { last: null } });
    await press("Bring in new numbers now");
    expect(nativeHealth.read.mock.calls.at(-1)?.[1]).toMatchObject({ last: null });
    expect(keptOfMe().steps.last).not.toBeNull();
  });

  it("still brings in the others if one can't be read", async () => {
    await showScreen();
    await press("Steps");
    await press("Weight");
    api.importMeasurements.mockClear();
    nativeHealth.read.mockRejectedValueOnce(new Error("broken"));
    await press("Bring in new numbers now");
    expect(words()).toContain("We couldn't bring everything in.");
    expect(api.importMeasurements).toHaveBeenCalledTimes(1);
  });

  it("leaves out what no person can weigh, and says that", async () => {
    const [good] = WEIGHT.measurements as [NewNumbers["measurements"][number]];
    const bad = { ...good, reading: { kind: "weight", typed: { value: 0, unit: "kg" } } } as const;
    phone.has.weight = { days: [], measurements: [bad, good] };
    await showScreen();
    await press("Weight");
    expect(api.importMeasurements.mock.calls).toEqual([[[good]]]);
    expect(words()).toContain("Some weights or blood pressures were left out");
  });
});

describe("deleting", () => {
  it("asks first, turns everything off and deletes", async () => {
    await showNumbers();
    await press("Delete the numbers from your phone");
    expect(api.deleteBroughtIn).not.toHaveBeenCalled();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Keep them");
    await press("Delete the numbers from your phone");
    await press("Delete them for good");
    expect(api.deleteBroughtIn).toHaveBeenCalledTimes(1);
    expect(keptOfMe()).toEqual({});
    expect(words()).toContain("All numbers from your phone are deleted");
    // There is nothing left to delete.
    expect(words()).toContain("There are no numbers from your phone here.");
    expect(() => button("Delete the numbers from your phone")).toThrow();
    expect(keptOfMe()).toEqual({});
    await showScreen();
    expect(isOn("Steps")).toBe(false);
  });

  it("says if it failed, and stays off", async () => {
    api.deleteBroughtIn.mockRejectedValue(new Error("no connection"));
    await showNumbers();
    await press("Delete the numbers from your phone");
    await press("Delete them for good");
    expect(words()).toContain("Everything is off, but we couldn't delete");
    button("Delete them for good");
    await press("Keep them");
    expect(keptOfMe()).toEqual({});
    await showScreen();
    expect(isOn("Steps")).toBe(false);
  });
});

describe("deleting on a phone that can't keep that everything is off", () => {
  const deleteThem = async () => {
    await showNumbers();
    setItemAsync.mockRejectedValueOnce(new Error("no room"));
    await press("Delete the numbers from your phone");
    await press("Delete them for good");
    expect(api.deleteBroughtIn).toHaveBeenCalledTimes(1);
  };

  it("deletes all the same, and says that it may be on the next time", async () => {
    await deleteThem();
    expect(words()).toContain("All numbers from your phone are deleted");
    expect(words()).toContain("It's off now, but your phone couldn't keep that.");
    await showScreen();
    expect(isOn("Steps")).toBe(false);
  });

  it("says so if that failed too, and can try both again", async () => {
    api.deleteBroughtIn.mockRejectedValueOnce(new Error("no connection"));
    await deleteThem();
    expect(words()).toContain("your phone couldn't keep that everything is off. Try again.");
    await press("Delete them for good");
    expect(keptOfMe()).toEqual({});
    expect(words()).toContain("All numbers from your phone are deleted");
    expect(words()).not.toContain("couldn't");
  });
});

describe("when the app opens", () => {
  it("brings in what is on, and again only after a while", async () => {
    kept.set(`familia.health.${me.id}`, JSON.stringify({ steps: { last: null } }));
    phone.allowed = ["steps"];
    await show(<BringInOnOpen />, me);
    expect(words()).toBe("");
    expect(api.ingestWearableSamples).toHaveBeenCalledTimes(1);
    await comeBack();
    expect(nativeHealth.read).toHaveBeenCalledTimes(1);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + PAUSE });
    await comeBack();
    expect(nativeHealth.read).toHaveBeenCalledTimes(2);
  });

  it("tries again the next time if it failed, without the pause", async () => {
    kept.set(`familia.health.${me.id}`, JSON.stringify({ steps: { last: null } }));
    phone.allowed = ["steps"];
    api.ingestWearableSamples.mockRejectedValueOnce(new Error("no connection"));
    await show(<BringInOnOpen />, me);
    await comeBack();
    expect(api.ingestWearableSamples).toHaveBeenCalledTimes(2);
    expect(keptOfMe().steps.last).not.toBeNull();
    await comeBack();
    expect(api.ingestWearableSamples).toHaveBeenCalledTimes(2);
  });

  it("waits if there is no room for more, since that can't work a moment later", async () => {
    kept.set(`familia.health.${me.id}`, JSON.stringify({ weight: { last: null } }));
    phone.allowed = ["weight"];
    api.importMeasurements.mockImplementation(refuse(409, "too_many_entries"));
    await show(<BringInOnOpen />, me);
    await comeBack();
    expect(api.importMeasurements).toHaveBeenCalledTimes(1);
    await showScreen();
    expect(words()).toContain("You have as many measurements as we can keep.");
  });

  it("does nothing for someone who turned nothing on", async () => {
    await show(<BringInOnOpen />, me);
    expect(nativeHealth.allowed).not.toHaveBeenCalled();
    expect(nativeHealth.read).not.toHaveBeenCalled();
  });
});

describe("while it brings something in", () => {
  const many = (count: number): NewNumbers => ({
    days: Array.from({ length: count }, () => ({ ...STEPS.days[0]!, value: 1 })),
    measurements: [],
  });
  const sync = () =>
    new HealthSync(nativeHealth as HealthSource, { userId: me.id, weightUnit: "kg" });

  it("sends it in parts", async () => {
    phone.has.steps = many(1200);
    const mine = sync();
    await mine.turnOn("steps");
    await mine.bringIn();
    expect(api.ingestWearableSamples.mock.calls.map(([some]) => some.length)).toEqual([
      500, 500, 200,
    ]);
  });

  it("sends nothing more after it is turned off, or for someone else", async () => {
    phone.has.steps = many(1200);
    for (const stop of [
      (mine: HealthSync) => mine.turnOff("steps"),
      async () => void (signedIn.userId = "someone-else"),
    ]) {
      api.ingestWearableSamples.mockReset();
      signedIn.userId = me.id;
      const mine = sync();
      api.ingestWearableSamples.mockImplementationOnce(() => stop(mine));
      await mine.turnOn("steps");
      await mine.bringIn();
      expect(api.ingestWearableSamples).toHaveBeenCalledTimes(1);
      expect(keptOfMe().steps?.last ?? null).toBeNull();
      expect(mine.view).toMatchObject({ busy: false, problem: null });
    }
  });

  it("deletes only when the last part has arrived", async () => {
    const calls: string[] = [];
    api.ingestWearableSamples.mockImplementation(async () => {
      await new Promise<void>((resolve) => setTimeout(() => resolve(), 20));
      calls.push("saved");
    });
    api.deleteBroughtIn.mockImplementation(async () => void calls.push("deleted"));
    const mine = sync();
    await mine.turnOn("steps");
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 5));
    await mine.deleteAll();
    expect(calls).toEqual(["saved", "deleted"]);
    expect(keptOfMe()).toEqual({});
  });

  it("keeps nothing after they sign out, also if something was on its way", async () => {
    let arrive = () => {};
    api.ingestWearableSamples.mockImplementationOnce(
      () => new Promise<void>((resolve) => (arrive = resolve)),
    );
    const mine = healthSyncOf(nativeHealth as HealthSource, { userId: me.id, weightUnit: "kg" });
    await mine.turnOn("steps");
    await vi.waitFor(() => expect(api.ingestWearableSamples).toHaveBeenCalled());
    await forgetAll(me.id, "signedOut");
    // The same person is back before the answer comes.
    arrive();
    await mine.bringIn();
    expect(kept.has(`familia.health.${me.id}`)).toBe(false);
    const next = healthSyncOf(nativeHealth as HealthSource, { userId: me.id, weightUnit: "kg" });
    await next.look();
    expect(next.view.on).toEqual([]);
  });

  it("starts anew if what the phone kept can't be read", async () => {
    kept.set(`familia.health.${me.id}`, "{");
    const mine = sync();
    await mine.look();
    expect(mine.view.on).toEqual([]);
  });
});

describe("what was brought in", () => {
  it("is shown as it is, by day", async () => {
    const day = { source: "google_health_connect", day: "2026-05-14" };
    api.broughtIn.mockResolvedValue({
      days: [
        { ...day, metric: "heart_rate_high", value: 133 },
        { ...day, metric: "heart_rate_low", value: 52 },
        { ...day, metric: "sleep_minutes", value: 431 },
        { ...day, metric: "spo2_low", value: 97 },
        { ...day, metric: "spo2_high", value: 97 },
        { ...day, metric: "steps", value: 5120 },
      ],
      measurements: [
        { ...WEIGHT.measurements[0], id: "one" },
        {
          id: "two",
          measuredOn: "2026-05-13",
          reading: { kind: "blood_pressure", systolic: 121, diastolic: 79 },
        },
      ],
    });
    await show(<BroughtInScreen />, me);
    for (const line of [
      "14 May 2026\n70.25 kg",
      "13 May 2026\n121 over 79",
      "Steps\n5,120",
      "Asleep\n7 h 11 min",
      "Heart rate\n52 to 133 beats a minute",
      "Blood oxygen\n97 %",
      "From Health Connect\n14 May 2026\n",
    ]) {
      expect(words()).toContain(line);
    }
    expect(words()).not.toMatch(/normal|good|bad|healthy|too (low|high)/i);
    // In one box with the first day, and not alone between two parts of the page.
    const from = root().find(
      ({ type, props }) => String(type) === "Text" && props.children === "From Health Connect",
    );
    let box = from.parent;
    while (box && String(box.type) !== "View") box = box.parent;
    expect(box?.findAll(({ props }) => props.title === "14 May 2026")).not.toEqual([]);
  });

  it("says at each day where it is from, if that is not the same", async () => {
    const steps = { metric: "steps", value: 1 };
    api.broughtIn.mockResolvedValue({
      days: [
        { ...steps, day: "2026-05-14", source: "google_health_connect" },
        { ...steps, day: "2026-05-13", source: "apple_health" },
      ],
      measurements: [],
    });
    await show(<BroughtInScreen />, me);
    expect(words()).toMatch(
      /14 May 2026\n[^]*From Health Connect\n13 May 2026\n[^]*From Apple Health/,
    );
  });

  it("is deleted there, and not where nobody knows if there is something", async () => {
    await showScreen();
    expect(api.broughtIn).not.toHaveBeenCalled();
    expect(words()).not.toContain("Delete");
  });

  it("says that there is nothing, or that it couldn't be loaded", async () => {
    api.broughtIn.mockResolvedValue({ days: [], measurements: [] });
    await show(<BroughtInScreen />, me);
    expect(words()).toContain("There are no numbers from your phone here.");
    expect(() => button("Delete the numbers from your phone")).toThrow();
    api.broughtIn.mockImplementation(refuse(500, "broken"));
    await show(<BroughtInScreen />, me);
    expect(words()).not.toContain("There are no numbers");
    expect(words()).toContain("We couldn't load the numbers from your phone.");
    button("Try again");
  });

  it("opens from the screen about health apps", async () => {
    const navigate = vi.spyOn(alone, "navigate");
    await showScreen();
    await press("Numbers from your phone");
    expect(navigate).toHaveBeenCalledWith("BroughtIn", undefined);
  });
});
