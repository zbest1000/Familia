// The profile, the health answers, sign-in security, and the three lists that are only read.

import { t } from "@familia/copy";
import { Linking, Share } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { numberIn } from "../src/lib/me/health";
import { ActivityScreen } from "../src/screens/me/ActivityScreen";
import { DevicesScreen } from "../src/screens/me/DevicesScreen";
import { HealthScreen } from "../src/screens/me/HealthScreen";
import { PrivacyScreen } from "../src/screens/me/PrivacyScreen";
import { ProfileScreen } from "../src/screens/me/ProfileScreen";
import { howItIs, inFours, SecurityScreen } from "../src/screens/me/SecurityScreen";

import {
  button,
  close,
  field,
  press,
  pressablesWithoutNameOrRoom,
  show,
  type,
  words,
} from "./helpers";
import { DETAILS, offline, refuse } from "./me";

import type { ReactElement } from "react";

const { api, askAgain } = vi.hoisted(() => ({
  api: {
    changeAccount: vi.fn(),
    getHealthProfile: vi.fn(),
    changeHealthProfile: vi.fn(),
    addFamilyHistory: vi.fn(),
    deleteFamilyHistory: vi.fn(),
    listAllergies: vi.fn(),
    listMedications: vi.fn(),
    listConditions: vi.fn(),
    secondStepStatus: vi.fn(),
    setUpSecondStep: vi.fn(),
    confirmSecondStep: vi.fn(),
    turnOffSecondStep: vi.fn(),
    newRecoveryCodes: vi.fn(),
    useRecoveryCodes: vi.fn(),
    startFreshAuth: vi.fn(),
    confirmFreshAuth: vi.fn(),
    listSessions: vi.fn(),
    listAudit: vi.fn(),
  },
  askAgain: vi.fn(),
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));
vi.mock("../src/lib/account", () => ({ askAgain }));
const opened = vi.spyOn(Linking, "openURL");

afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

describe("the profile", () => {
  it("saves only what they changed, and shows it everywhere", async () => {
    api.changeAccount.mockResolvedValue({});
    await show(<ProfileScreen />, DETAILS);
    expect(field("First name").props.value).toBe("Ada");
    expect(words()).toContain("1 May 1985");
    expect(words()).toContain("United Kingdom");
    await press("Save");
    expect(api.changeAccount).not.toHaveBeenCalled();
    await type("First name", " Grace ");
    await press("Save");
    expect(api.changeAccount).toHaveBeenCalledExactlyOnceWith({ firstName: "Grace" });
    expect(askAgain).toHaveBeenCalledOnce();
    expect(words()).toContain("Saved.");
  });

  it("changes the units with the country, unless they chose others", async () => {
    api.changeAccount.mockResolvedValue({});
    await show(<ProfileScreen />, DETAILS);
    const change = `Choose another country, ${t("en", "details.country")}: `;
    await press(`${change}United Kingdom`);
    await type("Find a country", "united st");
    await press("United States");
    await press("Save");
    expect(api.changeAccount).toHaveBeenLastCalledWith({
      ...{ country: "US", preferredUnits: "imperial" },
    });
  });

  it("asks for a name and a real date, and keeps what was typed if it can't be saved", async () => {
    await show(<ProfileScreen />, DETAILS);
    await type("First name", " ");
    await press("Save");
    expect(words()).toContain("Write your first name.");
    await type("First name", "Grace");
    await type("Date of birth: Day", "");
    await press("Save");
    expect(words()).toContain(t("en", "signup.noBirthDate"));
    expect(api.changeAccount).not.toHaveBeenCalled();
    await type("Date of birth: Day", "2");
    api.changeAccount.mockImplementation(offline);
    await press("Save");
    expect(words()).toContain(t("en", "profile.unsure"));
    expect(field("First name").props.value).toBe("Grace");
    await press(t("en", "form.discard"));
    expect(field("First name").props.value).toBe("Ada");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });
});

describe("the health answers", () => {
  const profile = (some: object = {}) => ({
    ...{ profileId: "p", answers: {}, familyHistory: [], seenScreens: [] },
    ...{ promptDismissedAt: null, endedAnswers: [] },
    ...some,
  });
  const at = "2026-01-01T00:00:00.000Z";
  beforeEach(() => {
    api.getHealthProfile.mockResolvedValue(profile());
    for (const list of [api.listAllergies, api.listMedications, api.listConditions]) {
      list.mockResolvedValue([]);
    }
    api.changeHealthProfile.mockResolvedValue(profile());
  });

  it("are changed one at a time, each with the answer that was on the screen", async () => {
    const weightKg = {
      ...{ state: "answered", value: 70, typed: { value: 70, unit: "kg" }, at },
    };
    api.getHealthProfile.mockResolvedValue(profile({ answers: { weightKg } }));
    await show(<HealthScreen />, DETAILS);
    expect(words()).toContain("You've answered 1 of 7 parts.");
    expect(words()).toContain("70 kg");
    expect(words()).not.toMatch(/family|healthy|normal/i);
    await press("Change: Weight");
    await type("Kilograms", "71,5");
    await press("Save");
    expect(api.changeHealthProfile).toHaveBeenCalledOnce();
    const sent = JSON.stringify(api.changeHealthProfile.mock.lastCall);
    expect(sent).toContain("71.5");
    expect(sent).toContain(at);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("can be that they would rather not say", async () => {
    await show(<HealthScreen />, DETAILS);
    await press("Answer: Do you smoke, or did you?");
    await press("Save");
    expect(api.changeHealthProfile).not.toHaveBeenCalled();
    await press(`${t("en", "health.smoking.question")}: ${t("en", "health.ratherNot")}`);
    await press("Save");
    expect(JSON.stringify(api.changeHealthProfile.mock.lastCall)).toContain("declined");
  });

  it("don't say that there are none beside a record that says something else", async () => {
    api.listAllergies.mockResolvedValue([{ id: "a", status: "active" }]);
    await show(<HealthScreen />, DETAILS);
    expect(words()).toContain(t("en", "phone.health.records"));
    expect(() => button("Answer: Do you have any allergies?")).toThrow();
  });

  it("about cancer and relatives are hidden until they ask", async () => {
    const mother = { id: "m", relative: "mother", condition: "breast", ageAtDiagnosis: 50 };
    api.getHealthProfile.mockResolvedValue(profile({ familyHistory: [mother] }));
    await show(<HealthScreen />, DETAILS);
    const title = t("en", "health.relatives");
    expect(words()).not.toContain("Mother");
    await press(`Show: ${title}`);
    expect(words()).toContain("Mother");
    await press(`Hide: ${title}`);
    expect(words()).not.toContain("Mother");
  });

  it("are not saved over an answer from another device", async () => {
    api.changeHealthProfile.mockImplementation(() => refuse(409, { error: "changed_since" }));
    await show(<HealthScreen />, DETAILS);
    await press("Answer: Weight");
    await type("Kilograms", "71");
    await press("Save");
    expect(words()).toContain(t("en", "health.changedSince"));
    await press("Load it again");
    expect(words()).toContain(t("en", "phone.changedElsewhere"));
  });

  it("don't look empty when they can't be loaded", async () => {
    api.getHealthProfile.mockImplementation(offline);
    await show(<HealthScreen />, DETAILS);
    expect(words()).not.toContain("Not answered");
    expect(button("Try again")).toBeTruthy();
  });

  it("take a number as people write it, and nothing else", () => {
    expect(["70", "70.5", "70,5", " 70 "].map(numberIn)).toEqual([70, 70.5, 70.5, 70]);
    expect(["", "7e1", "-1", "abc", "1.2.3"].map(numberIn)).toEqual([null, null, null, null, null]);
  });
});

describe("the second sign-in step", () => {
  const OFF = { on: false, turnedOnAt: null, recoveryCodesLeft: 0, codeSetId: null };
  const ON = {
    ...{
      on: true,
      turnedOnAt: "2026-01-02T12:00:00.000Z",
      recoveryCodesLeft: 10,
      codeSetId: "one",
    },
  };
  const SETUP = {
    ...{ setupId: "set", secret: "ABCDABCDABCDMNOP", uri: "otpauth://totp/made-up" },
    recoveryCodes: ["AAAA-BBBB", "CCCC-DDDD"],
  };

  it("turns on with a code from the app, after the recovery codes are saved", async () => {
    const shared = vi.spyOn(Share, "share");
    api.secondStepStatus.mockResolvedValue(OFF);
    api.setUpSecondStep.mockResolvedValue(SETUP);
    api.confirmSecondStep.mockResolvedValue({});
    await show(<SecurityScreen />, DETAILS);
    await press("Set up the second step");
    expect(words()).toContain("ABCD ABCD ABCD MNOP");
    await press(t("en", "phone.codes.share"));
    expect(shared.mock.lastCall?.[0]).toHaveProperty(
      "message",
      expect.stringContaining("AAAA-BBBB"),
    );
    await type("Six-digit code", "123456");
    expect(button("Turn on").props.disabled).toBe(true);
    await press(`${t("en", "secondStep.saveTitle")}: I saved these`);
    await press("Turn on");
    expect(api.confirmSecondStep).toHaveBeenCalledWith({ setupId: "set", code: "123456" });
    expect(words()).toContain(t("en", "secondStep.nowOn"));
    expect(words()).not.toContain("AAAA-BBBB");
  });

  it("turns off only after they are asked, with an emailed code if the API wants one", async () => {
    api.secondStepStatus.mockResolvedValue(ON);
    api.turnOffSecondStep.mockImplementationOnce(() =>
      refuse(403, { error: "fresh_auth_required", methods: ["totp"] }),
    );
    api.turnOffSecondStep.mockResolvedValue({});
    api.confirmFreshAuth.mockResolvedValue({});
    await show(<SecurityScreen />, DETAILS);
    await press("Turn off the second step");
    expect(api.turnOffSecondStep).not.toHaveBeenCalled();
    await press("Turn off");
    await type(t("en", "auth.secondStep.label"), "123456");
    await press("Confirm");
    expect(api.turnOffSecondStep).toHaveBeenCalledTimes(2);
    expect(words()).toContain("The second step is off.");
  });

  it("says nothing about how it is when it doesn't know", async () => {
    api.secondStepStatus.mockImplementation(offline);
    await show(<SecurityScreen />, DETAILS);
    expect(words()).toContain(t("en", "secondStep.loadFailed"));
    expect(words()).not.toMatch(/The second step is (on|off)/);
    api.secondStepStatus.mockResolvedValue(ON);
    await press(t("en", "action.checkAgain"));
    expect(words()).toContain("2 January 2026");
  });

  it("compares the codes that work with those that they have", () => {
    const made = { kind: "codes" as const, id: "two", before: "one" };
    expect(howItIs(ON, made)).toBe("secondStep.oldCodesKept");
    expect(howItIs({ ...ON, codeSetId: "two" }, made)).toBe("secondStep.codesChanged");
    expect(howItIs({ ...ON, codeSetId: "three" }, made)).toBe("secondStep.codesElsewhere");
    expect(howItIs(OFF, made)).toBe("secondStep.codesOff");
    expect(inFours("ABCDEF")).toBe("ABCD EF");
  });
});

describe("the lists that are only read", () => {
  it("privacy: what they agreed to, and the website to take it back", async () => {
    const consent = { version: "3", acceptedAt: "2026-01-02T12:00:00.000Z", withdrawnAt: null };
    await show(<PrivacyScreen />, {
      ...DETAILS,
      consents: [
        { ...consent, kind: "terms" },
        { ...consent, kind: "family_name_age", withdrawnAt: consent.acceptedAt },
      ],
    } as never);
    expect(words()).toContain("You agreed on 2 January 2026.");
    expect(words().match(/You agreed/g)).toHaveLength(1);
    await press("Open the website");
    expect(opened).toHaveBeenCalledExactlyOnceWith("http://localhost:3001/me/privacy");
  });

  it("devices: where they are signed in", async () => {
    const one = {
      ...{ id: "1", kind: "app", browser: null, system: "Android", current: true },
      ...{ signedInAt: "2026-01-02T12:00:00.000Z", lastSeenAt: "2026-01-03T12:00:00.000Z" },
    };
    api.listSessions.mockResolvedValue([
      one,
      { ...one, id: "2", kind: "web", browser: "Firefox", system: "Windows", current: false },
    ]);
    await show(<DevicesScreen />, DETAILS);
    expect(words()).toContain("Firefox on Windows");
    expect(words().match(/This device/g)).toHaveLength(1);
  });

  it("the activity log: a page at a time, and what they did themselves", async () => {
    const entry = (id: string) => ({
      ...{ eventId: id, eventType: "made.up", subjectId: id, toState: null, metadata: {} },
      createdAt: "2026-01-02T12:00:00.000Z",
    });
    api.listAudit.mockResolvedValueOnce({ items: [entry("1")], nextCursor: "next" });
    api.listAudit.mockResolvedValueOnce({ items: [entry("2")], nextCursor: null });
    await show(<ActivityScreen />, DETAILS);
    await press("Load more");
    expect(words().match(/Something else happened in your account/g)).toHaveLength(2);
    expect(() => button("Load more")).toThrow();
    expect(words()).not.toMatch(/family/i);
    api.listAudit.mockResolvedValue({ items: [], nextCursor: null });
    await press("Activity log: What I did");
    expect(api.listAudit.mock.lastCall?.[0]).toMatchObject({ scope: "by_me" });
    expect(words()).toContain("No activity yet.");
  });

  it.each<[string, () => ReactElement, () => void]>([
    ["devices", DevicesScreen, () => api.listSessions.mockImplementation(offline)],
    ["the activity log", ActivityScreen, () => api.listAudit.mockImplementation(offline)],
  ])("%s: says so when it can't be loaded", async (_, One, fail) => {
    fail();
    await show(<One />, DETAILS);
    expect(button("Try again")).toBeTruthy();
    expect(words()).not.toContain("No activity yet.");
  });
});
