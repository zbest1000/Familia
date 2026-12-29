import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { colors } from "./looks";

/**
 * Where a page goes under something at its edge, it fades out and is not cut. `solid` is where
 * nothing of it is seen any more, and `fades` is how far before that it begins. Put it in a place
 * with a height of both. Without `fades` it only covers.
 */
export function Fade({
  edge,
  solid,
  fades,
  color = colors.page,
}: {
  edge: "top" | "bottom";
  solid: number;
  fades: number;
  color?: string;
}) {
  const id = useId();
  const isTop = edge === "top";
  const ground = <View style={{ height: solid, backgroundColor: color }} />;
  return (
    <View
      pointerEvents="none"
      style={[styles.fade, isTop ? styles.atTop : styles.atBottom, { height: solid + fades }]}
    >
      {isTop ? ground : null}
      {fades > 0 ? (
        <Svg width="100%" height={fades}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={isTop ? 1 : 0} />
              <Stop offset="1" stopColor={color} stopOpacity={isTop ? 0 : 1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      ) : null}
      {isTop ? null : ground}
    </View>
  );
}

const styles = StyleSheet.create({
  fade: { position: "absolute", left: 0, right: 0 },
  atTop: { top: 0 },
  atBottom: { bottom: 0 },
});
