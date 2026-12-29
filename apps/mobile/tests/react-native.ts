// The parts of React Native that the tested screens use, without a phone.

import {
  createElement,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export const ActivityIndicator = "ActivityIndicator";
export const KeyboardAvoidingView = "KeyboardAvoidingView";
export const Pressable = "Pressable";
export const RefreshControl = "RefreshControl";
export const ScrollView = "ScrollView";
export const Switch = "Switch";
export const Text = "Text";
export const View = "View";
export const Alert = { alert: () => {} };
export const Appearance = { setColorScheme: () => {} };

type FieldProps = {
  value?: string;
  defaultValue?: string;
  style?: unknown;
  accessibilityLabel?: string;
  onChangeText?: (text: string) => void;
};
/** Only here: what the app wrote into the fields of the phone itself, over what was there. */
export const written: string[] = [];
/**
 * A text field of a phone. Its `value` is what stands in it, whoever wrote it last. As in React
 * Native (TextInput.js and BaseTextInputShadowNode.h), the app writes its text into it when that text
 * is another one than before, when its letters change, or when `value` is not what was typed.
 */
export function NativeField(props: FieldProps): ReactNode {
  const { value, defaultValue, style, onChangeText } = props;
  const text = value ?? defaultValue ?? "";
  const { color, fontFamily, fontSize, letterSpacing } = StyleSheet.flatten(style) as TextLook;
  const letters = JSON.stringify([color, fontFamily, fontSize, letterSpacing, phone.fontScale]);
  const inField = useRef(text);
  const before = useRef({ text, letters });
  const [, drawAgain] = useReducer((count: number) => count + 1, 0);
  const isWritten =
    text !== before.current.text ||
    (text !== "" && letters !== before.current.letters) ||
    (value !== undefined && value !== inField.current);
  useLayoutEffect(() => {
    before.current = { text, letters };
    if (!isWritten) return;
    inField.current = text;
    written.push(text);
  });
  return createElement(
    "TextInput" as "input",
    {
      ...props,
      value: isWritten ? text : inField.current,
      onChangeText: (typed: string) => {
        inField.current = typed;
        drawAgain();
        onChangeText?.(typed);
      },
    } as object,
  );
}
type TextLook = Partial<
  Record<"color" | "fontFamily" | "fontSize" | "letterSpacing", string | number>
>;

/** Whether they type somewhere. */
let isTyping = false;
export const TextInput = Object.assign(NativeField, {
  State: { currentlyFocusedInput: () => (isTyping ? {} : null) },
});
/** Only here: a field has the focus now, or none. */
export function sayTyping(is: boolean): void {
  isTyping = is;
}

const nobodyHears = () => ({ remove: () => {} });
const settings = new Map<string, Set<(is: boolean) => void>>();
/** The settings of the phone are off, until a test turns one on. */
export const AccessibilityInfo = {
  announceForAccessibility: (_words: string) => {},
  sendAccessibilityEvent: (_node: object, _event: string) => {},
  isReduceMotionEnabled: async () => false,
  isScreenReaderEnabled: async () => false,
  isBoldTextEnabled: async () => false,
  addEventListener: (event: string, heard: (is: boolean) => void) => {
    const all = settings.get(event) ?? new Set();
    settings.set(event, all.add(heard));
    return { remove: () => void all.delete(heard) };
  },
  /** Only here: someone turns a setting on or off. */
  say: (event: string, is: boolean) => settings.get(event)?.forEach((heard) => heard(is)),
};
const whereItIs = new Set<(state: string) => void>();
/** In front, until a test says where the app goes. */
export const AppState = {
  currentState: "active",
  addEventListener: (_event: string, heard: (state: string) => void) => {
    whereItIs.add(heard);
    return { remove: () => void whereItIs.delete(heard) };
  },
  /** Only here: the app goes to the back or comes to the front. */
  say: (state: string) => {
    AppState.currentState = state;
    [...whereItIs].forEach((heard) => heard(state));
  },
};
const addresses = new Set<(said: { url: string }) => void>();
export const Linking = {
  openURL: async () => true,
  openSettings: async () => {},
  getInitialURL: async (): Promise<string | null> => null,
  addEventListener: (_: "url", fn: (said: { url: string }) => void) => {
    addresses.add(fn);
    return { remove: () => addresses.delete(fn) };
  },
  /** Only here: a widget, Siri or another app opens an address of this one. */
  say: (url: string) => addresses.forEach((fn) => fn({ url })),
};
/** A test for the other one changes `OS`. */
export const Platform = { OS: "ios", Version: 26 };

const NORMAL = { width: 390, height: 844, scale: 3, fontScale: 1 };
let phone = NORMAL;
const watching = new Set<() => void>();
/** Only here: another phone, or another size of text. Without anything, the normal one again. */
export function changePhone(some: Partial<typeof NORMAL> = {}): void {
  phone = { ...NORMAL, ...some };
  watching.forEach((heard) => heard());
}
export const Dimensions = { get: (_: "window" | "screen") => phone, addEventListener: nobodyHears };
export const useWindowDimensions = () =>
  useSyncExternalStore(
    (heard) => {
      watching.add(heard);
      return () => watching.delete(heard);
    },
    () => phone,
  );

/** Whether the keyboard is there, as the last event said. */
let isOpen = false;
type KeyboardSays = { endCoordinates: { screenY: number; height: number } };
/** That of most phones, in dp. */
const KEYBOARD = 300;
const typing = new Map<string, Set<(says: KeyboardSays) => void>>();
export const Keyboard = {
  dismiss: () => {},
  isVisible: () => isOpen,
  addListener: (event: string, heard: (says: KeyboardSays) => void) => {
    const all = typing.get(event) ?? new Set();
    typing.set(event, all.add(heard));
    return { remove: () => void all.delete(heard) };
  },
  /** Only here: the keyboard of the phone comes or goes. */
  say: (event: string) => {
    if (/Show$/.test(event)) isOpen = true;
    if (/Hide$/.test(event)) isOpen = false;
    const height = isOpen ? KEYBOARD : 0;
    const says = { endCoordinates: { screenY: phone.height - height, height } };
    typing.get(event)?.forEach((heard) => heard(says));
  },
};

type Move = { toValue: number; duration?: number };
class Value {
  constructor(public now: number) {}
  setValue(next: number) {
    this.now = next;
  }
  /** Where it is between two ends. Good enough to look at: nothing is drawn. */
  interpolate(range: { inputRange: number[]; outputRange: unknown[] }): object {
    return { of: this.now, ...range };
  }
}
/** Whatever moves is there at once. A test can watch `Animated.timing`. */
export const Animated = {
  Value,
  View: "Animated.View",
  Text: "Animated.Text",
  timing: (value: Value, { toValue }: Move) => ({
    start: (done?: (end: { finished: boolean }) => void) => {
      value.setValue(toValue);
      done?.({ finished: true });
    },
    stop: () => {},
  }),
};
const straight = (at: number) => at;
export const Easing = { ease: straight, linear: straight, out: () => straight, in: () => straight };
export const StyleSheet = {
  create: <T>(styles: T): T => styles,
  flatten: (style: unknown): object =>
    Array.isArray(style)
      ? Object.assign({}, ...style.map((one) => StyleSheet.flatten(one)))
      : ((style || {}) as object),
  absoluteFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
};

const onBack: (() => boolean)[] = [];
export const BackHandler = {
  addEventListener: (_event: string, handler: () => boolean) => {
    onBack.push(handler);
    return { remove: () => void onBack.splice(onBack.indexOf(handler), 1) };
  },
  /** Only here: presses the Back button of an Android phone. False if that leaves the app. */
  press: () => [...onBack].reverse().some((handler) => handler()),
};

export const Image = "Image";
/** Over everything, until it is not `visible`. The Back button of an Android phone asks it first. */
export function Modal(props: {
  visible?: boolean;
  onRequestClose?: () => void;
  onShow?: () => void;
  children?: ReactNode;
}) {
  const { visible = true } = props;
  const now = useRef(props);
  now.current = props;
  useEffect(() => {
    if (!visible) return undefined;
    now.current.onShow?.();
    const button = BackHandler.addEventListener("hardwareBackPress", () => {
      now.current.onRequestClose?.();
      return true;
    });
    return () => button.remove();
  }, [visible]);
  return createElement("Modal", props, visible ? props.children : null);
}
export const Share = { share: async (_content: { message: string }) => ({ action: "shared" }) };
