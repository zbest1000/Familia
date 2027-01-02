// Other health systems: whose records they are, bringing them in, and checking each one of them.

import { t } from "@familia/copy";
import { Linking } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { takeNext } from "../src/lib/say-next";
import { SETTLED_AFTER } from "../src/lib/use-settled";
import { ConnectScreen } from "../src/screens/connect/ConnectScreen";
import { RecordsToCheckScreen } from "../src/screens/connect/RecordsToCheckScreen";
import { RecordToCheckScreen } from "../src/screens/connect/RecordToCheckScreen";
import { RecordScreen } from "../src/screens/RecordScreens";

import {
  button,
  close,
  goTo,
  press,
  pressablesWithoutNameOrRoom,
  setPhone,
  show,
  words,
} from "./helpers";
import { alone } from "./navigation";
import { answers, forgetAll, sent, sentTo } from "./server";
import { TEEN } from "./teen-api";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => ({
  api: (await import("./server")).api,
  signOut: vi.fn(),
  onAuthChange: vi.fn(),
  getUserId: () => "ada",
}));

const say = (key: Parameters<typeof t>[1], vars = {}) => t("en", key, vars);
const AGAIN = say("page.tryAgain");
const LIST = "GET connections";
const SYSTEM = { id: "north", name: "Northside Clinic" };
const MINE = {
  ...{ id: "k1", system: "north", name: "Northside Clinic", lastImportAt: null },
  ...{ isPersonConfirmed: true, isOtherBirthDate: false, mustSignInAgain: false },
  ...{ patient: { name: "Ada Sample", birthDate: "1988-04-02" }, missing: null },
};
const RESULT = {
  ...{ added: 2, changed: 0, unchanged: 0, removedBefore: 0, withdrawn: [], otherPerson: [] },
  ...{ unreadable: [], notRead: [], cutOff: [], saysNoAllergies: false, endedAnswers: [] },
};
const IMPORT = "POST connections/k1/import";
const PERSON = "POST connections/k1/person";
const END = "DELETE connections/k1";

const record = (id: string, name: string, some: object = {}) => ({
  ...{ id, name, status: "active", sensitivity: "standard", source: "fhir_import_pending" },
  ...{ verificationStatus: "unconfirmed", changedByUser: false },
  ...{ createdAt: "2027-01-01T10:00:00Z", updatedAt: "2027-01-01T10:00:00.123Z" },
  ...some,
});
const toCheck = (of: ReturnType<typeof record>, some: object = {}) => ({
  ...{ kind: "conditions", record: of, system: "Northside Clinic", hasDoubts: false },
  ...{ lines: [{ label: "Code", texts: ["Asthma, J45"], isDoubtful: false }] },
  ...{ isOwnerMissing: false, isWithdrawn: false, next: null },
  ...some,
});
const one = (id: string) => `GET connections/to-check/conditions/${id}`;
const yes = (id: string) => `POST connections/to-check/conditions/${id}`;
const YES = say("connect.one.yes");
const NEXT = { kind: "conditions", id: "b" };

const went: [string, unknown][] = [];
const back = vi.fn();
const opened = vi.spyOn(Linking, "openURL");
const settle = (ms = SETTLED_AFTER + 50) =>
  act(() => new Promise<void>((done) => setTimeout(done, ms)));
const connections = (some: object = {}) =>
  answers(LIST, [200, { systems: [SYSTEM], connections: [MINE], toCheck: 0, ...some }]);
const isThere = (label: string) => {
  try {
    return Boolean(button(label));
  } catch {
    return false;
  }
};

beforeEach(() => {
  forgetAll();
  takeNext();
  went.length = 0;
  back.mockClear();
  opened.mockReset().mockResolvedValue(true);
  alone.navigate = (name, params) => void went.push([name, params]);
  alone.goBack = back;
  connections();
});
afterEach(close);

describe("the systems", () => {
  const open = (me?: object) => show(<ConnectScreen />, me);

  it("say that they failed, never that there is none, and try again", async () => {
    answers(LIST, [400, {}]);
    await open();
    expect(words()).toContain(say("connect.loadFailed"));
    expect(words()).not.toContain(say("connect.none"));
    connections({ systems: [], connections: [] });
    await press(AGAIN);
    expect(words()).toContain(say("connect.none"));
    await press(say("connect.none.add"));
    expect(went).toEqual([["Places", { screen: "Add" }]]);
  });

  it("are not open to a teen, who is told so", async () => {
    connections({ systems: [], connections: [] });
    await open(TEEN);
    expect(words()).toContain(say("teen.connect.off"));
    expect(words()).not.toContain(say("connect.none.about"));
  });

  it("are connected on the website, and the address has nothing about them", async () => {
    connections({ connections: [] });
    await open();
    expect(words()).toContain(say("phone.connect.start"));
    await press(`${say("connect.startLabel", { name: SYSTEM.name })}, On the website`);
    expect(opened).toHaveBeenCalledExactlyOnceWith("http://localhost:3001/records/connect");
    // Back from there, it looks what is so now.
    await goTo("background");
    connections();
    await goTo("active");
    await settle(20);
    expect(words()).toContain(say("connect.yours"));
  });

  it("bring nothing in before the person said whose records they are", async () => {
    connections({ connections: [{ ...MINE, isPersonConfirmed: false }] });
    await open();
    expect(words()).toContain("Ada Sample");
    expect(words()).toContain("2 April 1988");
    expect(isThere(say("connect.import"))).toBe(false);
    // The second tap of a double tap on what was there before.
    await press(say("connect.person.yes"));
    expect(sentTo(PERSON)).toHaveLength(0);
    await settle();
    answers(PERSON, [400, {}]);
    await press(say("connect.person.yes"));
    expect(words()).toContain(say("connect.person.failed"));
    answers(PERSON, [409, { error: "other_birth_date" }]);
    await press(say("connect.person.yes"));
    expect(words()).toContain(say("connect.person.otherBirthDate"));
    answers(PERSON, [200, { ok: true }]);
    connections();
    await press(say("connect.person.yes"));
    expect(isThere(say("connect.import"))).toBe(true);
  });

  it("say what came in, and lead to what is to be checked", async () => {
    await open();
    answers(IMPORT, () => {
      connections({ toCheck: 2, connections: [{ ...MINE, lastImportAt: "2027-01-01T10:00:00Z" }] });
      return [200, RESULT];
    });
    await press(say("connect.import"));
    expect(words()).toContain(`${say("connect.result.title")}\n2 records came in.`);
    expect(words()).toContain(say("connect.check.count.many", { count: 2 }));
    expect(isThere(say("connect.importAgain"))).toBe(true);
    await press(say("connect.check.go"));
    expect(went).toEqual([["RecordsToCheck", undefined]]);
  });

  it.each([
    [[409, { error: "import_running" }], say("connect.importRunning")],
    [
      [502, { error: "system_unreachable" }],
      say("connect.importUnreachable", { name: SYSTEM.name }),
    ],
    [[409, { error: "sign_in_again" }], say("connect.ended")],
    [[400, {}], say("connect.importFailed")],
    ["lost" as const, say("connect.importUnsure")],
  ])("say why nothing came in after %j, and look again", async (answer, why) => {
    await open();
    answers(IMPORT, answer as [number, unknown]);
    const before = sentTo(LIST).length;
    await press(say("connect.import"));
    expect(words()).toContain(why);
    expect(sentTo(LIST)).toHaveLength(before + 1);
  });

  it("end after a question, and one that is gone already has ended", async () => {
    await open();
    const end = say("connect.disconnectLabel", { name: SYSTEM.name });
    await press(end);
    expect(words()).toContain(say("connect.disconnect.about"));
    expect(sentTo(END)).toHaveLength(0);
    answers(END, [400, {}]);
    await press(say("connect.disconnect"));
    expect(words()).toContain(say("connect.disconnect.failed"));
    answers(END, [404, {}]);
    connections({ connections: [] });
    await press(say("connect.disconnect"));
    expect(words()).toContain(say("connect.disconnected"));
    expect(words()).toContain(say("connect.available"));
  });
});

describe("the records to check", () => {
  const LISTED = "GET connections/to-check";
  const secret = record("s", "Depression", { sensitivity: "sensitive" });

  it("are in a list, a sensitive one only by its kind, and there is no yes to all", async () => {
    const items = [toCheck(record("a", "Asthma"), { hasDoubts: true }), toCheck(secret)];
    answers(LISTED, [200, { items, total: 2 }]);
    await show(<RecordsToCheckScreen />);
    expect(words()).toContain("Asthma");
    expect(words()).not.toContain("Depression");
    expect(words()).toContain("Sensitive condition");
    expect(isThere(YES)).toBe(false);
    const from = say("connect.check.from", { name: SYSTEM.name });
    await press(`Asthma, Condition · ${from} · ${say("connect.check.needsLook")}`);
    expect(went).toEqual([["RecordToCheck", { kind: "conditions", id: "a" }]]);
  });

  it("say that they failed, or that nothing waits", async () => {
    answers(LISTED, [400, {}]);
    await show(<RecordsToCheckScreen />);
    expect(words()).toContain(say("connect.loadFailed"));
    answers(LISTED, [200, { items: [], total: 0 }]);
    await press(AGAIN);
    expect(words()).toContain(say("connect.check.none"));
  });
});

describe("one record to check", () => {
  const open = async (id = "a") => {
    await show(<RecordToCheckScreen route={{ params: { kind: "conditions", id } }} />);
    await settle();
  };
  const DONE = say("connect.one.done");

  it("has what we understood beside what they sent, and says what we weren't sure of", async () => {
    const lines = [
      { label: "Code", texts: ["Asthma, J45"], isDoubtful: false },
      { label: "Severity", texts: [], isDoubtful: true },
    ];
    answers(one("a"), [200, toCheck(record("a", "Asthma"), { lines, isOwnerMissing: true })]);
    await open();
    expect(words()).toContain(say("connect.one.understood"));
    expect(words()).toContain("Code\nAsthma, J45");
    expect(words()).toContain(
      `Severity\n${say("connect.one.doubt")}\n${say("connect.one.nothingReadable")}`,
    );
    expect(words()).toContain(say("connect.one.originalAbout"));
    expect(words()).toContain(say("connect.one.noOwner"));
    await press(say("connect.one.change"));
    expect(went).toEqual([["ConditionEdit", { kind: "conditions", id: "a" }]]);
  });

  it("is confirmed as it was looked at, and a quick second tap never confirms the next", async () => {
    answers(one("a"), [200, toCheck(record("a", "Asthma"), { next: NEXT })]);
    answers(one("b"), [200, toCheck(record("b", "Eczema"))]);
    answers(yes("a"), [200, { ok: true }]);
    answers(yes("b"), [200, { ok: true }]);
    await open();
    await press(YES);
    expect(sentTo(yes("a"))).toEqual([{ ifUpdatedAt: "2027-01-01T10:00:00.123Z" }]);
    expect(words()).toContain("Eczema");
    expect(words()).toContain(DONE);
    await press(YES);
    expect(sentTo(yes("b"))).toHaveLength(0);
    await settle();
    await press(YES);
    expect(sentTo(yes("b"))).toHaveLength(1);
    expect(back).toHaveBeenCalledOnce();
    expect(takeNext()).toBe(say("connect.one.allDone"));
    // No second page for each of them, and nothing of them in a route.
    expect(went).toEqual([]);
  });

  it("is read again, and not confirmed, if it has changed meanwhile", async () => {
    answers(one("a"), [200, toCheck(record("a", "Asthma"))]);
    await open();
    const other = record("a", "Asthma, severe", { updatedAt: "2027-01-02T08:00:00Z" });
    answers(yes("a"), [409, { error: "changed_since", current: other }]);
    answers(one("a"), [200, toCheck(other)]);
    await press(YES);
    expect(words()).toContain("Asthma, severe");
    expect(words()).toContain(say("connect.one.changed"));
    await press(YES);
    expect(sentTo(yes("a"))).toHaveLength(1);
    answers(yes("a"), [200, { ok: true }]);
    await settle();
    await press(YES);
    expect(sentTo(yes("a")).at(-1)).toEqual({ ifUpdatedAt: "2027-01-02T08:00:00Z" });
  });

  it("can't be confirmed if the other system took it back", async () => {
    answers(one("a"), [200, toCheck(record("a", "Asthma"), { isWithdrawn: true })]);
    await open();
    expect(words()).toContain(say("connect.one.withdrawn"));
    expect(isThere(YES)).toBe(false);
    expect(isThere(say("connect.one.remove"))).toBe(true);
  });

  it("shows nothing of a sensitive one but its kind, until they ask, and covers it again", async () => {
    const secret = record("s", "Depression", { sensitivity: "sensitive" });
    answers(one("s"), [200, toCheck(secret)]);
    await open("s");
    expect(words()).toContain("Sensitive condition");
    expect(words()).not.toMatch(/Depression|Asthma/);
    expect(isThere(YES)).toBe(false);
    await press(say("phone.records.show"));
    expect(words()).toContain("Depression");
    await goTo("background");
    await goTo("active");
    expect(words()).not.toMatch(/Depression|Asthma/);
  });

  it("is deleted only after a question, and the next one comes", async () => {
    answers(one("a"), [200, toCheck(record("a", "Asthma"), { next: NEXT })]);
    answers(one("b"), [200, toCheck(record("b", "Eczema"))]);
    answers("DELETE health/conditions/a", [200, { ok: true }]);
    await open();
    await press(say("connect.one.remove"));
    expect(sent.some(({ what }) => what.startsWith("DELETE"))).toBe(false);
    await press(say("record.removeYes"));
    expect(words()).toContain("Eczema");
    expect(words()).toContain(say("connect.one.removed"));
  });

  it("says that it failed, that it is gone, and what a lost answer did", async () => {
    answers(one("a"), [400, {}]);
    await open();
    expect(words()).toContain(say("connect.one.loadFailed"));
    answers(one("a"), [200, toCheck(record("a", "Asthma"))]);
    await press(AGAIN);
    await settle();
    answers(yes("a"), [400, {}]);
    await press(YES);
    expect(words()).toContain(say("connect.one.failed"));
    answers(yes("a"), "lost");
    answers(one("a"), [404, {}]);
    await press(YES);
    expect(words()).toContain(say("connect.check.gone"));
    await press(say("connect.check.back"));
    expect(back).toHaveBeenCalledOnce();
  });
});

it("a record that is not checked yet leads to its page in the app", async () => {
  answers("GET health/conditions/a", [200, record("a", "Asthma")]);
  await show(<RecordScreen route={{ params: { kind: "conditions", id: "a" } }} />);
  await press(say("connect.check.goOne"));
  expect(went).toEqual([["RecordToCheck", { kind: "conditions", id: "a" }]]);
  expect(opened).not.toHaveBeenCalled();
});

it("has room and a name for all that can be pressed, also with large text", async () => {
  connections({ toCheck: 1, systems: [SYSTEM, { id: "south", name: "Southside" }] });
  answers("GET connections/to-check", [200, { items: [toCheck(record("a", "Asthma"))], total: 1 }]);
  answers(one("a"), [200, toCheck(record("a", "Asthma"))]);
  for (const page of [
    <ConnectScreen key="a" />,
    <RecordsToCheckScreen key="b" />,
    <RecordToCheckScreen key="c" route={{ params: { kind: "conditions", id: "a" } }} />,
  ]) {
    await show(page);
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  }
});
