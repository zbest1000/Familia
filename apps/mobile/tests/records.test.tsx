// The health records on the phone, from the list to the forms, with the real client behind them.

import { t } from "@familia/copy";
import { todayHere, type RecordKind } from "@familia/domain";
import { RECORD_FIELDS } from "@familia/records";
import { StyleSheet } from "react-native";
import { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MainNavigator } from "../src/navigation/MainNavigator";
import { Removal } from "../src/records/Removal";
import { AddRecordScreen, EditRecordScreen, RecordScreen } from "../src/screens/RecordScreens";
import { colors } from "../src/ui/looks";

import {
  button,
  close,
  comeBack,
  field,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  type,
  typeAtOnce,
  words,
} from "./helpers";
import { AccessibilityInfo, BackHandler, Linking, sayTyping } from "./react-native";
import { answers, forgetAll, sentTo } from "./server";

import type { ReactElement } from "react";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => ({
  api: (await import("./server")).api,
  signOut: vi.fn(),
  onAuthChange: () => () => undefined,
}));

const CREATED = "2026-01-02T10:00:00.000Z";
const LATER = "2026-02-03T10:00:00.000Z";
const record = (some: object = {}) => ({
  ...{ id: "1", source: "manual", status: "active", sensitivity: "standard", notes: null },
  ...{ createdAt: CREATED, updatedAt: CREATED, changedByUser: false, originalValues: null },
  ...some,
});
const asthma = (some: object = {}) =>
  record({ name: "Asthma", severity: "mild", onset: null, resolved: null, ...some });
const ibuprofen = (some: object = {}) =>
  record({ name: "Ibuprofen", doseText: "200 mg", startDate: null, stopDate: null, ...some });

const LISTS = ["conditions", "medications", "allergies", "immunizations", "visits", "lab-results"];
/** One saved record, in its list and by its ID. */
function has(kind: string, one: { id: string }) {
  answers(`GET health/${kind}`, [200, [one]]);
  answers(`GET health/${kind}/${one.id}`, [200, one]);
}

beforeEach(() => {
  forgetAll();
  for (const list of LISTS) answers(`GET health/${list}`, [200, []]);
  answers("GET health-profile", [200, { answers: {}, familyHistory: [] }]);
  answers("GET health/care-team", [200, []]);
});
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

const isThere = (label: string) => {
  try {
    return Boolean(button(label));
  } catch {
    return false;
  }
};
const goBack = async () => {
  let handled = false;
  await act(async () => {
    handled = BackHandler.press();
  });
  return handled;
};
/** To the list of one kind, as people go there. */
async function open(row: string) {
  await show(<MainNavigator />);
  await press("Records");
  await press(row);
}
/**
 * All that is anywhere in the app, also what only a screen reader says, what is folded or in a
 * sheet, and what is on the screens below: every text and every text that a part is given.
 */
const everything = (): string =>
  root()
    .findAll((node) => typeof node.type === "string")
    .flatMap(({ props }) => [props, props.accessibilityState, props.accessibilityValue])
    .flatMap((props) => Object.values((props ?? {}) as object))
    .flat(3)
    .filter((value) => typeof value === "string")
    .join("\n");
const isIn = (node: ReactTestInstance | null, props: object): boolean =>
  node !== null &&
  (Object.entries(props).every(([key, value]) => Reflect.get(node.props, key) === value) ||
    isIn(node.parent, props));
/** The titles of the screen that they see, in the page itself and not in the header. */
const titles = () =>
  root()
    .findAll((node) => String(node.type) === "Text" && node.props.accessibilityRole === "header")
    .filter((node) => !isIn(node, { isCovered: true }))
    .map((node) => String(node.props.children));
/** The page of one record, without the way there. */
async function openOne(kind: RecordKind, path: string, one: { id: string }) {
  answers(`GET health/${path}/${one.id}`, [200, one]);
  await show(<RecordScreen {...at(kind, one.id)} />);
}
const at = (kind: RecordKind, id: string) =>
  ({ route: { params: { kind, id } } }) as unknown as Parameters<typeof RecordScreen>[0];
const CONDITIONS = "Conditions";
const MEDICATIONS = "Medications";

describe("a list", () => {
  it("says what they can do if there is nothing yet, and can be used by everyone", async () => {
    await open(CONDITIONS);
    expect(words().split("\n")[0]).toBe("Conditions");
    expect(words()).toContain("No conditions yet");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("never looks empty if it couldn't be loaded", async () => {
    answers("GET health/conditions", [403, {}]);
    await open(CONDITIONS);
    expect(words()).toContain("We couldn't load your conditions.\nTry again");
    expect(words()).not.toContain("No conditions yet");
    has("conditions", asthma());
    await press("Try again");
    expect(words()).toContain("Asthma");
  });

  it("has the current ones first, then the others", async () => {
    answers("GET health/conditions", [
      200,
      [asthma({ id: "2", name: "Measles", status: "resolved" }), asthma()],
    ]);
    await open(CONDITIONS);
    expect(words()).toMatch(/Asthma[^]*Measles/);
  });

  it("says in its title that one of them is in remission, but not if that one is covered", async () => {
    const past = asthma({ id: "2", name: "Measles", status: "resolved" });
    const remission = asthma({ status: "in_remission" });
    answers("GET health/conditions", [200, [remission, past]]);
    await open(CONDITIONS);
    expect(titles()).toEqual(["Conditions", "Now or in remission", "Past"]);
    expect(button("Asthma, Mild · In remission")).toBeTruthy();
    expect(button("Measles, Mild · Resolved")).toBeTruthy();
    answers("GET health/conditions", [200, [{ ...remission, sensitivity: "sensitive" }, past]]);
    await open(CONDITIONS);
    expect(titles()).toEqual(["Conditions", "Now", "Past"]);
    expect(everything()).not.toMatch(/remission/i);
  });

  it("says after a removal that it is gone, without its name", async () => {
    has("conditions", asthma());
    answers("DELETE health/conditions/1", [200, {}]);
    await open(CONDITIONS);
    await press("Asthma, Mild");
    await press("Remove");
    answers("GET health/conditions", [200, []]);
    await press("Remove it for good");
    expect(words()).toMatch(/^Conditions\nThe record is removed\.\n/);
    expect(words()).not.toContain("Asthma");
  });
});

it("a lab result can be added, looked at, changed and removed", async () => {
  const cholesterol = (some: object = {}) =>
    record({ id: "7", name: "Cholesterol", status: "final", value: "5.1", unit: null, ...some });
  answers("POST health/lab-results", (body) => {
    has("lab-results", cholesterol(body));
    return [201, cholesterol(body)];
  });
  await show(<MainNavigator />);
  await press("Add");
  await press("Lab result");
  await type("Name of the test", "Cholesterol");
  await type("Result", "5.1");
  await press("Save");
  expect(sentTo("POST health/lab-results")[0]).toMatchObject({ name: "Cholesterol", value: "5.1" });
  await press("Look at it");
  expect(words()).toMatch(/^Cholesterol\n[^]*5\.1/);
  answers("PATCH health/lab-results/7", (body) => {
    has("lab-results", cholesterol({ ...body, updatedAt: LATER }));
    return [200, cholesterol({ ...body, updatedAt: LATER })];
  });
  await press("Change");
  await type("Result", "4.8");
  await press("Save");
  expect(words()).toMatch(/^Cholesterol\n[^]*Your record is saved\.\n[^]*4\.8/);
  answers("DELETE health/lab-results/7", [200, {}]);
  await press("Remove");
  await press("Remove it for good");
  expect(sentTo("DELETE health/lab-results/7")).toHaveLength(1);
  expect(words()).toContain("The record is removed.");
});

describe("a sensitive record", () => {
  const SECRET = asthma({ name: "Secretitis", notes: "Hush", sensitivity: "sensitive" });

  it("says only its kind, in the list and on its screen, until they press Show", async () => {
    has("conditions", SECRET);
    await open(CONDITIONS);
    expect(words()).toContain("Sensitive condition\nAdded 2 January 2026");
    expect(words()).not.toMatch(/Secretitis|Hush/);
    await press("Sensitive condition, Added 2 January 2026");
    expect(words()).toContain("nothing of it shows until you press Show");
    expect(words()).not.toMatch(/Secretitis|Hush|mild/i);
    // Nor can someone else change it or remove it.
    expect(isThere("Remove")).toBe(false);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);

    await press("Show");
    expect(words()).toContain("Secretitis");
    expect(words()).toContain("Hush");
    await press("Hide");
    expect(words()).not.toMatch(/Secretitis|Hush/);
  });

  it("hides again when they leave the app, also in its form", async () => {
    has("conditions", SECRET);
    await open(CONDITIONS);
    await press("Sensitive condition, Added 2 January 2026");
    await press("Show");
    await comeBack();
    expect(words()).not.toContain("Secretitis");
    await press("Show");
    await press("Change");
    expect(field("Name").props.value).toBe("Secretitis");
    await type("Name", "Secretitis B");
    await comeBack();
    expect(() => field("Name")).toThrow();
    await press("Show");
    // What they typed is still there.
    expect(field("Name").props.value).toBe("Secretitis B");
  });

  it("covers a new one that they are typing when they leave the app, not before", async () => {
    await open(CONDITIONS);
    await press("Add a condition");
    await type("Name", "HI");
    // Nothing to hide yet, and it stays open when a word turns the switch on after that.
    await comeBack();
    await type("Name", "HIV");
    expect(button("Sensitive").props.accessibilityState.checked).toBe(true);
    expect(field("Name").props.value).toBe("HIV");
    await comeBack();
    expect(() => field("Name")).toThrow();
    expect(words()).toContain("Sensitive condition");
    expect(isThere("Save")).toBe(false);
    await press("Show");
    expect(field("Name").props.value).toBe("HIV");
    // Nor is it there at once when the form is opened again.
    await goBack();
    await press("Add a condition");
    expect(() => field("Name")).toThrow();
    await press("Show");
    await press("Throw away what I typed");
    await press("Add a condition");
    expect(field("Name").props.value).toBe("");
  });

  it("covers a change that makes a record sensitive, also when it is opened again", async () => {
    has("conditions", asthma());
    await open(CONDITIONS);
    await press("Asthma, Mild");
    await press("Change");
    await press("Notes");
    await type("Notes", "Hush");
    await press("Sensitive");
    expect(field("Name").props.value).toBe("Asthma");
    await comeBack();
    expect(() => field("Name")).toThrow();
    await press("Show");
    expect(field("Notes").props.value).toBe("Hush");
    await goBack();
    await press("Change");
    expect(words()).not.toContain("Hush");
    expect(() => field("Name")).toThrow();
  });

  it("says that it was saved, also if it was covered before the answer came", async () => {
    let send = () => {};
    const sent = new Promise<void>((resolve) => (send = resolve));
    const { api } = await import("./server");
    const add = vi.spyOn(api, "addCondition").mockImplementation((async () => {
      await sent;
      return { id: "9" };
    }) as never);
    await open(CONDITIONS);
    await press("Add a condition");
    await type("Name", "HIV");
    await press("Save");
    await comeBack();
    expect(() => field("Name")).toThrow();
    send();
    await comeBack();
    expect(add).toHaveBeenCalledOnce();
    expect(isThere("Look at it")).toBe(true);
    add.mockRestore();
  });
});

describe("adding a record", () => {
  const openForm = async () => {
    await open(CONDITIONS);
    await press("Add a condition");
  };

  it("sends what they said and nothing else, and says that it is saved", async () => {
    let added: Record<string, unknown> = {};
    answers("POST health/conditions", (body) => {
      added = asthma({ id: "9", ...body });
      return [201, added];
    });
    await openForm();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await type("Name", "Hay fever");
    await press("More details");
    await press("How severe it is: Mild");
    await type("When it began: Year", "2019");
    await press("Save");
    const [body] = sentTo("POST health/conditions");
    expect(body).toEqual({
      ...{ name: "Hay fever", severity: "mild", status: "unknown", sensitivity: "standard" },
      onset: { value: "2019", precision: "year" },
      draftId: expect.any(String),
    });
    expect(words()).toContain("Your record is saved.");

    has("conditions", added as { id: string });
    await press("Look at it");
    expect(words()).toContain("Hay fever");
    await goBack();
    await press("Add another");
    expect(field("Name").props.value).toBe("");
  });

  it("is one step from Add", async () => {
    await show(<MainNavigator />);
    await press("Add");
    await press("Condition");
    expect(words().split("\n")[0]).toBe("Add a condition");
    expect(field("Name")).toBeTruthy();
  });

  it("says what is missing next to the button too, and sends nothing", async () => {
    await openForm();
    await press("Save");
    expect(words().split("\nWrite a name.")).toHaveLength(3);
    expect(sentTo("POST health/conditions")).toEqual([]);
    await type("Name", "Hay fever");
    expect(words()).not.toContain("\nWrite a name.");
  });

  it("turns the switch on for a word that others may not see, and they can turn it off", async () => {
    answers("POST health/conditions", (body) => [201, asthma(body)]);
    await openForm();
    await type("Name", "HIV");
    expect(button("Sensitive").props.accessibilityState.checked).toBe(true);
    expect(words()).toContain("We turned this on because of what you wrote.");
    await press("Sensitive");
    expect(button("Sensitive").props.accessibilityState.checked).toBe(false);
    await press("Sensitive");
    await press("Save");
    expect(sentTo("POST health/conditions")[0]).toMatchObject({ sensitivity: "sensitive" });
  });

  it("says that it ended their answer that they have none", async () => {
    answers("POST health/conditions", [201, { ...asthma(), endedAnswers: ["noConditions"] }]);
    await openForm();
    await type("Name", "Asthma");
    await press("Save");
    expect(words()).toContain("That answer has ended.");
  });

  it("keeps what they typed while they look elsewhere, until they throw it away", async () => {
    await openForm();
    await type("Name", "Hay fever");
    await goBack();
    await press("Add a condition");
    expect(field("Name").props.value).toBe("Hay fever");
    await press("Throw away what I typed");
    expect(words().split("\n")[0]).toBe("Conditions");
    await press("Add a condition");
    expect(field("Name").props.value).toBe("");
  });

  it("sends it again under the same ID after a lost answer", async () => {
    answers("POST health/conditions", "lost");
    await openForm();
    await type("Name", "Asthma");
    await press("Save");
    expect(words()).toContain("We don't know if this was saved.");
    // Nothing is known to be wrong, so it is not red.
    const [unsure] = root().findAll(
      ({ type, props }) =>
        String(type) === "Text" && /^We don't know if this was saved/.test(String(props.children)),
    );
    expect(StyleSheet.flatten(unsure?.props.style)).toMatchObject({ color: colors.text });
    answers("POST health/conditions", [201, asthma()]);
    await press("Save");
    const [first, second] = sentTo("POST health/conditions");
    expect(second?.draftId).toBe(first?.draftId);
    expect(words()).toContain("Your record is saved.");
  });

  describe("that was saved already and says something else now", () => {
    const refuse = async () => {
      answers("POST health/conditions", "lost");
      await openForm();
      await type("Name", "Asthma");
      await press("Save");
      answers("POST health/conditions", [409, { error: "already_saved", id: "1" }]);
      await type("Name", "Asthma, mild");
      await press("Save");
      expect(words()).toContain("The first one is saved already");
    };

    it("can be another one", async () => {
      await refuse();
      answers("POST health/conditions", [201, asthma({ id: "2" })]);
      await press("Add as another");
      const ids = sentTo("POST health/conditions").map(({ draftId }) => draftId);
      expect(new Set(ids).size).toBe(2);
      expect(words()).toContain("Your record is saved.");
    });

    it("can be a change of the first one, which they see before they save it", async () => {
      await refuse();
      has("conditions", asthma({ severity: null }));
      answers("PATCH health/conditions/1", (body) => [200, asthma(body)]);
      await press("Change that one");
      expect(field("Name").props.value).toBe("Asthma, mild");
      expect(sentTo("PATCH health/conditions/1")).toEqual([]);
      await press("Save");
      expect(sentTo("PATCH health/conditions/1")).toEqual([
        { name: "Asthma, mild", sensitivity: "standard", ifUpdatedAt: CREATED },
      ]);
      expect(words()).toContain("Your record is saved.");
    });

    it("asks before earlier changes of the first one go", async () => {
      has("conditions", asthma({ severity: null }));
      await open(CONDITIONS);
      await press("Asthma");
      await press("Change");
      await press("Notes");
      await type("Notes", "Earlier");
      await refuseFrom();
      await press("Change that one");
      expect(words()).toContain("You have earlier changes to that one");
      await press("Back");
      expect(words()).toContain("The first one is saved already");
      await press("Change that one");
      await press("Use what I typed here");
      expect(field("Name").props.value).toBe("Asthma, mild");
      await press("Notes");
      expect(field("Notes").props.value).toBe("");
    });

    async function refuseFrom() {
      await goBack();
      await goBack();
      answers("POST health/conditions", "lost");
      await press("Add a condition");
      await type("Name", "Asthma");
      await press("Save");
      answers("POST health/conditions", [409, { error: "already_saved", id: "1" }]);
      await type("Name", "Asthma, mild");
      await press("Save");
    }

    it("says so if the first one was removed", async () => {
      await refuse();
      await press("Change that one");
      expect(words()).toContain("The first one was removed.");
      expect(field("Name").props.value).toBe("Asthma, mild");
      expect(isThere("Save")).toBe(true);
    });
  });
});

describe("changing a record", () => {
  const openEdit = async (one = asthma()) => {
    has("conditions", one);
    await open(CONDITIONS);
    await press("Asthma");
    await press("Change");
  };
  const now = asthma({ severity: "severe", notes: "From the website", updatedAt: LATER });
  const refuse = () => {
    has("conditions", now);
    answers("PATCH health/conditions/1", (body) =>
      body.ifUpdatedAt === LATER
        ? [200, { ...now, ...body }]
        : [409, { error: "changed_since", current: now }],
    );
  };

  it("sends only what they changed, and goes back to the record", async () => {
    await openEdit();
    answers("PATCH health/conditions/1", (body) => {
      has("conditions", asthma({ ...body, updatedAt: LATER }));
      return [200, asthma(body)];
    });
    await press("Notes");
    await type("Notes", "Worse in spring");
    await press("Save");
    expect(sentTo("PATCH health/conditions/1")).toEqual([
      { notes: "Worse in spring", sensitivity: "standard", ifUpdatedAt: CREATED },
    ]);
    expect(words().split("\n")[0]).toBe("Asthma");
    expect(words()).toContain("Worse in spring");
  });

  it("shows what was changed elsewhere, keeps theirs, and saves when they have looked", async () => {
    await openEdit();
    refuse();
    await type("Name", "Asthma since school");
    await press("Save");
    expect(words()).toContain("This record was changed somewhere else while you had it open.");
    expect(field("Name").props.value).toBe("Asthma since school");
    // It is folded, and says what is in it now.
    await press("Notes, From the website");
    expect(field("Notes").props.value).toBe("From the website");
    await press("Save");
    expect(sentTo("PATCH health/conditions/1").at(-1)).toEqual({
      ...{ name: "Asthma since school", sensitivity: "standard", ifUpdatedAt: LATER },
    });
  });

  it("lets them choose where both changed the same, and saves nothing before", async () => {
    await openEdit();
    refuse();
    await press("Notes");
    await type("Notes", "Mine");
    await press("Save");
    expect(words()).toContain("Saved somewhere else: From the website");
    expect(field("Notes").props.value).toBe("Mine");
    expect(words()).toContain("choose which one to keep.");
    // The page goes there, and until they have chosen there is no way to save.
    expect(moved.scrolledTo).not.toEqual([]);
    expect(isThere("Save")).toBe(false);
    expect(sentTo("PATCH health/conditions/1")).toHaveLength(1);
    await press("Use what was saved, Notes");
    expect(field("Notes").props.value).toBe("From the website");
    expect(words()).not.toContain("Saved somewhere else");
    expect(isThere("Save")).toBe(true);
    expect(sentTo("PATCH health/conditions/1")).toHaveLength(1);
    // What stands above stays, so that nothing moves under their finger. It asks nothing any more.
    expect(words()).toContain("choose which one to keep.");
    expect(button("Notes").props.accessibilityHint).toBeUndefined();
  });

  it("keeps what it said about that where it is while they type, so that nothing moves", async () => {
    const NOTICE = t("en", "form.changedElsewhere");
    await openEdit();
    refuse();
    await type("Name", "Asthma since school");
    await press("Save");
    expect(words()).toContain(NOTICE);
    const times = moved.scrolledTo.length;
    await type("Name", "Asthma since then");
    expect(words()).toContain(NOTICE);
    expect(moved.scrolledTo).toHaveLength(times);

    // Changed once more: the same words, but they are new, so the page goes to them again.
    const again = { ...now, notes: "Newer", updatedAt: "2026-02-04T10:00:00.000Z" };
    answers("PATCH health/conditions/1", [409, { error: "changed_since", current: again }]);
    await press("Save");
    expect(words()).toContain(NOTICE);
    expect(moved.scrolledTo.length).toBeGreaterThan(times);

    // It says that nothing is saved yet, so it goes if nobody knows that any more.
    await type("Name", "Asthma for years");
    answers("PATCH health/conditions/1", "lost");
    await press("Save");
    expect(words()).toContain("We don't know if this was saved.");
    expect(words()).not.toContain(NOTICE);
    await type("Name", "Asthma for long");
    expect(words()).not.toContain(NOTICE);
  });

  it("says so when they open it again too, also if the last try had no answer", async () => {
    await openEdit();
    answers("PATCH health/conditions/1", "lost");
    await type("Name", "Asthma since school");
    await press("Save");
    expect(words()).toContain("We don't know if this was saved.");
    await goBack();
    has("conditions", now);
    await press("Change");
    expect(words()).toContain(t("en", "form.changedElsewhere"));
    expect(field("Name").props.value).toBe("Asthma since school");
  });

  it("is done if somebody else's change was their own, of which the answer was lost", async () => {
    await openEdit();
    const mine = asthma({ notes: "Mine", updatedAt: LATER });
    answers("PATCH health/conditions/1", [409, { error: "changed_since", current: mine }]);
    has("conditions", mine);
    await press("Notes");
    await type("Notes", "Mine");
    await press("Save");
    expect(words().split("\n")[0]).toBe("Asthma");
    expect(words()).toContain("Mine");
  });

  it("that was removed elsewhere can be added again, or let go", async () => {
    await openEdit();
    answers("PATCH health/conditions/1", [404, {}]);
    answers("GET health/conditions/1", [404, {}]);
    await press("Notes");
    await type("Notes", "Mine");
    await press("Save");
    expect(words()).toContain("This record was removed somewhere else");
    expect(field("Name").props.value).toBe("Asthma");
    expect(isThere("Let it go")).toBe(true);
    answers("POST health/conditions", (body) => [201, asthma({ ...body, id: "2" })]);
    await press("Add it as a new record");
    expect(sentTo("POST health/conditions")[0]).toMatchObject({ name: "Asthma", notes: "Mine" });
    expect(words()).toContain("Your record is saved.");
  });
});

describe("removing a record", () => {
  const openOne = async () => {
    has("medications", ibuprofen());
    await open(MEDICATIONS);
    await press("Ibuprofen");
  };

  it("asks first, and the Back button of Android only closes the question", async () => {
    await openOne();
    await press("Remove");
    expect(words()).toContain("Remove this record?");
    expect(await goBack()).toBe(true);
    expect(words()).not.toContain("Remove this record?");
    expect(words()).toContain("Ibuprofen");
    expect(sentTo("DELETE health/medications/1")).toEqual([]);
  });

  it("goes back to the list, which no longer has it", async () => {
    await openOne();
    answers("DELETE health/medications/1", () => {
      answers("GET health/medications", [200, []]);
      return [200, { ok: true }];
    });
    await press("Remove");
    await press("Remove it for good");
    expect(words().split("\n")[0]).toBe("Medications");
    expect(words()).not.toContain("Ibuprofen");
  });

  it("only says that it is gone if that is certain", async () => {
    await openOne();
    answers("DELETE health/medications/1", "lost");
    await press("Remove");
    await press("Remove it for good");
    expect(words()).toContain("It was still here when we looked just now");
    answers("GET health/medications/1", [404, {}]);
    await press("Look again");
    expect(words().split("\n")[0]).toBe("Medications");
  });

  it("a record that isn't there any more says so", async () => {
    await openOne();
    answers("GET health/medications/1", [404, {}]);
    await comeBack();
    expect(words()).toContain("This record isn't here any more. It was removed.");
  });
});

describe("a medication", () => {
  it("can be marked as completed, today or on the day that they say", async () => {
    has("medications", ibuprofen());
    await open(MEDICATIONS);
    await press("Ibuprofen");
    await press("Mark as completed");
    // Where the message is, below the head: going to it would leave the head out of view.
    moved.y = 260;
    answers("PATCH health/medications/1", (body) => {
      has("medications", ibuprofen({ ...body, updatedAt: LATER }));
      return [200, ibuprofen(body)];
    });
    await press("Save");
    expect(sentTo("PATCH health/medications/1")[0]).toMatchObject({
      status: "completed",
      stopDate: { value: todayHere(), precision: "day" },
      ifUpdatedAt: CREATED,
    });
    // Below the head, which has changed, and before the facts.
    expect(words()).toMatch(
      /200 mg · Completed\nIt's marked as completed\.\nDo you take this now\?/,
    );
    expect(moved.scrolledTo.at(-1)).toBe(0);
    expect(words()).toContain("\nWhen you stopped\n");
    expect(isThere("Mark as completed")).toBe(false);
  });

  it("says when they stopped or will stop only if it is known which", async () => {
    const page = async (status: string, value: string, precision: string) => {
      const one = ibuprofen({ status, stopDate: { value, precision } });
      await openOne("medications", "medications", one);
      return words();
    };
    expect(await page("active", "2999-01-01", "day")).toContain("\nWhen you will stop\n");
    // Nobody said that they stopped. The day may only have been planned.
    for (const status of ["active", "unknown", "paused"]) {
      const over = await page(status, "2020", "year");
      expect(over).toContain("\nWhen you stopped, or will stop\n");
    }
    expect(await page("completed", "2020", "year")).toContain("\nWhen you stopped\n");
    const thisYear = todayHere().slice(0, 4);
    expect(await page("active", thisYear, "year")).toContain("\nWhen you stopped, or will stop\n");
    expect(await page("stopped", thisYear, "year")).toContain("\nWhen you stopped\n");
  });

  describe("of which nobody knows if it was marked as completed", () => {
    const PATH = "health/medications/1";
    const QUESTION = "When did you stop taking it?";
    const ask = async () => {
      has("medications", ibuprofen());
      await open(MEDICATIONS);
      await press("Ibuprofen");
      await press("Mark as completed");
    };

    it("says so, stays open, and is only done once that is certain", async () => {
      await ask();
      answers(`PATCH ${PATH}`, "lost");
      expect(isThere("Look again")).toBe(false);
      await press("Save");
      expect(words()).toContain(t("en", "record.completeNotYet"));
      expect(words()).toContain(QUESTION);
      expect(words()).not.toContain("It's marked as completed.");

      // Looking can fail too, and then they know even less.
      const { api } = await import("./server");
      const get = vi.spyOn(api, "getMedication").mockRejectedValue(new TypeError("no network"));
      await press("Look again");
      get.mockRestore();
      expect(words()).toContain(t("en", "record.completeUnsure"));
      expect(words()).toContain(QUESTION);

      const stopDate = { value: todayHere(), precision: "day" };
      has("medications", ibuprofen({ status: "completed", stopDate, updatedAt: LATER }));
      await press("Look again");
      expect(words()).toContain("It's marked as completed.");
      expect(words()).not.toContain(QUESTION);
      expect(isThere("Look again")).toBe(false);
      expect(isThere("Mark as completed")).toBe(false);
      // It only looked, and sent nothing a second time.
      expect(sentTo(`PATCH ${PATH}`)).toHaveLength(1);
    });

    it("says something else if it was refused, with nothing to look for", async () => {
      await ask();
      answers(`PATCH ${PATH}`, [403, {}]);
      await press("Save");
      expect(words()).toContain(t("en", "record.completeFailed"));
      expect(words()).toContain(QUESTION);
      expect(isThere("Look again")).toBe(false);
      expect(isThere("Save")).toBe(true);
    });
  });

  it("gets a name from the care team, and its phone number can be called", async () => {
    const member = { id: "c", name: "Dr. Grey", role: "GP", phone: "020 7946 0958" };
    answers("GET health/care-team", [200, [{ ...member, practice: null, address: null }]]);
    has("medications", ibuprofen({ prescriber: "Dr. Grey" }));
    await open(MEDICATIONS);
    await press("Ibuprofen");
    const called = vi.spyOn(Linking, "openURL");
    await press("Call 020 7946 0958");
    expect(called).toHaveBeenCalledExactlyOnceWith("tel:02079460958");
    await goBack();
    await press("Add a medication");
    await press("How, why and who");
    await press("Choose from your care team: Who prescribed it");
    await press("Dr. Grey, GP");
    expect(field("Who prescribed it").props.value).toBe("Dr. Grey");
  });

  it("offers pharmacies last for who prescribed it, and first for the pharmacy", async () => {
    const one = (id: string, name: string, role: string | null) => ({
      id,
      name,
      role,
      phone: null,
    });
    const team = [one("a", "River Pharmacy", null), one("b", "Dr. Grey", "GP")];
    answers("GET health/care-team", [200, team]);
    await show(<AddRecordScreen {...at("medications", "")} />);
    await press("How, why and who");
    await press("Choose from your care team: Who prescribed it");
    expect(words()).toMatch(/Dr\. Grey[^]*River Pharmacy/);
    await press("Dr. Grey, GP");
    await press("Choose from your care team: Pharmacy");
    expect(words()).toMatch(/River Pharmacy[^]*Dr\. Grey/);
  });
});

describe("a visit", () => {
  const VISITS = "Visits";
  const visit = (some: object) =>
    record({ type: "dental", status: "planned", startTimePrecision: "day", reason: null, ...some });

  it("that comes first stands first, and its day is not in one line with the reason", async () => {
    const reason = "Yearly checkup and thyroid levels";
    answers("GET health/visits", [
      200,
      [
        visit({ id: "1", startTime: "2999-02-03T00:00:00.000Z" }),
        visit({ id: "2", type: "specialist", startTime: "2999-01-12T00:00:00.000Z", reason }),
        visit({ id: "3", type: "vision", startTime: null }),
        visit({
          id: "4",
          type: "therapy",
          status: "finished",
          startTime: "2020-05-01T00:00:00.000Z",
        }),
        visit({
          id: "5",
          type: "other",
          status: "cancelled",
          startTime: "2019-05-01T00:00:00.000Z",
        }),
      ],
    ]);
    await open(VISITS);
    expect(words()).toMatch(/Specialist[^]*Dentist[^]*Eye care[^]*Therapy[^]*Something else/);
    expect(words()).toContain(`Specialist\n12 January 2999\n${reason}\nPlanned`);
    expect(words()).toContain("1 May 2019 · Canceled\n");
  });

  it("that was canceled says so first if its day and time are long", async () => {
    const canceled = { type: "other", status: "cancelled", startTimePrecision: "time" };
    answers("GET health/visits", [
      200,
      [
        visit({ ...canceled, id: "1", reason: "Cleaning", startTime: "2020-09-17T11:15:00.000Z" }),
        visit({ ...canceled, id: "2", reason: "Cleaning", startTime: "2019-05-01T11:15:00.000Z" }),
      ],
    ]);
    await open(VISITS);
    // Behind so long a time it would be alone in the next line.
    expect(words()).toMatch(/\nCanceled · 17 September 2020 at \d\d:\d\d\nCleaning\n/);
    expect(words()).toMatch(/\n1 May 2019 at \d\d:\d\d · Canceled\nCleaning\n/);
  });

  it("that was entered by mistake says so before all else", async () => {
    const wrong = { status: "entered_in_error", startTime: "2020-05-01T00:00:00.000Z" };
    has("visits", visit({ ...wrong, reason: "Cleaning" }));
    await open(VISITS);
    expect(words()).toContain("Dentist\nEntered by mistake\n1 May 2020\nCleaning\n");
  });

  it("cuts a long reason at a word in the list, and has all of it on its page", async () => {
    const reason = "Headaches in the morning ".repeat(8).trim();
    has("visits", visit({ startTime: null, reason }));
    await open(VISITS);
    expect(words()).toMatch(/\nHeadaches in the morning [^\n]{20,60}[a-z]…\n/);
    expect(words()).not.toContain(reason);
    await openOne("visits", "visits", visit({ startTime: null, reason }));
    expect(words()).toContain(reason);
  });

  it("asks nothing about itself on its page, and claims nothing that isn't known", async () => {
    const page = async (status: string, startTime: string) => {
      const some = { status, startTime, reason: "Cleaning", providerName: "Dr. Grey" };
      await openOne("visits", "visits", visit(some));
      return words();
    };
    const coming = await page("planned", "2999-01-01T00:00:00.000Z");
    expect(coming).toContain("Why you're going\nCleaning\nWho you're seeing\nDr. Grey");
    const over = await page("finished", "2020-01-01T00:00:00.000Z");
    expect(over).toContain("Why you went\nCleaning\nWho you saw\nDr. Grey");
    // Planned for a day that is over, and canceled: nobody said that it took place.
    for (const status of ["planned", "cancelled"]) {
      const unclear = await page(status, "2020-01-01T00:00:00.000Z");
      expect(unclear).toContain("Reason for the visit\nCleaning\nDoctor or other person\nDr. Grey");
    }
  });

  const time = async () => {
    await press("Add a visit");
    await type("When it is, or when it began: Year", "2024");
    await type("When it is, or when it began: Month", "3");
    await type("When it is, or when it began: Day", "4");
  };

  it("has a time on the clock of their country", async () => {
    answers("POST health/visits", (body) => [201, record(body)]);
    await open(VISITS);
    await time();
    // Great Britain has 24 hours.
    expect(isThere("When it is, or when it began: AM or PM: PM")).toBe(false);
    await type("When it is, or when it began: Hour", "14");
    await type("When it is, or when it began: Minute", "30");
    await press("Kind of visit: By video or phone");
    await press("Save");
    const [body] = sentTo("POST health/visits");
    expect(String(body?.startTime)).toMatch(/^2024-03-04T14:30/);
    expect(body?.startTimePrecision).toBe("time");
  });

  it("has AM and PM as high as the fields beside them", async () => {
    await show(<MainNavigator />, { country: "US" });
    await press("Records");
    await press(VISITS);
    await time();
    const highOf = (look: unknown) => StyleSheet.flatten(look as object) as { minHeight?: number };
    const hour = field("When it is, or when it began: Hour").props.style;
    const pm = button("When it is, or when it began: AM or PM: PM").props.style({ pressed: false });
    expect(highOf(pm).minHeight).toBe(highOf(hour).minHeight);
  });

  it("asks for AM or PM where the clock has them", async () => {
    await show(<MainNavigator />, { country: "US" });
    await press("Records");
    await press(VISITS);
    await time();
    await type("When it is, or when it began: Hour", "2");
    await type("When it is, or when it began: Minute", "30");
    // The time belongs to the date, and "I don't know" is an answer in place of both.
    expect(words()).toMatch(/Hour\nMinute\nAM\nPM\nI don't know\n/);
    await press("When it is, or when it began: AM or PM: PM");
    expect(
      button("When it is, or when it began: AM or PM: PM").props.accessibilityState.checked,
    ).toBe(true);
  });
});

describe("one line of a list", () => {
  const peanuts = (some: object = {}) =>
    record({ name: "Peanuts", allergen: "Peanuts", severity: "severe", reaction: "Rash", ...some });

  it("has one tag for a severe allergy, and keeps all else in words", async () => {
    answers("GET health/allergies", [
      200,
      [
        peanuts(),
        peanuts({ id: "2", allergen: "Bees", severity: "anaphylaxis", reaction: null }),
        peanuts({ id: "3", allergen: "Pollen", severity: "mild" }),
      ],
    ]);
    await open("Allergies");
    expect(button("Peanuts, Rash, Severe")).toBeTruthy();
    expect(button("Bees, Life-threatening")).toBeTruthy();
    expect(button("Pollen, Mild · Rash")).toBeTruthy();
    expect(words()).not.toContain("added by you");
  });

  it("has one tag for a visit that is planned", async () => {
    has("visits", record({ type: "dental", status: "planned", startTime: null, reason: null }));
    await open("Visits");
    expect(button("Dentist, Planned")).toBeTruthy();
    expect(words().match(/planned/gi)).toHaveLength(1);
  });

  it("gives no tag to an allergy that a doctor ruled out", async () => {
    has("allergies", peanuts({ verificationStatus: "refuted" }));
    await open("Allergies");
    const [row] = root().findAll(
      (node) =>
        String(node.type) === "Pressable" &&
        String(node.props.accessibilityLabel).startsWith("Peanuts"),
    );
    expect(row?.props.accessibilityLabel).toMatch(/Severe/);
    expect(row?.props.accessibilityLabel).not.toMatch(/, Severe$/);
    // That comes before all else.
    expect(row?.props.accessibilityLabel).toMatch(/^Peanuts, Ruled out, /);
  });

  it("begins the page of an allergy with what happens, and says how severe it is once", async () => {
    const wasps = { allergyType: "environment", firstObserved: null };
    await openOne("allergies", "allergies", peanuts(wasps));
    expect(words()).toMatch(/Peanuts\nSevere\nWhat happens\nRash\nDo you have this now\?\nYes\n/);
    expect(words()).toContain("Type\nSomething around you\n");
    expect(words()).not.toContain("How severe it is");
    // This one says more than the tag.
    await openOne("allergies", "allergies", peanuts({ ...wasps, severity: "anaphylaxis" }));
    expect(words()).toContain("Rash\nHow severe it is\nLife-threatening (anaphylaxis)\n");
    // And a value that was changed is never only in the tag.
    const originalValues = { severity: "mild" };
    await openOne("allergies", "allergies", peanuts({ ...wasps, originalValues }));
    expect(words()).toContain("How severe it is\nSevere\nBefore you changed it: Mild");
  });

  it("never leaves its state alone in a line, or where a long text is cut", async () => {
    const reaction = "Rash as a small child";
    answers("GET health/allergies", [
      200,
      [
        peanuts({ allergen: "Egg", severity: "mild", reaction, status: "resolved" }),
        peanuts({
          ...{ id: "2", allergen: "Milk", severity: null, status: "resolved" },
          reaction: "Stomach pain for some hours each time",
        }),
        peanuts({ id: "3", allergen: "Bees", severity: "severe", reaction, status: "resolved" }),
      ],
    ]);
    await open("Allergies");
    expect(button("Egg, Mild · Resolved · Rash as a small child")).toBeTruthy();
    expect(button("Milk, Resolved · Stomach pain for some hours each time")).toBeTruthy();
    expect(button("Bees, Rash as a small child · Resolved, Severe")).toBeTruthy();
    await close();
    const frequencyText = "Three times a day with food";
    has("medications", ibuprofen({ status: "completed", frequencyText }));
    await open(MEDICATIONS);
    expect(button("Ibuprofen, Completed · 200 mg · Three times a day with food")).toBeTruthy();
  });

  it("gives each part a line of its own with large text", async () => {
    has("medications", ibuprofen({ status: "completed", frequencyText: "Twice a day" }));
    await open(MEDICATIONS);
    expect(words()).toContain("Ibuprofen\n200 mg · Twice a day · Completed\n");
    await setPhone({ width: 360, height: 740, fontScale: 2 });
    expect(words()).toContain("Ibuprofen\n200 mg\nTwice a day\nCompleted\n");
  });
});

describe("the page of a record", () => {
  const changed = asthma({
    ...{ source: "fhir_import", changedByUser: true, severity: "severe", notes: "Cold air" },
    originalValues: { severity: "mild", notes: null },
  });

  it("has its name as the only title, and ends with who added it", async () => {
    await openOne("conditions", "conditions", asthma({ notes: "Cold air" }));
    expect(titles()).toEqual(["Asthma"]);
    expect(words()).toMatch(/^Asthma\nMild\n/);
    expect(words()).toMatch(/Notes\nCold air\n/);
    expect(words()).toMatch(/You added this on 2 January 2026\.\n$/);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("has an edge around its tag, which has nearly the ground of the head", async () => {
    const bees = record({ allergen: "Bees", severity: "severe", reaction: null });
    await openOne("allergies", "allergies", bees);
    const edges = root().findAll(
      (node) =>
        String(node.type) === "View" &&
        [node.props.style].flat(5).some((style) => style?.borderColor === "#A03A4A"),
    );
    expect(edges).toHaveLength(1);
    expect(edges[0]?.findAll((node) => node.props.children === "Severe")).not.toHaveLength(0);
  });

  it("always shows what a value was before they changed it", async () => {
    await openOne("conditions", "conditions", changed);
    expect(words()).toContain("Severe\nBefore you changed it: Mild");
    expect(words()).toContain("Cold air\nBefore you changed it: nothing");
    expect(words()).toMatch(/Added 2 January 2026\n$/);
    expect(words()).not.toContain("You added this");
  });

  it("says if it can't be loaded, and keeps what it has if that is only later", async () => {
    answers("GET health/conditions", [200, [asthma()]]);
    answers("GET health/conditions/1", [403, {}]);
    await open(CONDITIONS);
    await press("Asthma, Mild");
    expect(words()).not.toMatch(/isn't here|can't find/);
    answers("GET health/conditions/1", [200, asthma()]);
    await press("Try again");
    expect(titles()).toEqual(["Asthma"]);
    expect(words()).not.toContain(t("en", "phone.ui.maybeOld"));
    const { api } = await import("./server");
    const get = vi.spyOn(api, "getCondition").mockRejectedValue(new TypeError("no network"));
    await comeBack();
    get.mockRestore();
    expect(words()).toContain("Asthma");
    expect(words()).toContain(t("en", "phone.ui.maybeOld"));
  });

  it("has its state in the line below its name", async () => {
    await openOne("conditions", "conditions", asthma({ status: "resolved" }));
    expect(words()).toMatch(/^Asthma\nMild · Resolved\n/);
    await openOne("conditions", "conditions", asthma({ status: "resolved", severity: null }));
    expect(words()).toMatch(/^Asthma\nResolved\n/);
  });

  it("has a phone number in one line above its button with very large text", async () => {
    const member = { id: "c", name: "Dr. Grey", role: "GP", phone: "+1 555 010 0142" };
    answers("GET health/care-team", [200, [{ ...member, practice: null, address: null }]]);
    await openOne("medications", "medications", ibuprofen({ prescriber: "Dr. Grey" }));
    expect(words()).toContain("GP\nCall +1 555 010 0142\n");
    const number = () =>
      root()
        .findAll((node) => String(node.type) === "Text")
        .flatMap(({ props }) => props.children)
        .filter((text) => typeof text === "string" && text.startsWith("+1"));
    await setPhone({ width: 360, height: 740, fontScale: 2 });
    expect(words()).toContain("GP\n+1 555 010 0142\nCall\n");
    expect(number()).toEqual(["+1\u00a0555\u00a0010\u00a00142"]);
    // It has no room in one line there, so only its end stays together.
    await setPhone({ width: 360, height: 740, fontScale: 3 });
    expect(number()).toEqual(["+1 555 010\u00a00142"]);
    const called = vi.spyOn(Linking, "openURL");
    await press("Call +1 555 010 0142");
    expect(called).toHaveBeenCalledWith("tel:+15550100142");
  });

  it("doesn't ask whether to remove what may be gone already", async () => {
    await openOne("conditions", "conditions", asthma());
    answers("DELETE health/conditions/1", "lost");
    await press("Remove");
    const { api } = await import("./server");
    const get = vi.spyOn(api, "getCondition").mockRejectedValue(new TypeError("no network"));
    await press("Remove it for good");
    expect(words()).toContain("Is it gone?\nWe don't know if it was removed.");
    expect(words()).not.toContain("Remove this record?");
    // It is still there, so the question is the first one again.
    get.mockRestore();
    await press("Look again");
    expect(words()).toContain("Remove this record?\nIt's deleted for good.");
    expect(words()).not.toContain("Is it gone?");
  });

  it("has a title that fits, while nobody knows, where a page deletes and doesn't remove", async () => {
    const lost = () => Promise.reject(new TypeError("no network"));
    const deletes = {
      open: "journal.delete",
      title: "journal.delete.title",
      yes: "journal.delete.yes",
      unsure: "journal.delete.unsure",
    } as const;
    await show(<Removal words={deletes} remove={lost} look={lost} onGone={vi.fn()} />);
    await press("Delete");
    await press("Delete it for good");
    expect(words()).toContain("Is it gone?\nWe don't know if it was deleted.");
    expect(words()).not.toContain("Delete this check-in?");
    expect(words()).not.toMatch(/remove/i);
  });

  it("has the number in words if the phone can't call", async () => {
    const member = { id: "c", name: "Dr. Grey", role: "GP", phone: "020 7946 0958" };
    answers("GET health/care-team", [200, [{ ...member, practice: null, address: null }]]);
    await openOne("medications", "medications", ibuprofen({ prescriber: "Dr. Grey" }));
    vi.spyOn(Linking, "openURL").mockRejectedValueOnce(new Error("nothing to call with"));
    await press("Call 020 7946 0958");
    expect(words()).toContain("Your phone couldn't start the call. The number is 020 7946 0958.");
  });

  it("can be used on a small phone with text twice as large", async () => {
    await openOne("conditions", "conditions", changed);
    const before = words();
    await setPhone({ width: 360, height: 740, fontScale: 2 });
    expect(words()).toBe(before);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

describe("a lab result", () => {
  const result = (some: object) =>
    record({ id: "7", name: "Test", status: "final", unit: null, value: null, ...some });

  it.each(["5.10", "<0,5", "120/80", "1:40", "≥ 3.0", "1.2.3 (see note)"])(
    "leads with exactly what they typed: %s",
    async (value) => {
      await openOne("results", "lab-results", result({ value, unit: "mg/L" }));
      expect(words()).toMatch(/^Test\n/);
      expect(words().split("\n")).toContain(`${value} mg/L`);
      expect(everything()).toContain(`Result, ${value} mg/L`);
      // It is not a title, and stands there once.
      expect(titles()).toEqual(["Test"]);
      expect(words().split(value)).toHaveLength(2);
    },
  );

  it.each(["Not detected", "Not enough blood"])("has no unit behind words: %s", async (value) => {
    await openOne("results", "lab-results", result({ value, unit: "mIU/L" }));
    expect(words().split("\n")).toContain(value);
    expect(everything()).toContain(`Result, ${value}`);
    expect(`${words()}${everything()}`).not.toContain("mIU/L");
  });

  it("has what the lab says as it is, and what it was before", async () => {
    const lab = { referenceRange: "0 to 5", flag: "high", originalValues: { value: "5.0" } };
    await openOne("results", "lab-results", result({ value: "5.1", changedByUser: true, ...lab }));
    expect(words()).toMatch(/5\.1\nBefore you changed it: 5\.0\nThe lab's range\n0 to 5/);
  });

  it("has no value to lead with if there is none", async () => {
    await openOne("results", "lab-results", result({ notes: "Lost at the lab" }));
    expect(words()).not.toContain("\nResult\n");
    expect(words()).toContain("Lost at the lab");
  });
});

describe("the header, once the name on the page has moved away", () => {
  const header = () =>
    root()
      .findAll((node) => String(node.type) === "HeaderBar")
      .at(-1)?.props.title;
  const page = () =>
    root()
      .findAll((node) => String(node.type) === "ScrollView")
      .at(-1);
  async function scrollAway() {
    await act(async () => {
      moved.y = 60;
      page()?.props.onContentSizeChange();
    });
    await act(async () => page()?.props.onScroll({ nativeEvent: { contentOffset: { y: 200 } } }));
  }
  afterEach(() => {
    moved.y = 0;
  });

  it("says the name of the record", async () => {
    has("conditions", asthma());
    await open(CONDITIONS);
    await press("Asthma, Mild");
    expect(header()).toBe("");
    await scrollAway();
    expect(header()).toBe("Asthma");
  });

  it("never says the name of a sensitive one, also while it is shown", async () => {
    has("conditions", asthma({ name: "Secretitis", sensitivity: "sensitive" }));
    await open(CONDITIONS);
    await press("Sensitive condition, Added 2 January 2026");
    await press("Show");
    expect(words()).toContain("Secretitis");
    await scrollAway();
    expect(header()).toBe("Condition");
  });
});

describe("a covered record leaks nothing", () => {
  const HUSH = /Secretitis|Hush|Dr\. Quiet|severe/i;
  const SECRET = ibuprofen({
    ...{ name: "Secretitis", notes: "Hush", reason: "Hush", prescriber: "Dr. Quiet" },
    ...{ doseText: "Hush 5 mg", sensitivity: "sensitive" },
  });
  beforeEach(() => has("medications", SECRET));

  it("in the header, in a fold, in a sheet or to a screen reader", async () => {
    const said = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
    await open(MEDICATIONS);
    expect(everything()).not.toMatch(HUSH);
    await press("Sensitive medication, Added 2 January 2026");
    expect(everything()).not.toMatch(HUSH);
    expect(titles()).toEqual(["Sensitive medication"]);

    // The question before it is removed doesn't name it, and goes with the page.
    await press("Show, Sensitive medication");
    expect(everything()).toMatch(HUSH);
    await press("Remove");
    expect(words()).toContain("Remove this record?");
    await comeBack();
    expect(everything()).not.toMatch(HUSH);
    expect(words()).not.toContain("Remove this record?");

    // The summary of a fold says what is in it, so the folds go too.
    await press("Show");
    await press("Change");
    expect(button("Notes, Hush")).toBeTruthy();
    await comeBack();
    expect(everything()).not.toMatch(HUSH);
    expect(isThere("Save")).toBe(false);
    expect(JSON.stringify(said.mock.calls)).not.toMatch(HUSH);
  });

  it("and can be hidden from anywhere on its page", async () => {
    await openOne("medications", "medications", SECRET);
    await press("Show");
    const hides = () =>
      root().findAll(
        (node) => String(node.type) === "Pressable" && node.props.accessibilityLabel === "Hide",
      );
    expect(hides()).toHaveLength(1);
    const [page] = root().findAll((node) => String(node.type) === "ScrollView");
    const scroll = (y: number) =>
      act(async () => page?.props.onScroll({ nativeEvent: { contentOffset: { y } } }));
    const [head] = root().findAll(
      (node) => String(node.type) === "View" && Boolean(node.props.onLayout) && hasHide(node),
    );
    await act(async () =>
      headOf(head).props.onLayout({ nativeEvent: { layout: { y: 0, height: 200 } } }),
    );
    await scroll(100);
    expect(hides()).toHaveLength(1);
    await scroll(300);
    expect(hides()).toHaveLength(2);
    await act(async () => hides().at(-1)?.props.onPress());
    expect(everything()).not.toMatch(HUSH);
    await press("Show");
    expect(hides()).toHaveLength(1);
  });

  it("and has Hide in view after it was marked as completed", async () => {
    await openOne("medications", "medications", SECRET);
    await press("Show");
    await press("Mark as completed");
    moved.y = 260;
    const completed = { ...SECRET, status: "completed", updatedAt: LATER };
    answers("PATCH health/medications/1", () => {
      has("medications", completed);
      return [200, completed];
    });
    await press("Save");
    expect(words()).toContain("Hide\nSecretitis\n");
    expect(words()).toContain("Completed\nIt's marked as completed.\n");
    // All of the head is there, with Hide in it.
    expect(moved.scrolledTo.at(-1)).toBe(0);
    // After it was covered, that is long ago.
    await press("Hide");
    expect(words()).not.toContain("It's marked as completed.");
    await press("Show");
    expect(words()).not.toContain("It's marked as completed.");
  });
  const hasHide = (node: ReactTestInstance) =>
    node.findAll(({ props }) => props.accessibilityLabel === "Hide").length > 0;
  /** The innermost part that is measured. */
  function headOf(node: ReactTestInstance | undefined): ReactTestInstance {
    const inner = node
      ?.findAll(
        (one) =>
          one !== node &&
          String(one.type) === "View" &&
          Boolean(one.props.onLayout) &&
          hasHide(one),
      )
      .at(-1);
    return (inner ?? node) as ReactTestInstance;
  }
});

describe("a form", () => {
  it("keeps what two fields say before it is drawn again", async () => {
    await show(<AddRecordScreen {...at("medications", "")} />);
    await type("Name", "Ibuprofen");
    await typeAtOnce(["Name", "Ibuprofen forte"], ["Dose", "2"]);
    expect([field("Name").props.value, field("Dose").props.value]).toEqual([
      "Ibuprofen forte",
      "2",
    ]);
  });

  const add = (kind: RecordKind) => show(<AddRecordScreen {...at(kind, "")} />);

  it.each(["conditions", "medications", "allergies", "vaccines", "visits", "results"] as const)(
    "has the switch for sensitive ones always in sight, and every field: %s",
    async (kind) => {
      await add(kind);
      expect(titles()).toHaveLength(1);
      expect(button("Sensitive")).toBeTruthy();
      const folds = root().findAll(
        (node) =>
          String(node.type) === "Pressable" &&
          typeof node.props.accessibilityState?.expanded === "boolean",
      );
      expect(folds.length).toBeGreaterThan(0);
      expect(folds.every(({ props }) => props.accessibilityState.expanded === false)).toBe(true);
      for (const { props } of folds) await act(async () => props.onPress());
      // eslint-disable-next-line security/detect-object-injection -- one of six names
      for (const { label } of RECORD_FIELDS[kind]) {
        expect(everything()).toContain(t("en", label).replace(/ \(.*\)$/, ""));
      }
      await setPhone({ width: 360, height: 740, fontScale: 2 });
      expect(pressablesWithoutNameOrRoom()).toEqual([]);
    },
  );

  it("names the field that is wrong at the button, and goes to it", async () => {
    await add("conditions");
    await press("Save");
    expect(words().split("\nWrite a name.")).toHaveLength(3);
    expect(moved.focused).toEqual(["Name"]);
    expect(moved.scrolledTo).toHaveLength(1);
  });

  it("opens the fold in which something is wrong", async () => {
    await add("medications");
    await type("Name", "Ibuprofen");
    await press("Since when");
    await type("When you started: Month", "3");
    await press("Since when");
    expect(() => field("When you started: Month")).toThrow();
    // The fold says what is in it, also if it isn't finished.
    expect(button("Since when, Check the date")).toBeTruthy();
    await press("Save");
    expect(sentTo("POST health/medications")).toEqual([]);
    expect(words()).toMatch(/\nWhen you started: Add the year/);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 80)));
    expect(field("When you started: Month").props.value).toBe("3");
    expect(moved.focused.at(-1)).toMatch(/^When you started/);
  });

  describe("with a wrong time", () => {
    const WHEN = "When it is, or when it began";
    const WRONG = "That isn't a time. Check the hour and the minutes.";
    const NOT_WHOLE = "This isn't filled in completely. Fill in all of it, or empty it.";
    const fill = async (question: string, parts: Record<string, string>) => {
      for (const [part, text] of Object.entries(parts)) await type(`${question}: ${part}`, text);
    };
    const DAY = { Year: "2024", Month: "3", Day: "4" };
    const isRed = (label: string) =>
      [field(label).props.style].flat(5).some((style) => style?.borderColor === "#B91C1C");
    const PARTS = ["Year", "Month", "Day", "Hour", "Minute"];
    const redOf = (question: string) => PARTS.filter((part) => isRed(`${question}: ${part}`));

    it.each([
      ["Hour", { Hour: "25", Minute: "30" }, WRONG],
      ["Minute", { Hour: "14", Minute: "75" }, WRONG],
      ["Minute", { Hour: "14" }, NOT_WHOLE],
    ])("goes to the %s, and says it below the time: %o", async (part, time, problem) => {
      await add("visits");
      await press("Kind of visit: Specialist");
      await fill(WHEN, { ...DAY, ...time });
      moved.focused = [];
      await press("Save");
      expect(sentTo("POST health/visits")).toEqual([]);
      expect(moved.focused).toEqual([`${WHEN}: ${part}`]);
      expect(moved.scrolledTo).toHaveLength(1);
      expect(redOf(WHEN)).toEqual([part]);
      expect(field(`${WHEN}: ${part}`).props.accessibilityHint).toBe(problem);
      // Below the hour and the minutes, and at the button.
      expect(words().indexOf(problem)).toBeGreaterThan(words().indexOf("Minute"));
      expect(words()).toContain(`${WHEN}: ${problem}`);
      await type(`${WHEN}: ${part}`, "12");
      expect(words()).not.toContain(problem);
      expect(redOf(WHEN)).toEqual([]);
    });

    describe("on a page that moves", () => {
      const isTime = (node: ReactTestInstance) =>
        String(node.type) === "View" &&
        Boolean(node.props.onFocus) &&
        node.findAll((one) => one.props.accessibilityLabel === `${WHEN}: Hour`).length > 0;
      /** The date stands at 300, the time at 420 with 90, and "I don't know" ends at 560. */
      const places = () => {
        const time = root().findAll(isTime).at(-1)?.props;
        moved.placeOf = (props) =>
          props.onFocus === undefined
            ? // All of it, or the title of the page.
              props.collapsable === false
              ? [300, 260]
              : [0, 40]
            : props.style === time?.style
              ? [420, 90]
              : [300, 110];
      };
      const page = () => root().find(({ type }) => String(type) === "ScrollView");
      const seen = (height: number) =>
        act(async () => page().props.onLayout({ nativeEvent: { layout: { height } } }));

      it("goes to the question, if it has room with the time below it", async () => {
        for (const [height, to] of [
          [340, 300 - 12],
          [200, 420 - 12],
        ] as const) {
          await add("visits");
          await press("Kind of visit: Specialist");
          await fill(WHEN, { ...DAY, Hour: "25", Minute: "30" });
          places();
          await seen(height);
          await press("Save");
          expect(moved.scrolledTo.at(-1)).toBe(to);
          await press("Throw away what I typed");
        }
      });

      it("stays at the time once they type there, and not at the date", async () => {
        await add("visits");
        places();
        sayTyping(true);
        await seen(160);
        const date = root()
          .findAll(({ type, props }) => String(type) === "View" && Boolean(props.onFocus))
          .find(
            (node) =>
              !isTime(node) &&
              node.findAll(({ props }) => props.accessibilityLabel === `${WHEN}: Year`).length > 0,
          );
        await act(async () => date?.props.onFocus());
        await act(async () => root().findAll(isTime).at(-1)?.props.onFocus());
        moved.scrolledTo = [];
        await act(async () => page().props.onScroll({ nativeEvent: { contentOffset: { y: 0 } } }));
        await act(async () => page().props.onContentSizeChange());
        // The time and what stands below it, as far as there is room.
        expect(moved.scrolledTo).toEqual([420 - 12]);
      });
    });

    it("goes to the date if that is what is wrong", async () => {
      await add("visits");
      await press("Kind of visit: Specialist");
      await fill(WHEN, { Month: "3", Day: "4", Hour: "14", Minute: "30" });
      moved.focused = [];
      await press("Save");
      expect(moved.focused).toEqual([`${WHEN}: Year`]);
      expect(redOf(WHEN)).toEqual(["Year"]);
    });

    it("reads aloud that AM or PM is missing, which nobody types", async () => {
      await show(<AddRecordScreen {...at("visits", "")} />, { country: "US" });
      await press("Kind of visit: Specialist");
      await fill(WHEN, { ...DAY, Hour: "2", Minute: "30" });
      const read = vi.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
      moved.focused = [];
      await press("Save");
      expect(moved.focused).toEqual([]);
      expect(moved.scrolledTo).toHaveLength(1);
      expect(read).toHaveBeenCalledOnce();
      const { says } = read.mock.calls[0]?.[0] as unknown as {
        says: ReactElement<{ text: string }>;
      };
      expect(says.props.text).toBe(NOT_WHOLE);
      expect(redOf(WHEN)).toEqual([]);
    });

    it("opens the fold with the end of the visit, and goes to its hour", async () => {
      await add("visits");
      await press("Kind of visit: Specialist");
      await press("More details");
      const END = t("en", "field.endTime").replace(/ \(.*\)$/, "");
      await fill(END, { ...DAY, Hour: "25", Minute: "30" });
      await press("More details");
      expect(() => field(`${END}: Hour`)).toThrow();
      moved.focused = [];
      await press("Save");
      await act(async () => new Promise((resolve) => setTimeout(resolve, 80)));
      expect(moved.focused).toEqual([`${END}: Hour`]);
      expect(redOf(END)).toEqual(["Hour"]);
    });
  });

  it("says in a fold what is in it, and never leaves out that something has ended", async () => {
    const full = ibuprofen({
      ...{ route: "By mouth", reason: "Headache", prescriber: "Dr. Grey", pharmacy: "Corner shop" },
      startDate: { value: "2019", precision: "year" },
      stopDate: { value: "2020-03", precision: "month" },
      notes: "One in the morning and one in the evening, with food",
    });
    answers("GET health/medications/1", [200, full]);
    await show(<EditRecordScreen {...at("medications", "1")} />);
    expect(button("Since when, 2019 · Until March 2020")).toBeTruthy();
    expect(button("How, why and who, 4 filled in")).toBeTruthy();
    // A bare "Yes" would say nothing there.
    answers("GET health/allergies/1", [200, record({ allergen: "Bees", allergyType: "food" })]);
    await show(<EditRecordScreen {...at("allergies", "1")} />);
    expect(button("Since when").props.accessibilityLabel).toBe("Since when");
    answers("GET health/medications/1", [200, { ...full, prescriber: null, reason: null }]);
    await show(<EditRecordScreen {...at("medications", "1")} />);
    expect(button("How, why and who, By mouth · Corner shop")).toBeTruthy();
    expect(button("Notes, One in the morning and one in the eveni…")).toBeTruthy();
  });

  it("says so if the record can't be loaded or isn't there, with nothing to save", async () => {
    answers("GET health/conditions/1", [403, {}]);
    await show(<EditRecordScreen {...at("conditions", "1")} />);
    expect(isThere("Try again")).toBe(true);
    expect(isThere("Save")).toBe(false);
    answers("GET health/conditions/1", [404, {}]);
    await press("Try again");
    expect(isThere("Save")).toBe(false);
    expect(words()).toContain("We can't find this record");
  });
});
