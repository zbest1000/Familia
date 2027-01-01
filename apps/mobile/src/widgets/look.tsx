// What the three widgets of Android share. They are drawn by the library as pictures: no hooks, and
// only its own parts. Letters have the size that `fit` found, so Android doesn't scale them again.

import { ink } from "@familia/tokens";
import { LETTERS } from "@familia/ui-mobile";
import { FlexWidget, SvgWidget, TextWidget } from "react-native-android-widget";

import { colors } from "../ui/looks";

import type { Letters } from "./fit";
import type { ReactNode } from "react";
import type { ColorProp, FlexWidgetStyle } from "react-native-android-widget";

/** In dp, as Android tells it. `fontScale` is how large the person wants letters to be. */
export type Room = { width: number; height: number; fontScale: number };
export type Theme = "light" | "dark";

/** From here on there is room for more than one short text. */
export const WIDE = 250;
export const HIGH = 110;
/** From this size of letters on, the next smaller layout. */
export const LARGE_TEXT = 1.3;
export const EDGE = 16;
/** No letters are ever smaller than this part of their size in the app. */
export const LEAST = 0.7;

export type Ground = { ground: ColorProp; words: ColorProp; notes: ColorProp };
export const groundOf = (theme: Theme): Ground =>
  theme === "dark"
    ? { ground: ink[900], words: "#FFFFFF", notes: ink[200] }
    : { ground: "#FFFFFF", words: ink[900], notes: ink[600] };

/** The three addresses of navigation/open-from.ts. */
export type Address = "familia://doses" | "familia://check-in" | "familia://card";

/** All of a widget: one place to press, with one name for a screen reader that says all of it. */
export const pressable = (uri: Address, said: string) => ({
  clickAction: "OPEN_URI",
  clickActionData: { uri },
  accessibilityLabel: said,
});

export function Words({
  children,
  letters,
  scale,
  color,
  isWide = true,
  align = "left",
}: {
  children: string;
  letters: Letters;
  scale: number;
  color: ColorProp;
  /** Whether it takes the whole width, so that it can have several lines. */
  isWide?: boolean;
  align?: "left" | "center" | "right";
}) {
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const { fontFamily, fontSize, lineHeight } = LETTERS[letters];
  return (
    <TextWidget
      text={children}
      allowFontScaling={false}
      style={{
        ...{ fontFamily, color, textAlign: align },
        fontSize: fontSize * scale,
        lineHeight: lineHeight * scale,
        ...(isWide && { width: "match_parent" }),
      }}
    />
  );
}

/** Below each other or beside each other. */
export const Box = ({ children, ...style }: FlexWidgetStyle & { children?: ReactNode }) => (
  <FlexWidget style={style}>{children}</FlexWidget>
);

/** One of `ICONS`, or of a kind: lines of 1.75 with round ends. */
export const Lines = ({ d, size, color }: { d: string; size: number; color: ColorProp }) => (
  <SvgWidget
    style={{ width: size, height: size }}
    svg={[
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">`,
      `<g fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">`,
      `<path d="${d}"/></g></svg>`,
    ].join("")}
  />
);

export const SUN = 14;
/** Only beside the word "Now". On white it has a ring of ink. */
export const Sun = ({ theme }: { theme: Theme }) => (
  <SvgWidget
    style={{ width: SUN, height: SUN }}
    svg={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 14"><circle cx="7" cy="7" r="6" fill="${colors.sun}"${
      theme === "light" ? ` stroke="${colors.sunRing}" stroke-width="2"` : ""
    }/></svg>`}
  />
);
