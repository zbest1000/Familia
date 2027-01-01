import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";

import { useReduceMotion } from "./phone";

/** How long the keyboard of Android needs to come or go, in milliseconds. */
const SLIDES = 200;

type Props = {
  /** How far below the top of the phone it begins. */
  above: number;
  children: ReactNode;
};

/**
 * What is in it ends above the keyboard. An iPhone says how its keyboard moves, and React Native
 * moves along. Android only says where the keyboard will be, as soon as it begins to come. At once
 * there, the foot of the page would hang over an empty place until the keyboard has arrived. So it
 * goes up in the same time.
 */
export const AboveKeyboard = (props: Props) =>
  // An app of today reaches under the keyboard on Android too, so it makes room on both. Where the
  // phone has made room already, there is nothing left to add.
  Platform.OS === "ios" ? (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={props.above}
      style={styles.all}
    >
      {props.children}
    </KeyboardAvoidingView>
  ) : (
    <Follows {...props} />
  );

function Follows({ above, children }: Props) {
  const isStill = useReduceMotion();
  const [taken] = useState(() => new Animated.Value(0));
  /** Where it ends without a keyboard, from its own beginning. */
  const ends = useRef(0);
  /** Where the keyboard begins, from the top of the phone. Null: there is none. */
  const keyboard = useRef<number | null>(null);
  const makeRoom = useCallback(
    (duration: number) => {
      const from = keyboard.current;
      const toValue = from === null ? 0 : Math.max(0, above + ends.current - from);
      Animated.timing(taken, {
        toValue,
        duration,
        easing: Easing.out(Easing.ease),
        // It changes how much room there is, and the phone alone can't do that.
        useNativeDriver: false,
      }).start();
    },
    [above, taken],
  );
  useEffect(() => {
    const duration = isStill ? 0 : SLIDES;
    const heard = [
      Keyboard.addListener("keyboardDidShow", ({ endCoordinates }) => {
        keyboard.current = endCoordinates.screenY;
        makeRoom(duration);
      }),
      Keyboard.addListener("keyboardDidHide", () => {
        keyboard.current = null;
        makeRoom(duration);
      }),
    ];
    return () => heard.forEach((one) => one.remove());
  }, [isStill, makeRoom]);
  return (
    <Animated.View
      onLayout={({ nativeEvent: { layout } }) => {
        const now = layout.y + layout.height;
        if (now === ends.current) return;
        ends.current = now;
        if (keyboard.current !== null) makeRoom(0);
      }}
      style={[styles.all, { paddingBottom: taken }]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ all: { flex: 1 } });
