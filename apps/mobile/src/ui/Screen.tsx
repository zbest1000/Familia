import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Heading } from "./Heading";

/**
 * The frame of every screen: it scrolls, keeps clear of the notch, the bars of the phone and
 * the keyboard, and has the same margins everywhere.
 *
 * A screen that is `opened` from a list, which is what a feature adds, already has its title
 * and the way back above it. The others give their `title` here.
 */
export function Screen({
  is = "opened",
  title,
  intro,
  top,
  children,
}: {
  /** What is around it: `tab` has the five places below it, and `alone` has nothing. */
  is?: "opened" | "tab" | "alone";
  title?: string;
  intro?: string;
  /** Goes over the whole width, up to the top edge, below the clock of the phone. */
  top?: ReactNode;
  children: ReactNode;
}) {
  const frame = useRef<View>(null);
  const [above, setAbove] = useState(0);
  const insets = useSafeAreaInsets();
  const room = {
    paddingTop: is === "opened" || top ? 0 : insets.top,
    paddingLeft: insets.left,
    paddingRight: insets.right,
  };
  const paddingBottom = space.s7 + (is === "tab" ? 0 : insets.bottom);

  // The keyboard is measured from the top of the phone, but the frame from the bar above it.
  const measure = () => frame.current?.measureInWindow((_x, y) => setAbove(Math.max(0, y || 0)));

  return (
    <View ref={frame} onLayout={measure} style={styles.frame}>
      {/* An app of today reaches under the keyboard on Android too, so it makes room on both.
          Where the phone has made room already, there is nothing left to add. */}
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={above} style={styles.frame}>
        <ScrollView
          // A button works at once while the keyboard is there.
          keyboardShouldPersistTaps="handled"
          style={room}
          contentContainerStyle={[styles.content, { paddingBottom }]}
        >
          {top ? <View style={styles.top}>{top}</View> : null}
          {title ? <Heading level={1}>{title}</Heading> : null}
          {intro ? <Text emphasis="secondary">{intro}</Text> : null}
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { flexGrow: 1, padding: space.s4, gap: space.s4 },
  top: { marginHorizontal: -space.s4, marginTop: -space.s4 },
});
