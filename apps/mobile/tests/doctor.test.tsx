// Showing a doctor something: what they can see, the link and the code, and what a doctor wrote back.

import { t } from "@familia/copy";
import { DoctorShareSection } from "@familia/domain";
import { Share } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { onErrand } from "../src/lib/lock/away";
import { takeNext } from "../src/lib/say-next";
import { DoctorNewScreen } from "../src/screens/doctor/DoctorNewScreen";
import { DoctorNotesScreen } from "../src/screens/doctor/DoctorNotesScreen";
import { DoctorReadyScreen } from "../src/screens/doctor/DoctorReadyScreen";
import { DoctorScreen } from "../src/screens/doctor/DoctorScreen";
import { RecordScreen } from "../src/screens/RecordScreens";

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

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => ({
  api: (await import("./server")).api,
  signOut: vi.fn(),
  onAuthChange: vi.fn(),
  getUserId: () => "ada",
}));

const say = (key: Parameters<typeof t>[1], vars = {}) => t("en", key, vars);
const URL_OF = "http://localhost:3001/d#made-up-secret";
const SECRET = { url: URL_OF, code: "012345" };
const NEW = "POST doctor-shares";
const SHOW = "POST doctor-shares/s1/show";
const NOTES = "GET doctor-shares/notes";
const AGAIN = say("page.tryAgain");
const FRESH = [403, { error: "fresh_auth_required", methods: ["totp"] }] as [number, unknown];

const part = (section: DoctorShareSection) =>
  `${say("doctor.new.parts")}: ${
    section === "conditions" ? "Conditions" : say("doctor.section.notes")
  }`;
const share = (some: object = {}) => ({
  ...{ id: "s1", sections: ["conditions", "labResults"], sensitive: 1, state: "open" },
  ...{ createdAt: "2027-01-01T10:00:00Z", expiresAt: "2027-01-02T10:00:00Z" },
  ...{ openings: 0, lastOpenedAt: null },
  ...some,
});
const shares = (all: object[], waiting = 0) =>
  answers("GET doctor-shares", [200, { shares: all, waiting }]);
const ITEM = {
  ...{ kind: "condition", id: "c1", section: "conditions", name: "Depression" },
  ...{ details: ["Since 2021"], notes: "Since the move" },
};
const went: [string, unknown][] = [];
const back = vi.fn();
const shared = vi.spyOn(Share, "share");

/** All that the parts of the page say, also to a screen reader. */
const everything = () =>
  root()
    .findAll((node) => typeof node.type === "string")
    .map(({ props }) => `${props.accessibilityLabel} ${props.children}`)
    .join("\n");
const isThere = (label: string) => {
  try {
    return Boolean(button(label));
  } catch {
    return false;
  }
};
/** They enter the code of their authenticator app, and after that the API knows them. */
const needsFresh = (what: string, then: [number, unknown]) => {
  let isFresh = false;
  answers(what, () => (isFresh ? then : FRESH));
  answers("POST auth/fresh", () => {
    isFresh = true;
    return [200, { ok: true }];
  });
};
const confirm = async () => {
  expect(words()).toContain(say("fresh.title"));
  await type(say("auth.secondStep.label"), "123456");
  await press(say("action.confirm"));
};

beforeEach(() => {
  forgetAll();
  takeNext();
  went.length = 0;
  back.mockClear();
  shared.mockReset().mockResolvedValue({ action: "sharedAction" });
  alone.navigate = (name, params) => void went.push([name, params]);
  alone.goBack = back;
  shares([]);
  answers("GET doctor-shares/choices", [200, { items: [ITEM], hasUnchecked: true }]);
  answers(NEW, [200, { share: share(), secret: SECRET }]);
  answers(SHOW, [200, SECRET]);
  answers(NOTES, [200, []]);
});
afterEach(close);

const isOnlyOnTheScreen = () => {
  expect(everything()).toContain("0 1 2 3 4 5");
  expect(everything()).toContain(URL_OF);
  expect(JSON.stringify(went)).not.toMatch(/made-up-secret|012345/);
};

describe("what a doctor can see now", () => {
  it("says that it failed, never that there is nothing, and tries again", async () => {
    answers("GET doctor-shares", [400, {}]);
    await show(<DoctorScreen />);
    expect(words()).toContain(say("doctor.loadFailed"));
    expect(words()).not.toContain(say("doctor.shares.none"));
    shares([]);
    await press(AGAIN);
    expect(words()).toContain(say("doctor.shares.none"));
  });

  it("has what each shows, and of the sensitive ones only how many", async () => {
    shares(
      [
        share({ openings: 2, lastOpenedAt: "2027-01-01T12:00:00Z" }),
        share({ id: "s2", state: "locked" }),
        share({ id: "s3", state: "ended" }),
      ],
      2,
    );
    await show(<DoctorScreen />);
    expect(words()).toContain("Conditions\nLab results\n1 sensitive item that you chose");
    expect(words()).toContain("Opened 2 times");
    expect(words()).toContain("2 things to check");
    expect(words()).not.toContain(say("doctor.share.locked"));
    await press(`${say("doctor.shares.past")}, 2`);
    expect(words()).toContain(say("doctor.share.locked"));
    expect(words()).toContain(say("doctor.share.ended"));
    await press(say("doctor.new"));
    await press("From your doctor, 2 things to check");
    // Only which one. The link and the code are asked for there.
    await press(
      root()
        .findAll(({ props }) => String(props.accessibilityLabel).startsWith("Show the link"))
        .map(({ props }) => String(props.accessibilityLabel))[0] ?? "",
    );
    expect(went).toEqual([
      ["DoctorNew", undefined],
      ["DoctorNotes", undefined],
      ["DoctorReady", { id: "s1" }],
    ]);
  });

  it("offers no sixth one", async () => {
    shares(["1", "2", "3", "4", "5"].map((id) => share({ id })));
    await show(<DoctorScreen />);
    expect(words()).toContain(say("doctor.new.tooMany"));
    expect(isThere(say("doctor.new"))).toBe(false);
  });

  it("ends one after a question, and says so only if it is sure", async () => {
    shares([share()]);
    await show(<DoctorScreen />);
    const end = root()
      .findAll(({ props }) => String(props.accessibilityLabel).startsWith("End the one"))
      .map(({ props }) => String(props.accessibilityLabel))[0] as string;
    await press(end);
    expect(words()).toContain(say("doctor.share.end.means"));
    expect(sent.some(({ what }) => what.startsWith("DELETE"))).toBe(false);
    answers("DELETE doctor-shares/s1", [400, {}]);
    await press(say("doctor.share.end"));
    expect(words()).toContain(say("doctor.share.end.failed"));
    answers("DELETE doctor-shares/s1", "lost");
    await press(say("doctor.share.end"));
    // The client tries twice more by itself.
    await act(() => new Promise((done) => setTimeout(done, 1500)));
    expect(words()).toContain(say("privacy.withdraw.unsure"));
    expect(words()).not.toContain(say("doctor.share.end.failed"));
    answers("DELETE doctor-shares/s1", [200, {}]);
    shares([share({ state: "ended" })]);
    await press(say("doctor.share.end"));
    expect(words()).toContain(say("doctor.share.end.done"));
    expect(words()).toContain(say("doctor.shares.none"));
  });
});

describe("a new one", () => {
  const MAKE = say("doctor.new.make");

  it("has nothing chosen at first, and is not made without a part", async () => {
    await show(<DoctorNewScreen />);
    const boxes = root().findAll(
      ({ type: what, props }) =>
        String(what) === "Pressable" && props.accessibilityRole === "checkbox",
    );
    expect(boxes).toHaveLength(DoctorShareSection.options.length);
    expect(boxes.some(({ props }) => props.accessibilityState.checked)).toBe(false);
    expect(words()).not.toMatch(/Depression|Since the move/);
    expect(words()).toContain("1 sensitive item is left out.");
    for (const key of ["neverIn", "alwaysIn", "unchecked", "warning"] as const) {
      expect(words()).toContain(say(`doctor.new.${key}`));
    }
    await press(MAKE);
    expect(words()).toContain(say("doctor.new.needed"));
    expect(sentTo(NEW)).toHaveLength(0);
  });

  it("sends only what was chosen and whose part is on, after the fresh check", async () => {
    needsFresh(NEW, [200, { share: share(), secret: SECRET }]);
    await show(<DoctorNewScreen />);
    await press(say("packet.sensitive"));
    const off = `Condition: Depression, ${say("doctor.new.sensitive.sectionOff")}`;
    expect(button(off).props.disabled).toBe(true);
    await press(part("notes"));
    await press(part("conditions"));
    await press("Condition: Depression, Since 2021\nNotes: Since the move");
    await press(`${say("doctor.new.hours")}: ${say("doctor.new.hours.2")}`);
    await press(MAKE);
    await confirm();
    expect(sentTo(NEW).at(-1)).toEqual({
      sections: ["conditions", "notes"],
      includeSensitive: [{ kind: "condition", id: "c1" }],
      hours: 2,
    });
    isOnlyOnTheScreen();
  });

  it("makes nothing if they cancel the question, and keeps what they chose", async () => {
    needsFresh(NEW, [200, {}]);
    await show(<DoctorNewScreen />);
    await press(part("conditions"));
    await press(MAKE);
    await press(say("action.cancel"));
    expect(button(part("conditions")).props.accessibilityState.checked).toBe(true);
    expect(sentTo(NEW)).toHaveLength(1);
    expect(isThere(MAKE)).toBe(true);
  });

  it.each([
    [[409, { error: "too_many_shares" }], say("doctor.new.tooMany")],
    [[400, {}], say("doctor.new.failed")],
    [[500, {}], say("phone.doctor.new.unsure")],
    ["lost" as const, say("phone.doctor.new.unsure")],
  ])("says why there is none after %j", async (answer, why) => {
    answers(NEW, answer as [number, unknown]);
    await show(<DoctorNewScreen />);
    await press(part("conditions"));
    await press(MAKE);
    expect(words()).toContain(why);
    expect(everything()).not.toContain(URL_OF);
  });

  it("loads again if something changed, and what is gone is not chosen any more", async () => {
    await show(<DoctorNewScreen />);
    await press(part("conditions"));
    await press(say("packet.sensitive"));
    await press("Condition: Depression, Since 2021");
    answers(NEW, [409, { error: "share_choice_changed" }]);
    answers("GET doctor-shares/choices", [200, { items: [], hasUnchecked: false }]);
    await press(MAKE);
    expect(words()).toContain(say("doctor.new.changed"));
    expect(words()).not.toContain("Depression");
    answers(NEW, [200, { share: share(), secret: SECRET }]);
    await press(MAKE);
    expect(sentTo(NEW).at(-1)).toMatchObject({ includeSensitive: [] });
  });
});

describe("the link and the code", () => {
  const ready = () => show(<DoctorReadyScreen route={{ params: { id: "s1" } }} />);

  it("are shown again after the fresh check", async () => {
    needsFresh(SHOW, [200, SECRET]);
    await ready();
    expect(everything()).not.toContain(URL_OF);
    await confirm();
    isOnlyOnTheScreen();
    expect(words()).toContain("012 345");
    expect(words()).toContain(say("doctor.ready.code.about"));
  });

  it("go back if they don't want to say who they are", async () => {
    needsFresh(SHOW, [200, SECRET]);
    await ready();
    await press(say("action.cancel"));
    expect(back).toHaveBeenCalledOnce();
    expect(everything()).not.toContain(URL_OF);
  });

  it("go apart: only the link is ever shared, and never the code", async () => {
    await ready();
    await press(say("phone.doctor.ready.share"));
    expect(shared).toHaveBeenCalledExactlyOnceWith({ message: URL_OF });
    expect(JSON.stringify(shared.mock.calls)).not.toMatch(/012\s?345/);
    shared.mockRejectedValueOnce(new Error(URL_OF));
    await press(say("phone.doctor.ready.share"));
    expect(words()).toContain(say("phone.card.shareFailed"));
  });

  it("keep the lock away only while the link is being sent", async () => {
    await ready();
    expect(onErrand()).toBe(false);
    let was = false;
    shared.mockImplementationOnce(async () => {
      was = onErrand();
      return { action: "sharedAction" };
    });
    await press(say("phone.doctor.ready.share"));
    expect(was).toBe(true);
    expect(onErrand()).toBe(false);
    // Back from the app that they sent it with.
    await comeBack();
    isOnlyOnTheScreen();
    await press(say("doctor.ready.close"));
    expect(back).toHaveBeenCalledOnce();
  });

  it("say that it isn't open any more, or that it failed", async () => {
    answers(SHOW, [400, {}]);
    await ready();
    expect(words()).toContain(say("doctor.ready.failed"));
    answers(SHOW, [404, {}]);
    await press(AGAIN);
    expect(words()).toContain(say("doctor.ready.gone"));
    expect(isThere(AGAIN)).toBe(false);
  });
});

describe("what a doctor wrote", () => {
  const note = (some: object = {}) => ({
    ...{ id: "n1", doctorName: "Dr. Okafor", kind: "condition", state: "waiting" },
    ...{ content: { kind: "condition", name: "Asthma", notes: null }, recordId: null },
    ...{ createdAt: "2027-01-01T10:00:00Z" },
    ...some,
  });
  const FROM = "Dr. Okafor, not verified";
  const ADD = `${say("doctor.note.add")}: Condition`;
  const DISMISS = `${say("doctor.note.dismiss")}: Condition`;
  const ACCEPT = "POST doctor-shares/notes/n1/accept";

  it("says that it failed, never that there is nothing", async () => {
    answers(NOTES, [400, {}]);
    await show(<DoctorNotesScreen />);
    expect(words()).toContain(say("doctor.loadFailed"));
    expect(words()).not.toContain(say("doctor.inbox.none"));
    answers(NOTES, [200, []]);
    await press(AGAIN);
    expect(words()).toContain(say("doctor.inbox.none"));
  });

  it("covers what looks sensitive until they press Show, and again after they were away", async () => {
    const depression = { kind: "condition", name: "Depression", notes: null };
    const free = { kind: "note", text: "We talked about your depression." };
    answers(NOTES, [
      200,
      [note({ content: depression }), note({ id: "n2", kind: "note", content: free })],
    ]);
    await show(<DoctorNotesScreen />);
    expect(everything()).not.toMatch(/depression/i);
    expect(words()).toContain(say("phone.doctor.note.hidden"));
    expect(words()).toContain(FROM);
    expect(isThere(ADD)).toBe(false);
    // Nobody has to look at it to be rid of it.
    expect(isThere(DISMISS)).toBe(true);
    await press(`${say("phone.records.show")}: Condition`);
    expect(words()).toContain("Depression");
    expect(words()).not.toContain("We talked");
    expect(isThere(ADD)).toBe(true);
    await goTo("background");
    expect(everything()).not.toMatch(/depression/i);
  });

  it("is always from someone who isn't verified, and becomes a record when they add it", async () => {
    answers(NOTES, [200, [note()]]);
    await show(<DoctorNotesScreen />);
    expect(words()).toContain(FROM);
    expect(words()).toContain("Asthma");
    const added = note({ state: "added", content: null, recordId: "c9" });
    answers(ACCEPT, [200, added]);
    // The list can't be loaded after that, and still says what is so.
    answers(NOTES, [500, {}]);
    await press(ADD);
    expect(sentTo(ACCEPT)).toEqual([{ sensitive: false }]);
    expect(words()).toContain(say("doctor.note.added"));
    expect(words()).toContain(say("doctor.note.isAdded"));
    expect(words()).toContain(FROM);
    expect(isThere(ADD)).toBe(false);
    await press(say("doctor.note.see"));
    expect(went).toEqual([["Condition", { kind: "conditions", id: "c9" }]]);
  });

  it("is hidden in lists if it looks sensitive, unless they say otherwise", async () => {
    const content = { kind: "condition", name: "Depression", notes: null };
    answers(NOTES, [200, [note({ content })]]);
    answers(ACCEPT, [200, note({ state: "added", content: null, recordId: "c9" })]);
    await show(<DoctorNotesScreen />);
    await press(`${say("phone.records.show")}: Condition`);
    expect(words()).toContain(say("sensitive.suggested"));
    await press(ADD);
    expect(sentTo(ACCEPT)).toEqual([{ sensitive: true }]);
  });

  it("is kept if it is only a note, and has no such switch", async () => {
    const plain = note({ kind: "note", content: { kind: "note", text: "Drink more water" } });
    answers(NOTES, [200, [plain]]);
    answers(ACCEPT, [200, { ...plain, state: "kept" }]);
    await show(<DoctorNotesScreen />);
    expect(words()).not.toContain(say("sensitive.label"));
    await press(`${say("doctor.note.keep")}: Note`);
    expect(words()).toContain(say("doctor.note.kept"));
    expect(words()).toContain("Drink more water");
  });

  it("is deleted only after a question, and one that is gone already counts as deleted", async () => {
    answers(NOTES, [200, [note()]]);
    await show(<DoctorNotesScreen />);
    await press(DISMISS);
    expect(words()).toContain(say("doctor.note.dismiss.means"));
    expect(sent.some(({ what }) => what.startsWith("DELETE"))).toBe(false);
    answers("DELETE doctor-shares/notes/n1", [400, {}]);
    await press(say("doctor.note.dismiss"));
    expect(words()).toContain(say("doctor.note.failed"));
    answers("DELETE doctor-shares/notes/n1", [404, {}]);
    await press(say("doctor.note.dismiss"));
    expect(words()).toContain(say("doctor.note.dismissed"));
    expect(words()).not.toContain("Asthma");
  });

  it("says why it wasn't added, and that nobody knows if the answer was lost", async () => {
    answers(NOTES, [200, [note()]]);
    await show(<DoctorNotesScreen />);
    answers(ACCEPT, [409, { error: "too_many_entries" }]);
    await press(ADD);
    expect(words()).toContain(say("doctor.note.tooManyMeasurements"));
    answers(ACCEPT, "lost");
    const asked = sentTo(NOTES).length;
    await press(ADD);
    expect(words()).toContain(say("privacy.withdraw.unsure"));
    expect(sentTo(NOTES).length).toBe(asked + 1);
  });
});

describe("a record that a doctor wrote", () => {
  const record = (source: string) => ({
    ...{ id: "c9", name: "Asthma", status: "active", sensitivity: "standard", source },
    ...{ verificationStatus: "unconfirmed", createdAt: "2027-01-01T10:00:00Z" },
    updatedAt: "2027-01-01T10:00:00Z",
  });
  const open = async (source: string) => {
    answers("GET health/conditions/c9", [200, record(source)]);
    answers("GET doctor-shares/records/c9", [200, { doctorName: "Dr. Okafor" }]);
    await show(<RecordScreen route={{ params: { kind: "conditions", id: "c9" } }} />);
  };

  it("says who, as not verified, and no other record asks for that", async () => {
    await open("clinician_reported");
    expect(words()).toContain(`${say("doctor.record.by")}\nDr. Okafor, not verified`);
    await open("manual");
    expect(words()).not.toContain(say("doctor.record.by"));
    expect(sentTo("GET doctor-shares/records/c9")).toHaveLength(1);
  });
});

it("has room and a name for all that can be pressed, also with large text", async () => {
  shares([share(), share({ id: "s2", state: "ended" })], 1);
  for (const page of [
    <DoctorScreen key="a" />,
    <DoctorNewScreen key="b" />,
    <DoctorReadyScreen key="c" route={{ params: { id: "s1" } }} />,
    <DoctorNotesScreen key="d" />,
  ]) {
    await show(page);
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  }
});
