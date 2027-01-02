// One person in a family, the tree, blocks, private notes, and the alerts that they send and get.

import { BLOCK_LIMITS, t } from "@familia/copy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { family as feature } from "../src/features/family";
import { forgetInMemory } from "../src/lib/in-memory";
import { datesIn } from "../src/lib/me/dates";
import { takeNext } from "../src/lib/say-next";
import { FamilyScreen } from "../src/screens/FamilyScreen";

import { alert, family, inTree, MISSING, now, person, said, startFamilies } from "./family-api";
import {
  button,
  close,
  comeBack,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  type,
  words,
} from "./helpers";
import { alone } from "./navigation";
import { answers, forgetAll, sent, sentTo } from "./server";

import type { ComponentType } from "react";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => ({
  api: (await import("./server")).api,
  signOut: vi.fn(),
  onAuthChange: vi.fn(),
}));

const ME = { familyEnabled: true, dateOfBirth: "1990-12-10T00:00:00Z" };
const went: [string, unknown][] = [];
const back = vi.fn();
const screens = new Map([feature, ...(feature.more ?? [])].map((one) => [one.route, one.screen]));
const open = (route: string, params: object = {}) => {
  const Page = screens.get(route) as ComponentType<object>;
  return show(<Page {...{ route: { params }, navigation: alone }} />, ME);
};
const tab = () => show(<FamilyScreen />, ME);
const say = (key: Parameters<typeof t>[1], vars = {}) => t("en", key, vars);
const has = (label: string) => {
  try {
    return Boolean(button(label));
  } catch {
    return false;
  }
};
const big = async () => {
  await setPhone({ width: 360, height: 640, fontScale: 2 });
  expect(pressablesWithoutNameOrRoom()).toEqual([]);
};
const SAVE = say("action.save");
const BYRON = { name: "Byron" };
const MARY = person({ userId: "u2", firstName: "Mary", lastName: "Somer", age: 34 });

beforeEach(() => {
  forgetAll();
  forgetInMemory();
  startFamilies();
  now.families = [family()];
  now.people = [person(), MARY];
  went.length = 0;
  back.mockClear();
  takeNext();
  alone.navigate = (name, params) => void went.push([name, params]);
  alone.goBack = back;
});
afterEach(close);

describe("one person", () => {
  const see = () => open("FamilyPerson", { familyId: "f1", userId: "u1" });
  const RELATED = say("family.related", BYRON);
  const ALERTS = say("phone.family.alertsFrom", BYRON);

  it("leads to what they are to me, what we share, and an alert", async () => {
    await see();
    expect(words()).toContain("Byron King\n61 years old");
    expect(words()).toContain(say("family.related.whoSees", BYRON));
    await press(`${RELATED}, ${say("family.related.none")}`);
    await press(say("shared.from", BYRON));
    await press(say("phone.family.shareWith", BYRON));
    await press(say("family.alert.open"));
    expect(went).toEqual([
      ["FamilyRelated", { familyId: "f1", userId: "u1" }],
      ["SharedFrom", { userId: "u1" }],
      ["ShareWithPerson", { userId: "u1" }],
      ["AlertNew", { userId: "u1" }],
    ]);
    // To look at the page is no look at any record.
    expect(sentTo("POST sharing/read")).toEqual([]);
    await big();
  });

  it("offers the answer that fits theirs, and saves nothing by itself", async () => {
    now.answers = said({ theirs: "child", suggested: "parent" });
    answers("PUT families/people/u1/relationship", () => {
      now.answers = said({ mine: { type: "parent", biologicalLink: null }, theirs: "child" });
      return [200, {}];
    });
    await see();
    expect(words()).toContain(say("family.related.theySaid", { ...BYRON, theirs: "Child" }));
    expect(sentTo("PUT families/people/u1/relationship")).toEqual([]);
    const confirm = say("family.related.confirm", { ...BYRON, mine: "Parent" });
    await press(confirm);
    // Not a word about blood: the person wasn't asked.
    expect(sentTo("PUT families/people/u1/relationship")).toEqual([{ type: "parent" }]);
    expect(has(confirm)).toBe(false);
    expect(has(`${RELATED}, Parent`)).toBe(true);
  });

  it("turns their alerts off and on, and says that nobody tells them", async () => {
    answers("PUT families/people/u1/mute", ({ muted }) => {
      now.answers = said({ muted: muted as boolean });
      return [200, {}];
    });
    await see();
    expect(button(ALERTS).props.accessibilityState.checked).toBe(true);
    await press(ALERTS);
    expect(sentTo("PUT families/people/u1/mute")).toEqual([{ muted: true }]);
    expect(words()).toContain(say("family.mute.isOn", BYRON));
    expect(button(ALERTS).props.accessibilityState.checked).toBe(false);
    await press(ALERTS);
    expect(words()).toContain(say("family.mute.isOff", BYRON));
  });

  it("shows how it is if the answer about alerts was lost", async () => {
    answers("PUT families/people/u1/mute", () => {
      now.answers = said({ muted: true });
      return "lost";
    });
    await see();
    await press(ALERTS);
    expect(words()).toContain(say("privacy.withdraw.unsure"));
    expect(button(ALERTS).props.accessibilityState.checked).toBe(false);
  });

  it("is blocked after a question that says what a block can't hide", async () => {
    answers("POST blocks", [200, {}]);
    await see();
    await press(say("block.openFor", BYRON));
    for (const key of ["does", "limit.gone", "limit.manager", "limit.others"] as const) {
      expect(words()).toContain(say(`block.${key}`, BYRON));
    }
    await press(say("block.limits"));
    for (const limit of BLOCK_LIMITS) expect(words()).toContain(limit);
    expect(sentTo("POST blocks")).toEqual([]);
    await big();
    await press(say("block.yes"));
    expect(sentTo("POST blocks")).toEqual([{ userId: "u1" }]);
    expect(back).toHaveBeenCalledOnce();
    expect(takeNext()).toBe(say("block.done", BYRON));
  });

  it("can be blocked also if nothing else could be loaded", async () => {
    answers("GET families/people/u1", [400, {}]);
    await see();
    expect(words()).toContain(say("page.tryAgain"));
    expect(has(ALERTS)).toBe(false);
    expect(has(say("block.openFor", BYRON))).toBe(true);
  });

  it("without an age has only the name and Block, and for whoever manages it Remove", async () => {
    now.people = [person({ age: null })];
    await see();
    const block = say("block.openFor", BYRON);
    expect(words().trim()).toBe(`Byron King\n${block}`);
    expect(sent.map(({ what }) => what)).not.toContain("GET families/people/u1");
    now.families = [family({ isCreator: true })];
    await see();
    expect(words().trim()).toBe(`Byron King\n${block}\n${say("family.removeFrom", BYRON)}`);
  });

  it.each([
    ["the list is empty", () => undefined],
    ["the list can't be loaded", () => answers("GET blocks", [400, {}])],
  ])("without an age can still be blocked, with no word of why, if %s", async (_, make) => {
    now.people = [person({ age: null })];
    make();
    answers("POST blocks", [200, {}]);
    await see();
    expect(words()).not.toContain(say("family.person.blocked"));
    await press(say("block.openFor", BYRON));
    await press(say("block.yes"));
    expect(sentTo("POST blocks")).toEqual([{ userId: "u1" }]);
    expect(takeNext()).toBe(say("block.done", BYRON));
  });

  it("says that I blocked someone only to me, if it was me", async () => {
    now.people = [person({ age: null })];
    now.blocks = [{ userId: "u1", firstName: "Byron", lastName: "King", blockedAt: "2026-12-01" }];
    await see();
    expect(words()).toContain(say("family.person.blocked"));
    expect(has(say("block.openFor", BYRON))).toBe(false);
    await press(say("blocked.title"));
    expect(went).toEqual([["Blocked", undefined]]);
  });
});

describe("what someone is to me", () => {
  const see = () => open("FamilyRelated", { familyId: "f1", userId: "u1" });
  const QUESTION = say("family.related", BYRON);
  const BLOOD = say("family.blood");
  const PUT = "PUT families/people/u1/relationship";
  beforeEach(() => answers(PUT, [200, {}]));

  it("has nothing chosen, and asks about blood only after an answer", async () => {
    await see();
    const chosen = () =>
      root()
        .findAll((node) => String(node.type) === "Pressable")
        .filter(({ props }) => props.accessibilityState?.checked);
    expect(chosen()).toEqual([]);
    expect(words()).not.toContain(say("family.blood.hint"));
    await press(`${QUESTION}: Adoptive parent`);
    expect(words()).toContain(say("family.blood.hint"));
    expect(chosen()).toHaveLength(1);
    await big();
    await press(SAVE);
    // No answer about blood is no answer, and not a no.
    expect(sentTo(PUT)).toEqual([{ type: "adoptive_parent", biologicalLink: null }]);
    expect(takeNext()).toBe(say("familyTree.placed", { ...BYRON, mine: "Adoptive parent" }));
    expect(back).toHaveBeenCalledOnce();
  });

  it("takes all of it back with No answer", async () => {
    now.answers = said({ mine: { type: "parent", biologicalLink: true } });
    await see();
    expect(button(`${QUESTION}: Parent`).props.accessibilityState.checked).toBe(true);
    expect(button(`${BLOOD}: ${say("family.blood.yes")}`).props.accessibilityState.checked).toBe(
      true,
    );
    // The answer stands there alone until they want another one.
    expect(words()).not.toContain("Cousin");
    await press(say("familyTree.changeFor", BYRON));
    expect(words()).toContain("Cousin");
    await press(`${QUESTION}: ${say("family.related.none")}`);
    await press(SAVE);
    expect(sentTo(PUT)).toEqual([{ type: null, biologicalLink: null }]);
    expect(takeNext()).toBe(say("state.saved"));
  });

  it("says why it wasn't saved", async () => {
    await see();
    await press(`${QUESTION}: Cousin`);
    answers(PUT, [400, {}]);
    await press(SAVE);
    expect(words()).toContain(say("family.person.failed"));
    answers(PUT, "lost");
    await press(SAVE);
    expect(words()).toContain(say("privacy.withdraw.unsure"));
    answers(PUT, MISSING);
    await press(SAVE);
    expect(words()).toContain(say("family.person.gone", BYRON));
    expect(back).not.toHaveBeenCalled();
  });

  it("asks nothing about someone without an age", async () => {
    now.people = [person({ age: null })];
    await see();
    expect(words().trim()).toBe(say("phone.family.person.nothing"));
  });
});

describe("the family tree", () => {
  const see = () => open("FamilyTree", { familyId: "f1" });
  const at = (what: string) => {
    const place = words().indexOf(what);
    expect(place, what).toBeGreaterThan(-1);
    return place;
  };
  const tree = [
    inTree({ userId: "u1", mine: "parent" }),
    inTree({ userId: "u2", firstName: "Mary", lastName: "Somer", age: 9, mine: "child" }),
    inTree({ userId: "u3", firstName: "Anne", lastName: null, age: 30, mine: "sibling" }),
    inTree({ userId: "u4", firstName: "Claire", lastName: null, age: 55, mine: "caregiver" }),
    inTree({ userId: "u5", firstName: "Ralph", lastName: null, age: 20 }),
  ];

  it("is reached from the page of the family", async () => {
    await open("FamilyOne", { id: "f1" });
    await press(say("familyTree.open"));
    expect(went).toEqual([["FamilyTree", { familyId: "f1" }]]);
  });

  it.each([1, 2])(
    "goes from the oldest to the youngest, at %s times the text",
    async (fontScale) => {
      now.tree = tree;
      await setPhone({ width: 360, height: 640, fontScale });
      await see();
      const places = [
        ...[say("familyTree.group.parents"), "Byron King", `${say("familyTree.you")}\n`],
        ...[
          // On small cards it stands on the card, and with large text above the row.
          ...(fontScale === 1 ? [] : [say("familyTree.group.siblings")]),
          "Anne",
          say("familyTree.group.children"),
          "Mary Somer",
        ],
        ...[say("familyTree.others"), "Claire", say("familyTree.unplaced"), "Ralph"],
      ].map(at);
      expect(places).toEqual([...places].sort((a, b) => a - b));
      expect(words()).toContain(
        fontScale === 1 ? "Anne\n30 years old\nSibling" : "Anne\n30 years old\n",
      );
      // The heading has said it already, and a screen reader hears it all the same.
      expect(words()).not.toMatch(/61 years old\nParent$/m);
      expect(pressablesWithoutNameOrRoom()).toEqual([]);
      await press("Byron King, 61 years old, Parent");
      await press(say("family.related", { name: "Ralph" }));
      expect(went).toEqual([
        ["FamilyPerson", { familyId: "f1", userId: "u1" }],
        ["FamilyRelated", { familyId: "f1", userId: "u5" }],
      ]);
    },
  );

  it("says what someone answered only for this person, and when two answers don't fit", async () => {
    now.tree = [inTree({ mine: "child", theirs: "child", suggested: "parent" })];
    await see();
    expect(words()).toContain(say("family.related.theySaid", { ...BYRON, theirs: "Child" }));
    expect(words()).toContain(say("familyTree.clash"));
    await press(say("familyTree.changeFor", BYRON));
    expect(went).toEqual([["FamilyRelated", { familyId: "f1", userId: "u1" }]]);
    // Two words for the same place are no reason to ask again.
    now.tree = [inTree({ mine: "adoptive_parent", theirs: "child", suggested: "parent" })];
    await see();
    expect(words()).not.toContain(say("familyTree.clash"));
    expect(words()).not.toContain("said what you are");
  });

  it("gives someone a place once the answer is confirmed", async () => {
    now.tree = [inTree({ theirs: "child", suggested: "parent" })];
    answers("PUT families/people/u1/relationship", () => {
      now.tree = [inTree({ mine: "parent", theirs: "child", suggested: "parent" })];
      return [200, {}];
    });
    await see();
    await press(say("family.related.confirm", { ...BYRON, mine: "Parent" }));
    expect(sentTo("PUT families/people/u1/relationship")).toEqual([{ type: "parent" }]);
    expect(words()).toContain(say("familyTree.placed", { ...BYRON, mine: "Parent" }));
    expect(words()).not.toContain(say("familyTree.unplaced"));
  });

  it("has only them while nobody else is there, and is gone with the family", async () => {
    await see();
    expect(words()).toContain(say("family.people.none"));
    expect(words()).toContain(say("familyTree.you"));
    now.families = [];
    answers("GET families/f1/tree", MISSING);
    await see();
    expect(words()).toContain(say("family.one.gone"));
  });
});

describe("blocking people", () => {
  const BLOCK = {
    ...{ userId: "u9", firstName: "Augusta", lastName: null },
    blockedAt: "2026-12-01T10:00:00Z",
  };

  it("is a row on the tab that gives nothing away", async () => {
    now.blocks = [BLOCK];
    await tab();
    expect(words()).not.toContain("Augusta");
    await press(say("blocked.title"));
    expect(went).toEqual([["Blocked", undefined]]);
  });

  it("lists only my own, and undoes one after a question", async () => {
    now.blocks = [BLOCK, { ...BLOCK, userId: "u8", firstName: null }];
    answers("DELETE blocks/u9", () => {
      now.blocks = now.blocks.slice(1);
      return [200, {}];
    });
    await open("Blocked");
    expect(words()).toContain(say("blocked.intro"));
    expect(words()).toContain("Augusta\nBlocked on ");
    expect(words()).toContain("Someone you blocked on ");
    await big();
    await press(`${say("blocked.undo")}: Augusta`);
    expect(words()).toContain(say("blocked.undo.does"));
    expect(sentTo("DELETE blocks/u9")).toEqual([]);
    await press(say("blocked.undo"));
    expect(sentTo("DELETE blocks/u9")).toHaveLength(1);
    expect(words()).toContain(say("blocked.undo.done"));
    expect(words()).not.toContain("Augusta");
    now.blocks = [];
    await open("Blocked");
    expect(words()).toContain(say("blocked.nobody"));
  });
});

describe("private notes", () => {
  const NOTE = {
    ...{ id: "n1", type: "cousin", biologicalLink: true },
    createdAt: "2026-06-01T10:00:00Z",
  };

  it("are only there if there are any, and can be deleted after a question", async () => {
    await tab();
    expect(words()).not.toContain(say("family.notes.title"));
    now.notes = [NOTE];
    answers("DELETE family/notes/n1", () => {
      now.notes = [];
      // Gone already, for example on another phone.
      return MISSING;
    });
    await tab();
    expect(words()).toContain(say("family.notes.intro"));
    expect(words()).toContain(say("family.youSaidByBlood"));
    await press(`${say("family.notes.delete")}: Cousin, ${datesIn(null).day(NOTE.createdAt)}`);
    expect(sentTo("DELETE family/notes/n1")).toEqual([]);
    await press(say("family.notes.delete"));
    expect(words()).toContain(say("family.notes.deleted"));
    expect(words()).not.toContain(say("family.notes.title"));
  });
});

describe("sending an alert", () => {
  const SEND = say("family.alert.send");
  const kind = (one: "general_health_update" | "hereditary_risk" | "emergency") =>
    `${say("family.alert.kind")}: ${say(`alertKind.${one}`)}`;
  const to = (name: string) => `${say("family.alert.to")}: ${name}`;
  const TOPIC = say("family.alert.topic");
  const POST = "POST family/alerts";
  const reply = (some: object = {}) => ({
    ...{ id: "a1", state: "sent", sentAt: "2027-01-01T10:00:00Z", repeated: false },
    ...{ recipients: [{ recipientUserId: "u1" }], skipped: [], ...some },
  });
  const see = (params = {}) => open("AlertNew", params);
  async function fill(one: Parameters<typeof kind>[0] = "general_health_update") {
    await press(kind(one));
    await press(to("Byron King"));
    await type(TOPIC, "  The test came back  ");
  }
  const ids = () => sentTo(POST).map((body) => (body as { draftId: string }).draftId);
  beforeEach(() => answers(POST, [200, reply()]));
  afterEach(() => void vi.useRealTimers());

  it("says what is missing, one after the other, and chooses nobody", async () => {
    await see();
    expect(button(to("Byron King")).props.accessibilityState.checked).toBe(false);
    await press(SEND);
    expect(words()).toContain(say("family.alert.noKind"));
    await press(kind("general_health_update"));
    await press(SEND);
    expect(words()).toContain(say("family.alert.nobody"));
    await press(to("Byron King"));
    await press(SEND);
    expect(words()).toContain(say("family.alert.noTopic"));
    expect(sentTo(POST)).toEqual([]);
    await big();
  });

  it("is sent with their name, and the page before says so", async () => {
    await see({ userId: "u1" });
    // They came from this person's page.
    expect(button(to("Byron King")).props.accessibilityState.checked).toBe(true);
    await press(kind("general_health_update"));
    await type(TOPIC, "  The test came back  ");
    await press(SEND);
    expect(sentTo(POST)[0]).toMatchObject({
      ...{ type: "general_health_update", topic: "The test came back" },
      ...{ recipientUserIds: ["u1"], disclosureMode: "identified" },
    });
    expect(takeNext()).toBe(say("family.alert.sent"));
    expect(back).toHaveBeenCalledOnce();
  });

  it("says to phone before the button in an emergency, and only then", async () => {
    await see();
    const PHONE = say("family.alert.phoneInstead");
    expect(words()).not.toContain(PHONE);
    await press(kind("emergency"));
    expect(words().indexOf(PHONE)).toBeGreaterThan(-1);
    expect(words().indexOf(PHONE)).toBeLessThan(words().lastIndexOf(SEND));
    await press(kind("hereditary_risk"));
    expect(words()).not.toContain(PHONE);
    expect(words()).toContain(say("family.alert.hereditary"));
  });

  it("doesn't offer anyone without an age", async () => {
    now.people = [person({ age: null }), MARY];
    await see({ userId: "u1" });
    expect(words()).not.toContain("Byron");
    expect(has(to("Mary Somer"))).toBe(true);
    now.people = [person({ age: null })];
    await see();
    expect(words()).toContain(say("family.alerts.nobody"));
    expect(has(SEND)).toBe(false);
  });

  it("has the same ID only for the very same alert, and for ten minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime("2027-01-01T10:00:00Z");
    answers(POST, "lost");
    await see();
    await fill();
    await press(SEND);
    expect(words()).toContain(say("family.alert.unsure"));
    await press(SEND);
    await type(TOPIC, "Something else");
    await press(SEND);
    await type(TOPIC, "The test came back");
    await press(SEND);
    const [first, again, other, before] = ids();
    expect(again).toBe(first);
    expect(other).not.toBe(first);
    expect(before).toBe(first);
    vi.setSystemTime("2027-01-01T10:11:00Z");
    await press(SEND);
    expect(ids().at(-1)).not.toBe(first);
  });

  it("says when it was already sent, and can send it as a new one", async () => {
    answers(POST, [200, reply({ repeated: true })]);
    await see();
    await fill();
    await press(SEND);
    expect(words()).toContain("This alert was already sent at ");
    expect(back).not.toHaveBeenCalled();
    answers(POST, [200, reply()]);
    await press(say("family.alert.sendAnew"));
    const [first, second] = sentTo(POST);
    expect(second).toEqual({ ...first, draftId: expect.any(String) });
    expect(new Set(ids()).size).toBe(2);
    expect(back).toHaveBeenCalledOnce();
  });

  it("says if only some got it", async () => {
    answers(POST, [200, reply({ skipped: [{ rid: "u2", error: "blocked" }] })]);
    await see();
    await fill();
    await press(to("Mary Somer"));
    await press(SEND);
    // Never who, and never why.
    expect(words()).toContain(say("family.alert.sentToSome", { count: 1, all: 2 }));
  });

  it("says whom to leave out after too many, or that it can't reach them", async () => {
    const message = "You sent Byron too many.";
    answers(POST, [
      409,
      { error: "too_many_alerts", message, nextAt: null, recipientUserIds: ["u1"] },
    ]);
    await see();
    await fill();
    await press(to("Mary Somer"));
    await press(SEND);
    expect(words()).toContain(
      `${message} ${say("family.alert.leaveOut", { names: "Byron King" })}`,
    );
    answers(POST, [403, {}]);
    await press(SEND);
    expect(words()).toContain(say("family.alert.notConnected"));
    answers(POST, [400, {}]);
    await press(SEND);
    expect(words()).toContain(say("family.alert.failed"));
  });
});

describe("the inbox", () => {
  const READ = say("inbox.markRead");

  it("marks nothing as read by itself", async () => {
    now.inbox = [
      alert({ type: "emergency", topic: "Hospital" }),
      alert({ alertId: "a2", state: "acknowledged" }),
    ];
    await open("Inbox");
    await comeBack();
    expect(words()).toContain(say("inbox.kind.emergency"));
    expect(words()).toContain("Hospital");
    expect(words()).toContain("Byron wants you to know.");
    expect(sent.every(({ what }) => what.startsWith("GET "))).toBe(true);
    expect(has(`${READ}: A new diagnosis`)).toBe(false);
    await big();
  });

  it("marks one on the press, and says so there", async () => {
    now.inbox = [alert()];
    answers("POST family/alerts/a1/ack", () => {
      now.inbox = [alert({ state: "acknowledged" })];
      return [200, {}];
    });
    await open("Inbox");
    await press(`${READ}: A new diagnosis`);
    expect(words()).toContain(say("inbox.markedRead"));
    expect(has(`${READ}: A new diagnosis`)).toBe(false);
  });

  it("says if that didn't work, and if there is nothing", async () => {
    now.inbox = [alert()];
    answers("POST family/alerts/a1/ack", "lost");
    await open("Inbox");
    await press(`${READ}: A new diagnosis`);
    expect(words()).toContain(say("inbox.markReadFailed"));
    now.inbox = [];
    await open("Inbox");
    expect(words()).toContain(say("inbox.empty"));
    answers("GET family/alerts/inbox", [400, {}]);
    await open("Inbox");
    expect(words()).toContain(say("inbox.loadFailed"));
    expect(words()).not.toContain(say("inbox.empty"));
  });

  it("is reached from the tab, and so is a new alert", async () => {
    await tab();
    await press(say("family.inbox"));
    await press(say("family.alert.open"));
    expect(went).toEqual([
      ["Inbox", undefined],
      ["AlertNew", undefined],
    ]);
  });
});
