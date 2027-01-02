// What someone shares with their family, what the other one sees, and what others share with them.

import { t } from "@familia/copy";
import {
  SHARED_KINDS,
  type SensitiveToShare,
  type SharedKind,
  type SharingChoices,
} from "@familia/domain";
import { Linking } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { family as feature } from "../src/features/family";
import { forgetInMemory } from "../src/lib/in-memory";

import { family, MISSING, now, person, refusal, startFamilies } from "./family-api";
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

const went: [string, unknown][] = [];
const screens = new Map([feature, ...(feature.more ?? [])].map((one) => [one.route, one.screen]));
const open = (route: string, params: object = {}) => {
  const Page = screens.get(route) as ComponentType<object>;
  return show(<Page {...{ route: { params }, navigation: alone }} />, { familyEnabled: true });
};
const say = (key: Parameters<typeof t>[1], vars = {}) => t("en", key, vars);
const has = (label: string) => {
  try {
    return Boolean(button(label));
  } catch {
    return false;
  }
};
const boxes = () =>
  root()
    .findAll((node) => String(node.type) === "Pressable")
    .filter(({ props }) => props.accessibilityRole === "checkbox");
const ticked = () =>
  boxes()
    .filter(({ props }) => props.accessibilityState.checked)
    .map(({ props }) => String(props.accessibilityLabel));
const KINDS = say("sharing.form.kinds");
const kind = (one: SharedKind) =>
  `${KINDS}: ${say(`sharing.kind.${one}`)}, ${say(`sharing.kind.${one}.hint`)}`;
const NOTES = `${say("sharing.form.notes")}, ${say("sharing.form.notes.hint")}`;
const SAVE = say("action.save");
const CANCEL = say("action.cancel");
const AGAIN = say("sharing.lookAgain");
const big = async () => {
  await setPhone({ width: 360, height: 640, fontScale: 2 });
  expect(pressablesWithoutNameOrRoom()).toEqual([]);
};

/** A broken server, which says nothing of whether it worked. What is only read is asked for again
 * for a while if no answer came at all. */
const NO_ANSWER: [number, object] = [501, {}];
const MARY = person({ userId: "u2", firstName: "Mary", lastName: "Somer", age: 34 });
const DEPRESSION: SensitiveToShare = {
  ...{ kind: "conditions" as const, id: "c1", name: "Depression" },
  ...{ visitType: null, date: "2019" },
};
const mine = (...kinds: SharedKind[]): SharingChoices => ({
  families: [{ familyId: "f1", kinds, notes: false, people: ["u1"] }],
  people: [],
});

/** As the API does it: what is saved is what is there from then on. */
function saves() {
  answers("PUT sharing/family", (body) => {
    now.choices = { ...now.choices, families: [body as never] };
    return [200, {}];
  });
  answers("PUT sharing/person", (body) => {
    const { userId, setting } = body as { userId: string; setting: object | null };
    now.choices = {
      ...now.choices,
      people: setting ? [{ userId, ...setting } as never] : [],
    };
    return [200, {}];
  });
  answers("POST sharing/stop", () => {
    now.choices = { families: [], people: [] };
    return [200, {}];
  });
}

beforeEach(() => {
  forgetAll();
  forgetInMemory();
  startFamilies();
  saves();
  now.families = [family()];
  now.people = [person(), MARY];
  went.length = 0;
  alone.navigate = (name, params) => void went.push([name, params]);
});
afterEach(async () => {
  await close();
});

describe("what I share", () => {
  const see = () => open("FamilySharing");

  it("is nothing at first, and nobody has looked", async () => {
    await see();
    expect(words()).toContain(`The Lovelaces\n${say("sharing.family.nothing")}`);
    expect(words()).toContain(say("sharing.person.nothing", { name: "Byron" }));
    expect(words()).toContain(say("sharing.views.none"));
    expect(words()).toContain(say("sharing.never"));
    expect(has(say("sharing.stop"))).toBe(false);
    await press(`The Lovelaces, ${say("sharing.family.nothing")}`);
    await press(`Mary Somer, ${say("sharing.person.nothing", { name: "Mary" })}`);
    expect(went).toEqual([
      ["ShareWithFamily", { familyId: "f1" }],
      ["ShareWithPerson", { userId: "u2" }],
    ]);
    await big();
  });

  it("says what each one gets, and never names someone without an age", async () => {
    now.choices = mine("allergies");
    now.people = [person(), { ...MARY, age: null }];
    await see();
    expect(words()).toContain("You share with this family: Allergies. Without your notes.");
    expect(words()).toContain("Byron sees: Allergies. Without your notes.");
    expect(words()).not.toContain("Mary");
  });

  it("lists who looked, ten at first", async () => {
    now.views = Array.from({ length: 12 }, (_, at) => ({
      ...{ firstName: at === 11 ? null : "Byron", lastName: null, kind: "visits" as const },
      viewedAt: `2026-12-${String(28 - at).padStart(2, "0")}T10:00:00Z`,
    }));
    await see();
    const looked = () => words().match(/looked at: Visits/g)?.length;
    expect(looked()).toBe(10);
    await press(say("sharing.views.more"));
    expect(looked()).toBe(12);
    expect(words()).toContain(say("sharing.views.nobody"));
    expect(has(say("sharing.views.more"))).toBe(false);
  });

  it("ends everything after a question", async () => {
    now.choices = mine("allergies");
    await see();
    await press(say("sharing.stop"));
    expect(sentTo("POST sharing/stop")).toEqual([]);
    await press(say("sharing.stop.yes"));
    expect(words()).toContain(say("sharing.stop.done"));
    expect(words()).toContain(say("sharing.family.nothing"));
    expect(has(say("sharing.stop"))).toBe(false);
  });

  it("says that it doesn't know if the answer was lost, and looks again", async () => {
    now.choices = mine("allergies");
    answers("POST sharing/stop", "lost");
    await see();
    await press(say("sharing.stop"));
    await press(say("sharing.stop.yes"));
    expect(words()).toContain(say("sharing.stop.unsure"));
    expect(words()).not.toContain(say("sharing.stop.failed"));
    now.choices = { families: [], people: [] };
    await press(AGAIN);
    expect(words()).toContain(say("sharing.family.nothing"));
    expect(words()).not.toContain(say("sharing.stop.unsure"));
  });

  it("shows nothing old while it can't look, after an answer was lost", async () => {
    now.choices = mine("allergies");
    answers("POST sharing/stop", () => {
      answers("GET sharing", NO_ANSWER);
      return "lost";
    });
    await see();
    await press(say("sharing.stop"));
    await press(say("sharing.stop.yes"));
    expect(words()).toContain(say("sharing.stop.unsure"));
    expect(words()).not.toContain("You share with this family");
    expect(words()).not.toContain(say("sharing.family.nothing"));
    expect(words()).toContain(say("sharing.loadFailed"));
  });

  it("says that stopping failed, and that it still counts", async () => {
    now.choices = mine("allergies");
    answers("POST sharing/stop", [400, {}]);
    await see();
    await press(say("sharing.stop"));
    await press(say("sharing.stop.yes"));
    expect(words()).toContain(say("sharing.stop.failed"));
  });

  it("leads to Family for someone without one", async () => {
    now.families = [];
    await see();
    expect(words()).toContain(say("sharing.noFamily"));
    await press(say("sharing.toFamily"));
    expect(went).toEqual([["Places", { screen: "Family" }]]);
  });
});

describe("sharing with a family", () => {
  const see = () => open("ShareWithFamily", { familyId: "f1" });
  const CHOOSE = say("phone.family.family.choose");

  it("has nine boxes and one for notes, and none is ticked", async () => {
    await see();
    expect(boxes()).toHaveLength(0);
    await press(CHOOSE);
    expect(boxes()).toHaveLength(SHARED_KINDS.length + 1);
    expect(ticked()).toEqual([]);
    expect(words()).toContain(say("sharing.form.sensitiveNot"));
    expect(has(say("sharing.form.sensitive"))).toBe(false);
    expect(sentTo("GET sharing/sensitive")).toEqual([]);
    await big();
  });

  it("sends exactly the names that it shows, also if someone joined meanwhile", async () => {
    await see();
    await press(CHOOSE);
    const who = say("sharing.family.who", { names: "Byron King and Mary Somer" });
    expect(words()).toContain(who);
    now.people = [...now.people, person({ userId: "u3", firstName: "Late", lastName: null })];
    await comeBack();
    expect(words()).toContain(who);
    await press(kind("visits"));
    await press(kind("allergies"));
    await press(SAVE);
    expect(sentTo("PUT sharing/family")).toEqual([
      { familyId: "f1", kinds: ["allergies", "visits"], notes: false, people: ["u1", "u2"] },
    ]);
    expect(words()).toContain(say("sharing.saved"));
    expect(words()).toContain("You share with this family: Allergies and Visits.");
    // Who came later is not included, and can be.
    expect(words()).toContain(say("sharing.family.new", { names: "Late" }));
    await press(say("sharing.family.include", { names: "Late" }));
    expect(sentTo("PUT sharing/family")[1]).toEqual({
      ...{ familyId: "f1", kinds: ["allergies", "visits"], notes: false },
      people: ["u1", "u2", "u3"],
    });
    expect(words()).toContain(say("sharing.family.included.done", { names: "Late" }));
  });

  it.each([
    ["fewer kinds", () => void (now.choices = mine("allergies"))],
    ["no notes any more", () => void (now.choices = mine("allergies", "visits"))],
    ["nothing", () => void (now.choices = { families: [], people: [] })],
    ["fewer people", () => void ((now.choices.families[0] as { people: string[] }).people = [])],
  ])("includes nobody if they chose %s on another device meanwhile", async (_, elsewhere) => {
    now.choices = mine("allergies", "visits");
    (now.choices.families[0] as { notes: boolean }).notes = true;
    now.choices = structuredClone(now.choices);
    await see();
    now.choices = structuredClone(now.choices);
    elsewhere();
    await press(say("sharing.family.include", { names: "Mary Somer" }));
    expect(sentTo("PUT sharing/family")).toEqual([]);
    expect(words()).toContain(say("sharing.family.changedMeanwhile"));
  });

  it("includes nobody if it can't find out how it is now", async () => {
    now.choices = mine("allergies");
    await see();
    answers("GET sharing", NO_ANSWER);
    await press(say("sharing.family.include", { names: "Mary Somer" }));
    expect(sentTo("PUT sharing/family")).toEqual([]);
    expect(words()).not.toContain(say("sharing.family.included.done", { names: "Mary Somer" }));
  });

  it("begins with what is shared now, not with what was there when the page opened", async () => {
    await see();
    now.choices = mine("vaccines");
    await press(CHOOSE);
    expect(ticked()).toEqual([kind("vaccines")]);
    await press(NOTES);
    await press(SAVE);
    expect(sentTo("PUT sharing/family")[0]).toMatchObject({ kinds: ["vaccines"], notes: true });
  });

  it("opens no form if it can't find out how it is now", async () => {
    await see();
    answers("GET sharing", NO_ANSWER);
    await press(CHOOSE);
    expect(boxes()).toHaveLength(0);
    expect(words()).toContain(say("sharing.loadFailed"));
  });

  it("keeps the boxes if the answer was lost, and then shows how it is", async () => {
    answers("PUT sharing/family", (body) => {
      now.choices = { ...now.choices, families: [body as never] };
      return "lost";
    });
    await see();
    await press(CHOOSE);
    await press(kind("allergies"));
    await press(SAVE);
    expect(words()).toContain(say("sharing.form.unsure"));
    expect(ticked()).toEqual([kind("allergies")]);
    await press(CANCEL);
    expect(words()).toContain(say("sharing.unsure"));
    expect(has(AGAIN)).toBe(true);
    expect(words()).toContain("You share with this family: Allergies.");
  });

  it("forgets what was ticked and not saved", async () => {
    await see();
    await press(CHOOSE);
    // Nothing was changed, so nothing is asked.
    await press(CANCEL);
    expect(words()).not.toContain(say("phone.family.leave.title"));
    await press(CHOOSE);
    await press(kind("allergies"));
    await press(CANCEL);
    expect(words()).toContain(say("phone.family.leave.title"));
    await press(say("phone.family.leave.no"));
    expect(ticked()).toHaveLength(1);
    await press(CANCEL);
    await press(say("phone.family.leave.yes"));
    expect(sentTo("PUT sharing/family")).toEqual([]);
    expect(words()).not.toContain(say("sharing.unsure"));
    await press(CHOOSE);
    expect(ticked()).toEqual([]);
  });

  it("has nobody to share with yet, or is gone", async () => {
    now.people = [];
    await see();
    expect(words()).toContain(say("sharing.family.nobodyYet"));
    expect(has(CHOOSE)).toBe(false);
    now.families = [];
    await see();
    expect(words()).toContain(say("family.one.gone"));
    expect(words()).not.toContain("Lovelaces");
  });
});

describe("sharing with one person", () => {
  const see = () => open("ShareWithPerson", { userId: "u1" });
  const CHOOSE = say("phone.family.person.choose", { name: "Byron" });
  const CHANGE = say("phone.family.person.change", { name: "Byron" });
  const SHOW = say("sharing.form.sensitive.show");
  const SENSITIVE = say("sharing.form.sensitive");
  const ONE = "Conditions: Depression · 2019";
  const SURE = say("sharing.form.sensitive.sure", { name: "Byron" });
  beforeEach(() => {
    now.sensitive = [DEPRESSION];
  });

  it("loads sensitive records only on the press, and shares none by itself", async () => {
    now.choices = mine("conditions");
    await see();
    expect(words()).toContain(say("sharing.person.family"));
    await press(CHANGE);
    expect(ticked()).toEqual([kind("conditions")]);
    await press(SENSITIVE);
    expect(words()).toContain(say("sharing.form.sensitive.about", { name: "Byron" }));
    expect(sentTo("GET sharing/sensitive")).toEqual([]);
    expect(words()).not.toContain("Depression");
    await press(SHOW);
    expect(sentTo("GET sharing/sensitive")).toHaveLength(1);
    expect(words()).toContain(ONE);
    expect(ticked()).toEqual([kind("conditions")]);
    expect(has(SURE)).toBe(false);
    await big();
  });

  it("is not saved with a sensitive one until they are sure", async () => {
    await see();
    await press(CHOOSE);
    await press(SENSITIVE);
    await press(SHOW);
    await press(ONE);
    await press(SAVE);
    expect(words()).toContain(say("sharing.form.sensitive.sureNeeded", { name: "Byron" }));
    expect(sentTo("PUT sharing/person")).toEqual([]);
    await press(SURE);
    await press(SAVE);
    expect(sentTo("PUT sharing/person")).toEqual([
      {
        userId: "u1",
        setting: { kinds: [], notes: false, items: [{ kind: "conditions", id: "c1" }] },
      },
    ]);
    expect(words()).toContain(say("sharing.saved"));
    expect(words()).toContain("Byron sees: Conditions (only those you chose one by one).");
  });

  it("asks again if they are sure once they choose another one", async () => {
    now.sensitive = [DEPRESSION, { ...DEPRESSION, id: "c2", name: "Other", date: null }];
    await see();
    await press(CHOOSE);
    await press(SENSITIVE);
    await press(SHOW);
    await press(ONE);
    await press(SURE);
    expect(ticked()).toContain(SURE);
    await press("Conditions: Other");
    expect(ticked()).not.toContain(SURE);
  });

  it("saves nothing if a sensitive one changed meanwhile, and it isn't chosen any more", async () => {
    await see();
    await press(CHOOSE);
    await press(SENSITIVE);
    await press(SHOW);
    await press(ONE);
    await press(SURE);
    now.sensitive = [];
    answers("PUT sharing/person", refusal("items_changed"));
    await press(SAVE);
    expect(words()).toContain(say("sharing.form.changed"));
    expect(words()).not.toContain(say("sharing.form.sensitive.count", { count: 1 }));
    saves();
    await press(kind("visits"));
    await press(SAVE);
    expect(sentTo("PUT sharing/person").at(-1)).toEqual({
      userId: "u1",
      setting: { kinds: ["visits"], notes: false, items: [] },
    });
  });

  it("says how many are chosen while the list is closed, and hides the list in the back", async () => {
    now.choices.people = [
      { userId: "u1", kinds: [], notes: false, items: [{ kind: "conditions", id: "c1" }] },
    ];
    await see();
    await press(CHANGE);
    expect(words()).toContain(say("sharing.form.sensitive.count", { count: 1 }));
    await press(`${SENSITIVE}, ${say("sharing.form.sensitive.count", { count: 1 })}`);
    await press(SHOW);
    // It was chosen before, so they don't have to say again that they are sure.
    expect(has(SURE)).toBe(false);
    await goTo("background");
    expect(words()).not.toContain("Depression");
    await goTo("active");
    expect(words()).not.toContain("Depression");
    expect(sentTo("GET sharing/sensitive")).toHaveLength(1);
  });

  it("says that notes begin empty if only some go along now", async () => {
    now.families = [family(), family({ id: "f2", name: "Second" })];
    answers("GET families/f2/people", () => [200, now.people]);
    now.choices.families = [
      { familyId: "f1", kinds: ["conditions"], notes: true, people: ["u1"] },
      { familyId: "f2", kinds: ["allergies"], notes: false, people: ["u1"] },
    ];
    await see();
    expect(words()).toContain("Your notes only with: Conditions.");
    await press(CHANGE);
    expect(words()).toContain(say("sharing.person.someNotes", { name: "Byron" }));
    expect(ticked()).toEqual([kind("conditions"), kind("allergies")]);
  });

  it("gets the same as the family again, after a question", async () => {
    now.choices = {
      ...mine("allergies"),
      people: [{ userId: "u1", kinds: [], notes: false, items: [] }],
    };
    await see();
    expect(words()).toContain(say("sharing.person.nothing", { name: "Byron" }));
    await press(`${say("sharing.person.asFamily")}: Byron`);
    expect(sentTo("PUT sharing/person")).toEqual([]);
    await press(say("sharing.person.asFamily.yes"));
    expect(sentTo("PUT sharing/person")).toEqual([{ userId: "u1", setting: null }]);
    expect(words()).toContain("Byron sees: Allergies.");
    expect(has(`${say("sharing.person.asFamily")}: Byron`)).toBe(false);
  });

  it("says so if they share no family any more", async () => {
    answers("PUT sharing/person", MISSING);
    await see();
    await press(CHOOSE);
    await press(kind("visits"));
    now.people = [];
    await press(SAVE);
    expect(words()).toContain(say("sharing.person.gone", { name: "Byron" }));
  });

  it("has no word about someone without an age", async () => {
    now.people = [person({ age: null })];
    await see();
    expect(words().trim()).toBe(say("phone.family.person.nothing"));
  });
});

const ALLERGIES = {
  ...{ kind: "allergies", more: false },
  records: [
    {
      ...{ name: "Latex", status: "active", reaction: "Rash", severity: "severe" },
      ...{ notes: null, marks: ["unconfirmed"] },
    },
  ],
};
const shows = (one: string) => say("shared.showKind", { kind: one });
const hides = (one: string) => say("shared.hideKind", { kind: one });

describe("what someone sees, before they do", () => {
  it("is asked for one kind at a time, and is not in the list of who looked", async () => {
    now.choices = mine("allergies", "visits");
    answers("POST sharing/preview", [200, ALLERGIES]);
    await open("ShareWithPerson", { userId: "u1" });
    await press(say("sharing.person.preview", { name: "Byron" }));
    expect(went).toEqual([["SharePreview", { userId: "u1" }]]);
    await open("SharePreview", { userId: "u1" });
    expect(sentTo("POST sharing/preview")).toEqual([]);
    await press(shows("Allergies"));
    expect(sentTo("POST sharing/preview")).toEqual([{ userId: "u1", kind: "allergies" }]);
    expect(sentTo("POST sharing/read")).toEqual([]);
    expect(words()).toContain("Latex");
    answers("POST sharing/preview", MISSING);
    await press(shows("Visits"));
    expect(words()).toContain(say("shared.gonePreview", { name: "Byron" }));
  });
});

describe("what others share with me", () => {
  const see = () => open("SharedFrom", { userId: "u1" });
  const asked = () => sentTo("POST sharing/read");
  beforeEach(() => {
    now.withMe = [
      {
        ...{ userId: "u1", firstName: "Byron", lastName: "King" },
        kinds: ["allergies", "emergency_card"],
      },
    ];
    answers("POST sharing/read", [200, ALLERGIES]);
  });

  it("is a list of people, with what each one shares", async () => {
    await open("FamilyShared");
    await press("Byron King, Allergies and Emergency card");
    expect(went).toEqual([["SharedFrom", { userId: "u1" }]]);
    expect(asked()).toEqual([]);
    now.withMe = [];
    await open("FamilyShared");
    expect(words()).toContain(say("shared.none"));
  });

  it("fetches a kind only when it is opened, once, and forgets it when it is closed", async () => {
    await see();
    expect(words()).toContain(say("shared.from.about", { name: "Byron" }));
    expect(words()).toContain(say("shared.from.keep", { name: "Byron" }));
    expect(asked()).toEqual([]);
    await press(shows("Allergies"));
    expect(asked()).toEqual([{ userId: "u1", kind: "allergies" }]);
    for (const what of ["Latex", "unconfirmed", "Severe", "Reaction: Rash"]) {
      expect(words()).toContain(what);
    }
    await big();
    await press(hides("Allergies"));
    expect(words()).not.toContain("Latex");
    await press(shows("Allergies"));
    expect(asked()).toHaveLength(2);
  });

  it("is closed after they were away, and not asked for again by itself", async () => {
    await see();
    await press(shows("Allergies"));
    await goTo("background");
    expect(words()).not.toContain("Latex");
    await goTo("active");
    expect(words()).not.toContain("Latex");
    expect(has(shows("Allergies"))).toBe(true);
    expect(asked()).toHaveLength(1);
  });

  it("doesn't show an answer that comes after it was closed", async () => {
    await see();
    const late = press(shows("Allergies"));
    await press(hides("Allergies")).catch(() => undefined);
    await late;
    if (has(shows("Allergies"))) expect(words()).not.toContain("Latex");
  });

  it("tells what is not shared any more from what has nothing in it, and from a failure", async () => {
    await see();
    answers("POST sharing/read", MISSING);
    await press(shows("Allergies"));
    expect(words()).toContain(say("shared.gone", { name: "Byron" }));
    await press(hides("Allergies"));
    answers("POST sharing/read", [200, { ...ALLERGIES, records: [] }]);
    await press(shows("Allergies"));
    expect(words()).toContain(say("shared.empty"));
    await press(hides("Allergies"));
    answers("POST sharing/read", NO_ANSWER);
    await press(shows("Allergies"));
    expect(words()).toContain(say("shared.loadFailed"));
    answers("POST sharing/read", [200, { ...ALLERGIES, more: true }]);
    await press(say("page.tryAgain"));
    expect(words()).toContain(say("shared.more", { count: 1 }));
  });

  it("can call a contact on an emergency card, and not in the preview", async () => {
    const card = {
      ...{ allergies: [], medications: [], conditions: [], bloodType: "O+" },
      contacts: [{ name: "Grace", relation: "Aunt", phone: "+1 202 555 0100" }],
    };
    const answer = { kind: "emergency_card", records: [card], more: false };
    answers("POST sharing/read", [200, answer]);
    answers("POST sharing/preview", [200, answer]);
    const opened = vi.spyOn(Linking, "openURL").mockResolvedValue(true);
    await see();
    await press(shows("Emergency card"));
    expect(words()).toContain("O+");
    expect(words()).toContain(say("shared.contacts"));
    const CALL = say("phone.help.call", { name: "Grace", phone: "+1 202 555 0100" });
    await press(CALL);
    expect(opened).toHaveBeenCalledWith("tel:+12025550100");
    now.choices = mine("emergency_card");
    await open("SharePreview", { userId: "u1" });
    await press(shows("Emergency card"));
    expect(words()).toContain("Grace");
    expect(has(CALL)).toBe(false);
  });

  it("says that someone shares nothing, and nothing about someone without an age", async () => {
    now.withMe = [];
    await see();
    expect(words()).toContain(say("shared.from.nothing", { name: "Byron" }));
    now.people = [person({ age: null })];
    await see();
    expect(words().trim()).toBe(say("phone.family.person.nothing"));
    expect(sent.filter(({ what }) => what === "POST sharing/read")).toEqual([]);
  });
});
