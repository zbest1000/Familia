// The health records on the phone, from the list to the forms, with the real client behind them.

import { todayHere } from "@familia/domain";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MainNavigator } from "../src/navigation/MainNavigator";

import {
  button,
  close,
  comeBack,
  field,
  press,
  pressablesWithoutNameOrRoom,
  show,
  type,
  words,
} from "./helpers";
import { BackHandler, Linking } from "./react-native";
import { answers, forgetAll, sentTo } from "./server";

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
  answers("GET health-profile", [200, { answers: {} }]);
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
const CONDITIONS = "Conditions, What you have now, and what you had before";
const MEDICATIONS = "Medications, What you take now, and what you took before";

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
    expect(words()).toContain("We couldn't load your records. Try again in a moment.");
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
  await press("Lab result, From a blood test or another test");
  await type("Name of the test", "Cholesterol");
  await type("Result", "5.1");
  await press("Save");
  expect(sentTo("POST health/lab-results")[0]).toMatchObject({ name: "Cholesterol", value: "5.1" });
  await press("Look at it");
  expect(words()).toMatch(/^Lab result\n[^]*Cholesterol[^]*5\.1/);
  answers("PATCH health/lab-results/7", (body) => {
    has("lab-results", cholesterol({ ...body, updatedAt: LATER }));
    return [200, cholesterol({ ...body, updatedAt: LATER })];
  });
  await press("Change");
  await type("Result", "4.8");
  await press("Save");
  expect(words()).toMatch(/^Lab result\n[^]*4\.8/);
  answers("DELETE health/lab-results/7", [200, {}]);
  await press("Remove");
  await press("Remove it for good");
  expect(sentTo("DELETE health/lab-results/7")).toHaveLength(1);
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
    await press("Asthma, Mild · added by you");
    await press("Change");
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
    await press("Condition, Something you have now, or had before");
    expect(words().split("\n")[0]).toBe("Condition");
    expect(field("Name")).toBeTruthy();
  });

  it("says what is missing next to the button too, and sends nothing", async () => {
    await openForm();
    await press("Save");
    expect(words()).toMatch(/\nName: .+/);
    expect(sentTo("POST health/conditions")).toEqual([]);
    await type("Name", "Hay fever");
    expect(words()).not.toMatch(/\nName: .+/);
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
      await type("Notes", "Earlier");
      await refuseFrom();
      await press("Change that one");
      expect(words()).toContain("You have earlier changes to that one");
      await press("Back");
      expect(words()).toContain("The first one is saved already");
      await press("Change that one");
      await press("Use what I typed here");
      expect(field("Name").props.value).toBe("Asthma, mild");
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
    await type("Notes", "Worse in spring");
    await press("Save");
    expect(sentTo("PATCH health/conditions/1")).toEqual([
      { notes: "Worse in spring", sensitivity: "standard", ifUpdatedAt: CREATED },
    ]);
    expect(words().split("\n")[0]).toBe("Condition");
    expect(words()).toContain("Worse in spring");
  });

  it("shows what was changed elsewhere, keeps theirs, and saves when they have looked", async () => {
    await openEdit();
    refuse();
    await type("Name", "Asthma since school");
    await press("Save");
    expect(words()).toContain("This record was changed somewhere else while you had it open.");
    expect(field("Name").props.value).toBe("Asthma since school");
    expect(field("Notes").props.value).toBe("From the website");
    await press("Save");
    expect(sentTo("PATCH health/conditions/1").at(-1)).toEqual({
      ...{ name: "Asthma since school", sensitivity: "standard", ifUpdatedAt: LATER },
    });
  });

  it("lets them choose where both changed the same, and saves nothing before", async () => {
    await openEdit();
    refuse();
    await type("Notes", "Mine");
    await press("Save");
    expect(words()).toContain("Saved somewhere else: From the website");
    expect(field("Notes").props.value).toBe("Mine");
    await press("Save");
    expect(words()).toContain("Choose which one to keep.");
    expect(sentTo("PATCH health/conditions/1")).toHaveLength(1);
    await press("Use what was saved, Notes");
    expect(field("Notes").props.value).toBe("From the website");
    expect(words()).not.toContain("Saved somewhere else");
  });

  it("is done if somebody else's change was their own, of which the answer was lost", async () => {
    await openEdit();
    const mine = asthma({ notes: "Mine", updatedAt: LATER });
    answers("PATCH health/conditions/1", [409, { error: "changed_since", current: mine }]);
    has("conditions", mine);
    await type("Notes", "Mine");
    await press("Save");
    expect(words().split("\n")[0]).toBe("Condition");
    expect(words()).toContain("Mine");
  });

  it("that was removed elsewhere can be added again, or let go", async () => {
    await openEdit();
    answers("PATCH health/conditions/1", [404, {}]);
    answers("GET health/conditions/1", [404, {}]);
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
    expect(words()).toContain("It's marked as completed.");
    expect(isThere("Mark as completed")).toBe(false);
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
    await press("Choose from your care team: Who prescribed it");
    await press("Dr. Grey · GP");
    expect(field("Who prescribed it").props.value).toBe("Dr. Grey");
  });
});

describe("a visit", () => {
  const VISITS = "Visits, Appointments and hospital stays";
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

  it("asks for AM or PM where the clock has them", async () => {
    await show(<MainNavigator />, { country: "US" });
    await press("Records");
    await press(VISITS);
    await time();
    await type("When it is, or when it began: Hour", "2");
    await type("When it is, or when it began: Minute", "30");
    await press("When it is, or when it began: AM or PM: PM");
    expect(
      button("When it is, or when it began: AM or PM: PM").props.accessibilityState.checked,
    ).toBe(true);
  });
});
