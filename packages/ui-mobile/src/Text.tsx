import { ink } from "@familia/tokens";
import { Text as RNText, StyleSheet, type TextProps, type TextStyle } from "react-native";

import { useBoldText } from "./bold-text";
import { bolder, FONTS, fontOfWeight, LETTERS, type Variant } from "./letters";

import type { ReactNode, Ref } from "react";

type Props = Omit<TextProps, "style" | "ref"> & {
  ref?: Ref<RNText>;
  variant?: Variant;
  /** The same size in SemiBold. */
  strong?: boolean;
  children: ReactNode;
  style?: TextStyle;
  emphasis?: "primary" | "secondary" | "tertiary";
};

/** Everything that is written in the app, besides what is typed, the header and the tab bar. */
export function Text({
  variant = "body",
  strong = false,
  emphasis = "primary",
  children,
  style,
  ...rest
}: Props) {
  const isBold = useBoldText();
  const { fontWeight, ...looks } = StyleSheet.flatten([
    styles.line,
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    LETTERS[variant],
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    styles[emphasis],
    strong && styles.strong,
    style,
  ]) as TextStyle;
  // A screen that still writes a weight gets the file of that weight, and never both.
  const font = fontWeight === undefined ? looks.fontFamily : fontOfWeight(fontWeight);
  return (
    <RNText {...rest} style={{ ...looks, fontFamily: isBold ? bolder(font) : font }}>
      {children}
    </RNText>
  );
}

const styles = StyleSheet.create({
  // Longer lines are hard to read, as on a tablet.
  line: { maxWidth: 600 },
  strong: { fontFamily: FONTS.semibold },
  primary: { color: ink[900] },
  secondary: { color: ink[600] },
  tertiary: { color: ink[500] },
});
