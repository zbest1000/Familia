// Insurance.

import { t } from "@familia/copy";
import { Image } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  InsuranceCardScreen,
  InsuranceEditScreen,
  InsuranceScreen,
} from "../src/screens/me/InsuranceScreens";

import { button, close, press, root, show, type, words } from "./helpers";
import { DETAILS, offline, refuse } from "./me";
import { at, haveNothing, MADE, on } from "./me-records";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => (await import("./me-records")).asModule);

beforeEach(haveNothing);
afterEach(async () => {
  await close();
  vi.clearAllMocks();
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

it("says so if a plan is not there any more", async () => {
  on("getInsurancePlan").mockImplementation(() => refuse(404));
  await show(<InsuranceCardScreen {...at("x")} />, DETAILS);
  expect(words()).toContain("We can't find this");
  expect(() => button("Try again")).toThrow();
});
