// Insurance.

import { t } from "@familia/copy";
import { MAX_DOCUMENT_BYTES } from "@familia/sdk";
import { useState } from "react";
import { Image } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { takeNext } from "../src/lib/say-next";
import {
  InsuranceCardScreen,
  InsuranceEditScreen,
  InsuranceScreen,
} from "../src/screens/me/InsuranceScreens";
import { Button, colors } from "../src/ui";
import { Around } from "../src/ui/page";

import { onPhone, person } from "./files";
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
  words,
  around,
  lookOf,
} from "./helpers";
import { DETAILS, offline, refuse } from "./me";
import { at, haveNothing, MADE, on } from "./me-records";
import { alone } from "./navigation";
import { heic } from "./photos";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", async () => (await import("./me-records")).asModule);

beforeEach(haveNothing);
afterEach(async () => {
  await close();
  vi.clearAllMocks();
});

/** As the phone reads a photo that the API sent. */
const readsPhotos = () =>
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
    // Not even loaded.
    expect(on("getInsurancePlan")).not.toHaveBeenCalled();
    await press("Show the member ID: Made Up Mutual, Medical");
    expect(words()).toContain("XYZ123456789");
    await press("Hide the member ID: Made Up Mutual, Medical");
    expect(words()).not.toContain("XYZ123456789");
    // Someone else may hold the phone when the app comes back.
    await press("Show the member ID: Made Up Mutual, Medical");
    await comeBack();
    expect(words()).not.toContain("XYZ123456789");
  });

  it("can be changed with the button that a record has", async () => {
    on("getInsurancePlan").mockResolvedValue(PLAN);
    await show(<InsuranceCardScreen {...at("i")} />, DETAILS);
    expect(around(button("Change")).alignSelf).toBe("flex-start");
    expect(lookOf(button("Change")).backgroundColor).toBe(colors.act);
  });

  it("stays covered if they leave the app while the number loads", async () => {
    on("listInsurancePlans").mockResolvedValue([LISTED]);
    let answer: (plan: object) => void = () => {};
    on("getInsurancePlan").mockImplementation(() => new Promise((done) => (answer = done)));
    await show(<InsuranceScreen />, DETAILS);
    await press("Show the member ID: Made Up Mutual, Medical");
    await comeBack();
    await act(async () => answer(PLAN));
    expect(words()).not.toContain("XYZ123456789");
    // Nor is it kept: the next time it is asked for again.
    await press("Show the member ID: Made Up Mutual, Medical");
    expect(words()).not.toContain("XYZ123456789");
    await act(async () => answer(PLAN));
    expect(words()).toContain("XYZ123456789");
  });

  it("has the Change that it tells them to press if a number can't be read", async () => {
    const go = vi.spyOn(alone, "navigate");
    const unreadable = { ...LISTED, memberIdEnd: null, memberIdUnreadable: true };
    on("listInsurancePlans").mockResolvedValue([unreadable]);
    await show(<InsuranceScreen />, DETAILS);
    expect(words()).toContain(t("en", "insurance.memberIdUnreadable"));
    await press("Change: Made Up Mutual, Medical");
    expect(go).toHaveBeenLastCalledWith("InsuranceEdit", { id: "i" });
    expect(button("Show my card: Made Up Mutual, Medical")).toBeTruthy();
    expect(pressablesWithoutNameOrRoom()).toEqual([]);

    // The same if that only comes out when they ask for it.
    on("listInsurancePlans").mockResolvedValue([LISTED]);
    on("getInsurancePlan").mockResolvedValue({ ...PLAN, memberId: null, memberIdUnreadable: true });
    await show(<InsuranceScreen />, DETAILS);
    expect(() => button("Change: Made Up Mutual, Medical")).toThrow();
    await press("Show the member ID: Made Up Mutual, Medical");
    expect(words()).toContain(t("en", "insurance.memberIdUnreadable"));
    expect(button("Change: Made Up Mutual, Medical")).toBeTruthy();
    go.mockRestore();
  });

  it("goes to the question whether it is a change or another one", async () => {
    on("addInsurancePlan").mockImplementationOnce(offline);
    on("addInsurancePlan").mockImplementation(() =>
      refuse(409, { error: "already_saved", id: "i" }),
    );
    on("updateInsurancePlan").mockResolvedValue(PLAN);
    await show(<InsuranceEditScreen route={{ params: {} }} />, DETAILS);
    await press("Kind of plan: Medical");
    await type("Insurer", "Made Up Mutual");
    await press("Save");
    expect(words()).toContain(t("en", "form.unsure"));
    await type("Insurer", "Made Up");
    expect(moved.scrolledTo).toEqual([]);
    moved.y = 1500;
    await press("Save");
    expect(words()).toContain(t("en", "form.savedAlready.title"));
    expect(() => button("Save")).toThrow();
    expect(moved.scrolledTo).toEqual([1488]);
    // Typing on takes the question away, and the page stays where it is.
    await type("Insurer", "Made Up M");
    expect(words()).not.toContain(t("en", "form.savedAlready.title"));
    expect(moved.scrolledTo).toHaveLength(1);
    await press("Save");
    expect(moved.scrolledTo).toEqual([1488, 1488]);
    await press("Change that one");
    expect(on("updateInsurancePlan").mock.lastCall?.[1]).toMatchObject({ insurer: "Made Up M" });
  });

  it("puts a plan that has ended last, and it looks and reads as one", async () => {
    const old = { ...LISTED, id: "o", insurer: "Old Mutual", endsOn: "2020-01-31" };
    on("listInsurancePlans").mockResolvedValue([old, LISTED]);
    await show(<InsuranceScreen />, DETAILS);
    expect(words()).toMatch(/Made Up Mutual[^]*Old Mutual[^]*This plan ended on 31 January 2020\./);
    const dark = root().findAll(
      ({ type, props }) =>
        String(type) === "View" && JSON.stringify(props.style ?? null).includes("#17474F"),
    );
    expect(dark).toHaveLength(1);
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
  });

  it("has the card for the counter, with its photo on the whole screen", async () => {
    readsPhotos();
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
    const large = () => JSON.stringify(photos().at(-1)?.props.style);
    expect(large()).toContain('"0deg"');
    await press("Turn the photo");
    expect(large()).toContain('"90deg"');
    expect(pressablesWithoutNameOrRoom()).toEqual([]);
    await press("Close");
    expect(modal().visible).toBe(false);
    vi.unstubAllGlobals();
  });

  it("needs a kind and an insurer, and sends only what was changed", async () => {
    on("addInsurancePlan").mockResolvedValue(PLAN);
    await show(<InsuranceEditScreen route={{ params: {} }} />, DETAILS);
    moved.y = 300;
    await press("Save");
    expect(words()).toContain("Choose the kind of plan.");
    // Also beside the button, with the field, and the page goes there.
    expect(words().split("Choose the kind of plan.")).toHaveLength(3);
    expect(moved.scrolledTo).toEqual([288]);
    await press("Kind of plan: Medical");
    await press("Save");
    expect(words()).toContain("Write the name of the insurer.");
    expect(moved.focused).toEqual(["Insurer"]);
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

  it("opens the fold with the field that is wrong, and says no number on a closed one", async () => {
    on("getInsurancePlan").mockResolvedValue(PLAN);
    await show(<InsuranceEditScreen {...at("i")} />, DETAILS);
    expect(button("What's on the card, 1 filled in")).toBeTruthy();
    expect(words()).not.toContain("XYZ123456789");
    await press("What you pay");
    await type("Copays", "x".repeat(5000));
    await press("What you pay, 1 filled in");
    expect(() => field("Copays")).toThrow();
    await press("Save");
    expect(words()).toMatch(/"Copays" is too long/);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 80)));
    expect(moved.focused).toEqual(["Copays"]);
    expect(on("updateInsurancePlan")).not.toHaveBeenCalled();
  });

  it("does not say that it failed to remove a plan when nobody knows", async () => {
    on("getInsurancePlan").mockResolvedValue(PLAN);
    on("deleteInsurancePlan").mockImplementation(offline);
    const back = vi.spyOn(alone, "goBack");
    await show(<InsuranceCardScreen {...at("i")} />, DETAILS);
    await press("Remove");
    await press("Remove it for good");
    expect(words()).toContain(t("en", "record.removeNotYet"));
    expect(words()).not.toContain(t("en", "record.removeFailed"));
    on("getInsurancePlan").mockImplementation(offline);
    await press("Look again");
    expect(words()).toContain(t("en", "record.removeUnsure"));
    expect(back).not.toHaveBeenCalled();
    on("getInsurancePlan").mockImplementation(() => refuse(404));
    await press("Look again");
    expect(back).toHaveBeenCalledOnce();
    expect(takeNext()).toBe("The plan is removed.");
    back.mockRestore();
  });

  it("says in the header whose costs these are, once the card has moved away", async () => {
    on("getInsurancePlan").mockResolvedValue(PLAN);
    const onUnderHeader = vi.fn();
    await show(
      <Around value={{ title: "Insurance card", onUnderHeader }}>
        <InsuranceCardScreen {...at("i")} />
      </Around>,
      DETAILS,
    );
    const page = root().findByType("ScrollView" as never).props;
    await act(async () => {
      page.onContentSizeChange?.(300, 2000);
      page.onScroll({ nativeEvent: { contentOffset: { y: 600 } } });
    });
    expect(onUnderHeader).toHaveBeenLastCalledWith("Made Up Mutual");
  });

  it("prints what is on the card in two columns, and a long number over all of it", async () => {
    on("getInsurancePlan").mockResolvedValue({
      ...{ ...PLAN, groupNumber: "GR-20418", rxBin: "610000", rxPcn: "BHHRX-0123456789-LONG" },
      ...{ startsOn: "2020-01-01", endsOn: "2999-12-31" },
    });
    await show(<InsuranceCardScreen {...at("i")} />, DETAILS);
    /** How wide the pair with this name is. */
    const width = (name: string) => {
      const [label] = root().findAll(
        ({ type, props }) => String(type) === "Text" && props.children === name,
      );
      let up = label!.parent;
      while (up && String(up.type) !== "View") up = up.parent;
      return Object.assign({}, ...[up!.props.style].flat()).width;
    };
    for (const name of ["Group number", "BIN", "Started on", "Ends on"]) {
      expect(width(name)).toBe("47%");
    }
    expect(width("PCN")).toBe("100%");
    await setPhone({ width: 360, height: 640, fontScale: 2 });
    expect(width("BIN")).toBe("100%");
  });

  it("asks for the holder's name only if that is someone else", async () => {
    await show(<InsuranceEditScreen route={{ params: {} }} />, DETAILS);
    expect(() => field("Name of the plan holder")).toThrow();
    await press("Who holds the plan?: I hold it myself");
    expect(() => field("Name of the plan holder")).toThrow();
    await press("Who holds the plan?: My parent");
    await type("Name of the plan holder", "Tomas");
    // What is typed is never hidden.
    await press("Who holds the plan?: I hold it myself");
    expect(field("Name of the plan holder").props.value).toBe("Tomas");
  });

  it("keeps the field of a holder's name while they clear it to type another one", async () => {
    for (const relationToHolder of ["self", null]) {
      on("getInsurancePlan").mockResolvedValue({ ...PLAN, relationToHolder, holderName: "Tomas" });
      await show(<InsuranceEditScreen {...at("i")} />, DETAILS);
      await press(`What's on the card, ${relationToHolder ? 3 : 2} filled in`);
      await type("Name of the plan holder", "");
      expect(field("Name of the plan holder").props.value).toBe("");
      await type("Name of the plan holder", "Tomás");
      expect(field("Name of the plan holder").props.value).toBe("Tomás");
      // Empty, it goes once they say again that nobody else holds the plan.
      await type("Name of the plan holder", "");
      await press("Who holds the plan?: My parent");
      await press("Who holds the plan?: I hold it myself");
      expect(() => field("Name of the plan holder")).toThrow();
    }
  });

  describe("the photos in the form", () => {
    const FRONT = "file:///cache/ImagePicker/front.jpg";
    const BACK = "file:///cache/ImagePicker/back.jpg";
    const take = (side: string, uri: string, way = "Take a photo") => {
      person.picks = { uri };
      return press(`Photo of the ${side}: ${way}`);
    };
    const takeOff = (side: string) => press(`Take this photo off the plan (${side} of the card)`);
    const fillIn = async () => {
      await show(<InsuranceEditScreen route={{ params: {} }} />, DETAILS);
      await press("Kind of plan: Medical");
      await type("Insurer", "Made Up Mutual");
    };
    const change = () => show(<InsuranceEditScreen {...at("i")} />, DETAILS);
    beforeEach(() => {
      Object.assign(person, { allowsCamera: true, picks: null, asked: null, meanwhile: null });
      onPhone.clear();
      readsPhotos();
      on("uploadDocument").mockReset();
      on("uploadDocument").mockResolvedValueOnce({ id: "one" }).mockResolvedValue({ id: "two" });
      on("addInsurancePlan").mockReset();
      on("addInsurancePlan").mockResolvedValue(PLAN);
      on("updateInsurancePlan").mockReset();
      on("updateInsurancePlan").mockResolvedValue(PLAN);
      on("insurancePhoto").mockResolvedValue(new Blob(["made up"]));
      on("getInsurancePlan").mockResolvedValue({ ...PLAN, frontPhotoId: "old" });
    });

    it("go with a new plan: as sensitive documents that nobody reads, and no copy stays", async () => {
      await fillIn();
      expect(words()).toContain(t("en", "insurance.photos.hint"));
      expect(words()).not.toContain("website");
      await take("front", FRONT);
      await take("back", BACK, "Choose a photo");
      expect(
        root()
          .findAllByType(Image)
          .map(({ props }) => props.source.uri),
      ).toEqual([...[FRONT, BACK]]);
      // An iPhone gives a photo as HEIC otherwise, which the plan can't have.
      expect(person.asked).toMatchObject({ preferredAssetRepresentationMode: "compatible" });
      // Nothing is sent before they save.
      expect(on("uploadDocument")).not.toHaveBeenCalled();
      await press("Save");
      expect(on("uploadDocument").mock.calls.map(([sent]) => sent)).toMatchObject(
        ["front", "back"].map((side) => ({
          ...{ kind: "insurance", title: `Insurance card, ${side}`, read: "no" },
          ...{ sensitivity: "sensitive", file: { type: "image/jpeg" } },
        })),
      );
      expect(on("addInsurancePlan").mock.lastCall?.[0]).toMatchObject({
        ...{ insurer: "Made Up Mutual", frontPhotoId: "one", backPhotoId: "two" },
      });
      expect([...onPhone.keys()]).toEqual([]);
    });

    it("aren't uploaded again by a second try", async () => {
      await fillIn();
      await take("front", FRONT);
      on("addInsurancePlan").mockImplementationOnce(offline);
      await press("Save");
      expect(words()).toContain(t("en", "form.unsure"));
      expect(onPhone.has(FRONT)).toBe(true);
      await press("Save");
      expect(on("uploadDocument")).toHaveBeenCalledOnce();
      expect(on("addInsurancePlan").mock.lastCall?.[0]).toMatchObject({ frontPhotoId: "one" });
      expect(onPhone.size).toBe(0);
    });

    it("can be replaced and taken off, and only that is sent", async () => {
      await change();
      expect(root().findAllByType(Image)).toHaveLength(1);
      await take("front", FRONT);
      await take("front", BACK);
      // The one before it isn't needed any more.
      expect([...onPhone.keys()]).toEqual([BACK]);
      await press("Save");
      expect(on("updateInsurancePlan")).toHaveBeenCalledExactlyOnceWith("i", {
        ...{ frontPhotoId: "one", ifUpdatedAt: MADE.updatedAt },
      });
      await change();
      await takeOff("Front");
      expect(root().findAllByType(Image)).toHaveLength(0);
      await press("Save");
      expect(on("updateInsurancePlan").mock.lastCall?.[1]).toEqual({
        ...{ frontPhotoId: null, ifUpdatedAt: MADE.updatedAt },
      });
    });

    it("leave the phone when they are taken off, dropped with the changes, or left", async () => {
      await change();
      await take("back", BACK);
      await takeOff("Back");
      expect(onPhone.size).toBe(0);
      await take("back", BACK);
      await press(t("en", "form.discard"));
      expect(onPhone.size).toBe(0);
      await take("back", BACK);
      await type("Insurer", "Typed Mutual");
      await show(<Coming back={false} />, DETAILS);
      await press("Go");
      await type("Insurer", "Typed Mutual");
      await take("back", BACK);
      expect(onPhone.has(BACK)).toBe(true);
      await press("Go");
      expect(onPhone.has(BACK)).toBe(false);
      await press("Go");
      // What they typed is still there.
      expect(field("Insurer").props.value).toBe("Typed Mutual");
      expect(() => button("Take this photo off the plan (Back of the card)")).toThrow();
    });

    it("stay while the plan is saved, also if they leave meanwhile", async () => {
      await show(<Coming back />, DETAILS);
      await take("back", BACK);
      let refuseIt: (err: Error) => void = () => {};
      on("updateInsurancePlan").mockImplementationOnce(
        () => new Promise((_, no) => (refuseIt = no)),
      );
      await press("Save");
      await press("Go");
      expect(onPhone.has(BACK)).toBe(true);
      await act(async () => refuseIt(new TypeError("Network request failed")));
      expect(onPhone.has(BACK)).toBe(false);
      await press("Go");
      // It is in their documents by then, so it goes with the next try.
      expect(words()).toContain(t("en", "insurance.photo.saved"));
      await press("Save");
      expect(on("uploadDocument")).toHaveBeenCalledOnce();
      expect(on("updateInsurancePlan").mock.lastCall?.[1]).toMatchObject({ backPhotoId: "one" });
    });

    it("say what is wrong with one, and that the camera isn't allowed", async () => {
      await change();
      person.allowsCamera = false;
      await take("back", BACK);
      expect(words()).toContain(t("en", "phone.documents.noCamera"));
      expect(button(t("en", "phone.documents.settings"))).toBeTruthy();
      person.picks = { uri: BACK, holds: heic() };
      await press("Photo of the back: Choose a photo");
      expect(words()).toContain(t("en", "insurance.photo.wrongType"));
      person.picks = { uri: BACK, holds: new Uint8Array(MAX_DOCUMENT_BYTES + 1) };
      await press("Photo of the back: Choose a photo");
      expect(words()).toMatch(/That file is too large/);
      expect(onPhone.size).toBe(0);
      await setPhone({ width: 360, height: 640, fontScale: 2 });
      expect(pressablesWithoutNameOrRoom()).toEqual([]);
    });

    it("stay chosen if the plan was changed elsewhere, and it says if one is gone", async () => {
      await change();
      await take("back", BACK);
      const newer = { ...PLAN, insurer: "Newer Mutual", updatedAt: "2026-02-02T12:00:00.000Z" };
      on("updateInsurancePlan").mockImplementationOnce(() =>
        refuse(409, { error: "changed_since", current: newer }),
      );
      await press("Save");
      expect(words()).toContain(t("en", "insurance.changedElsewhere"));
      expect(field("Insurer").props.value).toBe("Newer Mutual");
      expect(onPhone.has(BACK)).toBe(true);
      on("updateInsurancePlan").mockImplementationOnce(() =>
        refuse(400, { error: "photo_not_found" }),
      );
      await press("Save");
      expect(words()).toContain(t("en", "insurance.photo.gone"));
      await press("Save");
      expect(on("uploadDocument")).toHaveBeenCalledOnce();
      expect(on("updateInsurancePlan").mock.lastCall?.[1]).toEqual({
        ...{ backPhotoId: "one", ifUpdatedAt: newer.updatedAt },
      });
    });

    /** The form, and a way to leave it and to come back, as with the arrow. */
    function Coming({ back }: { back: boolean }) {
      const [isThere, setThere] = useState(back);
      return (
        <>
          <Button label="Go" onPress={() => setThere((now) => !now)} />
          {isThere ? <InsuranceEditScreen {...at("i")} /> : null}
        </>
      );
    }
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
