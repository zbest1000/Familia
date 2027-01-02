// The Family tab, and from there: a new family, joining one, one family, one person, handing over.

import { LEGAL, t, WAS_MEMBER_NOTE } from "@familia/copy";
import { Linking, Share } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { family as feature } from "../src/features/family";
import { forgetInMemory } from "../src/lib/in-memory";
import { takeNext } from "../src/lib/say-next";
import { FamilyScreen } from "../src/screens/FamilyScreen";
import { HomeScreen } from "../src/screens/HomeScreen";

import {
  family,
  MISSING,
  notice,
  now,
  person,
  refusal,
  request,
  startFamilies,
  TOKEN,
  UNTIL,
  URL_OF,
} from "./family-api";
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

const ACCEPT = { family_name_age: LEGAL.family_name_age.version };
const AGREE = t("en", "family.agree");
const CREATE = t("en", "family.new.create");
const AGAIN = t("en", "page.tryAgain");
const ASK = t("en", "join.ask");

const went: [string, unknown][] = [];
const back = vi.fn();
const opened: string[] = [];

beforeEach(() => {
  forgetAll();
  forgetInMemory();
  startFamilies();
  went.length = 0;
  opened.length = 0;
  back.mockClear();
  takeNext();
  alone.navigate = (name, params) => void went.push([name, params]);
  alone.goBack = back;
  vi.spyOn(Linking, "openURL").mockImplementation(async (url) => void opened.push(url));
});
afterEach(close);

const screens = new Map([feature, ...(feature.more ?? [])].map((one) => [one.route, one.screen]));
/** Opens one of the pages, as its route and params say. */
const open = (route: string, params: object = {}, me: object = {}) => {
  const Page = screens.get(route) as ComponentType<object>;
  return show(<Page {...{ route: { params }, navigation: alone }} />, {
    familyEnabled: true,
    ...me,
  });
};
const tab = () => show(<FamilyScreen />, { familyEnabled: true });
const wordsOf = (key: Parameters<typeof t>[1], vars = {}) => t("en", key, vars);
/** Presses the last one of this name, which is the one in the sheet if there is one. */
const sayYes = press;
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
  const cut = root()
    .findAll((node) => String(node.type) === "Text" && node.props.numberOfLines)
    .filter(({ props }) => !props.adjustsFontSizeToFit);
  expect(cut).toHaveLength(0);
};

describe("the Family tab", () => {
  it("offers to create or join one to someone without a family", async () => {
    await tab();
    expect(words()).toContain(wordsOf("family.empty"));
    await press(wordsOf("family.new.title"));
    await press(wordsOf("join.title"));
    expect(went.map(([name]) => name)).toEqual(["FamilyNew", "FamilyJoin"]);
    expect(words()).not.toContain(wordsOf("family.asked.title"));
    expect(words()).not.toContain(wordsOf("family.news.title"));
  });

  it("lists their families, and opens one", async () => {
    now.families = [family(), family({ id: "f2", name: "Chess club", isCreator: true })];
    await tab();
    expect(words()).toContain("The Lovelaces\nByron manages this family.");
    expect(words()).toContain("Chess club\nYou manage this family.");
    await press("The Lovelaces, Byron manages this family.");
    expect(went).toEqual([["FamilyOne", { id: "f1" }]]);
    await big();
  });

  it("offers no more than ten", async () => {
    now.families = Array.from({ length: 10 }, (_, at) => family({ id: `f${at}`, name: `F${at}` }));
    await tab();
    expect(words()).toContain(wordsOf("family.tooMany"));
    expect(has(wordsOf("family.new.title"))).toBe(false);
  });

  it("says that it failed, never that there is none, and tries again", async () => {
    answers("GET families", [400, {}]);
    await tab();
    expect(words()).toContain(wordsOf("family.loadFailed"));
    expect(words()).not.toContain(wordsOf("family.empty"));
    answers("GET families", [200, [family()]]);
    await press(AGAIN);
    expect(words()).toContain("The Lovelaces");
  });

  it("opens what others share and what they share", async () => {
    await tab();
    for (const key of ["shared", "sharing"] as const) {
      await press(`${wordsOf(`${key}.title`)}, ${wordsOf(`${key}.about`)}`);
    }
    expect(went).toEqual([
      ["FamilyShared", undefined],
      ["FamilySharing", undefined],
    ]);
  });

  it("has the news, each with the way to it, and lets them mark one as read", async () => {
    now.families = [family({ isCreator: true, openRequests: 2 })];
    now.notices = [notice({ id: "n1", kind: "family_closed", familyId: null })];
    now.alerts = { unread: 1, urgent: true };
    await tab();
    const asked = wordsOf("family.news.requests", { count: 2, name: "The Lovelaces" });
    const closed = wordsOf("family.news.closed");
    expect(words().indexOf(wordsOf("family.news.alert"))).toBeLessThan(words().indexOf(asked));
    await press(`${wordsOf("family.news.open")}: ${asked}`);
    expect(went).toEqual([["FamilyOne", { id: "f1" }]]);
    await press(`${wordsOf("family.news.toInbox")}: ${wordsOf("family.news.alert")}`);
    expect(went.at(-1)).toEqual(["Inbox", undefined]);
    await press(`${wordsOf("family.news.read")}: ${closed}`);
    expect(sentTo("POST notices/n1/seen")).toHaveLength(1);
    expect(words()).not.toContain(closed);
  });

  it("keeps what couldn't be marked as read, and says so", async () => {
    now.notices = [notice({ kind: "family_closed", familyId: null })];
    answers("POST notices/n1/seen", [400, {}]);
    await tab();
    await press(`${wordsOf("family.news.read")}: ${wordsOf("family.news.closed")}`);
    expect(words()).toContain(wordsOf("family.news.readFailed"));
    expect(words()).toContain(wordsOf("family.news.closed"));
  });

  it("is there without the news, if only that failed", async () => {
    now.families = [family()];
    answers("GET notices", [400, {}]);
    answers("GET family/alerts/unread", [400, {}]);
    await tab();
    expect(words()).toContain("The Lovelaces");
    expect(words()).not.toContain(wordsOf("family.loadFailed"));
  });
});

describe("a request that they sent", () => {
  const TAKE_BACK = `${wordsOf("family.asked.cancel")}: Chess club`;
  beforeEach(() => {
    now.asked = [{ id: "a1", familyName: "Chess club", expiresAt: UNTIL }];
  });

  it("is taken back once they said yes", async () => {
    answers("DELETE families/requests/a1", () => {
      now.asked = [];
      return [200, {}];
    });
    await tab();
    expect(words()).toMatch(/Waiting for an answer until .*2027/);
    await press(TAKE_BACK);
    expect(sentTo("DELETE families/requests/a1")).toHaveLength(0);
    await sayYes(wordsOf("family.asked.cancel"));
    expect(words()).toContain(wordsOf("family.asked.cancelled"));
    expect(words()).not.toContain("Chess club");
  });

  it("was answered meanwhile", async () => {
    answers("DELETE families/requests/a1", MISSING);
    await tab();
    await press(TAKE_BACK);
    await sayYes(wordsOf("family.asked.cancel"));
    expect(words()).toContain(wordsOf("family.requests.ended"));
  });

  it("stays if it failed, and the question says so", async () => {
    answers("DELETE families/requests/a1", [400, {}]);
    await tab();
    await press(TAKE_BACK);
    await sayYes(wordsOf("family.asked.cancel"));
    expect(words()).toContain(wordsOf("family.asked.cancelFailed"));
  });
});

describe("a family that an invite began", () => {
  const AGREES = `${wordsOf("family.proposed.agree")}: Mary Somer`;
  const DECLINE = wordsOf("family.proposed.decline");
  const proposed = (some = {}) => ({
    ...{ id: "p1", name: "Ada and Mary", userId: "u9", firstName: "Mary", lastName: "Somer" },
    ...{ iAgreed: false, ...some },
  });
  beforeEach(() => {
    now.proposed = [proposed()];
  });

  it("needs the box, and sends which text they agreed to", async () => {
    answers("POST families/proposed/p1/agree", () => {
      now.proposed = [proposed({ iAgreed: true })];
      return [200, { state: "waiting" }];
    });
    await tab();
    await press(AGREES);
    expect(words()).toContain(wordsOf("family.agree.missing"));
    expect(sentTo("POST families/proposed/p1/agree")).toEqual([]);
    await press(AGREE);
    await press(AGREES);
    expect(sentTo("POST families/proposed/p1/agree")).toEqual([{ accept: ACCEPT }]);
    expect(words()).toContain(wordsOf("family.proposed.waiting", { name: "Mary" }));
    expect(has(AGREES)).toBe(false);
    await big();
  });

  it.each([
    [[409, { error: "already_open" }], wordsOf("family.proposed.opened", { name: "Mary" })],
    [MISSING, wordsOf("family.proposed.gone")],
    [refusal("text_changed"), wordsOf("phone.agree.changed")],
    [[400, {}], wordsOf("family.proposed.failed")],
  ] as const)("agreeing is answered with %j", async (answer, said) => {
    answers("POST families/proposed/p1/agree", answer as never);
    await tab();
    await press(AGREE);
    await press(AGREES);
    expect(words()).toContain(said);
  });

  it.each([
    [[200, {}], wordsOf("family.proposed.declined")],
    [[409, { error: "already_open" }], wordsOf("family.proposed.openedFirst", { name: "Mary" })],
    [MISSING, wordsOf("family.proposed.gone")],
    [[400, {}], wordsOf("family.proposed.failed")],
  ] as const)("declining asks first, and is answered with %j", async (answer, said) => {
    answers("DELETE families/proposed/p1", answer as never);
    await tab();
    await press(`${DECLINE}: Mary Somer`);
    expect(sentTo("DELETE families/proposed/p1")).toEqual([]);
    await sayYes(DECLINE);
    expect(words()).toContain(said);
  });
});

describe("someone whom an invite connected them with", () => {
  it("can be blocked there, and the page then says so", async () => {
    const mary = { userId: "u9", firstName: "Mary", lastName: "Somer" };
    now.proposed = [{ id: "p1", name: "Ada and Mary", ...mary, iAgreed: false }];
    answers("POST blocks", () => {
      now.proposed = [];
      return [200, {}];
    });
    await tab();
    await press(wordsOf("block.openFor", { name: "Mary Somer" }));
    expect(words()).toContain(wordsOf("block.limit.others"));
    expect(sentTo("POST blocks")).toEqual([]);
    await sayYes(wordsOf("block.yes"));
    expect(sentTo("POST blocks")).toEqual([{ userId: "u9" }]);
    expect(words()).toContain(wordsOf("block.done", { name: "Mary" }));
    expect(back).not.toHaveBeenCalled();
    expect(words()).not.toContain("Mary Somer");
  });
});

describe("a new family", () => {
  const NAME = wordsOf("family.new.name");

  it("is not made without a name or without the box", async () => {
    await open("FamilyNew");
    await press(CREATE);
    expect(words()).toContain(wordsOf("family.new.noName"));
    await type(NAME, "The Lovelaces");
    await press(CREATE);
    expect(words()).toContain(wordsOf("family.agree.missing"));
    expect(sentTo("POST families")).toEqual([]);
  });

  it("gets a link, and its page is next", async () => {
    answers("POST families", [201, { id: "f1" }]);
    await open("FamilyNew");
    expect(words()).toContain(wordsOf("family.new.whoSees"));
    await type(NAME, "  The Lovelaces ");
    await press(AGREE);
    await press(CREATE);
    expect(sentTo("POST families")).toMatchObject([{ name: "The Lovelaces", accept: ACCEPT }]);
    expect(sentTo("POST families/f1/link")).toHaveLength(1);
    expect(went).toEqual([
      ["Places", { screen: "Family" }],
      ["FamilyOne", { id: "f1", isLinked: true, isNew: true }],
    ]);
  });

  it("is the same one if they try again after a lost answer", async () => {
    answers("POST families", "lost");
    await open("FamilyNew");
    await type(NAME, "The Lovelaces");
    await press(AGREE);
    await press(CREATE);
    expect(words()).toContain(wordsOf("family.new.unsure"));
    expect(went).toEqual([]);
    answers("POST families", [200, { id: "f1" }]);
    await press(CREATE);
    const tries = sentTo("POST families");
    expect(tries).toHaveLength(2);
    expect(tries[0]?.draftId).toBeTruthy();
    expect(tries[1]?.draftId).toBe(tries[0]?.draftId);
  });

  it("is another one after the first is over", async () => {
    answers("POST families", refusal("family_ended"));
    await open("FamilyNew");
    await type(NAME, "The Lovelaces");
    await press(AGREE);
    await press(CREATE);
    expect(words()).toContain(wordsOf("family.alreadyEnded"));
    await press(CREATE);
    const [first, second] = sentTo("POST families");
    expect(second?.draftId).not.toBe(first?.draftId);
  });

  it.each([
    [refusal("too_many_families"), wordsOf("family.tooMany")],
    [refusal("text_changed"), wordsOf("phone.agree.changed")],
    [[400, {}], wordsOf("family.new.failed")],
  ] as const)("is refused with %j, and the page keeps the name", async (answer, said) => {
    answers("POST families", answer as never);
    await open("FamilyNew");
    await type(NAME, "The Lovelaces");
    await press(AGREE);
    await press(CREATE);
    expect(words()).toContain(said);
    expect(has(CREATE)).toBe(true);
  });

  it("asks for the box again when the page is opened again", async () => {
    await open("FamilyNew");
    await press(AGREE);
    expect(button(AGREE).props.accessibilityState).toMatchObject({ checked: true });
    await open("FamilyNew");
    expect(button(AGREE).props.accessibilityState).toMatchObject({ checked: false });
    await big();
  });
});

describe("joining a family", () => {
  const preview = (some = {}) => ({
    ...{ name: "The Lovelaces", creatorFirstName: "Byron", members: 3 },
    ...{ someoneYouBlocked: false, wasMember: false, ...some },
  });
  const paste = async (token = TOKEN) => {
    await type(wordsOf("join.paste"), URL_OF(token));
    await press(wordsOf("join.openLink"));
  };
  const opens = async (some = {}) => {
    answers("POST families/preview", [200, preview(some)]);
    await open("FamilyJoin");
    await paste();
  };
  const asks = async () => {
    await press(AGREE);
    await press(ASK);
  };

  it("shows what the link opens, and asks with the box only", async () => {
    answers("POST families/requests", [200, { state: "waiting", requestId: "r9" }]);
    await opens();
    expect(words()).toContain("The Lovelaces");
    expect(words()).toContain(wordsOf("join.people", { members: 3 }));
    expect(words()).toContain(wordsOf("join.whoSees", { name: "Byron" }));
    await press(ASK);
    expect(words()).toContain(wordsOf("family.agree.missing"));
    expect(sentTo("POST families/requests")).toEqual([]);
    await big();
    await asks();
    expect(sentTo("POST families/requests")).toEqual([{ token: TOKEN, accept: ACCEPT }]);
    expect(words()).toContain(wordsOf("join.waiting", { name: "Byron" }));
  });

  it("keeps the secret of the link out of every address, param and word", async () => {
    const log = vi.spyOn(console, "log");
    const error = vi.spyOn(console, "error");
    answers("POST families/requests", [400, {}]);
    await opens();
    await asks();
    expect(words()).toContain(wordsOf("join.failed"));
    expect(words()).not.toContain(TOKEN);
    expect(JSON.stringify([went, opened, log.mock.calls, error.mock.calls])).not.toContain(TOKEN);
    expect(sent.map(({ what }) => what).join()).not.toContain(TOKEN);
    // Leaving forgets it.
    await open("FamilyJoin");
    expect(words()).toContain(wordsOf("join.how"));
  });

  it.each([
    ["link_not_working", 404, "join.notWorking"],
    ["request_declined", 409, "join.declined"],
  ] as const)("starts over after %s", async (error, status, said) => {
    answers("POST families/requests", refusal(error, status));
    await opens();
    await asks();
    expect(words()).toContain(wordsOf(said));
    expect(words()).toContain(wordsOf("join.how"));
    expect(words()).not.toContain("The Lovelaces");
  });

  it("starts over if the link opens nothing", async () => {
    answers("POST families/preview", refusal("link_not_working", 404));
    await open("FamilyJoin");
    await paste();
    expect(words()).toContain(wordsOf("join.notWorking"));
    expect(words()).toContain(wordsOf("join.how"));
  });

  it("can open the same link again after it couldn't be loaded", async () => {
    answers("POST families/preview", [400, {}]);
    await open("FamilyJoin");
    await paste();
    expect(words()).toContain(wordsOf("join.loadFailed"));
    answers("POST families/preview", [200, preview()]);
    await press(AGAIN);
    expect(words()).toContain("The Lovelaces");
  });

  it.each([
    [refusal("family_full"), "family.full"],
    [refusal("too_many_families"), "family.tooMany"],
    [refusal("text_changed"), "phone.agree.changed"],
    ["lost", "join.unsure"],
  ] as const)("stays on the page after %j", async (answer, said) => {
    answers("POST families/requests", answer as never);
    await opens();
    await asks();
    expect(words()).toContain(wordsOf(said));
    expect(has(ASK)).toBe(true);
  });

  it("says that they are in it already", async () => {
    answers("POST families/requests", [200, { state: "member", familyId: "f1" }]);
    await opens();
    await asks();
    expect(words()).toContain(wordsOf("join.member"));
    await press(wordsOf("join.openFamily"));
    expect(went.at(-1)).toEqual(["FamilyOne", { id: "f1" }]);
  });

  it("knows the link of a family that they manage", async () => {
    now.families = [family({ isCreator: true })];
    now.link = TOKEN;
    await opens();
    expect(words()).toContain(wordsOf("join.member"));
    expect(has(ASK)).toBe(false);
  });

  it("asks whether it is the one of the same name", async () => {
    now.families = [family()];
    await opens();
    expect(words()).toContain(
      wordsOf("join.sameName", { name: "The Lovelaces", creator: "Byron" }),
    );
    expect(has(ASK)).toBe(true);
    await press(wordsOf("join.openFamily"));
    expect(went.at(-1)).toEqual(["FamilyOne", { id: "f1" }]);
  });

  it("warns of someone they blocked, and says what it can't tell to who was in it", async () => {
    await opens({ someoneYouBlocked: true, wasMember: true });
    expect(words()).toContain(wordsOf("join.someoneYouBlocked"));
    expect(words()).not.toContain(WAS_MEMBER_NOTE);
    await opens({ wasMember: true });
    expect(words()).toContain(WAS_MEMBER_NOTE);
    await opens();
    expect(words()).not.toMatch(/block/i);
  });
});

describe("one family, for someone in it", () => {
  const see = () => open("FamilyOne", { id: "f1" });
  beforeEach(() => {
    now.families = [family()];
    now.people = [person(), person({ userId: "u2", firstName: "Mary", lastName: null, age: 1 })];
  });

  it("has names and ages, and nothing that only the manager can do", async () => {
    await see();
    expect(words()).toContain("Byron King\n61 years old");
    expect(words()).toContain("Mary\n1 year old");
    for (const key of ["family.link.title", "family.requests.title", "family.manage"] as const) {
      expect(words()).not.toContain(wordsOf(key));
    }
    expect(words()).not.toContain(wordsOf("family.remove"));
    // Nor does it ask for that.
    const asked = sent.map(({ what }) => what);
    expect(asked).not.toContain("GET families/f1/link");
    expect(asked).not.toContain("GET families/f1/requests");
    await press("Byron King, 61 years old");
    expect(went).toEqual([["FamilyPerson", { familyId: "f1", userId: "u1" }]]);
    await big();
  });

  it("has only the name of someone without an age, and not a word about it", async () => {
    now.people = [person({ age: null })];
    await see();
    expect(button("Byron King")).toBeTruthy();
    const around = `${words()}${root()
      .findAll((node) => typeof node.type === "string")
      .map(({ props }) => `${props.accessibilityLabel} ${props.accessibilityHint}`)
      .join()}`;
    expect(around).not.toMatch(/block|years old|hidden|unknown|can't see/i);
  });

  it("says who has left, without a way to them", async () => {
    now.people = [person({ state: "ended", age: null })];
    await see();
    expect(words()).toContain(wordsOf("family.person.left", { name: "Byron King" }));
    expect(has("Byron King")).toBe(false);
  });

  it("leaves only after a question, and says so on the next page", async () => {
    answers("DELETE families/f1/me", [200, {}]);
    await see();
    await press(wordsOf("family.leave"));
    expect(words()).toContain(wordsOf("family.leave.does", { days: 30 }));
    expect(sentTo("DELETE families/f1/me")).toEqual([]);
    await sayYes(wordsOf("family.leave.yes"));
    expect(went).toEqual([["Places", { screen: "Family" }]]);
    expect(takeNext()).toBe(wordsOf("family.leave.done"));
  });

  it.each([
    [refusal("creator_must_hand_over"), "family.leave.handOverFirst"],
    [[400, {}], "family.leave.failed"],
  ] as const)("stays in it after %j", async (answer, said) => {
    answers("DELETE families/f1/me", answer as never);
    await see();
    await press(wordsOf("family.leave"));
    await sayYes(wordsOf("family.leave.yes"));
    expect(words()).toContain(wordsOf(said));
    expect(went).toEqual([]);
  });

  it("has left after all, if only the answer was lost", async () => {
    answers("DELETE families/f1/me", "lost");
    await see();
    await press(wordsOf("family.leave"));
    await sayYes(wordsOf("family.leave.yes"));
    expect(words()).toContain(wordsOf("privacy.withdraw.unsure"));
    answers("DELETE families/f1/me", MISSING);
    now.families = [];
    await sayYes(wordsOf("family.leave.yes"));
    expect(words()).toContain(wordsOf("family.one.notAnyMore"));
    expect(words()).not.toMatch(/Lovelaces|Byron/);
  });

  it("takes over, or doesn't", async () => {
    now.families = [family({ offerId: "o1" })];
    answers("POST families/handovers/o1", ({ accept }) => {
      now.families = [family({ isCreator: accept === true })];
      return [200, {}];
    });
    await see();
    expect(words()).toContain(wordsOf("family.offer.title", { name: "Byron" }));
    await press(wordsOf("family.offer.accept"));
    expect(sentTo("POST families/handovers/o1")).toEqual([{ accept: true }]);
    expect(words()).toContain(wordsOf("family.offer.accepted"));
    expect(words()).toContain(wordsOf("family.link.title"));
  });

  it("says that an offer is over", async () => {
    now.families = [family({ offerId: "o1" })];
    answers("POST families/handovers/o1", MISSING);
    await see();
    await press(wordsOf("family.offer.decline"));
    expect(words()).toContain(wordsOf("family.offer.ended"));
  });

  it("marks what was new about it as read once it is shown", async () => {
    now.notices = [
      notice({ id: "n1", kind: "joined" }),
      notice({ id: "n2", kind: "joined", familyId: "other" }),
      notice({ id: "n3", kind: "handover_declined" }),
    ];
    await see();
    expect(sent.filter(({ what }) => /seen/.test(what)).map(({ what }) => what)).toEqual([
      "POST notices/n1/seen",
    ]);
  });
});

describe("a family that they are not in", () => {
  it("has nothing of it in sight", async () => {
    for (const route of ["FamilyOne", "FamilyHandOver"]) {
      await open(route, { id: "f1" });
      expect(words()).toContain(wordsOf("family.one.gone"));
    }
    await open("FamilyPerson", { familyId: "f1", userId: "u1" });
    expect(words()).toContain(wordsOf("family.one.gone"));
    await press(wordsOf("family.one.back"));
    expect(went).toEqual([["Places", { screen: "Family" }]]);
  });

  it("goes away while they look at it", async () => {
    now.families = [family()];
    now.people = [person()];
    await open("FamilyOne", { id: "f1" });
    now.families = [];
    await comeBack();
    expect(words()).toContain(wordsOf("family.one.notAnyMore"));
    expect(words()).not.toMatch(/Lovelaces|Byron/);
  });
});

describe("one family, for whoever manages it", () => {
  const see = () => open("FamilyOne", { id: "f1" });
  const MANAGE = wordsOf("family.manage");
  beforeEach(() => {
    now.families = [family({ isCreator: true, creatorFirstName: "Ada" })];
    now.people = [person()];
  });

  it("lets in or declines who asked, and warns of someone they blocked", async () => {
    now.requests = [
      request(),
      request({ id: "r2", firstName: "Joan", age: null, iBlockedThem: true }),
    ];
    for (const id of ["r1", "r2"]) {
      answers(`POST families/f1/requests/${id}`, () => {
        now.requests = now.requests.filter((one) => one.id !== id);
        return [200, {}];
      });
    }
    await see();
    expect(words()).toContain("Mary Somer\n34 years old");
    expect(words()).toContain(`Joan Somer\n${wordsOf("family.requests.youBlocked")}`);
    await press(`${wordsOf("family.requests.approve")}: Mary Somer`);
    expect(sentTo("POST families/f1/requests/r1")).toEqual([{ approve: true }]);
    expect(words()).toContain(wordsOf("family.requests.approved", { name: "Mary" }));
    await press(`${wordsOf("family.requests.decline")}: Joan Somer`);
    // One press beside Approve is soon made by accident.
    expect(words()).toContain(wordsOf("family.requests.decline.title", { name: "Joan" }));
    expect(sentTo("POST families/f1/requests/r2")).toEqual([]);
    await press(wordsOf("family.requests.decline"));
    expect(sentTo("POST families/f1/requests/r2")).toEqual([{ approve: false }]);
    expect(words()).toContain(wordsOf("family.requests.declined", { name: "Joan" }));
  });

  it.each([
    [MISSING, "family.requests.ended"],
    [refusal("family_full"), "family.full"],
    [[400, {}], "family.requests.failed"],
  ] as const)("says why an answer didn't work: %j", async (answer, said) => {
    now.requests = [request()];
    answers("POST families/f1/requests/r1", answer as never);
    await see();
    await press(`${wordsOf("family.requests.approve")}: Mary Somer`);
    expect(words()).toContain(wordsOf(said));
  });

  it("makes a link, shares it, shows it large, replaces it and switches it off", async () => {
    const share = vi.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" });
    await see();
    await press(wordsOf("family.link.make"));
    expect(words()).toContain(wordsOf("family.link.made"));
    const first = now.link ?? "";
    expect(words()).toContain(URL_OF(first));
    await press(`${wordsOf("action.share")}: ${wordsOf("family.link.label")}`);
    expect(share).toHaveBeenCalledExactlyOnceWith({
      message: wordsOf("family.link.message", { url: URL_OF(first) }),
    });
    await press(wordsOf("family.link.big"));
    // By the family, and never with the link.
    expect(went).toEqual([["FamilyCode", { id: "f1" }]]);

    await press(wordsOf("family.link.replace"));
    expect(sentTo("POST families/f1/link")).toHaveLength(1);
    await sayYes(wordsOf("family.link.replace"));
    expect(sentTo("POST families/f1/link")).toHaveLength(2);
    expect(words()).toContain(wordsOf("family.link.replaced"));

    await press(wordsOf("family.link.end"));
    await sayYes(wordsOf("family.link.end"));
    expect(words()).toContain(wordsOf("family.link.ended"));
    expect(words()).not.toContain("/join#");
    expect(has(wordsOf("family.link.make"))).toBe(true);
  });

  it("says that the link could not be shared, made, or switched off", async () => {
    vi.spyOn(Share, "share").mockRejectedValue(new Error("no"));
    now.link = TOKEN;
    await see();
    await press(`${wordsOf("action.share")}: ${wordsOf("family.link.label")}`);
    expect(words()).toContain(wordsOf("family.link.shareFailed"));
    answers("DELETE families/f1/link", [400, {}]);
    await press(wordsOf("family.link.end"));
    await sayYes(wordsOf("family.link.end"));
    expect(words()).toContain(wordsOf("family.link.endFailed"));
    now.link = null;
    answers("POST families/f1/link", [400, {}]);
    await see();
    await press(wordsOf("family.link.make"));
    expect(words()).toContain(wordsOf("family.link.makeFailed"));
  });

  it("says after creating it that there is no link, if that failed", async () => {
    await open("FamilyOne", { id: "f1", isNew: true, isLinked: false });
    expect(words()).toContain(wordsOf("family.link.makeFailed"));
    now.link = TOKEN;
    await open("FamilyOne", { id: "f1", isNew: true, isLinked: true });
    expect(words()).not.toContain(wordsOf("family.link.makeFailed"));
    await big();
  });

  it("closes it only after a question", async () => {
    answers("DELETE families/f1", [200, {}]);
    await see();
    await press(MANAGE);
    await press(wordsOf("family.close"));
    expect(words()).toContain(wordsOf("family.close.does"));
    expect(sentTo("DELETE families/f1")).toEqual([]);
    await sayYes(wordsOf("family.close.yes"));
    expect(went).toEqual([["Places", { screen: "Family" }]]);
    expect(takeNext()).toBe(wordsOf("family.close.done"));
  });

  it("keeps it if closing failed, and says if someone else manages it by now", async () => {
    answers("DELETE families/f1", [400, {}]);
    await see();
    await press(MANAGE);
    await press(wordsOf("family.close"));
    await sayYes(wordsOf("family.close.yes"));
    expect(words()).toContain(wordsOf("family.close.failed"));
    answers("DELETE families/f1", () => {
      now.families = [family()];
      return MISSING;
    });
    await sayYes(wordsOf("family.close.yes"));
    expect(words()).toContain(wordsOf("family.one.notManager"));
    expect(words()).not.toContain(MANAGE);
  });

  it("leads to handing over only if someone is there", async () => {
    await see();
    await press(MANAGE);
    await press(wordsOf("family.handOver"));
    expect(went).toEqual([["FamilyHandOver", { id: "f1" }]]);
    now.people = [];
    await see();
    expect(words()).toContain(wordsOf("family.people.none"));
    if (!has(wordsOf("family.close"))) await press(MANAGE);
    expect(has(wordsOf("family.handOver"))).toBe(false);
  });

  it("says that it couldn't be loaded, and tries again", async () => {
    answers("GET families/f1/people", [400, {}]);
    await see();
    expect(words()).toContain(wordsOf("family.loadFailed"));
    answers("GET families/f1/people", [200, [person()]]);
    await press(AGAIN);
    expect(words()).toContain("Byron King");
  });
});

describe("the large code", () => {
  it("has the code, and says so once the link is off", async () => {
    now.families = [family({ isCreator: true })];
    now.link = TOKEN;
    await open("FamilyCode", { id: "f1" });
    expect(words()).toContain("The Lovelaces");
    const code = () =>
      root().findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === wordsOf("family.link.code"),
      ).length;
    expect(code()).toBe(1);
    await press(wordsOf("family.link.close"));
    expect(back).toHaveBeenCalledOnce();
    now.link = null;
    await comeBack();
    expect(code()).toBe(0);
    expect(words()).toContain(wordsOf("family.link.ended"));
  });

  it("is not for anyone else", async () => {
    now.families = [family()];
    now.link = TOKEN;
    await open("FamilyCode", { id: "f1" });
    expect(sent.map(({ what }) => what)).not.toContain("GET families/f1/link");
  });
});

describe("one person", () => {
  const see = () => open("FamilyPerson", { familyId: "f1", userId: "u1" });
  const REMOVE = wordsOf("family.removeFrom", { name: "Byron" });
  beforeEach(() => {
    now.families = [family({ isCreator: true })];
    now.people = [person()];
  });

  it("has a name and an age, and for a member no way to remove them", async () => {
    now.families = [family()];
    await see();
    expect(words()).toContain("Byron King\n61 years old");
    expect(has(REMOVE)).toBe(false);
    now.people = [person({ age: null })];
    await see();
    expect(words().trim()).toBe(`Byron King\n${wordsOf("block.openFor", { name: "Byron" })}`);
  });

  it.each([
    [null, "family.remove.done"],
    [TOKEN, "family.remove.doneNewLink"],
  ] as const)("is removed after a question, with the link %s", async (link, said) => {
    now.link = link;
    answers("DELETE families/f1/people/u1", [200, {}]);
    await see();
    await press(REMOVE);
    expect(sentTo("DELETE families/f1/people/u1")).toEqual([]);
    await sayYes(wordsOf("family.remove"));
    expect(back).toHaveBeenCalledOnce();
    expect(takeNext()).toBe(wordsOf(said, { name: "Byron" }));
  });

  it("had left already, or couldn't be removed", async () => {
    answers("DELETE families/f1/people/u1", [400, {}]);
    await see();
    await press(REMOVE);
    await sayYes(wordsOf("family.remove"));
    expect(words()).toContain(wordsOf("family.remove.failed"));
    answers("DELETE families/f1/people/u1", () => {
      now.people = [person({ state: "ended", age: null })];
      return MISSING;
    });
    await sayYes(wordsOf("family.remove"));
    expect(words()).toContain(wordsOf("family.remove.hasLeft", { name: "Byron" }));
    expect(has(REMOVE)).toBe(false);
  });

  it("has gone after all, if only the answer was lost", async () => {
    answers("DELETE families/f1/people/u1", "lost");
    await see();
    await press(REMOVE);
    await sayYes(wordsOf("family.remove"));
    expect(words()).toContain(wordsOf("privacy.withdraw.unsure"));
    answers("DELETE families/f1/people/u1", MISSING);
    now.people = [];
    await sayYes(wordsOf("family.remove"));
    expect(words()).toContain(wordsOf("family.remove.hasLeft", { name: "Byron" }));
  });

  it("is not there any more", async () => {
    now.people = [];
    await see();
    expect(words()).toContain(wordsOf("phone.family.person.gone"));
    answers("GET families", [400, {}]);
    await see();
    expect(words()).toContain(wordsOf("family.loadFailed"));
  });
});

describe("handing over", () => {
  const see = () => open("FamilyHandOver", { id: "f1" });
  const YES = wordsOf("phone.family.handOver.yes");
  beforeEach(() => {
    now.families = [family({ isCreator: true })];
    now.people = [person(), person({ userId: "u2", firstName: "Mary", age: null })];
  });

  it("asks one person, and not one without an age, without a word about them", async () => {
    answers("POST families/f1/handover", [200, { id: "o1" }]);
    await see();
    expect(words()).not.toContain("Mary");
    await press(YES);
    expect(words()).toContain(wordsOf("phone.family.handOver.choose"));
    await press("Byron King, 61 years old");
    await press(YES);
    expect(words()).toContain(wordsOf("family.handOver.does", { name: "Byron" }));
    expect(sentTo("POST families/f1/handover")).toEqual([]);
    await sayYes(YES);
    expect(sentTo("POST families/f1/handover")).toEqual([{ userId: "u1" }]);
    expect(back).toHaveBeenCalledOnce();
    expect(takeNext()).toBe(wordsOf("family.handOver.done", { name: "Byron" }));
  });

  it("says why it didn't work", async () => {
    answers("POST families/f1/handover", [400, {}]);
    await see();
    await press("Byron King, 61 years old");
    await press(YES);
    await sayYes(YES);
    expect(words()).toContain(wordsOf("family.handOver.failed"));
    answers("POST families/f1/handover", () => {
      now.people = [person({ state: "ended", age: null })];
      return MISSING;
    });
    await sayYes(YES);
    expect(words()).toContain(wordsOf("family.remove.hasLeft", { name: "Byron" }));
    expect(words()).toContain(wordsOf("phone.family.handOver.nobody"));
  });

  it("can be taken back while nobody has answered", async () => {
    now.families = [family({ isCreator: true, offeredToUserId: "u1" })];
    answers("DELETE families/f1/handover", () => {
      now.families = [family({ isCreator: true })];
      return [200, {}];
    });
    await see();
    expect(words()).toContain(wordsOf("family.handOver.waiting", { name: "Byron" }));
    await press(wordsOf("family.takeBack"));
    await sayYes(wordsOf("family.takeBack"));
    expect(words()).toContain(wordsOf("family.takeBack.done", { name: "Byron" }));
    await big();
  });

  it("is only for whoever manages it", async () => {
    now.families = [family()];
    await see();
    expect(words()).toContain(wordsOf("family.one.notManager"));
  });
});

describe("the news on Home", () => {
  const home = (familyEnabled = true) => show(<HomeScreen />, { familyEnabled });
  const GO = wordsOf("family.one.back");

  it("has two lines at most, and the way to the tab", async () => {
    now.families = [family({ isCreator: true, openRequests: 1, offerId: null })];
    now.alerts = { unread: 2, urgent: false };
    await home();
    const asked = wordsOf("family.news.request", { name: "The Lovelaces" });
    expect(words()).toContain(asked);
    expect(words()).toContain(wordsOf("family.news.alerts", { count: 2 }));
    now.notices = [notice({ kind: "now_creator" })];
    await home();
    expect(words()).toContain(asked);
    expect(words()).toContain(wordsOf("phone.family.news.more", { count: 2 }));
    expect(words()).not.toContain(wordsOf("family.news.alerts", { count: 2 }));
    await press(GO);
    expect(went).toEqual([["Places", { screen: "Family" }]]);
  });

  it("says nothing without news or without an answer", async () => {
    await home();
    expect(has(GO)).toBe(false);
    answers("GET families", [400, {}]);
    await home();
    expect(has(GO)).toBe(false);
    expect(words()).not.toContain(wordsOf("family.loadFailed"));
  });

  it("isn't asked for where there are no families", async () => {
    await home(false);
    expect(sent.map(({ what }) => what).join()).not.toMatch(/famil|notices/);
  });
});

it("without families on the server, every page says only that", async () => {
  for (const route of screens.keys()) {
    await open(route, { id: "f1", familyId: "f1", userId: "u1" }, { familyEnabled: false });
    expect(words().trim()).toBe(wordsOf("join.notAvailable"));
  }
  expect(sent).toEqual([]);
  await act(async () => {});
});
