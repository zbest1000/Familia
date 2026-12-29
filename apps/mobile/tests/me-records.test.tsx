// The care team, insurance, lab results and the timeline.

import { t } from "@familia/copy";
import { Image, Linking } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { momentHere } from "../src/lib/me/timeline";
import { MainNavigator } from "../src/navigation/MainNavigator";
import {
  CareTeamEditScreen,
  CareTeamMemberScreen,
  CareTeamScreen,
} from "../src/screens/me/CareTeamScreens";
import {
  InsuranceCardScreen,
  InsuranceEditScreen,
  InsuranceScreen,
} from "../src/screens/me/InsuranceScreens";
import { ResultScreen, ResultsScreen } from "../src/screens/me/ResultsScreens";
import { TimelineScreen } from "../src/screens/me/TimelineScreen";
import { placesOf } from "../src/screens/me/TrendChart";

import {
  button,
  close,
  comeBack,
  field,
  press,
  pressablesWithoutNameOrRoom,
  root,
  show,
  type,
  words,
} from "./helpers";
import { DETAILS, offline, refuse } from "./me";
import { alone } from "./navigation";

import type { ReactElement } from "react";

const { api, LISTS } = vi.hoisted(() => {
  const LISTS = [
    ...["listConditions", "listMedications", "listAllergies", "listImmunizations", "listVisits"],
    ...["listLabResults", "listMeasurements", "listCheckIns", "listDocuments"],
  ];
  const other = [
    ...["listCareTeam", "getCareTeamMember", "addCareTeamMember", "updateCareTeamMember"],
    ...["deleteCareTeamMember", "listInsurancePlans", "getInsurancePlan", "addInsurancePlan"],
    ...["updateInsurancePlan", "deleteInsurancePlan", "insurancePhoto", "getLabResult"],
    ...["getHealthProfile"],
  ];
  const api = Object.fromEntries([...LISTS, ...other].map((name) => [name, vi.fn()]));
  return { api: api as Record<string, ReturnType<typeof vi.fn>>, LISTS };
});
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));
const opened = vi.spyOn(Linking, "openURL");
const on = (name: string) => {
  const call = Reflect.get(api, name) as ReturnType<typeof vi.fn> | undefined;
  if (!call) throw new Error(name);
  return call;
};
const at = (id: string) => ({ route: { params: { id } } });

beforeEach(() => {
  for (const name of LISTS) on(name).mockResolvedValue([]);
  on("getHealthProfile").mockResolvedValue({ answers: {} });
});
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

const MADE = { createdAt: "2026-01-02T12:00:00.000Z", updatedAt: "2026-01-02T12:00:00.000Z" };

describe("the care team", () => {
  const DOCTOR = {
    ...{ id: "d", profileId: "p", name: "Dr. Made Up", role: "Family doctor", practice: null },
    ...{ phone: "+44 20 7946 0000", address: null, portalUrl: "https://portal.example.org/in" },
    ...{ notes: null, isPrimary: true, source: "manual", sensitivity: "standard", ...MADE },
  };

  it("calls with one press, and opens their website", async () => {
    on("listCareTeam").mockResolvedValue([DOCTOR]);
    on("getCareTeamMember").mockResolvedValue(DOCTOR);
    await show(<CareTeamScreen />, DETAILS);
    await press("Call +44 20 7946 0000, Dr. Made Up");
    expect(opened).toHaveBeenLastCalledWith("tel:+442079460000");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await show(<CareTeamMemberScreen {...at("d")} />, DETAILS);
    await press("Open portal.example.org");
    expect(opened).toHaveBeenLastCalledWith("https://portal.example.org/in");
  });

  it("says that nobody is there only if it knows", async () => {
    on("listCareTeam").mockResolvedValue([]);
    await show(<CareTeamScreen />, DETAILS);
    expect(words()).toContain("Nobody here yet.");
    on("listCareTeam").mockImplementation(offline);
    await show(<CareTeamScreen />, DETAILS);
    expect(words()).not.toContain("Nobody here yet.");
    expect(button("Try again")).toBeTruthy();
  });

  it("has a form, of which only the name is needed", async () => {
    const back = vi.spyOn(alone, "goBack");
    on("addCareTeamMember").mockResolvedValue(DOCTOR);
    await show(<CareTeamEditScreen route={{ params: {} }} />, DETAILS);
    await press("Save");
    expect(words()).toContain("Write a name.");
    await type("Name of the person or place", " Dr. New ");
    await type("Website where you sign in", "not a website");
    await press("Save");
    expect(words()).toContain(t("en", "careTeam.portalUrl.wrong"));
    await type("Website where you sign in", "");
    await press("Save");
    expect(on("addCareTeamMember")).toHaveBeenCalledExactlyOnceWith({
      ...{ name: "Dr. New", role: null, phone: null, practice: null, address: null },
      ...{ portalUrl: null, notes: null, isPrimary: false, draftId: expect.any(String) },
    });
    expect(back).toHaveBeenCalledOnce();
  });

  it("keeps what they typed when it was changed on another device", async () => {
    const newer = { ...DOCTOR, phone: "111", updatedAt: "2026-02-02T12:00:00.000Z" };
    on("getCareTeamMember").mockResolvedValue(DOCTOR);
    on("updateCareTeamMember").mockImplementationOnce(() =>
      refuse(409, { error: "changed_since", current: newer }),
    );
    await show(<CareTeamEditScreen {...at("d")} />, DETAILS);
    await type("What they do", "Dentist");
    await press("Save");
    expect(words()).toContain(t("en", "form.changedElsewhere"));
    expect(field("Phone").props.value).toBe("111");
    expect(field("What they do").props.value).toBe("Dentist");
    on("updateCareTeamMember").mockResolvedValue(newer);
    await press("Save");
    expect(on("updateCareTeamMember")).toHaveBeenLastCalledWith("d", {
      ...{ role: "Dentist", ifUpdatedAt: newer.updatedAt },
    });
  });

  it("asks before it removes someone", async () => {
    on("getCareTeamMember").mockResolvedValue(DOCTOR);
    on("deleteCareTeamMember").mockImplementationOnce(offline);
    on("deleteCareTeamMember").mockImplementation(() => refuse(404));
    const back = vi.spyOn(alone, "goBack");
    await show(<CareTeamMemberScreen {...at("d")} />, DETAILS);
    await press("Remove");
    expect(on("deleteCareTeamMember")).not.toHaveBeenCalled();
    await press("Remove it for good");
    expect(back).not.toHaveBeenCalled();
    // The first one worked after all: it is gone.
    await press("Remove it for good");
    expect(back).toHaveBeenCalledOnce();
  });
});

describe("insurance", () => {
  const nothing = Object.fromEntries(
    [
      ...["planName", "relationToHolder", "holderName", "groupNumber", "rxBin", "rxPcn"],
      ...["memberPhone", "providerPhone", "pharmacyPhone", "startsOn", "endsOn", "deductible"],
      ...["outOfPocketMax", "copays", "frontPhotoId", "backPhotoId"],
    ].map((name) => [name, null]),
  );
  const PLAN = {
    ...{ ...nothing, id: "i", profileId: "p", type: "medical", isPrimary: true },
    ...{ insurer: "Made Up Mutual", memberId: "XYZ123456789", memberIdUnreadable: false },
    ...{ source: "manual", ...MADE },
  };
  const { memberId: _, ...rest } = PLAN;
  const LISTED = { ...rest, memberIdEnd: "6789" };

  it("shows only the end of the number in the list, until they ask", async () => {
    on("listInsurancePlans").mockResolvedValue([LISTED]);
    on("getInsurancePlan").mockResolvedValue(PLAN);
    await show(<InsuranceScreen />, DETAILS);
    expect(words()).toContain("Member ID ending in 6789");
    expect(words()).not.toContain("XYZ123456789");
    await press("Show the member ID: Made Up Mutual, Medical");
    expect(words()).toContain("XYZ123456789");
    await press("Hide the member ID: Made Up Mutual, Medical");
    expect(words()).not.toContain("XYZ123456789");
  });

  it("has the card for the counter, with its photo on the whole screen", async () => {
    vi.stubGlobal(
      "FileReader",
      class {
        result = "data:image/png;base64,made-up";
        onload = () => {};
        readAsDataURL() {
          setTimeout(() => this.onload());
        }
      },
    );
    on("getInsurancePlan").mockResolvedValue({
      ...{ ...PLAN, frontPhotoId: "f", providerPhone: "+44 20 7946 0001" },
    });
    on("insurancePhoto").mockResolvedValue(new Blob(["made up"]));
    await show(<InsuranceCardScreen {...at("i")} />, DETAILS);
    expect(words()).toContain("XYZ123456789");
    const photos = () => root().findAllByType(Image);
    expect(photos()[0]?.props.source).toEqual({ uri: "data:image/png;base64,made-up" });
    const modal = () => root().findByType("Modal" as never).props;
    expect(modal().visible).toBe(false);
    await press("Front of the card");
    expect(modal().visible).toBe(true);
    vi.unstubAllGlobals();
  });

  it("needs a kind and an insurer, and sends only what was changed", async () => {
    on("addInsurancePlan").mockResolvedValue(PLAN);
    await show(<InsuranceEditScreen route={{ params: {} }} />, DETAILS);
    await press("Save");
    expect(words()).toContain("Choose the kind of plan.");
    await press("Kind of plan: Medical");
    await press("Save");
    expect(words()).toContain("Write the name of the insurer.");
    expect(on("addInsurancePlan")).not.toHaveBeenCalled();
    await type("Insurer", "Made Up Mutual");
    await press("Save");
    expect(on("addInsurancePlan").mock.lastCall?.[0]).toMatchObject({
      ...{ type: "medical", insurer: "Made Up Mutual", memberId: null },
    });
    on("getInsurancePlan").mockResolvedValue({
      ...{ ...PLAN, memberId: null, memberIdUnreadable: true },
    });
    on("updateInsurancePlan").mockResolvedValue(PLAN);
    await show(<InsuranceEditScreen {...at("i")} />, DETAILS);
    await type("Insurer", "Another");
    await press("Save");
    // Not the number that nobody could read: it would be deleted.
    expect(on("updateInsurancePlan")).toHaveBeenLastCalledWith("i", {
      ...{ insurer: "Another", ifUpdatedAt: PLAN.updatedAt },
    });
  });

  it("says that there is none only if it knows", async () => {
    on("listInsurancePlans").mockResolvedValue([]);
    await show(<InsuranceScreen />, DETAILS);
    expect(words()).toContain(t("en", "insurance.none"));
    on("listInsurancePlans").mockImplementation(offline);
    await show(<InsuranceScreen />, DETAILS);
    expect(words()).not.toContain(t("en", "insurance.none"));
    expect(button("Try again")).toBeTruthy();
  });
});

const result = (id: string, some: object = {}) => ({
  ...{ id, userId: "ada", profileId: "p", name: "Cholesterol", codeSystem: null, code: null },
  ...{ status: "final", value: "5.1", unit: "mmol/L", unitCode: null, referenceRange: "0 to 5" },
  ...{ flag: "H", takenOn: { value: "2026-01-02", precision: "day" }, performedBy: null },
  ...{ panel: null, notes: null, source: "manual", sensitivity: "standard", ...MADE },
  ...some,
});
const EARLIER = result("e", { value: "4.9", takenOn: { value: "2025-01-02", precision: "day" } });
const SECRET = result("s", { name: "Secret test", sensitivity: "highly_sensitive", value: "777" });

describe("lab results", () => {
  it("names nothing of a sensitive one in the list", async () => {
    on("listLabResults").mockResolvedValue([result("r"), SECRET]);
    await show(<ResultsScreen />, DETAILS);
    expect(words()).toContain("5.1 mmol/L · 2 January 2026");
    expect(words()).toContain("Sensitive lab result");
    expect(words()).not.toMatch(/Secret test|777/);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("has a chart of the test over time, and the same as a table, without a judgement", async () => {
    on("listLabResults").mockResolvedValue([result("r"), EARLIER, SECRET]);
    on("getLabResult").mockResolvedValue(result("r"));
    await show(<ResultScreen {...at("r")} />, DETAILS);
    expect(words()).toContain("This test over time");
    const [chart] = root().findAll((node) => node.props.accessibilityRole === "image");
    expect(chart?.props.accessibilityLabel).toMatch(/2.*2 January 2025.*2 January 2026/);
    expect(root().findAllByType("Circle" as never)).toHaveLength(2);
    // As the report has them.
    expect(words()).toMatch(/The lab's range\n0 to 5/);
    expect(words()).not.toMatch(/\b(good|bad|high|normal|healthy)\b/i);
    expect(words()).not.toMatch(/Secret test|777/);
    await press("Show as a table");
    expect(words()).toContain("4.9 mmol/L");
    await press("Show as a chart");
    expect(root().findAllByType("Circle" as never)).toHaveLength(2);
  });

  it("has no chart of a single one, and says if the others can't be loaded", async () => {
    on("getLabResult").mockResolvedValue(result("r"));
    on("listLabResults").mockResolvedValue([result("r")]);
    await show(<ResultScreen {...at("r")} />, DETAILS);
    expect(words()).not.toContain("This test over time");
    on("listLabResults").mockImplementation(offline);
    await show(<ResultScreen {...at("r")} />, DETAILS);
    expect(words()).toContain(t("en", "trend.loadFailed"));
    expect(words()).toContain("5.1 mmol/L");
  });

  it("are added in the app", async () => {
    const goTo = vi.spyOn(alone, "navigate");
    await show(<ResultsScreen />, DETAILS);
    expect(words()).toContain("No lab results yet.");
    await press("Add a lab result");
    expect(goTo).toHaveBeenLastCalledWith("AddResult", { kind: "results" });
    expect(opened).not.toHaveBeenCalled();
  });

  it("say nothing of a sensitive one on its own screen until they press Show", async () => {
    on("listLabResults").mockResolvedValue([SECRET, { ...SECRET, id: "s2", value: "778" }]);
    on("getLabResult").mockResolvedValue(SECRET);
    await show(<ResultScreen {...at("s")} />, DETAILS);
    expect(words()).toContain("Sensitive lab result");
    expect(words()).not.toMatch(/Secret test|77[78]|over time/);
    await press("Show, Sensitive lab result");
    expect(words()).toMatch(/Secret test[^]*777[^]*over time/);
    await comeBack();
    expect(words()).not.toMatch(/Secret test|77[78]/);
  });

  it("puts the oldest at the left and the highest at the top", () => {
    const points = [
      { id: "a", day: "2025-01-01", number: 0 },
      { id: "b", day: "2025-01-02", number: 10 },
    ];
    const [a, b] = placesOf(points, { low: 0, high: 10, width: 100 });
    expect(a?.x).toBeLessThan(b?.x ?? 0);
    expect(a?.y).toBeGreaterThan(b?.y ?? 999);
    const same = placesOf([{ id: "a", day: "2025-01-01", number: 5 }], {
      ...{ low: 0, high: 10, width: 100 },
    });
    expect(same[0]?.x).toBe(50);
  });
});

describe("the timeline", () => {
  const condition = (id: string, some: object = {}) => ({
    ...{ id, name: "Asthma", status: "active", source: "manual", sensitivity: "standard" },
    ...{ onset: { value: "2019", precision: "year" }, resolved: null, severity: "mild" },
    ...{ notes: "Since the move", ...MADE, ...some },
  });
  const fill = () => {
    on("listConditions").mockResolvedValue([condition("c")]);
    on("listLabResults").mockResolvedValue([result("r"), SECRET]);
  };

  it("has everything, the newest first, and nothing of a sensitive record", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    const shown = words();
    expect(shown.indexOf("Cholesterol")).toBeLessThan(shown.indexOf("Asthma"));
    expect(shown).toContain("Start: 2019");
    expect(shown).toContain("Sensitive lab result");
    expect(shown).toContain(t("en", "timeline.sensitiveHint"));
    expect(shown).not.toMatch(/Secret test|777/);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    expect(shown).not.toMatch(/family/i);
  });

  it("says what a clinician wrote and that it is not verified, also of a measurement", async () => {
    const written = { source: "clinician_reported", changedByUser: false };
    const weight = {
      ...{ id: "m", reading: { kind: "weight", typed: { value: 70, unit: "kg" } }, notes: null },
      ...{ measuredOn: "2026-01-03", ...MADE },
    };
    on("listConditions").mockResolvedValue([condition("c", written)]);
    on("listMeasurements").mockResolvedValue([
      { ...weight, ...written },
      { ...weight, id: "own", source: "manual", changedByUser: false },
    ]);
    await show(<TimelineScreen />, DETAILS);
    expect(words().match(/written by a clinician, not verified/g)).toHaveLength(2);
  });

  it("is searched on the phone, also in what a row doesn't show", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    const asked = LISTS.map((name) => on(name).mock.calls.length);
    await type("Search", "move");
    expect(words()).toContain("1 found");
    expect(words()).toContain("Found in: Notes");
    expect(words()).not.toContain("Cholesterol");
    // What a sensitive record says can't be found either.
    await type("Search", "777");
    expect(words()).toContain("Nothing found.");
    expect(LISTS.map((name) => on(name).mock.calls.length)).toEqual(asked);
  });

  it("opens the screen of each kind", async () => {
    const goTo = vi.spyOn(alone, "navigate");
    const base = { source: "manual", sensitivity: "sensitive", status: "active", ...MADE };
    const day = "2026-01-02T12:00:00.000Z";
    const none = { physical: null, mental: null, energy: null, freeText: null };
    const measured = { kind: "heart_rate", perMinute: 61 };
    const some: [string, object, string, string, object][] = [
      ["listConditions", base, "Sensitive condition", "Condition", { kind: "conditions" }],
      ["listMedications", base, "Sensitive medication", "Medication", { kind: "medications" }],
      ["listAllergies", base, "Sensitive allergy", "Allergy", { kind: "allergies" }],
      ["listImmunizations", base, "Sensitive vaccine", "Vaccine", { kind: "vaccines" }],
      ["listVisits", base, "Sensitive visit", "Visit", { kind: "visits" }],
      ["listLabResults", base, "Sensitive lab result", "Result", { kind: "results" }],
      ["listDocuments", base, t("en", "vault.sensitive"), "Document", {}],
      [
        "listMeasurements",
        { ...MADE, measuredOn: "2026-01-02", notes: null, reading: measured },
        t("en", "measurements.value.heart_rate", { value: 61 }),
        ...(["ChangeMeasurement", {}] as const),
      ],
      [
        "listCheckIns",
        { ...MADE, ...none, pain: null, scoredAt: day, symptoms: ["headache"] },
        t("en", "journal.symptom.headache"),
        ...(["OneCheckIn", {}] as const),
      ],
    ];
    for (const [list, one] of some) on(list).mockResolvedValue([{ id: list, ...one }]);
    await show(<TimelineScreen />, DETAILS);
    for (const [id, , name, route, params] of some) {
      await press(`Open: ${name}`);
      expect(goTo).toHaveBeenLastCalledWith(route, { ...params, id });
    }
  });

  it("can show one kind", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    await press("Show: Conditions");
    expect(words()).toContain("Asthma");
    expect(words()).not.toContain("Cholesterol");
    await press("Show: Visits");
    expect(words()).toContain("None added yet.");
  });

  it("says which kinds are missing, and keeps the rest", async () => {
    fill();
    on("listVisits").mockImplementation(offline);
    await show(<TimelineScreen />, DETAILS);
    expect(words()).toContain("This is missing: Visits.");
    expect(words()).toContain("Asthma");
    on("listVisits").mockResolvedValue([]);
    await press("Try again");
    expect(words()).not.toContain("This is missing");
    expect(on("listConditions")).toHaveBeenCalledOnce();
  });

  it("asks again when they come back, and keeps what it has if that fails", async () => {
    fill();
    await show(<TimelineScreen />, DETAILS);
    on("listLabResults").mockImplementation(offline);
    on("listConditions").mockResolvedValue([condition("c", { name: "Hay fever" })]);
    await comeBack();
    expect(words()).toContain("Hay fever");
    expect(words()).toContain("Cholesterol");
    expect(words()).not.toContain("This is missing");
  });

  it("says that nothing is there only if it knows", async () => {
    await show(<TimelineScreen />, DETAILS);
    expect(words()).toContain("Nothing here yet.");
    for (const name of LISTS) on(name).mockImplementation(offline);
    await show(<TimelineScreen />, DETAILS);
    expect(words()).not.toContain("Nothing here yet.");
  });

  it("puts a moment on the day of the phone", () => {
    expect(momentHere(new Date(2026, 0, 2, 3, 4).toISOString())).toBe("2026-01-02T03:04");
  });
});

it("their rows open screens of the app, and those of the website still lead there", async () => {
  on("listLabResults").mockResolvedValue([result("r")]);
  on("getLabResult").mockResolvedValue(result("r"));
  await show(<MainNavigator />, DETAILS);
  await press("Records");
  const row = (title: string) => {
    const [found] = root().findAll(
      (node): boolean =>
        String(node.type) === "Pressable" &&
        String(node.props.accessibilityLabel).startsWith(title) &&
        node.props.accessibilityRole !== "tab",
    );
    return String(found?.props.accessibilityLabel);
  };
  expect(row("Lab results")).not.toContain("On the website");
  expect(row("Connect")).toContain("On the website");
  await press(row("Timeline"));
  await press("Open: Cholesterol");
  expect(words().trim().split("\n")[0]).toBe(t("en", "results.one"));
  await press("Change");
  expect(field("Result").props.value).toBe("5.1");
  expect(opened).not.toHaveBeenCalled();
});

it.each<[string, ReactElement]>([
  ["a doctor", <CareTeamMemberScreen key="1" {...at("x")} />],
  ["a plan", <InsuranceCardScreen key="2" {...at("x")} />],
  ["a result", <ResultScreen key="3" {...at("x")} />],
])("says so if %s is not there any more", async (_, screen) => {
  for (const name of ["getCareTeamMember", "getInsurancePlan", "getLabResult"]) {
    on(name).mockImplementation(() => refuse(404));
  }
  await show(screen, DETAILS);
  expect(words()).toContain("We can't find this");
  expect(() => button("Try again")).toThrow();
});
