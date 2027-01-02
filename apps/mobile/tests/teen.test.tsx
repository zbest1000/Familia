// Teen accounts: the page for both sides, confirming a teen, the card of a teen, and the page of someone
// who waits for a guardian.

import { t } from "@familia/copy";
import { GUARDIAN_STATEMENT } from "@familia/domain";
import { Linking, Share } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { entryAt } from "../src/features";
import { takeNext } from "../src/lib/say-next";
import { HomeScreen } from "../src/screens/HomeScreen";
import { EmergencyScreen } from "../src/screens/me/EmergencyScreen";
import { KeptCardOver } from "../src/screens/me/KeptCard";
import { GuardianCodeScreen } from "../src/screens/teen/GuardianCodeScreen";
import { GuardianConfirmScreen } from "../src/screens/teen/GuardianConfirmScreen";
import { GuardianScreen } from "../src/screens/teen/GuardianScreen";
import { GuardianWaitScreen } from "../src/screens/teen/GuardianWaitScreen";

import {
  button,
  close,
  comeBack,
  goTo,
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
import {
  ADULT,
  guardian,
  has,
  startTeens,
  TEEN,
  teen,
  teenNotice,
  TEEN_TOKEN,
  TEEN_URL,
} from "./teen-api";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => ({
  api: (await import("./server")).api,
  signOut: vi.fn(),
  onAuthChange: vi.fn(),
  getUserId: () => "ada",
}));
const account = vi.hoisted(() => ({ askAgain: vi.fn(async (): Promise<string | null> => null) }));
vi.mock("../src/lib/account", () => ({ askAgain: account.askAgain, askAnew: vi.fn() }));

const say = (key: Parameters<typeof t>[1], vars = {}) => t("en", key, vars);
const OPEN_CARD = say("teen.mine.card.of", { name: "Annie King" });
const CLOSE_CARD = say("teen.mine.card.close");
const END = say("teen.mine.end.of", { name: "Annie King" });
const CARD = "GET guardians/t1/emergency-card";
const AGAIN = say("page.tryAgain");
const went: [string, unknown][] = [];
const back = vi.fn();
const spies: { mockRestore: () => void }[] = [];

beforeEach(() => {
  forgetAll();
  startTeens();
  went.length = 0;
  back.mockClear();
  account.askAgain.mockReset().mockResolvedValue(null);
  takeNext();
  alone.navigate = (name, params) => void went.push([name, params]);
  alone.goBack = back;
  alone.addListener = () => () => {};
});
afterEach(async () => {
  await close();
  for (const spy of spies.splice(0)) spy.mockRestore();
});

const isThere = (label: string) => {
  try {
    return Boolean(button(label));
  } catch {
    return false;
  }
};
const everything = () =>
  root()
    .findAll((node) => typeof node.type === "string")
    .map(({ props }) => `${props.accessibilityLabel} ${props.children} ${props.value}`)
    .join("\n");
/** With large text on a small phone: all can be pressed, and nothing is cut off. */
const big = async () => {
  await setPhone({ width: 360, height: 640, fontScale: 2 });
  expect(pressablesWithoutNameOrRoom()).toEqual([]);
  const cut = root()
    .findAll((node) => String(node.type) === "Text" && node.props.numberOfLines)
    .filter(({ props }) => !props.adjustsFontSizeToFit);
  expect(cut).toHaveLength(0);
};

describe("Teen accounts in Me", () => {
  const mine = (me: object = ADULT) => show(<GuardianScreen />, me);

  it("is a page of the app, and no row to the website", () => {
    expect(entryAt("me", "guardian").opens).toMatchObject({ route: "Guardian" });
  });

  it("says that it failed, never that there is nothing, and tries again", async () => {
    answers("GET guardians", [400, {}]);
    await mine();
    expect(words()).toContain(say("teen.mine.loadFailed"));
    expect(words()).not.toContain(say("teen.mine.none"));
    startTeens();
    await press(AGAIN);
    expect(words()).toContain(say("teen.mine.none"));
  });

  it("shows an adult without a teen how it goes, and the way to confirm one", async () => {
    await mine();
    expect(words()).toContain(say("teen.mine.none.how"));
    expect(words()).toContain(say("teen.notReviewed"));
    await press(say("phone.teen.open"));
    expect(went).toEqual([["GuardianConfirm", undefined]]);
  });

  it.each([
    ["a teen", TEEN],
    ["someone whose age isn't known", { dateOfBirth: null }],
  ])("offers %s no way to confirm anyone", async (_, me) => {
    await mine(me);
    expect(words()).toContain(say("teen.mine.none"));
    expect(isThere(say("phone.teen.open"))).toBe(false);
  });

  it("tells a teen who their guardian is and what they see, and has no button to end it", async () => {
    has.guardian = guardian();
    await mine(TEEN);
    for (const text of [
      say("teen.mine.guardian"),
      "Byron King",
      "Step-parent. They confirmed your account on",
      say("teen.mine.guardian.sees"),
      say("teen.mine.guardian.cardNever"),
      say("teen.mine.guardian.ends"),
      say("teen.mine.guardian.until"),
    ]) {
      expect(words()).toContain(text);
    }
    const buttons = root()
      .findAll((node) => String(node.type) === "Pressable")
      .map(({ props }) => String(props.accessibilityLabel));
    // Only where they find help.
    expect(buttons).toEqual([expect.stringMatching(/^Write to /)]);
    await big();
  });

  it("tells a teen when their card was last opened", async () => {
    has.guardian = guardian({ cardOpenedAt: "2026-12-31T10:00:00Z" });
    await mine(TEEN);
    expect(words()).toContain("They last opened your emergency card on December 31, 2026.");
    expect(words()).not.toContain(say("teen.mine.guardian.cardNever"));
  });

  it("has the notices first, in words of their own for someone without a name, and closes them", async () => {
    has.teens = [teen()];
    has.notices = [
      teenNotice({ id: "g1", kind: "teen_grown_up", name: null }),
      teenNotice({ id: "g2", kind: "teen_grown_up", name: "Ben", familyProposed: true }),
    ];
    await mine({ ...ADULT, familyEnabled: true });
    expect(words()).toContain(say("teen.notice.teen_grown_up.noName"));
    expect(words()).toContain(say("teen.notice.teen_grown_up", { name: "Ben" }));
    expect(words()).toContain(say("teen.notice.familyProposed"));
    expect(words().indexOf("Ben is 18")).toBeLessThan(words().indexOf("Annie King"));
    await press(say("teen.notice.seen"));
    expect(sentTo("DELETE guardians/notices")).toHaveLength(1);
    expect(words()).not.toContain("Ben is 18");
    expect(words()).toContain("Annie King");
  });

  it("says nothing about a family where there are none, and keeps notices that it couldn't close", async () => {
    has.notices = [teenNotice({ kind: "grown_up", familyProposed: true })];
    answers("DELETE guardians/notices", [400, {}]);
    await mine();
    expect(words()).not.toContain(say("teen.notice.familyProposed"));
    await press(say("teen.notice.seen"));
    expect(words()).toContain(say("teen.notice.seenFailed"));
    expect(words()).toContain("You're 18 now");
  });

  it("has a card for each teen: who, since when, and what is seen", async () => {
    has.teens = [teen(), teen({ id: "t2", firstName: "Ben", age: 13, relationship: "guardian" })];
    await mine();
    expect(words()).toContain("Annie King\n15 years old");
    expect(words()).toContain("Ben King\n13 years old");
    expect(words()).toContain("You confirmed the account on December 28, 2026, as: Parent.");
    expect(words()).toContain("as: Legal guardian.");
    expect(words()).toContain(say("teen.mine.teen.sees"));
    // Another one can ask them too.
    expect(isThere(say("phone.teen.open"))).toBe(true);
    await big();
  });

  it("leads to what a teen shares, and says nothing of sharing where there are no families", async () => {
    has.teens = [teen({ shares: ["visits", "allergies"] })];
    await mine({ ...ADULT, familyEnabled: true });
    expect(words()).toMatch(/They chose to share with you: .*(isits).*(llergies)/);
    await press(say("shared.from", { name: "Annie" }));
    expect(went).toEqual([["SharedFrom", { userId: "t1" }]]);
    has.teens = [teen()];
    await mine({ ...ADULT, familyEnabled: true });
    expect(words()).toContain(say("shared.from.nothing", { name: "Annie" }));
    await mine();
    expect(words()).not.toContain(say("shared.from.nothing", { name: "Annie" }));
  });
});

describe("the emergency card of a teen", () => {
  const open = async () => {
    has.teens = [teen()];
    await show(<GuardianScreen />, ADULT);
  };

  it("is asked for only on the press, and above the button it says that they can see it", async () => {
    await open();
    await comeBack();
    expect(sentTo(CARD)).toHaveLength(0);
    const all = words();
    expect(all).toContain(
      `${say("teen.mine.card.logged")}\n${say("teen.mine.card")}\n${say("teen.mine.end")}`,
    );
    await press(OPEN_CARD);
    expect(sentTo(CARD)).toHaveLength(1);
    expect(words()).toContain("Penicillin");
    expect(words()).toContain(say("phone.teen.card.closes"));
    await big();
  });

  it("is gone once they close it, and is asked for again then", async () => {
    await open();
    await press(OPEN_CARD);
    await press(CLOSE_CARD);
    expect(words()).not.toContain("Penicillin");
    await press(OPEN_CARD);
    expect(sentTo(CARD)).toHaveLength(2);
  });

  it("is gone when the app goes to the back, and doesn't come back by itself", async () => {
    await open();
    await press(OPEN_CARD);
    await goTo("background");
    expect(everything()).not.toContain("Penicillin");
    await goTo("active");
    expect(everything()).not.toContain("Penicillin");
    expect(sentTo(CARD)).toHaveLength(1);
  });

  it("is gone when they open another page", async () => {
    const left = new Set<() => void>();
    alone.addListener = (event, fn) => {
      if (event === "blur") left.add(fn);
      return () => void left.delete(fn);
    };
    await open();
    await press(OPEN_CARD);
    expect(words()).toContain("Penicillin");
    await act(async () => left.forEach((leave) => leave()));
    expect(everything()).not.toContain("Penicillin");
  });

  it("doesn't open any more if its answer comes after they left", async () => {
    await open();
    await act(async () => {
      button(OPEN_CARD).props.onPress();
      await Promise.resolve();
    });
    await goTo("background");
    await goTo("active");
    expect(everything()).not.toContain("Penicillin");
    expect(isThere(OPEN_CARD)).toBe(true);
  });

  it("says that there is none, or that it couldn't be opened", async () => {
    has.card = null;
    await open();
    await press(OPEN_CARD);
    expect(words()).toContain(say("teen.mine.card.none"));
    answers(CARD, [400, {}]);
    await press(OPEN_CARD);
    expect(words()).toContain(say("teen.mine.card.failed"));
    expect(words()).not.toContain(say("teen.mine.card.none"));
  });

  it("says so if they aren't the guardian any more, and takes the teen away", async () => {
    await open();
    has.teens = [];
    answers(CARD, [404, { error: "not_found" }]);
    await press(OPEN_CARD);
    expect(words()).toContain(say("teen.mine.end.done", { name: "Annie King" }));
    expect(words()).not.toContain("15 years old");
  });
});

describe("ending guardianship", () => {
  const yes = say("teen.mine.end");
  const open = async () => {
    has.teens = [teen()];
    await show(<GuardianScreen />, ADULT);
    await press(END);
  };

  it("asks with all that it does, and does nothing if they keep it", async () => {
    await open();
    for (const key of ["teen.mine.end.does", "teen.mine.end.again"] as const) {
      expect(words()).toContain(say(key));
    }
    await press(say("teen.mine.end.keep"));
    expect(sentTo("DELETE guardians/t1")).toHaveLength(0);
    expect(words()).toContain("15 years old");
  });

  it("ends it and says so", async () => {
    await open();
    await press(yes);
    expect(sentTo("DELETE guardians/t1")).toHaveLength(1);
    expect(words()).toContain(say("teen.mine.end.done", { name: "Annie King" }));
    expect(words()).not.toContain("15 years old");
  });

  it("is done too if it had ended already", async () => {
    await open();
    answers("DELETE guardians/t1", [404, { error: "not_found" }]);
    has.teens = [];
    await press(yes);
    expect(words()).toContain(say("teen.mine.end.done", { name: "Annie King" }));
  });

  it("says that nothing changed after a no, and that nobody knows after a lost answer", async () => {
    await open();
    answers("DELETE guardians/t1", [400, {}]);
    await press(yes);
    expect(words()).toContain(say("teen.mine.end.failed"));
    answers("DELETE guardians/t1", "lost");
    await press(yes);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 1500)));
    expect(words()).toContain(say("privacy.withdraw.unsure"));
    expect(words()).not.toContain(say("teen.mine.end.failed"));
  });
});

describe("confirming a teen", () => {
  const LINK = say("phone.teen.paste");
  const YES = say("teen.confirm.yes");
  const PARENT = `${say("teen.confirm.relationship")}: Parent`;
  const STATEMENT = say("teen.confirm.statement", { name: "Annie King" });
  const page = (me: object = ADULT) => show(<GuardianConfirmScreen />, me);
  const paste = async (text = TEEN_URL(TEEN_TOKEN)) => {
    await type(LINK, text);
    await press(say("join.openLink"));
  };
  const fill = async () => {
    await page();
    await paste();
    await press(PARENT);
    await press(STATEMENT);
  };

  it("asks for the link in words about a teen, and never about a family", async () => {
    await page();
    expect(words()).toContain(say("phone.teen.how"));
    expect(isThere(say("join.scan"))).toBe(true);
    for (const wrong of ["Annie", `http://localhost:3001/join#${TEEN_TOKEN}`, "https://x.test/"]) {
      await paste(wrong);
      expect(words()).toMatch(/teen/);
    }
    expect(words()).not.toMatch(/famil/i);
    expect(sent).toHaveLength(0);
    await big();
  });

  it.each([
    ["a teen", TEEN],
    ["someone whose age isn't known", { dateOfBirth: null }],
  ])("has nothing for %s", async (_, me) => {
    await page(me);
    expect(words()).toContain(say("phone.teen.adultsOnly"));
    expect(isThere(say("join.scan"))).toBe(false);
  });

  it("says who asks and what both will see, with nothing chosen and the secret nowhere", async () => {
    await page();
    await paste();
    expect(sentTo("POST guardians/preview")).toEqual([{ token: TEEN_TOKEN }]);
    for (const key of [
      ...(["asks", "youSee.list", "youSee.not", "theySee.list", "until"] as const),
    ]) {
      expect(words()).toContain(say(`teen.confirm.${key}`));
    }
    expect(words()).toContain("Annie King, 15 years old");
    expect(words()).toContain(say("teen.notReviewed"));
    const chosen = root().findAll(
      (node) => String(node.type) === "Pressable" && node.props.accessibilityState?.checked,
    );
    expect(chosen).toHaveLength(0);
    expect(everything()).not.toContain(TEEN_TOKEN.slice(0, 20));
    expect(went).toEqual([]);
    await big();
  });

  it("sends nothing without what they are to them, and nothing without the box", async () => {
    await page();
    await paste();
    await press(YES);
    expect(words()).toContain(say("teen.confirm.relationship.missing"));
    await press(PARENT);
    await press(YES);
    expect(words()).toContain(say("teen.confirm.statement.missing"));
    expect(words()).not.toContain(say("teen.confirm.relationship.missing"));
    expect(sentTo("POST guardians/confirm")).toHaveLength(0);
  });

  it("confirms, and leads back to the page of teens", async () => {
    await fill();
    await press(YES);
    expect(sentTo("POST guardians/confirm")).toEqual([
      { token: TEEN_TOKEN, relationship: "parent", statement: GUARDIAN_STATEMENT },
    ]);
    expect(words()).toContain(say("teen.confirm.done", { name: "Annie King" }));
    await press(say("teen.confirm.done.go"));
    expect(back).toHaveBeenCalledOnce();
  });

  it("asks for another link if this one is over, also when they confirm", async () => {
    const over: [number, unknown] = [404, { error: "link_over" }];
    answers("POST guardians/preview", over);
    await page();
    await paste();
    expect(words()).toContain(say("teen.confirm.over"));
    expect(isThere(say("join.scan"))).toBe(true);
    startTeens();
    await fill();
    answers("POST guardians/confirm", over);
    await press(YES);
    expect(words()).toContain(say("teen.confirm.over"));
    expect(words()).not.toContain("Annie");
  });

  it.each([
    [409, "text_changed", "phone.agree.changed"],
    [409, "too_many_teens", "teen.confirm.tooMany"],
    [409, "no_guardian_needed", "teen.confirm.failed"],
    [400, "other", "teen.confirm.failed"],
  ] as const)("says why after %s %s, and keeps what they chose", async (status, error, key) => {
    await fill();
    answers("POST guardians/confirm", [status, { error }]);
    await press(YES);
    expect(words()).toContain(say(key));
    expect(button(PARENT).props.accessibilityState.checked).toBe(true);
  });

  it("doesn't know after a lost answer, and says where to look", async () => {
    await fill();
    answers("POST guardians/confirm", "lost");
    await press(YES);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 1500)));
    expect(words()).toContain(say("teen.confirm.unsure"));
  });

  it("tries again if the link couldn't be opened", async () => {
    answers("POST guardians/preview", [400, {}]);
    await page();
    await paste();
    expect(words()).toContain(say("teen.confirm.loadFailed"));
    startTeens();
    await press(AGAIN);
    expect(words()).toContain("Annie King, 15 years old");
  });
});

describe("waiting for a guardian", () => {
  const MAKE = say("teen.link.make");
  const NEW = {
    kind: "family_name_age",
    version: "1",
    acceptedAt: "2026-12-01",
    withdrawnAt: null,
  };
  const WAITS = { ...TEEN, accountState: "needs_guardian", consents: [] };
  const wait = (me: object = {}) =>
    show(
      <KeptCardOver>
        <GuardianWaitScreen />
      </KeptCardOver>,
      { ...WAITS, ...me } as never,
    );

  it("says why and what a guardian sees, and asks for nothing about health", async () => {
    await wait();
    for (const key of [
      ...(["title", "why", "kept", "sees", "sees.list", "sees.not", "sees.end"] as const),
      ...(["yours.list"] as const),
    ]) {
      expect(words()).toContain(say(`teen.wait.${key}`));
    }
    expect(words()).toContain(say("teen.notReviewed"));
    expect(words()).not.toContain(say("phone.teen.families"));
    expect(new Set(sent.map(({ what }) => what))).toEqual(
      new Set(["GET guardians", "GET guardians/invite"]),
    );
    expect(isThere(say("action.signOut"))).toBe(true);
    await big();
  });

  it("says what their families still see, only if they can be in one", async () => {
    await wait({ familyEnabled: true, consents: [NEW] });
    expect(words()).toContain(say("phone.teen.families"));
    await wait({ familyEnabled: true, consents: [{ ...NEW, withdrawnAt: "2026-12-02" }] });
    expect(words()).not.toContain(say("phone.teen.families"));
  });

  it("makes a link, with its code, and shares, replaces and ends it", async () => {
    const share = vi.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" });
    spies.push(share);
    await wait();
    await press(MAKE);
    expect(words()).toContain(say("teen.link.made"));
    expect(words()).toContain(TEEN_URL(TEEN_TOKEN));
    expect(words()).toContain("It works until January 8, 2027.");
    await press(`${say("action.share")}: ${say("teen.link.label")}`);
    expect(share).toHaveBeenCalledWith({
      message: say("teen.link.message", { url: TEEN_URL(TEEN_TOKEN) }),
    });
    await press(say("family.link.big"));
    // No secret in the way to it.
    expect(went).toEqual([["GuardianCode", undefined]]);
    await press(say("teen.link.replace"));
    expect(words()).toContain(say("teen.link.stops"));
    await press(say("teen.link.replace"));
    expect(words()).toContain(say("teen.link.replaced"));
    expect(words()).not.toContain(TEEN_URL(TEEN_TOKEN));
    await big();
    await press(say("teen.link.end"));
    await press(say("teen.link.end"));
    expect(words()).toContain(say("teen.link.ended"));
    expect(isThere(MAKE)).toBe(true);
  });

  it("shows the new link also if the page can't be loaded again", async () => {
    await wait();
    answers("GET guardians/invite", [400, {}]);
    await press(MAKE);
    expect(words()).toContain(say("teen.link.made"));
  });

  it("says why a link couldn't be made, and looks anew if nobody needs one any more", async () => {
    await wait();
    answers("POST guardians/invite", [400, {}]);
    await press(MAKE);
    expect(words()).toContain(say("teen.link.makeFailed"));
    expect(account.askAgain).not.toHaveBeenCalled();
    answers("POST guardians/invite", [409, { error: "no_guardian_needed" }]);
    await press(MAKE);
    expect(account.askAgain).toHaveBeenCalledOnce();
  });

  it("shows the code as large as the phone", async () => {
    has.link = TEEN_TOKEN;
    await show(<GuardianCodeScreen />, WAITS as never);
    expect(
      root().findAll(({ props }) => props.accessibilityLabel === say("teen.link.code")),
    ).not.toHaveLength(0);
    await press(say("family.link.close"));
    expect(back).toHaveBeenCalledOnce();
    has.link = null;
    await show(<GuardianCodeScreen />, WAITS as never);
    expect(words()).toContain(say("teen.link.ended"));
  });

  it("looks again when asked, and says that nobody has confirmed yet", async () => {
    await wait();
    account.askAgain.mockResolvedValue(say("teen.wait.notYet"));
    await press(say("teen.wait.check"));
    expect(words()).toContain(say("teen.wait.notYet"));
  });

  it("tells why the account was paused, but not that someone confirmed it once", async () => {
    has.notices = [
      teenNotice({ id: "g1", kind: "confirmed" }),
      teenNotice({ id: "g2", kind: "ended", name: null }),
    ];
    await wait();
    expect(words()).toContain(say("teen.notice.ended.noName"));
    expect(words()).not.toContain(say("teen.notice.confirmed", { name: "Byron" }));
    await press(say("teen.notice.seen"));
    expect(words()).not.toContain(say("teen.notice.ended.noName"));
  });

  it("says that it failed, and keeps the rest of the page", async () => {
    answers("GET guardians/invite", [400, {}]);
    await wait();
    expect(words()).toContain(say("teen.wait.loadFailed"));
    expect(words()).toContain(say("teen.wait.why"));
    expect(isThere(MAKE)).toBe(false);
    startTeens();
    await press(AGAIN);
    expect(isThere(MAKE)).toBe(true);
  });

  it("leads to what they agreed to and their devices, and never to the website", async () => {
    const opened = vi.spyOn(Linking, "openURL");
    spies.push(opened);
    await wait();
    await press(say("phone.ui.agreed"));
    await press(say("me.devices"));
    expect(went.map(([name]) => name)).toEqual(["Privacy", "Devices"]);
    expect(opened).not.toHaveBeenCalled();
  });
});

describe("what teens and guardians hear elsewhere", () => {
  it("Home says that there is news, and leads there", async () => {
    has.notices = [teenNotice()];
    await show(<HomeScreen />, TEEN);
    expect(words()).toContain(say("teen.notice.open"));
    await press(say("teen.mine.title"));
    expect(went).toEqual([["Guardian", undefined]]);
  });

  it("Home says nothing without news, or if nobody knows", async () => {
    await show(<HomeScreen />, ADULT);
    expect(words()).not.toContain(say("teen.notice.open"));
    answers("GET guardians", [400, {}]);
    await show(<HomeScreen />, ADULT);
    expect(words()).not.toContain(say("teen.notice.open"));
    expect(words()).not.toContain(say("teen.mine.loadFailed"));
  });

  it("the emergency card of a teen says who can open it, and that of an adult doesn't", async () => {
    await show(<EmergencyScreen />, TEEN);
    expect(words()).toContain(say("teen.emergency.guardianSees"));
    await show(<EmergencyScreen />, ADULT);
    expect(words()).not.toContain(say("teen.emergency.guardianSees"));
  });
});
