// The looks that several parts of the screens share. They are the website's.

import { fontSize, ink, radius, space, touch } from "@familia/tokens";
import { StyleSheet } from "react-native";

export const MIN_TARGET = touch.minMobile;

/** For what is wrong. On white it has a contrast of more than 4.5 to 1, as on the website. */
export const PROBLEM_COLOR = "#B91C1C";

export const looks = StyleSheet.create({
  /** Where something is typed. The color is said, or a phone in dark mode writes in white. */
  field: {
    minHeight: MIN_TARGET,
    paddingHorizontal: space.s3,
    paddingVertical: space.s2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: ink[400],
    backgroundColor: "#FFFFFF",
    color: ink[900],
    fontSize: fontSize.body,
  },
  fieldWrong: { borderColor: PROBLEM_COLOR, borderWidth: 2 },
  problem: { color: PROBLEM_COLOR },
  /** On a dark ground. */
  light: { color: "#FFFFFF" },
});
