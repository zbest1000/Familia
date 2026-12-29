// The care team.

import { t } from "@familia/copy";
import { Linking, StyleSheet, type ViewStyle } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notice } from "../src/lib/notice";
import { takeNext } from "../src/lib/say-next";
import {
  CareTeamEditScreen,
  CareTeamMemberScreen,
  CareTeamScreen,
} from "../src/screens/me/CareTeamScreens";
import { colorsOf } from "../src/ui";
import { Around } from "../src/ui/page";

import {
  button,
  close,
  field,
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
import { at, haveNothing, MADE, on } from "./me-records";
import { alone } from "./navigation";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => (await import("./me-records")).asModule);
const opened = vi.spyOn(Linking, "openURL");

beforeEach(haveNothing);
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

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
    await press("Call Dr. Made Up, +44 20 7946 0000");
    expect(opened).toHaveBeenLastCalledWith("tel:+442079460000");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await show(<CareTeamMemberScreen {...at("d")} />, DETAILS);
    // Here everyone can read the number on the button.
    await press("Call +44 20 7946 0000");
    expect(opened).toHaveBeenLastCalledWith("tel:+442079460000");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Open portal.example.org");
    expect(opened).toHaveBeenLastCalledWith("https://portal.example.org/in");
  });

  it("only shows a number if it isn't clear what to dial", async () => {
    const unclear = { ...DOCTOR, phone: "ask at the desk" };
    on("listCareTeam").mockResolvedValue([unclear]);
    on("getCareTeamMember").mockResolvedValue(unclear);
    await show(<CareTeamScreen />, DETAILS);
    expect(() => button("Call Dr. Made Up, ask at the desk")).toThrow();
    await show(<CareTeamMemberScreen {...at("d")} />, DETAILS);
    expect(words()).toContain("ask at the desk");
    expect(() => button("Call ask at the desk")).toThrow();
  });

  it("can be read at 200 % on a small phone", async () => {
    on("listCareTeam").mockResolvedValue([DOCTOR]);
    await show(<CareTeamScreen />, DETAILS);
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    const cut = root().findAll((node) => String(node.type) === "Text" && node.props.numberOfLines);
    expect(cut).toEqual([]);
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("has the number of one person in one piece above the button that calls it", async () => {
    on("getCareTeamMember").mockResolvedValue(DOCTOR);
    await show(<CareTeamMemberScreen {...at("d")} />, DETAILS);
    await setPhone({ width: 360, height: 740, fontScale: 2 });
    expect(words()).toContain("+44 20 7946 0000\nCall\n");
    await press("Call +44 20 7946 0000");
    expect(opened).toHaveBeenLastCalledWith("tel:+442079460000");
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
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

  it("one person has the head of a record, with their name and what they do", async () => {
    on("getCareTeamMember").mockResolvedValue(DOCTOR);
    await show(<CareTeamMemberScreen {...at("d")} />, DETAILS);
    expect(words()).toMatch(/^Dr\. Made Up\nPrimary care · Family doctor\n/);
    const grounds = root()
      .findAll((node) => String(node.type) === "View")
      .map(({ props }) => StyleSheet.flatten(props.style as ViewStyle));
    expect(grounds).toContainEqual({ backgroundColor: colorsOf("careTeam").soft });
  });

  it("says in the header whose page it is, once the head has moved away", async () => {
    on("getCareTeamMember").mockResolvedValue(DOCTOR);
    const onUnderHeader = vi.fn();
    await show(
      <Around value={{ title: "Care team", onUnderHeader }}>
        <CareTeamMemberScreen {...at("d")} />
      </Around>,
      DETAILS,
    );
    const page = root().findByType("ScrollView" as never).props;
    await act(async () => {
      page.onContentSizeChange?.(300, 2000);
      page.onScroll({ nativeEvent: { contentOffset: { y: 600 } } });
    });
    expect(onUnderHeader).toHaveBeenLastCalledWith("Dr. Made Up");
  });

  it("can be changed with the button that a record has, and says when it was added", async () => {
    on("getCareTeamMember").mockResolvedValue(DOCTOR);
    await show(<CareTeamMemberScreen {...at("d")} />, DETAILS);
    const change = button("Change").props.style;
    const { alignSelf } = StyleSheet.flatten(
      typeof change === "function" ? change({ pressed: false }) : change,
    );
    // As wide as its words, and not as the page.
    expect(alignSelf).toBe("flex-start");
    expect(words()).toMatch(/You added this on .+\.\n$/);
  });

  it("has a form, of which only the name is needed", async () => {
    const back = vi.spyOn(alone, "goBack");
    on("addCareTeamMember").mockResolvedValue(DOCTOR);
    await show(<CareTeamEditScreen route={{ params: {} }} />, DETAILS);
    moved.y = 500;
    await press("Save");
    // Beside the button it says which field, and the page goes there.
    expect(words()).toContain("Name of the person or place: Write a name.");
    expect(moved.scrolledTo).toEqual([488]);
    expect(moved.focused).toEqual(["Name of the person or place"]);
    await type("Name of the person or place", " Dr. New ");
    await type("Website where you sign in", "not a website");
    await press("Save");
    expect(words()).toContain(`Website where you sign in: ${t("en", "careTeam.portalUrl.wrong")}`);
    await type("Website where you sign in", "");
    await press("Save");
    expect(on("addCareTeamMember")).toHaveBeenCalledExactlyOnceWith({
      ...{ name: "Dr. New", role: null, phone: null, practice: null, address: null },
      ...{ portalUrl: null, notes: null, isPrimary: false, draftId: expect.any(String) },
    });
    expect(back).toHaveBeenCalledOnce();
    expect(takeNext()).toBe("Your care team is saved.");
  });

  it("goes to the question whether it is a change or another one", async () => {
    on("addCareTeamMember").mockImplementationOnce(offline);
    on("addCareTeamMember").mockImplementation(() =>
      refuse(409, { error: "already_saved", id: "d" }),
    );
    on("updateCareTeamMember").mockResolvedValue(DOCTOR);
    await show(<CareTeamEditScreen route={{ params: {} }} />, DETAILS);
    await type("Name of the person or place", "Dr. New");
    await press("Save");
    expect(words()).toContain(t("en", "form.unsure"));
    await type("Name of the person or place", "Dr. Newer");
    moved.y = 900;
    await press("Save");
    expect(() => button("Save")).toThrow();
    expect(moved.scrolledTo).toEqual([888]);
    await press("Change that one");
    expect(on("updateCareTeamMember")).toHaveBeenLastCalledWith(
      "d",
      expect.objectContaining({ name: "Dr. Newer" }),
    );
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
    // The answer was lost, and it is still there: that is not the same as "it failed".
    expect(words()).toContain(t("en", "record.removeNotYet"));
    expect(words()).not.toContain(t("en", "record.removeFailed"));
    // It may still go, so nobody can promise to keep it.
    expect(words()).toMatch(/Look again\nRemove it for good\nNot now\n/);
    // The first one worked after all: it is gone.
    await press("Remove it for good");
    expect(back).toHaveBeenCalledOnce();
    expect(takeNext()).toBe("The person or place is removed.");
  });

  it("says it on the next page if they left before it failed, or nobody knows", async () => {
    on("getCareTeamMember").mockResolvedValue(DOCTOR);
    const told = vi.spyOn(notice, "show");
    let fail: (err: unknown) => void = () => {};
    const leaveMeanwhile = async () => {
      on("deleteCareTeamMember").mockImplementation(
        () => new Promise((_, reject) => (fail = reject)),
      );
      await show(<CareTeamMemberScreen {...at("d")} />, DETAILS);
      await press("Remove");
      await press("Remove it for good");
      await close();
    };
    await leaveMeanwhile();
    await act(async () => fail(await refuse(400).catch((err: unknown) => err)));
    expect(told).toHaveBeenLastCalledWith(t("en", "left.removal.failed"));
    await leaveMeanwhile();
    on("getCareTeamMember").mockImplementation(offline);
    await act(async () => fail(await offline().catch((err: unknown) => err)));
    expect(told).toHaveBeenLastCalledWith(t("en", "left.removal.unsure"));
  });
});

it("says so if a doctor is not there any more", async () => {
  on("getCareTeamMember").mockImplementation(() => refuse(404));
  await show(<CareTeamMemberScreen {...at("x")} />, DETAILS);
  expect(words()).toContain("We can't find this");
  expect(() => button("Try again")).toThrow();
});
