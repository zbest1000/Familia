import { Pressable, StyleSheet, View, type PressableProps, type ViewStyle } from "react-native";

type Style = ViewStyle | false | undefined | readonly Style[];

/**
 * Anything round that can be pressed. On Android, a view doesn't cut off its own ripple, so the wave
 * would be a square behind a round button. Here it stands in a part that is as round, and that cuts.
 * Write one `style`, as for a `Pressable`: what says where it stands goes to the part around it.
 */
export function Press({
  style,
  ...props
}: Omit<PressableProps, "style"> & {
  style: Style | ((state: { pressed: boolean }) => Style);
}) {
  const at = (pressed: boolean) =>
    StyleSheet.flatten(typeof style === "function" ? style({ pressed }) : style) as ViewStyle;
  const { borderRadius, ...rest } = at(false);
  // Without corners there is nothing to cut.
  if (!borderRadius) return <Pressable {...props} style={({ pressed }) => at(pressed)} />;
  return (
    <View style={[split(rest).place, styles.around, { borderRadius }]}>
      <Pressable {...props} style={({ pressed }) => [split(at(pressed)).look, styles.fills]} />
    </View>
  );
}

/** What says where it stands and how wide it is, for the part around it. */
const PLACE: readonly string[] = [
  ...["alignSelf", "flex", "flexGrow", "flexShrink", "flexBasis", "width", "maxWidth"],
  ...["margin", "marginTop", "marginBottom", "marginLeft", "marginRight"],
  ...["marginHorizontal", "marginVertical", "position", "top", "bottom", "left", "right"],
];

function split(style: ViewStyle): { place: ViewStyle; look: ViewStyle } {
  const all = Object.entries(style);
  return {
    place: Object.fromEntries(all.filter(([key]) => PLACE.includes(key))),
    look: Object.fromEntries(all.filter(([key]) => !PLACE.includes(key))),
  };
}

const styles = StyleSheet.create({
  around: { overflow: "hidden" },
  // Beside a higher one, the part around it grows, and the button with it.
  fills: { flexGrow: 1 },
});
