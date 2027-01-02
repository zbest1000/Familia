// The profile, the health answers, sign-in security, what they agreed to, the devices and the activity log.

import {
  LEGAL,
  t,
  WITHDRAWING,
  WITHDRAWING_ENDS_FAMILIES,
  WITHDRAWING_NAME_AND_AGE,
  type ConsentKind,
} from "@familia/copy";
import { space } from "@familia/tokens";
import { useState, type ReactElement } from "react";
import { AccessibilityInfo, BackHandler, Share, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { onErrand } from "../src/lib/lock/away";
import { numberIn } from "../src/lib/me/health";
import { notice } from "../src/lib/notice";
import { ActivityScreen, bySecond, inDays, withNewest } from "../src/screens/me/ActivityScreen";
import { AgreedTextScreen } from "../src/screens/me/AgreedTextScreen";
import { DevicesScreen } from "../src/screens/me/DevicesScreen";
import { HealthScreen } from "../src/screens/me/HealthScreen";
import { PrivacyScreen } from "../src/screens/me/PrivacyScreen";
import { ProfileScreen } from "../src/screens/me/ProfileScreen";
import { sideOfCode } from "../src/screens/me/QrCode";
import { howItIs, inFours, SecurityScreen } from "../src/screens/me/SecurityScreen";
import { Button, colors } from "../src/ui";

import {
  button,
  close,
  field,
  keyboard,
  moved,
  press,
  pressablesWithoutNameOrRoom,
  root,
  setPhone,
  show,
  type,
  words,
} from "./helpers";
import { DETAILS, offline, refuse } from "./me";
import { alone, arrow } from "./navigation";

import type * as ReactNative from "./react-native";

const { api, askAgain, askAnew } = vi.hoisted(() => ({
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
    revokeSession: vi.fn(),
    proposedFamilies: vi.fn(),
    withdrawHealthData: vi.fn(),
    withdrawNameAndAge: vi.fn(),
  },
  askAgain: vi.fn(),
  askAnew: vi.fn(),
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }));
vi.mock("../src/lib/account", () => ({ askAgain, askAnew }));
// Which field has the focus, as the phone would say it.
vi.mock("react-native", async (original) => {
  const phone = await original<typeof ReactNative>();
  return {
    ...phone,
    TextInput: Object.assign(phone.NativeField.bind(null), {
      State: { currentlyFocusedInput: () => moved.focused.at(-1) ?? null },
    }),
  };
});

afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

describe("the profile", () => {
  const CHANGE = "Change your profile";

  it("is there to read first, with what they never said", async () => {
    await show(<ProfileScreen />, { ...DETAILS, sexAtBirth: null, genderIdentity: null });
    for (const one of ["Ada", "1 May 1985", "United Kingdom", "Kilograms and centimeters"]) {
      expect(words()).toContain(one);
    }
    expect(words().match(/Not answered/g)).toHaveLength(2);
    expect(() => button("Save")).toThrow();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("doesn't look wrong when nothing was changed", async () => {
    await show(<ProfileScreen />, DETAILS);
    await press(CHANGE);
    await press("Save");
    const [line] = root().findAll(
      (node) =>
        String(node.type) === "Text" && node.props.children === t("en", "profile.nothingChanged"),
    );
    const { color } = StyleSheet.flatten(line?.props.style) as { color?: string };
    expect(color).toBe(colors.textSoft);
    await press("Cancel");
    expect(() => button("Save")).toThrow();
  });

  it("keeps what they typed when they look at another page", async () => {
    function TwoPages() {
      const [isHere, setHere] = useState(true);
      return (
        <>
          <Button label="Other page" onPress={() => setHere(!isHere)} />
          {isHere ? <ProfileScreen /> : null}
        </>
      );
    }
    await show(<TwoPages />, DETAILS);
    await press(CHANGE);
    await type("First name", "Grace");
    await press("Other page");
    expect(() => field("First name")).toThrow();
    await press("Other page");
    expect(field("First name").props.value).toBe("Grace");
  });

  it("closes the form with the arrow too, and leaves the page if they typed something", async () => {
    const leaves = vi.spyOn(alone, "goBack");
    await show(<ProfileScreen />, DETAILS);
    await press(CHANGE);
    await act(async () => arrow());
    expect(leaves).not.toHaveBeenCalled();
    expect(() => button("Save")).toThrow();
    await act(async () => arrow());
    expect(leaves).toHaveBeenCalledOnce();
    await press(CHANGE);
    await type("First name", "Grace");
    await act(async () => arrow());
    expect(leaves).toHaveBeenCalledTimes(2);
  });

  it("says on the form that they change it, and Back closes that first", async () => {
    const back = async () => {
      let handled = false;
      await act(async () => {
        handled = (BackHandler as unknown as { press: () => boolean }).press();
      });
      return handled;
    };
    await show(<ProfileScreen />, DETAILS);
    expect(await back()).toBe(false);
    await press(CHANGE);
    expect(words()).toMatch(/^Change your profile\n/);
    expect(await back()).toBe(true);
    expect(() => button("Save")).toThrow();
    // What they typed is never thrown away by it.
    await press(CHANGE);
    await type("First name", "Grace");
    expect(await back()).toBe(false);
    expect(field("First name").props.value).toBe("Grace");
  });

  it("no longer says that nothing was changed once they look for a country", async () => {
    await show(<ProfileScreen />, DETAILS);
    await press(CHANGE);
    await press("Save");
    expect(words()).toContain(t("en", "profile.nothingChanged"));
    await press(`Choose another country, ${t("en", "details.country")}: United Kingdom`);
    expect(words()).not.toContain(t("en", "profile.nothingChanged"));
    expect(button("Keep United Kingdom")).toBeTruthy();
  });

  it("gives what is found the room of Save while they type, until they chose or kept one", async () => {
    await show(<ProfileScreen />, DETAILS);
    await press(CHANGE);
    const other = `Choose another country, ${t("en", "details.country")}: United Kingdom`;
    const search = async () => {
      await press(other);
      expect(moved.focused.at(-1)).toBe("Country");
      await keyboard("there");
      await type("Country", "united st");
      expect(button("United States")).toBeTruthy();
      expect(() => button("Save")).toThrow();
    };
    await search();
    // "Save" is back while the keyboard is still there: only the search has ended.
    await press("Keep United Kingdom");
    expect(button("Save")).toBeTruthy();
    expect(() => field("Country")).toThrow();
    await search();
    await press("United States");
    expect(button("Save")).toBeTruthy();
    expect(words()).toContain("United States");
    expect(() => button("Keep United States")).toThrow();
  });

  it("has Save during a search too, once the keyboard is gone", async () => {
    await show(<ProfileScreen />, DETAILS);
    await press(CHANGE);
    await press(`Choose another country, ${t("en", "details.country")}: United Kingdom`);
    await keyboard("there");
    expect(() => button("Save")).toThrow();
    await keyboard("gone");
    expect(button("Save")).toBeTruthy();
    expect(button("Keep United Kingdom")).toBeTruthy();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    // Opened anew, the form begins without the search.
    await press("Cancel");
    await press(CHANGE);
    expect(() => button("Keep United Kingdom")).toThrow();
  });

  it("goes to the field that is wrong", async () => {
    await show(<ProfileScreen />, DETAILS);
    await press(CHANGE);
    await type("First name", " ");
    await press("Save");
    expect(moved.focused).toEqual(["First name"]);
  });

  it("saves only what they changed, and shows it everywhere", async () => {
    api.changeAccount.mockResolvedValue({});
    await show(<ProfileScreen />, DETAILS);
    await press(CHANGE);
    expect(field("First name").props.value).toBe("Ada");
    await press("Save");
    expect(api.changeAccount).not.toHaveBeenCalled();
    await type("First name", " Grace ");
    await press("Save");
    expect(api.changeAccount).toHaveBeenCalledExactlyOnceWith({ firstName: "Grace" });
    expect(askAgain).toHaveBeenCalledOnce();
    expect(words()).toContain("Saved.");
    expect(button(CHANGE)).toBeTruthy();
  });

  it("changes the units with the country, unless they chose others", async () => {
    api.changeAccount.mockResolvedValue({});
    await show(<ProfileScreen />, DETAILS);
    await press(CHANGE);
    const change = `Choose another country, ${t("en", "details.country")}: `;
    await press(`${change}United Kingdom`);
    await type("Country", "united st");
    await press("United States");
    await press("Save");
    expect(api.changeAccount).toHaveBeenLastCalledWith({
      ...{ country: "US", preferredUnits: "imperial" },
    });
  });

  it("asks for a name and a real date, and keeps what was typed if it can't be saved", async () => {
    await show(<ProfileScreen />, DETAILS);
    await press(CHANGE);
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
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press(t("en", "form.discard"));
    await press(CHANGE);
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
    expect(words()).toContain("1 in your records");
    await press("Allergies, 1 in your records");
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
    // The title says that it is on, and the line below it only what else is new.
    expect(words()).toContain(t("en", "phone.acct.step.nowOn"));
    expect(words().match(/The second step is on/g)).toHaveLength(1);
    expect(words()).not.toContain("AAAA-BBBB");
  });

  it("the arrow cancels the setup, and doesn't leave the page", async () => {
    const leaves = vi.spyOn(alone, "goBack").mockClear();
    api.secondStepStatus.mockResolvedValue(OFF);
    api.setUpSecondStep.mockResolvedValue(SETUP);
    await show(<SecurityScreen />, DETAILS);
    await press("Set up the second step");
    await act(async () => arrow());
    expect(leaves).not.toHaveBeenCalled();
    expect(words()).toContain("The second step is off");
    expect(words()).not.toContain("AAAA-BBBB");
    await act(async () => arrow());
    expect(leaves).toHaveBeenCalledOnce();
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
    expect(words()).toContain(t("en", "secondStep.turnOffConfirm"));
    await press("Keep it on");
    await press("Turn off the second step");
    expect(api.turnOffSecondStep).not.toHaveBeenCalled();
    await press("Turn off");
    await type(t("en", "auth.secondStep.label"), "123456");
    await press("Confirm");
    expect(api.turnOffSecondStep).toHaveBeenCalledTimes(2);
    expect(words().match(/The second step is off/g)).toHaveLength(1);
    expect(words()).toContain(t("en", "phone.acct.step.nowOff"));
  });

  it("is called what the row in Me is called, and says below that whether the step is on", async () => {
    const titles = () =>
      root()
        .findAll(
          ({ type: is, props }) => String(is) === "Text" && props.accessibilityRole === "header",
        )
        .map(({ props }) => props.children);
    api.secondStepStatus.mockResolvedValue(OFF);
    await show(<SecurityScreen />, DETAILS);
    // The PIN of this phone stands first: see lock-me.test.tsx.
    const first = [t("en", "me.security"), t("en", "phone.lock.me.title")];
    expect(titles().slice(0, 3)).toEqual([...first, "The second step is off"]);
    api.secondStepStatus.mockResolvedValue(ON);
    await show(<SecurityScreen />, DETAILS);
    expect(titles()).toEqual([...first, "The second step is on"]);
    expect(words()).toContain("The second step is on\nSince 2 January 2026\n");
  });

  describe("the code from the app, when it is asked for behind a sheet", () => {
    const CODE = t("en", "auth.secondStep.label");
    beforeEach(async () => {
      api.secondStepStatus.mockResolvedValue(ON);
      api.turnOffSecondStep.mockImplementationOnce(() =>
        refuse(403, { error: "fresh_auth_required", methods: ["totp"] }),
      );
      await show(<SecurityScreen />, DETAILS);
      await press("Turn off the second step");
      await press("Turn off");
    });
    const sheetGoes = () => act(async () => new Promise((resolve) => setTimeout(resolve, 450)));

    it("asks for the keyboard once more when the sheet has gone, if it didn't come", async () => {
      expect(moved.focused).toEqual([CODE]);
      await sheetGoes();
      expect(moved.focused).toEqual([CODE, CODE]);
      await sheetGoes();
      expect(moved.focused).toHaveLength(2);
    });

    it("leaves a keyboard alone that is there", async () => {
      await keyboard("there");
      await sheetGoes();
      expect(moved.focused).toEqual([CODE]);
    });
  });

  it("keeps the button of the setup above the keyboard while they type the code", async () => {
    api.secondStepStatus.mockResolvedValue(OFF);
    api.setUpSecondStep.mockResolvedValue(SETUP);
    await show(<SecurityScreen />, DETAILS);
    await press("Set up the second step");
    const holds = (name: string) => (node: ReturnType<typeof root>) =>
      node.findAll(({ props }) => props.accessibilityLabel === name).length > 0;
    const views = root().findAll(
      (node) => String(node.type) === "View" && node.props.collapsable === false,
    );
    // The nearest one around both is what stays in sight. The way out is not in it.
    const both = views.filter(holds("Six-digit code")).filter(holds("Turn on")).at(-1);
    expect(both && holds("Cancel")(both)).toBe(false);
    const question = views.filter(holds("Six-digit code")).at(-1);
    expect(question).not.toBe(both);
    moved.placeOf = (props) =>
      props.children === both?.props.children
        ? [2000, 240]
        : props.children === question?.props.children
          ? [2040, 110]
          : [0, 48];
    const seen = (height: number) =>
      act(async () => {
        const [page] = root().findAll((node) => String(node.type) === "ScrollView");
        page?.props.onLayout({ nativeEvent: { layout: { height } } });
      });
    await seen(720);
    moved.focused.push("Six-digit code");
    await act(async () => question?.props.onFocus());
    await seen(400);
    expect(moved.scrolledTo.at(-1)).toBe(2000 + 240 + 8 - 400);
  });

  it("the square code has a frame that is as high as it is wide, with room in every phone", () => {
    expect(sideOfCode(411, false)).toBe(280 + 48);
    expect(sideOfCode(360, false)).toBe(360 - 32);
    expect(sideOfCode(360, true)).toBe(360 - 64 - 4);
    // Never smaller than a camera can read.
    expect(sideOfCode(320, true)).toBe(240 + 48);
    expect(sideOfCode(1000, false)).toBe(280 + 48);
  });

  /** Where the text of this key is, among all that can be read. */
  const placeOf = (key: Parameters<typeof t>[1]) => words().indexOf(t("en", key));
  const isBusy = (label: string) => button(label).props.accessibilityState.busy;

  it("says beside the button that setting it up didn't work", async () => {
    const announced = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
    api.secondStepStatus.mockResolvedValue(OFF);
    api.setUpSecondStep.mockImplementation(() => refuse(500));
    await show(<SecurityScreen />, DETAILS);
    const before = moved.scrolledTo.length;
    await press("Set up the second step");
    // Below all there is to read, and right above the button. The page doesn't move.
    expect(placeOf("secondStep.failed")).toBeGreaterThan(placeOf("secondStep.undoNote"));
    expect(words()).toContain(`${t("en", "secondStep.failed")}\nSet up the second step`);
    expect(moved.scrolledTo).toHaveLength(before);
    expect(announced.mock.calls).toEqual([[t("en", "secondStep.failed")]]);
    expect(button("Set up the second step").props.disabled).toBe(false);
  });

  it("says it at the top when the page began anew after the question for a code", async () => {
    api.secondStepStatus.mockResolvedValue(OFF);
    api.setUpSecondStep.mockImplementationOnce(() =>
      refuse(403, { error: "fresh_auth_required", methods: ["totp"] }),
    );
    api.setUpSecondStep.mockImplementation(() => refuse(500));
    api.confirmFreshAuth.mockResolvedValue({});
    await show(<SecurityScreen />, DETAILS);
    await press("Set up the second step");
    await type(t("en", "auth.secondStep.label"), "123456");
    await press("Confirm");
    expect(placeOf("secondStep.failed")).toBeGreaterThan(-1);
    expect(placeOf("secondStep.failed")).toBeLessThan(placeOf("secondStep.intro"));
    expect(moved.scrolledTo.at(-1)).toBe(0);
  });

  it("says beside the button that there are no new codes, which is busy until then", async () => {
    const NEW = "Get new recovery codes";
    let fail = () => {};
    api.secondStepStatus.mockResolvedValue(ON);
    api.newRecoveryCodes.mockImplementation(
      () => new Promise((_, no) => (fail = () => no(new TypeError("offline")))),
    );
    await show(<SecurityScreen />, DETAILS);
    await press(NEW);
    expect(isBusy(NEW)).toBe(true);
    expect(isBusy("Turn off the second step")).toBe(false);
    expect(button("Turn off the second step").props.disabled).toBe(true);
    await act(async () => fail());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
    expect(isBusy(NEW)).toBe(false);
    expect(words()).toContain(`${t("en", "secondStep.failed")}\n${NEW}`);
  });

  it("they may leave to write new codes down, as those are nowhere else", async () => {
    api.secondStepStatus.mockResolvedValue(ON);
    api.newRecoveryCodes.mockResolvedValue({ setId: "two", recoveryCodes: ["EEEE-FFFF"] });
    await show(<SecurityScreen />, DETAILS);
    expect(onErrand()).toBe(false);
    await press("Get new recovery codes");
    expect(words()).toContain("EEEE-FFFF");
    expect(onErrand()).toBe(true);
    await press(t("en", "secondStep.keepOldCodes"));
    await vi.waitFor(() => expect(words()).not.toContain("EEEE-FFFF"));
    expect(onErrand()).toBe(false);
  });

  it("asks in a sheet that is busy while it turns off, and says there that it didn't", async () => {
    const announced = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
    const sheet = () => root().findAll((node) => String(node.type) === "Modal");
    let fail = () => {};
    api.secondStepStatus.mockResolvedValue(ON);
    api.turnOffSecondStep.mockImplementation(
      () => new Promise((_, no) => (fail = () => no(new TypeError("offline")))),
    );
    await show(<SecurityScreen />, DETAILS);
    await press("Turn off the second step");
    await press("Turn off");
    expect(isBusy("Turn off")).toBe(true);
    expect(button("Keep it on").props.disabled).toBe(true);
    await act(async () => fail());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
    const why = t("en", "secondStep.stillOn");
    const isInSheet = () =>
      sheet()[0]?.findAll((node) => String(node.type) === "Text" && node.props.children === why);
    expect(isInSheet()).toHaveLength(1);
    expect(announced.mock.calls.filter(([text]) => text === why)).toHaveLength(1);
    expect(isBusy("Turn off")).toBe(false);
    // It stays beside the button, until they ask for it again.
    await press("Keep it on");
    expect(sheet()).toEqual([]);
    expect(words()).toContain(`${why}\nTurn off the second step`);
    await press("Turn off the second step");
    expect(words()).not.toContain(why);
  });

  it("says nothing about how it is when it doesn't know", async () => {
    api.secondStepStatus.mockImplementation(offline);
    await show(<SecurityScreen />, DETAILS);
    expect(words()).toContain(t("en", "secondStep.loadFailed"));
    expect(words()).not.toMatch(/The second step is (on|off)/);
    api.secondStepStatus.mockResolvedValue(ON);
    // As every page that couldn't be loaded.
    expect(() => button(t("en", "action.checkAgain"))).toThrow();
    await press("Try again");
    expect(words()).toContain("2 January 2026");
  });

  it("doesn't say that it is off when turning it off got no answer", async () => {
    api.secondStepStatus.mockResolvedValueOnce(ON);
    api.secondStepStatus.mockImplementation(offline);
    api.turnOffSecondStep.mockImplementation(offline);
    await show(<SecurityScreen />, DETAILS);
    await press("Turn off the second step");
    await press("Turn off");
    expect(words()).toContain(t("en", "secondStep.unsure"));
    expect(words()).not.toMatch(/The second step is (on|off)/);
    await press(t("en", "action.checkAgain"));
    expect(words()).toContain(t("en", "action.stillNoAnswer"));
  });

  /** The color of a line, which is red only for a mistake or a clear no. */
  const colorOf = (text: string) => {
    const [line] = root().findAll(
      (node) => String(node.type) === "Text" && node.props.children === text,
    );
    return (StyleSheet.flatten(line?.props.style) as { color?: string }).color;
  };

  it("says a wrong code of the setup at its field, until they type the next one", async () => {
    api.secondStepStatus.mockResolvedValue(OFF);
    api.setUpSecondStep.mockResolvedValue(SETUP);
    api.confirmSecondStep.mockImplementation(() => refuse(401, { error: "wrong_code" }));
    await show(<SecurityScreen />, DETAILS);
    await press("Set up the second step");
    await press(`${t("en", "secondStep.saveTitle")}: I saved these`);
    await type("Six-digit code", "123456");
    await press("Turn on");
    const why = t("en", "secondStep.problem.wrong_code");
    expect(field("Six-digit code").props.accessibilityHint).toBe(why);
    expect(field("Six-digit code").props.inputMode).toBe("numeric");
    expect(moved.focused).toEqual(["Six-digit code"]);
    await type("Six-digit code", "654321");
    expect(words()).not.toContain(why);
    // Without an answer nobody knows, so that is not red, and stays while they type.
    api.confirmSecondStep.mockImplementation(offline);
    api.secondStepStatus.mockImplementation(offline);
    await press("Turn on");
    const unsure = t("en", "secondStep.noAnswer");
    expect(colorOf(unsure)).toBe(colors.text);
    await type("Six-digit code", "111111");
    expect(words()).toContain(unsure);
  });

  it("what didn't work has no tick, and is red", async () => {
    api.secondStepStatus.mockResolvedValue(OFF);
    api.setUpSecondStep.mockImplementation(() => refuse(500));
    await show(<SecurityScreen />, DETAILS);
    await press("Set up the second step");
    expect(colorOf(t("en", "secondStep.failed"))).toBe(colors.alarm);
  });

  describe("confirming that it's them with an emailed code", () => {
    const FIELD = "Code from the email";
    beforeEach(async () => {
      api.secondStepStatus.mockResolvedValue(OFF);
      api.setUpSecondStep.mockImplementationOnce(() =>
        refuse(403, { error: "fresh_auth_required", methods: ["email"] }),
      );
      api.setUpSecondStep.mockResolvedValue(SETUP);
      api.startFreshAuth.mockResolvedValue({ challengeId: "c" });
      await show(<SecurityScreen />, DETAILS);
      await press("Set up the second step");
    });

    it("they may look for the code in their email, as the question is nowhere else", async () => {
      expect(onErrand()).toBe(true);
      api.confirmFreshAuth.mockResolvedValue({});
      await press("Email me a code");
      expect(onErrand()).toBe(true);
      await close();
      expect(onErrand()).toBe(false);
    });

    it("has the address on a line of its own, and the keyboard comes with the field", async () => {
      expect(words()).toContain("We'll email a code to\nada@example.com\n");
      expect(moved.focused).toEqual([]);
      await press("Email me a code");
      expect(words()).toContain("We sent it to\nada@example.com\n");
      expect(moved.focused).toEqual([FIELD]);
      await type(FIELD, "1234");
      await press("Send a new code");
      expect(words()).toContain("New code sent.");
      expect(field(FIELD).props.value).toBe("");
      expect(pressablesWithoutNameOrRoom()).toEqual([]);
    });

    it("says a wrong code at the field, until they type the next one", async () => {
      await press("Email me a code");
      api.confirmFreshAuth.mockImplementation(() => refuse(401, { error: "wrong_code" }));
      await type(FIELD, "12345678");
      await press("Confirm");
      const why = t("en", "fresh.email.wrongCode");
      expect(field(FIELD).props.accessibilityHint).toBe(why);
      expect(moved.focused.at(-1)).toBe(FIELD);
      await type(FIELD, "8");
      expect(words()).not.toContain(why);
      // A lost answer is not the fault of the code.
      await type(FIELD, "87654321");
      api.confirmFreshAuth.mockImplementation(offline);
      await press("Confirm");
      const unsure = t("en", "secondStep.problem.unknown");
      expect(colorOf(unsure)).toBe(colors.text);
      expect(field(FIELD).props.accessibilityHint).toBeUndefined();
    });
  });

  it("the key can be selected, in groups of four", async () => {
    api.secondStepStatus.mockResolvedValue(OFF);
    api.setUpSecondStep.mockResolvedValue(SETUP);
    await show(<SecurityScreen />, DETAILS);
    await press("Set up the second step");
    const key = root().find(
      (node) => String(node.type) === "Text" && node.props.children === "ABCD ABCD ABCD MNOP",
    );
    expect(key.props.selectable).toBe(true);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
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

describe("what they agreed to", () => {
  const WITHDRAW = (title: string) => `Withdraw this agreement: ${title}`;
  const HEALTH = WITHDRAW(LEGAL.health_data.title);
  const FAMILY = WITHDRAW(LEGAL.family_name_age.title);
  const consent = { version: "2026-01-01-2", acceptedAt: "2026-01-02T12:00:00.000Z" };
  const agreed = (...kinds: ConsentKind[]) =>
    ({
      ...DETAILS,
      consents: kinds.map((kind) => ({ ...consent, kind, withdrawnAt: null })),
    }) as never;
  const said = vi.spyOn(notice, "show");

  it("has the day and the text of each that counts, and how the terms end", async () => {
    await show(<PrivacyScreen />, {
      ...DETAILS,
      consents: [
        { ...consent, kind: "terms", withdrawnAt: null },
        { ...consent, kind: "family_name_age", withdrawnAt: consent.acceptedAt },
      ],
    } as never);
    expect(words()).toContain("You agreed on 2 January 2026.");
    expect(words().match(/Text of 1 January 2026\n/g)).toHaveLength(1);
    expect(words()).not.toContain("2026-01-01");
    expect(words()).toContain(t("en", "privacy.terms.end"));
    expect(() => button(/^Withdraw/.source)).toThrow();
    expect(words()).not.toContain("website");
    const goTo = vi.spyOn(alone, "navigate");
    await press(`Read “${LEGAL.terms.title}”, Text of 1 January 2026`);
    expect(goTo).toHaveBeenCalledExactlyOnceWith("AgreedText", {
      ...{ kind: "terms", version: "2026-01-01-2" },
    });
  });

  it.each(["terms", "health_data", "family_name_age"] as const)(
    "can be read whole in the app: %s",
    async (kind) => {
      const { version, body, title } = LEGAL[kind];
      await show(<AgreedTextScreen route={{ params: { kind, version } }} />, DETAILS);
      expect(words()).toContain(title);
      for (const paragraph of body) expect(words()).toContain(paragraph);
      expect(words().includes(t("en", "legal.draft"))).toBe(LEGAL[kind].draft);
      expect(words()).not.toContain("This is a different one.");
      await show(<AgreedTextScreen route={{ params: { kind, version: "2026-01-01-2" } }} />);
      expect(words()).toContain("You agreed to the text of 1 January 2026. This is a different");
      await setPhone({ width: 360, height: 640, fontScale: 2 });
      expect(pressablesWithoutNameOrRoom()).toEqual([]);
    },
  );

  it("about their health data ends after asking, and then the health pages close", async () => {
    await show(<PrivacyScreen />, agreed("terms", "health_data"));
    await press(HEALTH);
    expect(words()).toContain(WITHDRAWING);
    expect(words()).not.toContain(WITHDRAWING_ENDS_FAMILIES);
    expect(words()).not.toContain(t("en", "privacy.withdraw.proposed"));
    await press("Keep it");
    expect(api.withdrawHealthData).not.toHaveBeenCalled();
    await press(HEALTH);
    await press("Yes, withdraw it");
    expect(api.withdrawHealthData).toHaveBeenCalledOnce();
    expect(askAnew).toHaveBeenCalledOnce();
  });

  it("warns of the families that end too, and of one that waits, unless there is none", async () => {
    const all = { ...(agreed("health_data", "family_name_age") as object), familyEnabled: true };
    api.proposedFamilies.mockImplementationOnce(offline);
    await show(<PrivacyScreen />, all);
    await press(HEALTH);
    expect(words()).toContain(WITHDRAWING_ENDS_FAMILIES);
    expect(words()).toContain(t("en", "privacy.withdraw.proposed"));
    api.proposedFamilies.mockResolvedValue([]);
    await show(<PrivacyScreen />, all);
    await press(FAMILY);
    expect(words()).toContain(WITHDRAWING_NAME_AND_AGE);
    expect(words()).not.toContain(t("en", "privacy.withdraw.proposed"));
  });

  it("about their name ends after asking, and it says that they left", async () => {
    await show(<PrivacyScreen />, agreed("family_name_age"));
    await press(FAMILY);
    await press("Yes, withdraw it");
    expect(api.withdrawNameAndAge).toHaveBeenCalledOnce();
    expect(said).toHaveBeenCalledExactlyOnceWith(t("en", "privacy.leftFamilies"));
    expect(askAgain).toHaveBeenCalledOnce();
    expect(askAnew).not.toHaveBeenCalled();
  });

  it("stays, and the question too, if nobody knows whether that worked", async () => {
    await show(<PrivacyScreen />, agreed("health_data"));
    api.withdrawHealthData.mockImplementationOnce(offline);
    await press(HEALTH);
    await press("Yes, withdraw it");
    expect(words()).toContain(t("en", "privacy.withdraw.unsure"));
    expect(askAnew).not.toHaveBeenCalled();
    await press("Yes, withdraw it");
    expect(askAnew).toHaveBeenCalledOnce();
  });
});

describe("the devices", () => {
  const one = {
    ...{ id: "1", kind: "app", browser: null, system: "Android", current: true },
    ...{ signedInAt: "2026-01-02T12:00:00.000Z", lastSeenAt: "2026-01-03T12:00:00.000Z" },
  };
  const other = { ...one, id: "2", kind: "web", browser: "Firefox", system: "Windows" };
  const OUT = /^Sign out Firefox on Windows\. Last used: 3 Jan 2026/;
  const said = vi.spyOn(notice, "show");
  const pressOut = async () => {
    const [found] = root().findAll(
      (node) => String(node.type) === "Pressable" && OUT.test(node.props.accessibilityLabel ?? ""),
    );
    await act(async () => found?.props.onPress());
  };
  beforeEach(() => {
    api.listSessions.mockResolvedValue([{ ...other, current: false }, one]);
  });

  it("say where they are signed in, and only another one can be signed out", async () => {
    await show(<DevicesScreen />, DETAILS);
    expect(words()).toContain("Firefox on Windows");
    expect(words().match(/This phone/g)).toHaveLength(1);
    expect(words().indexOf("This phone")).toBeLessThan(words().indexOf("Firefox on Windows"));
    expect(words()).toMatch(/Signed in: 2 Jan 2026, \d\d:00$/m);
    expect(words().match(/Sign out/g)).toHaveLength(1);
    expect(words()).toContain(t("en", "sessions.widgets"));
    expect(words()).not.toContain("website");
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("say how near a time is, and the seconds only if two would read the same", async () => {
    const at = new Date();
    at.setHours(0, 0, 7, 0);
    const time = at.toISOString();
    const twin = { ...other, current: false, signedInAt: time, lastSeenAt: time };
    const later = new Date(at.getTime() + 20_000).toISOString();
    api.listSessions.mockResolvedValue([twin, one]);
    await show(<DevicesScreen />, DETAILS);
    expect(words()).toMatch(/Signed in: Today, 00:00$/m);
    api.listSessions.mockResolvedValue([twin, { ...twin, id: "3", signedInAt: later }, one]);
    await show(<DevicesScreen />, DETAILS);
    expect(words()).toMatch(/Signed in: .*00:00:07$/m);
    expect(words()).toMatch(/Signed in: .*00:00:27$/m);
    expect(words()).toMatch(/Signed in: 2 Jan 2026, \d\d:00$/m);
  });

  it("are signed out after asking, and the list is asked for again", async () => {
    await show(<DevicesScreen />, DETAILS);
    await pressOut();
    expect(words()).toContain("Sign out Firefox on Windows?");
    expect(words()).toContain(t("en", "phone.devices.ask.does"));
    await press("Cancel");
    expect(api.revokeSession).not.toHaveBeenCalled();
    await pressOut();
    api.listSessions.mockResolvedValue([one]);
    await pressYes();
    expect(api.revokeSession).toHaveBeenCalledExactlyOnceWith("2");
    expect(said).toHaveBeenCalledExactlyOnceWith("Firefox on Windows is signed out.");
    expect(words()).not.toContain("Firefox on Windows");
  });

  it("say if it had ended already, was refused, or if nobody knows", async () => {
    await show(<DevicesScreen />, DETAILS);
    await pressOut();
    api.revokeSession.mockImplementationOnce(offline);
    await pressYes();
    expect(words()).toContain("We don't know if that worked. Try again.");
    api.revokeSession.mockImplementationOnce(() => refuse(400));
    await pressYes();
    expect(words()).toContain(t("en", "sessions.signOutFailed"));
    expect(said).not.toHaveBeenCalled();
    api.revokeSession.mockImplementationOnce(() => refuse(404));
    await pressYes();
    expect(said).toHaveBeenCalledExactlyOnceWith(t("en", "sessions.changed"));
    expect(api.listSessions).toHaveBeenCalledTimes(2);
  });
  /** The one in the question: it comes after the one of the list. */
  const pressYes = async () => {
    const all = root().findAll(
      (node) =>
        String(node.type) === "Pressable" &&
        !node.props.accessibilityLabel?.startsWith("Sign out ") &&
        node.findAll(({ props }) => props.children === "Sign out").length > 0,
    );
    await act(async () => all.at(-1)?.props.onPress());
  };
});

describe("the log of what was done", () => {
  it("the activity log: a page at a time, and what they did themselves", async () => {
    const entry = (id: string) => ({
      ...{ eventId: id, eventType: "made.up", subjectId: id, toState: null, metadata: {} },
      createdAt: "2026-01-02T12:00:00.000Z",
    });
    api.listAudit.mockResolvedValueOnce({ items: [entry("1")], nextCursor: "next" });
    api.listAudit.mockResolvedValueOnce({ items: [entry("2")], nextCursor: null });
    await show(<ActivityScreen />, DETAILS);
    await press("Load more");
    // Each day is a part of the page: its title, the part, and then all of them, as far from each
    // other as the parts of the other pages.
    const gaps: unknown[] = [];
    let node = root().findAll(
      ({ type: is, props }) => String(is) === "Text" && /2 January 2026/.test(props.children),
    )[0]?.parent;
    for (; node; node = node.parent) {
      const gap = String(node.type) === "View" && StyleSheet.flatten(node.props.style)?.gap;
      if (gap) gaps.push(gap);
    }
    expect(gaps.slice(0, 2)).toEqual([space.s3, space.s7]);
    // The same again within the hour is one row, with all of them in it.
    expect(words().match(/Something else happened in your account/g)).toHaveLength(1);
    expect(words()).toContain("2 times in that hour");
    const [fold] = root().findAll(
      (node) =>
        String(node.type) === "Pressable" && node.props.accessibilityState?.expanded === false,
    );
    await act(async () => fold?.props.onPress());
    // Both were in the same second, which is one line that says so.
    expect(words()).toMatch(/\d\d:00:00 · 2 times\n/);
    expect(() => button("Load more")).toThrow();
    expect(words()).not.toMatch(/family/i);
    api.listAudit.mockResolvedValue({ items: [], nextCursor: null });
    await press("Activity log: What I did");
    expect(api.listAudit.mock.lastCall?.[0]).toMatchObject({ scope: "by_me" });
    expect(words()).toContain("No activity yet.");
  });

  it("the activity log has two short names, and says below what the second one leaves out", async () => {
    api.listAudit.mockResolvedValue({ items: [], nextCursor: null });
    await show(<ActivityScreen />, { ...DETAILS, familyEnabled: true });
    expect(button("Activity log: Everything").props.accessibilityState.checked).toBe(true);
    expect(words()).not.toContain(t("en", "audit.byMeNoteFamily"));
    await press("Activity log: What I did");
    expect(words()).toContain(t("en", "audit.byMeNoteFamily"));
  });

  it("the activity log leaves nothing out, and keeps days and hours apart", () => {
    const at = (id: string, time: string) => ({ id, createdAt: new Date(time).toISOString() });
    const all = [
      at("a", "2026-01-03T10:59:00"),
      at("b", "2026-01-03T10:01:00"),
      at("c", "2026-01-03T09:59:00"),
      at("d", "2026-01-02T10:30:00"),
    ];
    const days = inDays(all, () => "other" as never);
    expect(days.map(({ day }) => day)).toEqual(["2026-01-03", "2026-01-02"]);
    const ids = days.map(({ groups }) => groups.map(({ entries }) => entries.map(({ id }) => id)));
    expect(ids).toEqual([[["a", "b"], ["c"]], [["d"]]]);
    const kinds = inDays(all.slice(0, 2), ({ id }) => id as never);
    expect(kinds[0]?.groups).toHaveLength(2);
  });

  it("the activity log counts those of the same second, and leaves none out", () => {
    expect(bySecond(["10:03", "10:02", "10:02", "10:02", "10:01"])).toEqual([
      { time: "10:03", count: 1 },
      { time: "10:02", count: 3 },
      { time: "10:01", count: 1 },
    ]);
    expect(bySecond([])).toEqual([]);
  });

  it("the activity log puts newer ones in front, and begins anew if some may be missing", () => {
    const page = (ids: string, nextCursor: string | null) =>
      ({ items: [...ids].map((eventId) => ({ eventId })), nextCursor }) as never;
    const idsOf = ({ items }: ReturnType<typeof withNewest>) =>
      items.map(({ eventId }) => eventId).join("");
    const joined = withNewest(page("xab", "2"), page("abcd", "3"));
    expect([idsOf(joined), joined.nextCursor]).toEqual(["xabcd", "3"]);
    const anew = withNewest(page("xyz", "2"), page("abcd", "3"));
    expect([idsOf(anew), anew.nextCursor]).toEqual(["xyz", "2"]);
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

it("all pages of the account are there with text twice as large on a narrow phone", async () => {
  api.secondStepStatus.mockResolvedValue({ on: false, turnedOnAt: null, recoveryCodesLeft: 0 });
  api.listSessions.mockResolvedValue([]);
  api.listAudit.mockResolvedValue({ items: [], nextCursor: null });
  const all = [ProfileScreen, SecurityScreen, PrivacyScreen, DevicesScreen, ActivityScreen];
  for (const One of all) {
    await show(<One />, { ...DETAILS, consents: [] } as never);
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    // Nothing is cut after some lines.
    expect(root().findAll((node) => Number(node.props.numberOfLines) > 0)).toEqual([]);
  }
});
