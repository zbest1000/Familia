// A view on Android doesn't cut off its own ripple, only what is inside of it. So whatever is round
// and can be pressed stands in a part that is as round, and that cuts.

import { View } from "react-native";
import { afterEach, describe, expect, it } from "vitest";

import {
  Button,
  Buttons,
  Cell,
  Cells,
  corners,
  ICONS,
  RoundButton,
  Sheet,
  type ButtonLook,
} from "../src/ui";

import { around, button, close, lookOf, setPhone, show } from "./helpers";

const nothing = () => {};
afterEach(close);

describe("the ripple of Android", () => {
  it("is cut by a part around the button that has the same corners, in each look", async () => {
    const looks: ButtonLook[] = ["main", "second", "light", "danger", "call"];
    for (const look of looks) {
      await show(<Button look={look} label="Press me" onPress={nothing} />);
      expect(around(button("Press me"))).toMatchObject({
        ...{ overflow: "hidden", borderRadius: corners.pill },
      });
      expect(lookOf(button("Press me")).borderRadius).toBe(corners.pill);
    }
  });

  it("is cut around a sign and around a kind of record too", async () => {
    await show(
      <>
        <RoundButton icon={ICONS.goBack} label="Back" onPress={nothing} />
        <Cells>
          <Cell kind="visits" title="Visits" onPress={nothing} />
        </Cells>
      </>,
    );
    expect(around(button("Back"))).toMatchObject({
      ...{ overflow: "hidden", borderRadius: corners.pill, width: 48 },
    });
    expect(around(button("Visits"))).toMatchObject({
      ...{ overflow: "hidden", borderRadius: corners.card, flexGrow: 1 },
    });
  });

  it("needs nothing around what has no corners", async () => {
    await show(
      <View>
        <Button look="quiet" label="Go on" onPress={nothing} />
      </View>,
    );
    expect(around(button("Go on")).overflow).toBeUndefined();
  });
});

describe("where a button stands", () => {
  it("is said by the part around it, and how it looks by the button", async () => {
    await show(
      <Button
        label="Middle"
        onPress={nothing}
        style={{ alignSelf: "center", marginTop: 8, paddingLeft: 12 }}
      />,
    );
    expect(around(button("Middle"))).toMatchObject({
      ...{ alignSelf: "center", marginTop: 8, maxWidth: "100%" },
    });
    expect(around(button("Middle")).paddingLeft).toBeUndefined();
    expect(lookOf(button("Middle"))).toMatchObject({ paddingLeft: 12, minHeight: 52 });
    expect(lookOf(button("Middle")).marginTop).toBeUndefined();
    expect(lookOf(button("Middle")).alignSelf).toBeUndefined();
  });

  it("is as high as the one beside it, and as wide as its words", async () => {
    await show(
      <Buttons>
        <Button label="Yes" onPress={nothing} />
        <Button look="second" label="No" onPress={nothing} />
      </Buttons>,
    );
    for (const label of ["Yes", "No"]) {
      // In a line, a button is as high as the part around it, also if that is higher than its words.
      expect(around(button(label))).toMatchObject({
        alignSelf: "flex-start",
        flexDirection: "row",
      });
      expect(lookOf(button(label))).toMatchObject({ minHeight: 48 });
      expect(lookOf(button(label)).alignSelf).toBeUndefined();
    }
  });

  // A phone gives what grows all the room that is left on the page: "Start a check-in" on Home was
  // as high as the whole screen, and everything below it was gone.
  it("never grows if it is only as wide as its words", async () => {
    await show(
      <>
        <Button look="light" label="Start a check-in" onPress={nothing} />
        <Button look="second" compact label="Open" onPress={nothing} />
      </>,
    );
    for (const label of ["Start a check-in", "Open"]) {
      expect(lookOf(button(label)).flexGrow).toBeUndefined();
      // Long words still go on in a second line.
      expect(lookOf(button(label)).flexShrink).toBe(1);
    }
  });

  it("is as wide as the part around it, where that is as wide as the page", async () => {
    await show(
      <>
        <Button label="Save" onPress={nothing} />
        <RoundButton icon={ICONS.goBack} label="Back" onPress={nothing} />
        <Cells>
          <Cell kind="visits" title="Visits" onPress={nothing} />
        </Cells>
      </>,
    );
    for (const label of ["Save", "Back", "Visits"]) {
      expect(around(button(label)).flexDirection).toBe("row");
      expect(lookOf(button(label)).flexGrow).toBe(1);
    }
  });

  it("is over the whole width in the foot of a sheet, also with large text", async () => {
    await setPhone({ fontScale: 2, width: 360, height: 640 });
    await show(
      <Sheet
        isOpen
        title="Really?"
        onClose={nothing}
        foot={<Button look="second" label="Keep it" onPress={nothing} />}
      >
        {null}
      </Sheet>,
    );
    expect(around(button("Keep it")).alignSelf).toBe("stretch");
  });
});
