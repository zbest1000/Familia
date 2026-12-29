import { ink, radius } from "@familia/tokens";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { encode } from "uqr";

/** Drawn here on the phone: the text goes to no other service. As on the website. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    // The empty border is part of the standard. Without it, some apps can't scan.
    const { size, data } = encode(text, { ecc: "M", border: 4 });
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
    maxWidth: 280,
    aspectRatio: 1,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: ink[200],
    borderRadius: radius.md,
    overflow: "hidden",
  },
});
