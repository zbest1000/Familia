// What the person set on their phone, which changes how the app moves and what it does by itself.

import { space } from "@familia/tokens";
import { LETTERS } from "@familia/ui-mobile";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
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

/**
 * From Android 14 on, large letters grow less than small ones: at 200 % a line of 24 is 36 high, and
 * not 48. For each size of text, how large these many sp are. These are the numbers of Android itself
 * (FontScaleConverterFactory). Between two of them it goes evenly.
 */
const SP = [8, 10, 12, 14, 18, 20, 24, 30, 100];
const GROWN: readonly (readonly [scale: number, dp: readonly number[]])[] = [
  [1, SP],
  [1.15, [9.2, 11.5, 13.8, 16.4, 19.8, 21.8, 25.2, 30, 100]],
  [1.3, [10.4, 13, 15.6, 18.8, 21.6, 23.6, 26.4, 30, 100]],
  [1.5, [12, 15, 18, 22, 24, 26, 28, 30, 100]],
  [1.8, [14.4, 18, 21.6, 24.4, 27.6, 30.8, 32.8, 34.8, 100]],
  [2, [16, 20, 24, 26, 30, 34, 36, 38, 100]],
];

/** What belongs to `at` if `from` belongs to `to`, step by step. `at` lies between the first and the last. */
function between(at: number, from: readonly number[], to: readonly number[]): number {
  const next = Math.max(
    1,
    from.findIndex((one) => one >= at),
  );
  const [low = 0, high = 1] = from.slice(next - 1);
  const [start = 0, end = 0] = to.slice(next - 1);
  return start + ((at - low) / (high - low)) * (end - start);
}

/** How many dp a size of letters or of a line is on this phone, with this size of text. */
export function grownBy(fontScale: number, sp: number): number {
  const isCurved = Platform.OS === "android" && Number(Platform.Version) >= 34;
  if (!isCurved || fontScale <= 1 || fontScale > 2 || sp < 8 || sp > 100) return sp * fontScale;
  return between(
    fontScale,
    GROWN.map(([scale]) => scale),
    GROWN.map(([, dp]) => between(sp, SP, dp)),
  );
}

/** How high a line of letters really is, for what has to be as high as it. */
export function useGrown(): (sp: number) => number {
  const { fontScale } = useWindowDimensions();
  return useCallback((sp: number) => grownBy(fontScale, sp), [fontScale]);
}

/** The widest digit and a usual letter, as a part of their size. A little is left over. */
const DIGIT = 0.62;
const LETTER = 0.64;

/**
 * How wide a box for a few digits is, with the short name above it. Not wider with large text than
 * both need, so that the parts of a date stay beside each other.
 */
export function useBoxWidth(least: number, digits: number, name: string): number {
  const grown = useGrown();
  const typed = digits * DIGIT * grown(LETTERS.body.fontSize) + 2 * space.s3 + 8;
  return Math.ceil(Math.max(least, typed, name.length * LETTER * grown(LETTERS.label.fontSize)));
}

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
