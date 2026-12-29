import { FONTS } from "@familia/ui-mobile";
import { DefaultTheme, type Theme } from "@react-navigation/native";

import { colors } from "../ui/looks";

/**
 * For what the navigators draw themselves: the header and the bar with the places. They write a
 * weight beside each font, so it is always the one that the file has. Then no phone draws a false
 * bold.
 */
export const theme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.text,
    background: colors.page,
    card: colors.page,
    text: colors.text,
    border: colors.hairline,
  },
  fonts: {
    regular: { fontFamily: FONTS.regular, fontWeight: "400" },
    medium: { fontFamily: FONTS.medium, fontWeight: "500" },
    bold: { fontFamily: FONTS.semibold, fontWeight: "600" },
    heavy: { fontFamily: FONTS.semibold, fontWeight: "600" },
  },
};
