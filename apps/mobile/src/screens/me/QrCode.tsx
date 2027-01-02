import { space } from "@familia/tokens";
import { InCard } from "@familia/ui-mobile";
import { useContext, useMemo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { encode } from "uqr";

import { corners, MOST_WIDE } from "../../ui/looks";

/** How wide the code is, whatever the size of the text. */
const LEAST = 240;
const MOST = 280;
const AROUND = space.s6;
/** The edge of the emergency card, which is the widest one. */
const EDGE = 2;

/**
 * How wide and high the frame is. Both are given: with only a width, a phone made it as high as the
 * whole page is wide, and left empty bands above and below the code.
 */
export function sideOfCode(width: number, isInCard: boolean): number {
  // Beside it are the sides of the page, and those of a card with its edge.
  const beside = isInCard ? 4 * space.s4 + 2 * EDGE : 2 * space.s4;
  const room = Math.min(width, MOST_WIDE) - beside;
  return Math.max(LEAST, Math.min(MOST, room - 2 * AROUND)) + 2 * AROUND;
}

/** Drawn here on the phone: the text goes to no other service. As on the website. */
export function QrCode({
  text,
  label,
  isLarge = false,
}: {
  text: string;
  label: string;
  /** As wide as the phone, on a page that has hardly anything else. */
  isLarge?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const usual = sideOfCode(width, useContext(InCard));
  const side = isLarge ? Math.max(usual, Math.min(width, height) - 2 * space.s4) : usual;
  const { size, path } = useMemo(() => {
    // The standard wants an empty border of four squares, or some apps can't scan it. Here that is
    // the white of the frame, and of the page or the card around it.
    const { size, data } = encode(text, { ecc: "M", border: 0 });
    const squares = data.flatMap((row, y) =>
      row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])),
    );
    return { size, path: squares.join("") };
  }, [text]);
  return (
    // Always black on white: many apps can't read it the other way round.
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ ...styles.frame, ...(isLarge && styles.large), width: side, height: side }}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${size} ${size}`}>
        <Path d={path} fill="#000000" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    minWidth: LEAST + 2 * AROUND,
    alignSelf: "center",
    padding: AROUND,
    borderRadius: corners.card,
    backgroundColor: "#FFFFFF",
  },
  // With the white side of the page, still four squares.
  large: { padding: space.s4 },
});
