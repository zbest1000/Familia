// What the watch is sent, what it says, and what the phone says about it.

import { t, type CopyKey } from "@familia/copy";
import {
  CardFile,
  ForWatch,
  readGlanceFile,
  type EmergencyView,
  type FromWatch,
} from "@familia/domain";
import { Platform } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeState, makeWatchCard, resultsFor } from "../src/lib/glance/for-watch";
import {
  forget,
  glanceNow,
  heardOfCard,
  heardOfFailedCard,
  heardOfWatch,
  refresh,
  rest,
  turnSwitch,
} from "../src/lib/glance/keep";
import { useWatchSays } from "../src/lib/glance/KeepGlance";
import { leftToSend } from "../src/lib/glance/outbox";
import { notice } from "../src/lib/notice";
import { inOneLine } from "../src/lib/one-line";
import { GlanceScreen } from "../src/screens/glance/GlanceScreen";

import { newPhone, phone, say } from "./glance-module";
import { button, close, press, pressablesWithoutNameOrRoom, show, words } from "./helpers";
import { kept, lock } from "./secure-store";

vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
const { api, who } = vi.hoisted(() => ({
  api: {
    getComingDoses: vi.fn(),
    listCheckIns: vi.fn(),
    shownEmergencyCard: vi.fn(),
    keepEmergencyCard: vi.fn(),
  },
  who: { id: "ada" as string | null },
}));
vi.mock("../src/lib/api", () => ({
  api,
  getUserId: () => who.id,
  onSaved: () => () => {},
  signOut: vi.fn(),
}));

const MADE = "2026-12-28T10:00:00.000Z";
const NEWER = "2026-12-29T10:00:00.000Z";
const ID = "00000000-0000-4000-8000-000000000001";
const view = (updatedAt = MADE): EmergencyView => ({
  ...{ name: "Ana Example", birthDate: "1980-01-01", country: "GB", bloodType: "O+" },
  ...{ updatedAt, conditions: [], medications: [] },
  allergies: [
    { name: "Example allergy A", reaction: "Rash", severity: "severe", status: "active" },
    { name: "Example allergy B", reaction: null, severity: "mild", status: "unknown" },
  ],
  contacts: [{ name: "Ben Example", relation: "Brother", phone: "+44 20 7946 0000" }],
});
const today = () => {
  const now = new Date();
  const two = (one: number) => String(one).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};

const states = () => phone.states.map((one) => readGlanceFile(ForWatch, one));
const last = () => {
  const state = states().at(-1);
  if (!state) throw new Error("no state was sent");
  return state;
};
const answer = (fields: Partial<FromWatch> = {}) =>
  heardOfWatch(
    JSON.stringify({
      ...{ v: 1, n: last().n, hasDoses: last().doses !== null, hasFace: last().face !== null },
      ...{ cardUpdatedAt: null, hasCode: true, open: [], ...fields },
    }),
  );
const both = async () => {
  await turnSwitch("watchFace", true);
  await turnSwitch("watchDoses", true);
};
const noCard = () => api.shownEmergencyCard.mockResolvedValue({ card: null });

beforeEach(async () => {
  lock.isOn = false;
  who.id = "ada";
  newPhone();
  kept.clear();
  await forget("signedOut");
  newPhone();
  kept.clear();
  notice.clear();
  vi.clearAllMocks();
  phone.watch = { isPaired: true, hasApp: true, id: "one" };
  api.getComingDoses.mockResolvedValue({
    now: `${today()}T00:01`,
    hasTimes: true,
    doses: [{ medicationId: ID, at: `${today()}T08:00`, state: "open" }],
  });
  api.listCheckIns.mockResolvedValue([]);
  api.shownEmergencyCard.mockResolvedValue({ card: view() });
  api.keepEmergencyCard.mockResolvedValue({ card: view() });
});
afterEach(async () => {
  await close();
  lock.isOn = false;
  Object.assign(Platform, { OS: "ios" });
});

describe("what is sent", () => {
  it("is at first only that someone is signed in", async () => {
    await refresh();
    expect(last()).toMatchObject({ doses: null, face: null, dropActions: false, settled: [] });
    expect(last().turn).not.toBeNull();
    expect(last().owner).not.toBeNull();
    expect(api.getComingDoses).not.toHaveBeenCalled();
    expect(phone.cards.filter((one) => one !== null)).toEqual([]);
  });

  it("never says what a medicine is, and the face not even which one", async () => {
    await both();
    expect(last().doses?.times).toEqual([
      { at: `${today()}T08:00`, all: 1, open: [ID], said: null },
    ]);
    expect(last().face?.times).toEqual([{ at: `${today()}T08:00`, all: 1, open: 1 }]);
    await turnSwitch("watchDoses", false);
    expect(phone.states.at(-1)).not.toContain(ID);
  });

  it("has a higher number each time, also after signing out and in", async () => {
    await refresh();
    await both();
    await forget("signedOut");
    who.id = "ben";
    await refresh();
    const numbers = states().map((one) => one?.n ?? 0);
    expect(numbers).toEqual([...new Set(numbers)].sort((a, b) => a - b));
  });

  it("loses a part before the API is asked, once it is off", async () => {
    await both();
    api.getComingDoses.mockReturnValue(new Promise(() => undefined));
    void turnSwitch("watchDoses", false);
    await vi.waitFor(() => expect(last().doses).toBeNull());
    expect(last().face).not.toBeNull();
  });

  it("keeps what it had while the API can't be reached", async () => {
    await both();
    const before = last();
    api.getComingDoses.mockRejectedValue(new TypeError("Network failed"));
    await refresh();
    expect(last().n).toBeGreaterThan(before.n);
    expect(last().doses).toEqual(before.doses);
    expect(last().face).toEqual(before.face);
  });

  it("is nothing without a watch, and nothing is asked for it", async () => {
    phone.watch = { isPaired: false, hasApp: false, id: null };
    await turnSwitch("watchDoses", true);
    expect(phone.states).toEqual([]);
    expect(phone.files.has("forWatch")).toBe(false);
    expect(api.getComingDoses).not.toHaveBeenCalled();
  });

  it("doesn't stop the widgets if the watch can't be reached", async () => {
    phone.fails.set("sendToWatch", "failed");
    await turnSwitch("watchDoses", true);
    await turnSwitch("nextDose", true);
    expect(phone.files.get("glance")).toContain("nextDose");
  });
});

describe("results of actions", () => {
  const settled = (at: string) => ({ id: ID, went: "saved" as const, canUndo: true, at });
  const file = (at: string) => ({
    ...{ v: 1 as const, owner: "x", settled: [{ ...settled(at), what: null, isSaid: true }] },
  });
  it("are told until the watch has them", () => {
    const one = file("2027-01-04T08:00:00.000Z") as never;
    const told = [{ id: ID, went: "saved", canUndo: true }];
    expect(resultsFor(one, [], null)).toEqual(told);
    expect(resultsFor(one, [], "2027-01-04T07:00:00.000Z")).toEqual(told);
    expect(resultsFor(one, [], "2027-01-04T09:00:00.000Z")).toEqual([]);
    expect(resultsFor(one, [ID.toUpperCase()], "2027-01-04T09:00:00.000Z")).toEqual(told);
    expect(resultsFor(null, [ID], null)).toEqual([]);
  });
});

describe("the card", () => {
  it("goes only after they have asked for it, and after the state that lets it stay", async () => {
    await turnSwitch("allergies", true);
    expect(last().card).toEqual({ is: "remove" });
    phone.calls.length = 0;
    await turnSwitch("watchCard", true);
    expect(last().card).toEqual({ is: "keep", updatedAt: MADE });
    const file = readGlanceFile(CardFile, phone.cards.at(-1) ?? null);
    expect(file).toMatchObject({ turn: last().turn, card: { updatedAt: MADE } });
    const sends = phone.calls.filter((one) => one.startsWith("send"));
    expect(sends.slice(-2)).toEqual(["sendToWatch", "sendCard"]);
  });

  it("isn't sent again if the watch has it, but a newer one is", async () => {
    await turnSwitch("watchCard", true);
    await answer({ cardUpdatedAt: MADE });
    phone.cards.length = 0;
    await refresh();
    expect(phone.cards).toEqual([]);
    api.shownEmergencyCard.mockResolvedValue({ card: view(NEWER) });
    heardOfCard(NEWER);
    await vi.waitFor(() => expect(phone.cards.at(-1)).toContain(NEWER));
  });

  it("stays while it can't be loaded", async () => {
    await turnSwitch("watchCard", true);
    api.shownEmergencyCard.mockRejectedValue(new TypeError("Network failed"));
    await refresh();
    expect(last().card).toEqual({ is: "keep", updatedAt: MADE });
  });

  it("is refused by a watch without a passcode, and doesn't come by itself later", async () => {
    await turnSwitch("watchCard", true);
    await answer({ hasCode: false });
    expect(last().card).toEqual({ is: "remove" });
    phone.cards.length = 0;
    await answer({ hasCode: true });
    await refresh();
    expect(phone.cards.filter((one) => one !== null)).toEqual([]);
    expect(last().card).toEqual({ is: "remove" });
  });

  it("stays on a watch whose passcode was turned off later", async () => {
    await turnSwitch("watchCard", true);
    await answer({ cardUpdatedAt: MADE });
    await answer({ cardUpdatedAt: MADE, hasCode: false });
    expect(last().card).toEqual({ is: "keep", updatedAt: MADE });
    expect(glanceNow()?.watch).toMatchObject({ hasCode: false, card: { is: "kept" } });
  });

  it("goes if they delete it, and the next one needs a new yes", async () => {
    await turnSwitch("watchCard", true);
    noCard();
    heardOfCard(null);
    await vi.waitFor(() => expect(last().card).toEqual({ is: "none" }));
    expect(phone.cards.at(-1)).toBeNull();
    api.shownEmergencyCard.mockResolvedValue({ card: view(NEWER) });
    heardOfCard(NEWER);
    await vi.waitFor(() => expect(last().card).toEqual({ is: "remove" }));
  });

  it("is stopped on its way when they take it back", async () => {
    await turnSwitch("watchCard", true);
    await turnSwitch("watchCard", false);
    expect(phone.cards.at(-1)).toBeNull();
    expect(last().card).toEqual({ is: "remove" });
  });

  it("is sent once more if it came before the state that lets it stay", async () => {
    await turnSwitch("watchCard", true);
    const sent = phone.cards.length;
    await answer();
    await answer();
    expect(phone.cards.length).toBe(sent + 1);
  });

  it("says what the card in the app says", () => {
    const made = makeWatchCard(view());
    expect(made).toMatchObject({ name: "Ana Example", bloodType: "O+", updatedAt: MADE });
    expect(made.parts.map(({ title }) => title)).toEqual([
      t("en", "emergency.card.allergies"),
      t("en", "emergency.card.medications"),
    ]);
    expect(made.parts[0]?.rows).toEqual([
      { text: "Example allergy A", severe: t("en", "field.severity.severe"), note: "Rash" },
      {
        ...{ text: "Example allergy B", severe: null },
        note: inOneLine([t("en", "field.severity.mild"), t("en", "record.statusNotStated")]),
      },
    ]);
    expect(made.parts[1]?.none).toBe(t("en", "emergency.card.noMedications"));
    expect(made.contacts).toEqual([
      {
        name: "Ben Example",
        note: inOneLine(["Brother", "+44 20 7946 0000"]),
        phone: "+442079460000",
      },
    ]);
  });

  it("has no number for a country that isn't known", () => {
    expect(makeWatchCard({ ...view(), country: null }).emergency).toBeNull();
  });
});

describe("when it goes", () => {
  it("signing out sends an empty state, stops the card, and drops the actions", async () => {
    await both();
    await turnSwitch("watchCard", true);
    await forget("signedOut");
    expect(last()).toMatchObject({
      ...{ turn: null, owner: null, doses: null, face: null, card: { is: "remove" } },
      ...{ dropActions: true, settled: [] },
    });
    expect(phone.cards.at(-1)).toBeNull();
    expect(phone.files.has("forWatch")).toBe(false);
    expect([...kept.values()].join()).not.toMatch(/Ana|Example|ada"/);
  });

  it("the actions go also if the next person signs in before the watch is near", async () => {
    await both();
    await forget("signedOut");
    who.id = "ben";
    await refresh();
    expect(last().dropActions).toBe(true);
    await answer();
    await refresh();
    expect(last().dropActions).toBe(false);
  });

  it("a session that only ended keeps the actions", async () => {
    await both();
    await forget("ended");
    expect(last()).toMatchObject({ turn: null, doses: null, dropActions: false });
  });

  it("an account that can't be used has no doses there, and keeps its card", async () => {
    await both();
    await turnSwitch("watchCard", true);
    await rest();
    expect(last()).toMatchObject({ doses: null, face: null, card: { is: "keep" } });
    expect(last().turn).not.toBeNull();
  });

  it("works without a watch, and says if the watch couldn't be told", async () => {
    await both();
    phone.fails.set("sendToWatch", "failed");
    await expect(forget("signedOut")).rejects.toThrow();
    phone.fails.clear();
    await forget("signedOut");
    expect(last().turn).toBeNull();
    phone.watch = { isPaired: false, hasApp: false, id: null };
    await refresh();
    await forget("signedOut");
  });

  it.each(["remove forWatch", "sendCard"])(
    "the watch is told also if this fails first: %s",
    async (what) => {
      await both();
      await turnSwitch("watchCard", true);
      phone.fails.set(what, "failed");
      await expect(forget("signedOut")).rejects.toThrow();
      expect(last()).toMatchObject({ turn: null, dropActions: true });
      expect(phone.files.has("glance")).toBe(false);
    },
  );

  it("the watch is told also if no file can be read", async () => {
    await both();
    phone.fails.set("read", "locked");
    await forget("signedOut").catch(() => undefined);
    expect(last()).toMatchObject({ turn: null, dropActions: true });
  });

  it("the widgets are drawn anew without waiting for the watch", async () => {
    await both();
    phone.calls = [];
    let stop = () => {};
    phone.waits.set("sendCard", new Promise<void>((resolve) => (stop = resolve)));
    const going = forget("signedOut");
    await vi.waitFor(() => expect(phone.calls).toContain("reloadWidgets"));
    stop();
    await going;
    expect(last().turn).toBeNull();
  });

  it("without our own file of the last state, the watch is told all the same", async () => {
    await both();
    await turnSwitch("watchCard", true);
    await answer({ cardUpdatedAt: MADE });
    phone.files.delete("forWatch");
    await rest();
    expect(last()).toMatchObject({ doses: null, face: null, card: { is: "keep" } });

    for (const [name, gone] of [
      ["watchDoses", { doses: null }],
      ["watchFace", { face: null }],
      ["watchCard", { card: { is: "remove" } }],
    ] as const) {
      await refresh();
      phone.files.delete("forWatch");
      phone.states = [];
      await turnSwitch(name, false);
      expect(last()).toMatchObject(gone);
    }
  });

  it("nor does a card that they delete stay there", async () => {
    await turnSwitch("watchCard", true);
    await answer({ cardUpdatedAt: MADE });
    phone.files.delete("forWatch");
    phone.states = [];
    noCard();
    heardOfCard(null);
    await vi.waitFor(() => expect(last().card.is).not.toBe("keep"));
  });

  it("doesn't send the same nothing at each start", async () => {
    await both();
    await forget("signedOut");
    const sent = phone.states.length;
    await forget("signedOut");
    await forget("ended");
    expect(phone.states.length).toBe(sent);
  });
});

describe("the words at the next sign-in", () => {
  const told = () => notice.now()?.text;
  beforeEach(async () => {
    await both();
    await turnSwitch("watchCard", true);
    await answer({ cardUpdatedAt: MADE });
  });

  it("say to the same person that their card may be there", async () => {
    await forget("signedOut");
    await refresh();
    expect(told()).toBe(t("en", "phone.out.signIn.card"));
  });

  it("never say to someone else that it is a card", async () => {
    await forget("signedOut");
    who.id = "ben";
    await refresh();
    expect(told()).toBe(t("en", "phone.out.signIn.other"));
  });

  it("aren't there once the watch has said that it is empty", async () => {
    await forget("signedOut");
    await answer({ hasDoses: false, hasFace: false });
    await refresh();
    expect(told()).toBeUndefined();
  });

  it("aren't taken away by what the watch said before", async () => {
    const before = last().n;
    await forget("signedOut");
    await answer({ n: before, cardUpdatedAt: MADE });
    await refresh();
    expect(told()).toBe(t("en", "phone.out.signIn.card"));
  });
});

describe("what the watch says", () => {
  it("counts only once it is heard: coming, there, and still there", async () => {
    await both();
    expect(glanceNow()?.watch).toMatchObject({ face: "coming", doses: "coming" });
    await answer();
    expect(glanceNow()?.watch).toMatchObject({ face: null, doses: null });
    await turnSwitch("watchDoses", false);
    expect(glanceNow()?.watch).toMatchObject({ face: null, doses: "still" });
    await answer();
    expect(glanceNow()?.watch).toMatchObject({ face: null, doses: null });
  });

  it("is kept for later if the phone is locked", async () => {
    await both();
    lock.isOn = true;
    await answer();
    lock.isOn = false;
    await refresh();
    expect([...kept.values()].join()).toContain('"hasDoses":true');
  });

  it("is not believed if it can't be read", async () => {
    await both();
    await heardOfWatch("{}");
    await heardOfWatch(null);
    expect(glanceNow()?.watch).toMatchObject({ doses: "coming" });
  });

  it("makes the phone send the state again, once, if the watch is behind", async () => {
    await both();
    const sent = phone.states.length;
    await answer({ n: 0, hasDoses: false, hasFace: false });
    await answer({ n: 0, hasDoses: false, hasFace: false });
    expect(phone.states.length).toBe(sent + 1);
    expect(last().doses).not.toBeNull();
  });

  it("is heard while nobody is signed in", async () => {
    await both();
    await forget("signedOut");
    const Hears = () => (useWatchSays(), null);
    await show(<Hears />);
    const n = last().n;
    await act(async () =>
      say(
        "fromWatch",
        JSON.stringify({
          ...{ v: 1, n, hasDoses: false, hasFace: false, cardUpdatedAt: null },
          ...{ hasCode: null, open: [] },
        }),
      ),
    );
    await vi.waitFor(() => expect([...kept.values()].join()).toContain('"left":null'));
  });
});

describe("with two watches", () => {
  const Hears = () => (useWatchSays(), null);
  const change = (id: string) => {
    phone.watch = { isPaired: true, hasApp: true, id };
  };

  it("never calls the card gone while the other one may have it", async () => {
    await turnSwitch("watchCard", true);
    await answer({ cardUpdatedAt: MADE });
    change("two");
    await turnSwitch("watchCard", false);
    await answer();
    expect(glanceNow()?.watch?.card).toEqual({ is: "removing" });
    change("one");
    await answer();
    expect(glanceNow()?.watch?.card).toEqual({ is: "gone" });
  });

  it("sends the empty state again when they change it while nobody is signed in", async () => {
    await turnSwitch("watchCard", true);
    await answer({ cardUpdatedAt: MADE });
    change("two");
    await refresh();
    await forget("signedOut");
    who.id = null;
    await show(<Hears />);
    const sent = phone.states.length;
    change("one");
    await act(async () => say("watchChanged"));
    await vi.waitFor(() => expect(phone.states.length).toBe(sent + 1));
    expect(last()).toMatchObject({ turn: null, card: { is: "remove" }, dropActions: true });
  });

  it("still says at the next sign-in that the other one may have something", async () => {
    await turnSwitch("watchCard", true);
    await answer({ cardUpdatedAt: MADE });
    change("two");
    await forget("signedOut");
    await answer();
    await refresh();
    expect(notice.now()?.text).toBe(t("en", "phone.out.signIn.card"));
  });
});

describe("the question when they sign out", () => {
  it("speaks of the watch until it has answered", async () => {
    await refresh();
    expect(await leftToSend(1000)).toMatchObject({ mayBeOnWatch: false });
    await both();
    expect(await leftToSend(1000)).toMatchObject({ mayBeOnWatch: true });
    await answer();
    expect(await leftToSend(1000)).toMatchObject({ mayBeOnWatch: false });
  });
});

describe("a state without news", () => {
  const whose = { v: 1 as const, turn: "t", owner: "o" };
  it("never takes over what another sign-in had", () => {
    const old = {
      ...whose,
      doses: null,
      face: null,
      card: { is: "keep" as const, updatedAt: MADE },
    };
    const on = new Set(["watchCard"] as const);
    expect(makeState(whose, on, old).card).toEqual(old.card);
    expect(makeState(whose, on, { ...old, turn: "another" }).card).toEqual({ is: "remove" });
  });
});

describe("the page", () => {
  const FACE = t("en", "phone.out.watch.face");
  const DOSES = t("en", "phone.out.watch.doses");
  const KEEP = t("en", "phone.out.watchCard.keep");
  const REMOVE = t("en", "phone.out.watchCard.remove");
  const has = (key: CopyKey) => words().includes(t("en", key));
  const isOn = (label: string) => button(label).props.accessibilityState.checked;

  it("has no words about a watch without one", async () => {
    phone.watch = { isPaired: false, hasApp: false, id: null };
    await show(<GlanceScreen />);
    expect(has("phone.out.watch")).toBe(false);
  });

  it("only says how to put it there if the watch doesn't have the app", async () => {
    phone.watch = { isPaired: true, hasApp: false, id: null };
    await show(<GlanceScreen />);
    expect(has("phone.out.watch.install")).toBe(true);
    expect(has("phone.out.watch.face")).toBe(false);
  });

  it("has two switches that are off, and the card that isn't there", async () => {
    await show(<GlanceScreen />);
    expect([FACE, DOSES].map(isOn)).toEqual([false, false]);
    expect(has("phone.out.watch.goes")).toBe(true);
    expect(has("phone.out.watchCard.none")).toBe(true);
    expect(has("phone.out.watchCard.code")).toBe(true);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press(DOSES);
    expect([FACE, DOSES].map(isOn)).toEqual([false, true]);
    expect(has("phone.out.watch.coming")).toBe(true);
    await act(() => answer());
    expect(has("phone.out.watch.coming")).toBe(false);
  });

  it("keeps the card, says when it is there, and removes it", async () => {
    await show(<GlanceScreen />);
    await press(KEEP);
    expect(api.keepEmergencyCard).toHaveBeenCalledTimes(1);
    expect(has("phone.out.watchCard.coming")).toBe(true);
    await act(() => answer({ cardUpdatedAt: MADE }));
    expect(has("phone.out.watchCard.coming")).toBe(false);
    await press(REMOVE);
    expect(has("phone.out.watchCard.removing")).toBe(true);
    await act(() => answer());
    expect(has("phone.out.watchCard.gone")).toBe(true);
  });

  it("says that it couldn't go, and it can be tried again", async () => {
    await show(<GlanceScreen />);
    await press(KEEP);
    await act(() => heardOfFailedCard());
    expect(has("phone.out.watchCard.failed")).toBe(true);
    const sent = phone.cards.length;
    await press(KEEP);
    expect(phone.cards.length).toBeGreaterThan(sent);
    expect(has("phone.out.watchCard.coming")).toBe(true);
  });

  it("can't keep a card on a watch without a passcode, or one that isn't made", async () => {
    await refresh();
    await answer({ hasCode: false });
    await show(<GlanceScreen />);
    expect(has("phone.out.watchCard.noCode")).toBe(true);
    expect(button(KEEP).props.accessibilityState.disabled).toBe(true);
    await answer({ hasCode: true });
    noCard();
    await show(<GlanceScreen />);
    expect(button(KEEP).props.accessibilityState.disabled).toBe(true);
  });
});
