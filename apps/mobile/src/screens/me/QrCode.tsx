import { space } from "@familia/tokens";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { encode } from "uqr";

import { corners } from "../../ui";

/** How wide the code is, whatever the size of the text. */
const LEAST = 240;
const MOST = 280;
const AROUND = space.s6;

/** Drawn here on the phone: the text goes to no other service. As on the website. */
export function QrCode({ text, label }: { text: string; label: string }) {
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
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={styles.frame}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${size} ${size}`}>
        <Path d={path} fill="#000000" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: "100%",
    minWidth: LEAST + 2 * AROUND,
    maxWidth: MOST + 2 * AROUND,
    aspectRatio: 1,
    alignSelf: "center",
    padding: AROUND,
    borderRadius: corners.card,
    backgroundColor: "#FFFFFF",
  },
});
