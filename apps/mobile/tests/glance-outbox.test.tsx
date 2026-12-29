// What was pressed on a watch or said to Siri: how it reaches the API, and what the pages say.

import {
  GlanceSettled,
  GlanceWaiting,
  readGlanceFile,
  type DayDose,
  type LateDose,
} from "@familia/domain";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetAll as signOutHere } from "../src/lib/at-sign-out";
import { forget, refresh, rest, turnSwitch } from "../src/lib/glance/keep";
import { KeepOutbox } from "../src/lib/glance/KeepOutbox";
import { leftToSend, send, stopSending } from "../src/lib/glance/outbox";
import { ownerOf } from "../src/lib/glance/whose";
import { CheckInScreen } from "../src/screens/check-ins/CheckInScreen";
import { TodayScreen } from "../src/screens/doses/TodayScreen";
import { SignOutButton } from "../src/screens/SignOutButton";

import { newPhone, phone, say } from "./glance-module";
import {
  button,
  close,
  comeBack,
  press,
  pressablesWithoutNameOrRoom,
  root,
  show,
  words,
} from "./helpers";
import { kept } from "./secure-store";
import { answers, forgetAll as forgetServer, sent, sentTo } from "./server";

vi.mock("expo", () => import("./glance-module"));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
const { who, signOut } = vi.hoisted(() => ({
  who: { id: "ada" as string | null },
  signOut: vi.fn(),
}));
vi.mock("../src/lib/api", async () => ({
  api: (await import("./server")).api,
  getUserId: () => who.id,
  onSaved: () => () => {},
  signOut,
}));

const MARK = "POST medication-day/actions";
const UNDO = "POST medication-day/actions/undo";
const CHECK_IN = "POST health/check-ins";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const idOf = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const MED = idOf(901);
const OTHER_MED = idOf(902);
const AT = "2027-01-04T13:00";
const NOW = Date.parse("2027-01-04T13:05:00.000Z");

/** Kept on the phone, as the native part does it. */
async function put(
  n: number,
  some: object = {},
  { owner = "ada", tried = false }: { owner?: string; tried?: boolean } = {},
) {
  const { is = "mark" } = some as { is?: string };
  const action = {
    ...{ v: 1, id: idOf(n), owner: await ownerOf(owner), from: "watch", n },
    ...{ tappedAt: new Date(Date.now()).toISOString(), timeZone: "Europe/Madrid", is },
    ...(is === "mark" && { at: AT, medicationIds: [MED], state: "taken" }),
    ...some,
  };
  phone.actions.set(action.id, {
    json: JSON.stringify(action),
    triedAt: tried ? action.tappedAt : null,
  });
  return action;
}
const ago = (ms: number) => ({ tappedAt: new Date(Date.now() - ms).toISOString() });
const went = (...all: LateDose["went"][]) =>
  [200, { doses: all.map((one) => ({ medicationId: MED, went: one, state: null })) }] as [
    number,
    unknown,
  ];
const file = () => readGlanceFile(GlanceSettled, phone.files.get("settled") ?? null);
const results = () =>
  Object.fromEntries((file()?.settled ?? []).map(({ id, went, canUndo }) => [id, [went, canUndo]]));
const toSay = () => (file()?.toSay ?? []).map(({ is, went }) => [is, went]);
const left = () => [...phone.actions.keys()];
const order = () => sent.filter(({ what }) => what.startsWith("POST")).map(({ body }) => body.id);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  who.id = "ada";
  newPhone();
  await forget("signedOut");
  stopSending();
  newPhone();
  kept.clear();
  forgetServer();
  signOut.mockReset().mockResolvedValue(true);
  answers(MARK, went("created"));
  answers(UNDO, [200, { removed: true, changed: false }]);
  answers(CHECK_IN, [201, {}]);
});
afterEach(async () => {
  await close();
  stopSending();
  vi.useRealTimers();
});

describe("an action that waits", () => {
  it("is sent as it was made, and goes once the API has saved it", async () => {
    await put(1);
    await send();
    expect(sentTo(MARK)).toEqual([
      { id: idOf(1), at: AT, medicationIds: [MED], state: "taken", timeZone: "Europe/Madrid" },
    ]);
    expect(left()).toEqual([]);
    expect(results()).toEqual({ [idOf(1)]: ["saved", true] });
    expect(phone.told.get(idOf(1))).toBe("saved");
    expect(toSay()).toEqual([]);
    expect(phone.open).toBe(0);
  });

  it("is noted as tried before it is sent, and only then sent", async () => {
    await put(1);
    let wasNoted = false;
    answers(MARK, () => {
      wasNoted = phone.actions.get(idOf(1))?.triedAt != null;
      return went("created");
    });
    await send();
    expect(wasNoted).toBe(true);

    await put(2);
    phone.fails.set("noteTry", "locked");
    sent.length = 0;
    await send();
    expect(sentTo(MARK)).toEqual([]);
    expect(left()).toEqual([idOf(2)]);
  });

  it("is sent as a check-in with its own ID and time, and only with what was answered", async () => {
    const { tappedAt } = await put(1, { is: "checkIn", pain: 0, energy: 7, ...ago(HOUR) });
    await send();
    expect(sentTo(CHECK_IN)).toEqual([
      { pain: 0, energy: 7, draftId: idOf(1), answeredAt: tappedAt },
    ]);
    expect(results()).toEqual({ [idOf(1)]: ["saved", false] });
  });

  it("goes in the order of its device, and not in that of the files or of a clock", async () => {
    await put(3, ago(3 * HOUR));
    await put(1, ago(HOUR));
    await put(2, ago(2 * HOUR));
    await send();
    expect(order()).toEqual([idOf(1), idOf(2), idOf(3)]);
  });

  it("is sent once, also if the phone asks several times at once", async () => {
    await put(1);
    await Promise.all([send(), send(), send()]);
    expect(sentTo(MARK)).toHaveLength(1);
  });

  it("is sent too if it comes while another one is on its way", async () => {
    await put(1);
    answers(MARK, () => {
      if (sentTo(MARK).length === 1) {
        void put(2);
        void send();
      }
      return went("created");
    });
    await send();
    expect(left()).toEqual([]);
    expect(sentTo(MARK)).toHaveLength(2);
  });

  it("is not sent again if a second copy comes after its result", async () => {
    await put(1);
    await send();
    await put(1);
    await send();
    expect(sentTo(MARK)).toHaveLength(1);
    expect(left()).toEqual([]);
  });

  it("stays if its result can't be kept, and is asked for again", async () => {
    await put(1);
    phone.fails.set("write settled", "noRoom");
    await send();
    expect(left()).toEqual([idOf(1)]);
    expect(phone.told.size).toBe(0);
    phone.fails.clear();
    await send();
    expect(left()).toEqual([]);
    expect(results()).toEqual({ [idOf(1)]: ["saved", true] });
  });
});

describe("what the API says", () => {
  it.each<[string, LateDose["went"][], string, boolean, boolean]>([
    ["saved by it", ["created", "created"], "saved", true, false],
    ["marked the same before", ["same"], "saved", false, false],
    ["one saved, one marked the same", ["created", "same"], "saved", true, false],
    ["all marked otherwise", ["other", "other"], "already", false, true],
    ["one marked otherwise, one removed", ["other", "removed"], "already", false, true],
    ["all taken back since", ["removed"], "already", false, false],
    ["none is there any more", ["gone"], "refused", false, true],
    ["none saved, for two reasons", ["gone", "other"], "refused", false, true],
    ["one of two is gone", ["created", "gone"], "partly", true, true],
    ["one of two is marked otherwise", ["same", "other"], "partly", false, true],
  ])("about a mark: %s", async (_, doses, result, canUndo, isSaid) => {
    await put(1, { medicationIds: [MED, OTHER_MED].slice(0, doses.length) });
    answers(MARK, went(...doses));
    await send();
    expect(left()).toEqual([]);
    expect(results()).toEqual({ [idOf(1)]: [result, canUndo] });
    expect(toSay()).toEqual(isSaid ? [["mark", result]] : []);
  });

  it.each([
    ["already_saved", "already", []],
    ["was_removed", "already", []],
    ["something_else", "refused", [["checkIn", "refused"]]],
  ])("about a check-in: 409 %s", async (error, result, says) => {
    await put(1, { is: "checkIn", pain: 1 });
    answers(CHECK_IN, [409, { error }]);
    await send();
    expect(left()).toEqual([]);
    expect(results()).toEqual({ [idOf(1)]: [result, false] });
    expect(toSay()).toEqual(says);
  });

  it.each([400, 404, 409, 410, 422])("a clear no is refused: %s", async (status) => {
    await put(1);
    answers(MARK, [status, { error: "no" }]);
    await send();
    expect(left()).toEqual([]);
    expect(results()).toEqual({ [idOf(1)]: ["refused", false] });
    expect(phone.told.get(idOf(1))).toBe("refused");
  });

  it.each([401, 403, 408, 429, 500, 503])("anything else is no answer: %s", async (status) => {
    await put(1);
    answers(MARK, [status, { error: "later" }]);
    await send();
    expect(left()).toEqual([idOf(1)]);
    expect(file()).toBeNull();
    expect(phone.told.size).toBe(0);
    answers(MARK, went("created"));
    await send();
    expect(results()).toEqual({ [idOf(1)]: ["saved", true] });
  });

  it("an answer that says nothing about the doses is none", async () => {
    await put(1);
    for (const body of [{}, { doses: [] }]) {
      answers(MARK, [200, body]);
      await send();
      expect(left()).toEqual([idOf(1)]);
      expect(file()).toBeNull();
    }
  });
});

describe("without a connection", () => {
  it("everything stays, only one is tried, and nothing is called saved", async () => {
    await put(1);
    await put(2);
    await put(1001, { from: "siri", n: 1 });
    answers(MARK, "lost");
    await send();
    expect(sentTo(MARK)).toHaveLength(1);
    expect(left()).toHaveLength(3);
    expect(file()).toBeNull();
  });

  it("a later one never overtakes one that got no answer, but another device goes on", async () => {
    await put(1);
    await put(2);
    await put(1001, { from: "siri", n: 3 });
    answers(MARK, ({ id }) => (id === idOf(1) ? [500, {}] : went("created")));
    await send();
    expect(order()).toEqual([idOf(1), idOf(1001)]);
    expect(left()).toEqual([idOf(1), idOf(2)]);
  });

  it("it is tried again by itself with growing pauses, until it is saved", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: NOW });
    await put(1);
    answers(MARK, "lost");
    await send();
    const triesAfter = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      return sentTo(MARK).length;
    };
    expect(await triesAfter(29_000)).toBe(1);
    expect(await triesAfter(1_000)).toBe(2);
    expect(await triesAfter(59_000)).toBe(2);
    answers(MARK, went("same"));
    expect(await triesAfter(1_000)).toBe(3);
    expect(left()).toEqual([]);
    expect(await triesAfter(DAY)).toBe(3);
  });

  it("nothing is tried again once the pages are gone", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: NOW });
    await put(1);
    answers(MARK, "lost");
    await send();
    stopSending();
    await vi.advanceTimersByTimeAsync(DAY);
    expect(sentTo(MARK)).toHaveLength(1);
    expect(left()).toEqual([idOf(1)]);
  });
});

describe("while the phone is locked", () => {
  it("nothing is sent or noted, and it goes when the phone is unlocked", async () => {
    await put(1);
    phone.isUnlocked = false;
    await show(<KeepOutbox />);
    expect(sent).toEqual([]);
    expect(phone.actions.get(idOf(1))?.triedAt).toBeNull();
    phone.isUnlocked = true;
    say("unlocked");
    await vi.waitFor(() => expect(left()).toEqual([]));
  });

  it("nothing is sent if nobody can tell", async () => {
    await put(1);
    phone.fails.set("isUnlocked", "failed");
    await send();
    expect(sent).toEqual([]);
    expect(left()).toEqual([idOf(1)]);
  });
});

it("is sent when the app opens, comes to the front, and when something new is there", async () => {
  await put(1);
  await show(<KeepOutbox />);
  await vi.waitFor(() => expect(left()).toEqual([]));
  await put(2);
  say("action");
  await vi.waitFor(() => expect(left()).toEqual([]));
  await put(3);
  await comeBack();
  await vi.waitFor(() => expect(left()).toEqual([]));
  expect(sentTo(MARK)).toHaveLength(3);
});

describe("an undo", () => {
  const undo = (n: number, of: number, some: object = {}, tried = false) =>
    put(n, { is: "undo", of: idOf(of), ...some }, { tried });

  it("takes the place of its mark that still waits, which is never sent", async () => {
    await put(1, {}, { tried: true });
    await undo(2, 1);
    await send();
    expect(sentTo(MARK)).toEqual([]);
    expect(sentTo(UNDO)).toEqual([{ id: idOf(1) }]);
    expect(left()).toEqual([]);
    expect(results()).toEqual({ [idOf(1)]: ["already", false], [idOf(2)]: ["saved", false] });
    expect(toSay()).toEqual([]);
  });

  it("finds its mark also if the two write the ID in other letters", async () => {
    const id = "ABCDEF00-0000-4000-9000-000000000001";
    await put(1, { id });
    await put(2, { is: "undo", of: id.toLowerCase() });
    await send();
    expect(sentTo(MARK)).toEqual([]);
    expect(left()).toEqual([]);
  });

  it("keeps its mark back while it gets no answer itself", async () => {
    await put(1, {}, { tried: true });
    await undo(2, 1);
    answers(UNDO, "lost");
    await send();
    expect(sentTo(MARK)).toEqual([]);
    expect(left()).toEqual([idOf(1), idOf(2)]);
    answers(UNDO, [200, { removed: true, changed: false }]);
    await send();
    expect(left()).toEqual([]);
  });

  it("that comes before its mark leaves nothing saved, and nothing to say", async () => {
    await undo(2, 1);
    answers(UNDO, [200, { removed: false, changed: false }]);
    await send();
    await put(1);
    answers(MARK, went("removed"));
    await send();
    expect(results()).toEqual({ [idOf(2)]: ["saved", false], [idOf(1)]: ["already", false] });
    expect(toSay()).toEqual([]);
  });

  it("after midnight is sent, and its mark can't be taken back again", async () => {
    await put(1);
    await send();
    expect(results()[idOf(1)]).toEqual(["saved", true]);
    vi.setSystemTime(NOW + 12 * HOUR);
    await undo(2, 1);
    await send();
    expect(results()).toEqual({ [idOf(1)]: ["saved", false], [idOf(2)]: ["saved", false] });
  });

  it("says so if someone had changed the mark meanwhile", async () => {
    await undo(2, 1);
    answers(UNDO, [200, { removed: false, changed: true }]);
    await send();
    expect(results()).toEqual({ [idOf(2)]: ["already", false] });
    expect(toSay()).toEqual([["undo", "already"]]);
  });

  it.each([
    ["neither was sent", false, false, "refused", "refused", []],
    ["the mark was sent", true, false, "unknown", "refused", [["mark", "unknown"]]],
    ["only the undo was sent", false, true, "refused", "unknown", []],
  ])("after 7 days, with its mark: %s", async (_, markTried, undoTried, mark, back, says) => {
    await put(1, ago(8 * DAY), { tried: markTried });
    await undo(2, 1, ago(8 * DAY), undoTried);
    await send();
    expect(sent.filter(({ what }) => what.startsWith("POST"))).toEqual([]);
    expect(results()).toEqual({ [idOf(1)]: [mark, false], [idOf(2)]: [back, false] });
    expect(toSay()).toEqual(says);
  });
});

describe("after 7 days", () => {
  it.each([
    ["never tried, so surely not saved", false, "refused"],
    ["tried, so nobody knows", true, "unknown"],
  ])("nothing is sent: %s", async (_, tried, result) => {
    await put(1, ago(7 * DAY + 1000), { tried });
    await put(2, ago(7 * DAY - 1000), { tried });
    await send();
    expect(order()).toEqual([idOf(2)]);
    expect(results()).toMatchObject({ [idOf(1)]: [result, false], [idOf(2)]: ["saved", true] });
    expect(toSay()).toEqual([["mark", result]]);
  });

  it("it is settled without a connection too, also behind one that can't be sent", async () => {
    await put(1);
    await put(1001, { from: "siri", n: 2, ...ago(8 * DAY) });
    answers(MARK, "lost");
    await send();
    expect(left()).toEqual([idOf(1)]);
    expect(results()).toEqual({ [idOf(1001)]: ["refused", false] });
  });

  it("a result is kept for 8 days", async () => {
    await put(1);
    await send();
    vi.setSystemTime(NOW + 8 * DAY - 1000);
    await put(2);
    await send();
    expect(Object.keys(results())).toEqual([idOf(1), idOf(2)]);
    vi.setSystemTime(NOW + 8 * DAY + 1000);
    await put(3);
    await send();
    expect(Object.keys(results())).toEqual([idOf(2), idOf(3)]);
  });
});

describe("whose it is", () => {
  it("one of somebody else is never sent, and dropped without a word", async () => {
    await put(1, {}, { owner: "ben" });
    await put(2, { is: "checkIn", pain: 3 }, { owner: "ben", tried: true });
    await send();
    expect(sent).toEqual([]);
    expect(left()).toEqual([]);
    expect(file()).toBeNull();
    expect(phone.told.size).toBe(0);
  });

  it("the same person finds it again after the session ended, and it is sent", async () => {
    await put(1);
    answers(MARK, "lost");
    await send();
    await signOutHere("ada", "ended");
    who.id = null;
    await send();
    expect(left()).toEqual([idOf(1)]);
    who.id = "ada";
    answers(MARK, went("created"));
    await send();
    expect(left()).toEqual([]);
    expect(results()).toEqual({ [idOf(1)]: ["saved", true] });
  });

  it("what is still to say outlives a session that ended, for the same person alone", async () => {
    await put(1);
    answers(MARK, [404, {}]);
    await send();
    await signOutHere("ada", "ended");
    await refresh();
    expect(toSay()).toEqual([["mark", "refused"]]);
    await signOutHere("ada", "ended");
    who.id = "ben";
    await refresh();
    expect(phone.files.has("settled")).toBe(false);
  });

  it("signing out drops it, and what is still to say", async () => {
    await put(1);
    await put(2);
    answers(MARK, ({ id }) => (id === idOf(1) ? [404, {}] : [500, {}]));
    await send();
    await signOutHere("ada", "signedOut");
    expect(left()).toEqual([]);
    expect(phone.files.has("settled")).toBe(false);
  });

  it("an answer for the session before writes nothing, and nothing more is sent", async () => {
    await put(1);
    await put(2);
    answers(MARK, () => {
      who.id = "ben";
      return went("created");
    });
    await send();
    expect(sentTo(MARK)).toHaveLength(1);
    expect(file()).toBeNull();
    expect(phone.told.size).toBe(0);
  });

  it("nobody else's is sent if someone signs in just before", async () => {
    await put(1);
    const { set } = phone.actions;
    // Noting the try is the last thing before it is sent.
    phone.actions.set = (...args) => {
      who.id = "ben";
      return set.apply(phone.actions, args);
    };
    await send();
    expect(sent).toEqual([]);
  });

  it("it waits while the account can't be used", async () => {
    await put(1);
    await refresh();
    await rest();
    await send();
    expect(sent).toEqual([]);
    expect(left()).toEqual([idOf(1)]);
    await refresh();
    await send();
    expect(left()).toEqual([]);
  });

  it("one that this version can't read is not sent, and is said to be not saved", async () => {
    // Else nobody could tell whose the one is that is cut off.
    await refresh();
    await put(1, { v: 2 });
    await put(2, { is: "checkIn", v: 2, pain: 1 });
    phone.actions.set("half", { json: '{"v":1,', triedAt: null });
    await send();
    expect(sent).toEqual([]);
    expect(left()).toEqual([]);
    expect(toSay()).toEqual([
      ["mark", "refused"],
      ["checkIn", "refused"],
      ["mark", "refused"],
    ]);
    // A name that is no ID is none that a device could ask for.
    expect(Object.keys(results())).toEqual([idOf(1), idOf(2)]);
  });
});

describe("the times that wait, for the widgets", () => {
  const waiting = () => readGlanceFile(GlanceWaiting, phone.files.get("waiting") ?? null);

  it("are there only while they wait, and only if the next dose is shown", async () => {
    answers("GET medication-day/coming", [
      200,
      { now: "2027-01-04T14:05", hasTimes: true, doses: [] },
    ]);
    await put(1);
    answers(MARK, "lost");
    await send();
    expect(waiting()).toBeNull();
    await turnSwitch("nextDose", true);
    await send();
    expect(waiting()?.times).toEqual([{ at: AT, actionId: idOf(1) }]);
    // Not twice for the same.
    const writes = () => phone.calls.filter((one) => one === "write waiting").length;
    await send();
    expect(writes()).toBe(1);
    answers(MARK, went("created"));
    await send();
    expect(phone.files.has("waiting")).toBe(false);
  });
});

const medication = {
  ...{ id: MED, name: "Metformin", sensitivity: "standard", createdAt: "2026-05-01T12:00:00Z" },
  ...{ doseText: "500 mg", doseValue: null, doseUnit: null, route: null, isCurrent: true },
  schedule: { kind: "times", times: ["13:00"], weekdays: [1, 2, 3, 4, 5, 6, 7] },
  ...{ lastSchedule: null, refill: null },
};
const day = (some: Partial<DayDose> = {}) => ({
  now: "2027-01-04T14:05",
  medications: [medication],
  doses: [
    { medicationId: MED, at: AT, asNeeded: false, state: "open", markId: null, ...some },
    { medicationId: MED, at: "2027-01-04T21:00", asNeeded: false, state: "open", markId: null },
  ],
});
const sendNow = () => act(async () => send());

describe("Today's medications", () => {
  beforeEach(() => answers("GET medication-day", [200, day()]));

  it("says nothing if there is nothing to say", async () => {
    await show(<TodayScreen />);
    await sendNow();
    expect(words()).not.toMatch(/watch|Waiting|waiting/);
  });

  it("says how many wait, and at the dose itself that it isn't saved", async () => {
    await put(1);
    await put(2, { is: "undo", of: idOf(77) });
    await put(3, { is: "checkIn", pain: 1 });
    answers(MARK, "lost");
    await show(<TodayScreen />);
    await sendNow();
    expect(words()).toContain("2 from your watch or Siri waiting to be saved.");
    // Only that one, and never as taken.
    expect(words().split("Waiting to be saved")).toHaveLength(2);
    expect(words()).toContain("Metformin\n500 mg\nWaiting to be saved\nI took it");
    expect(words()).not.toContain("Taken");
    const said = root().findAll(
      ({ props }) => props.accessibilityLabel === "Metformin, 500 mg, Waiting to be saved",
    );
    expect(said.length).toBeGreaterThan(0);
  });

  it("loads again once it is saved, and only then says Taken", async () => {
    await put(1);
    answers(MARK, "lost");
    await show(<TodayScreen />);
    await sendNow();
    answers(MARK, went("created"));
    answers("GET medication-day", [200, day({ state: "taken", markId: "mark" })]);
    await sendNow();
    await vi.waitFor(() => expect(words()).toContain("Taken"));
    expect(words()).not.toMatch(/aiting to be saved/);
  });

  it.each<[string, [number, unknown], string]>([
    ["refused", went("gone"), "wasn't saved. Look at the times below."],
    ["partly", went("created", "gone"), "Some doses of 13:00 from your watch or Siri were saved"],
    ["already", went("other"), "was already marked. Nothing was changed."],
  ])("says what was %s until it is closed", async (_, answer, text) => {
    await put(1, { medicationIds: [MED, OTHER_MED] });
    answers(MARK, answer);
    await show(<TodayScreen />);
    await sendNow();
    expect(words()).toContain(text);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    // It is still there after another start.
    stopSending();
    await sendNow();
    expect(words()).toContain(text);
    await press("Close");
    expect(words()).not.toContain(text);
    expect(toSay()).toEqual([]);
    await sendNow();
    expect(words()).not.toContain(text);
  });

  it("says what nobody knows, and what became of an undo", async () => {
    await put(1, ago(8 * DAY), { tried: true });
    await put(2, { is: "undo", of: idOf(77), ...ago(8 * DAY) }, { tried: true });
    await put(3, { is: "undo", of: idOf(78) });
    answers(UNDO, [200, { removed: false, changed: true }]);
    await show(<TodayScreen />);
    await sendNow();
    expect(words()).toContain("We don't know if a dose from your watch or Siri was saved.");
    expect(words()).toContain("We don't know if an undo from your watch worked.");
    expect(words()).toContain("An undo from your watch changed nothing.");
  });

  it("says the same words once, and closes all that they are about", async () => {
    await put(1);
    await put(2);
    await put(3, { is: "checkIn", pain: 1 });
    answers(MARK, [404, {}]);
    answers(CHECK_IN, [400, {}]);
    await show(<TodayScreen />);
    await sendNow();
    expect(words().split("wasn't saved")).toHaveLength(2);
    await press("Close");
    // The one about the check-in stays for its own page.
    expect(toSay()).toEqual([["checkIn", "refused"]]);
  });

  it("shows nothing of it to the next person", async () => {
    await put(1);
    answers(MARK, "lost");
    await show(<TodayScreen />);
    await sendNow();
    expect(words()).toContain("waiting to be saved");
    await act(async () => signOutHere("ada", "ended"));
    expect(words()).not.toMatch(/aiting to be saved/);
  });
});

describe("the check-in", () => {
  const Page = () => <CheckInScreen route={{ params: {} } as never} />;

  it("says how many wait, and not those about doses", async () => {
    await put(1, { is: "checkIn", pain: 1 });
    await put(2);
    answers(CHECK_IN, "lost");
    await show(<Page />);
    await sendNow();
    expect(words()).toContain("1 from your watch or Siri waiting to be saved.");
  });

  it.each([
    ["not saved", false, "A check-in from your watch wasn't saved."],
    ["not known", true, "We don't know if a check-in from your watch was saved."],
  ])("says what is %s until it is closed", async (_, tried, text) => {
    await put(1, { is: "checkIn", pain: 1, ...ago(8 * DAY) }, { tried });
    await put(2, ago(8 * DAY));
    await show(<Page />);
    await sendNow();
    expect(words()).toContain(text);
    expect(words()).not.toContain("A dose from your watch");
    await press("Close");
    expect(words()).not.toContain(text);
    expect(toSay()).toEqual([["mark", "refused"]]);
  });
});

describe("signing out", () => {
  it("first sends what is left, and then asks nothing", async () => {
    await put(1);
    await show(<SignOutButton />);
    await press("Sign out");
    await vi.waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(sentTo(MARK)).toHaveLength(1);
    expect(words()).not.toContain("lost");
  });

  it("asks if something would be lost, and does it only after a yes", async () => {
    await put(1);
    await put(2);
    answers(MARK, "lost");
    await show(<SignOutButton />);
    await press("Sign out");
    const text = "2 from your watch or Siri not saved yet. If you sign out now, they are lost.";
    await vi.waitFor(() => expect(words()).toContain(text));
    expect(signOut).not.toHaveBeenCalled();
    await press("Not now");
    expect(words()).not.toContain(text);
    expect(left()).toHaveLength(2);
    await press("Sign out");
    await vi.waitFor(() => expect(button("Not now")).toBeDefined());
    await press("Sign out");
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("doesn't wait for the API for longer than it may", async () => {
    await put(1);
    let answer = () => {};
    const { api } = await import("./server");
    vi.spyOn(api, "markLateDoses").mockReturnValueOnce(
      new Promise((resolve) => (answer = () => resolve({ doses: [] }))),
    );
    expect(await leftToSend(20)).toBe(1);
    answer();
    await send();
  });

  it("works also if the phone can't tell what is left", async () => {
    phone.fails.set("actions", "failed");
    expect(await leftToSend(20)).toBe(0);
  });
});
