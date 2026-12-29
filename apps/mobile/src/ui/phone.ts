// What the person set on their phone, which changes how the app moves and what it does by itself.

import { space } from "@familia/tokens";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Keyboard,
  Platform,
  useWindowDimensions,
  type TextInput,
} from "react-native";

import { LARGE_TEXT, LARGEST_SIGN } from "./looks";

/** One answer of the phone, asked once for the whole app. */
function answer(event: "reduceMotionChanged" | "screenReaderChanged", ask: () => Promise<boolean>) {
  let is = false;
  let isAsked = false;
  const hearing = new Set<() => void>();
  function set(next: boolean) {
    if (next === is) return;
    is = next;
    hearing.forEach((heard) => heard());
  }
  function subscribe(heard: () => void) {
    hearing.add(heard);
    if (!isAsked) {
      isAsked = true;
      AccessibilityInfo.addEventListener(event, set);
      // If the phone doesn't say, it stays off.
      ask().then(set, () => {});
    }
    return () => void hearing.delete(heard);
  }
  return () => useSyncExternalStore(subscribe, () => is);
}

/** "Reduce motion". Then nothing moves. */
export const useReduceMotion = answer("reduceMotionChanged", () =>
  AccessibilityInfo.isReduceMotionEnabled(),
);

/** Whether TalkBack or VoiceOver reads the screen. */
export const useScreenReader = answer("screenReaderChanged", () =>
  AccessibilityInfo.isScreenReaderEnabled(),
);

/** Android says 1.29999995 for 130 %. */
const A_HAIR = 0.01;

/** Whether the text of the phone is so large that things go below each other. */
export const useLargeText = (from: number = LARGE_TEXT): boolean =>
  useWindowDimensions().fontScale >= from - A_HAIR;

/** How much larger a sign gets that stands beside words, so that both still belong together. */
export function useSignScale(): number {
  const { fontScale } = useWindowDimensions();
  return Math.min(LARGEST_SIGN, Math.max(1, fontScale));
}

/** How far below the clock of the phone a page fades out. It grows with the text. */
export const useClockFade = (): number => space.s3 * useSignScale();

/**
 * Lets them type in a field. One that has the focus already, while they closed the keyboard, would
 * else do nothing: the phone only brings the keyboard for a field that gets the focus.
 */
export function focusInput(input: RefObject<TextInput | null> | undefined): void {
  const field = input?.current;
  if (!field) return;
  if (!Keyboard.isVisible() && field.isFocused()) field.blur();
  field.focus();
}

/** Whether the keyboard of the phone is there. */
export function useKeyboard(): boolean {
  const [isThere, setThere] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    // An iPhone says it before it moves, so that both move together.
    const [shows, hides] =
      Platform.OS === "ios"
        ? (["keyboardWillShow", "keyboardWillHide"] as const)
        : (["keyboardDidShow", "keyboardDidHide"] as const);
    const heard = [
      Keyboard.addListener(shows, () => setThere(true)),
      Keyboard.addListener(hides, () => setThere(false)),
    ];
    return () => heard.forEach((one) => one.remove());
  }, []);
  return isThere;
}

/**
 * Goes from 0 to 1 while `isOn`, and back. `duration` is one of `motion` in @familia/tokens. It is
 * there at once if the phone should not move, and when it is shown for the first time, unless it
 * `arrives`.
 */
export function useMove(
  isOn: boolean,
  duration: number,
  { arrives = false }: { arrives?: boolean } = {},
): Animated.Value {
  const isStill = useReduceMotion();
  const value = useRef<Animated.Value>(null);
  value.current ??= new Animated.Value(isOn && !arrives ? 1 : 0);
  const { current } = value;
  useEffect(() => {
    if (isStill) {
      current.setValue(isOn ? 1 : 0);
      return undefined;
    }
    const move = Animated.timing(current, {
      toValue: isOn ? 1 : 0,
      duration,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    });
    move.start();
    return () => move.stop();
  }, [isOn, isStill, duration, current]);
  return current;
}
