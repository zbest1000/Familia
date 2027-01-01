// How a test shows a screen, reads it and uses it, without a phone. A test file still mocks
// "../src/lib/api" itself: `vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }))`.

import { AppState, StyleSheet } from "react-native";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { vi } from "vitest";

import { SignedInAs, type ReadyMe } from "../src/lib/signed-in";

import { AccessibilityInfo, changePhone, Keyboard, sayTyping } from "./react-native";

import type { ReactElement } from "react";

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  // Without the warning, for each test, that this renderer is deprecated.
  IS_REACT_NATIVE_TEST_ENVIRONMENT: true,
});

/** Someone made up, whose account is ready. */
export const ADA = {
  id: "ada",
  email: "ada@example.com",
  firstName: "Ada",
  lastName: null,
  country: "GB",
  accountState: "ready",
  familyEnabled: false,
} as unknown as ReadyMe;

let shown: ReactTestRenderer | undefined;
const hearing = new Set<(state: string) => void>();
vi.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: () => void) => {
  hearing.add(fn);
  return { remove: () => hearing.delete(fn) };
}) as never);

/** What the page did by itself, and where the phone says that things are. */
export const moved = {
  /** How far from the top of the page anything is that is measured. */
  y: 0,
  /** For a test with more than one place: where the part with these props is, and how high. */
  placeOf: null as ((props: Record<string, unknown>) => [y: number, high: number]) | null,
  scrolledTo: [] as number[],
  /** The names of the fields that got the keyboard. */
  focused: [] as string[],
};

/** What a `ref` gets, in place of a part of a phone. */
function createNodeMock({ type, props }: ReactElement) {
  const { accessibilityLabel, children } = props as Record<string, unknown>;
  const place = () => moved.placeOf?.(props as Record<string, unknown>) ?? [moved.y, 48];
  return {
    type,
    /** What it says, for `AccessibilityInfo.sendAccessibilityEvent`. */
    says: accessibilityLabel ?? children,
    focus: () => void moved.focused.push(String(accessibilityLabel)),
    blur: () => {},
    isFocused: () => false,
    scrollTo: ({ x, y }: { x?: number; y?: number }) => void moved.scrolledTo.push(y ?? x ?? 0),
    measureLayout: (_to: object, done: (...box: number[]) => void) => {
      const [y, high] = place();
      done(0, y, 300, high);
    },
    measureInWindow: (done: (...box: number[]) => void) => done(0, moved.y, 300, 48),
  };
}

/** Another size of the screen or of the text, until the test is over. */
export const setPhone = (some: Parameters<typeof changePhone>[0]) =>
  act(async () => changePhone(some));

const SETTINGS = ["reduceMotionChanged", "screenReaderChanged", "boldTextChanged"] as const;
/** They turn a setting of their phone on, while a screen is shown, until the test is over. */
export const turnOn = (setting: (typeof SETTINGS)[number]) =>
  act(async () => AccessibilityInfo.say(setting, true));

/** The keyboard of the phone comes or goes. */
export const keyboard = (is: "there" | "gone") =>
  act(async () => {
    for (const when of ["Will", "Did"]) {
      Keyboard.say(`keyboard${when}${is === "there" ? "Show" : "Hide"}`);
    }
  });

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 5)));

/** Shows a screen to someone who is signed in, and waits until it has loaded. */
export async function show(screen: ReactElement, me: Partial<ReadyMe> = {}): Promise<void> {
  await takeAway();
  await act(async () => {
    shown = create(<SignedInAs me={{ ...ADA, ...me } as ReadyMe}>{screen}</SignedInAs>, {
      createNodeMock,
    });
  });
  await settle();
}

/** The screen goes away. The phone stays as it is, also for the next screen of the same test. */
async function takeAway(): Promise<void> {
  await act(async () => shown?.unmount());
  shown = undefined;
  Object.assign(moved, { y: 0, placeOf: null, scrolledTo: [], focused: [] });
  Keyboard.say("keyboardDidHide");
  sayTyping(false);
}

/** Call it after each test. */
export async function close(): Promise<void> {
  await takeAway();
  changePhone();
  for (const setting of SETTINGS) AccessibilityInfo.say(setting, false);
}

export function root(): ReactTestInstance {
  if (!shown) throw new Error("nothing is shown");
  return shown.root;
}

type Node = ReturnType<ReactTestRenderer["toJSON"]> | string;
function textOf(node: Node | Node[] | null | undefined): string {
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (!node) return "";
  if (typeof node === "string") return node;
  if (node.type === "ScreenView" && node.props.isCovered) return "";
  if (node.type === "HeaderBar" && !node.props.title) return "";
  const children = (node.children ?? []) as Node[];
  const stray = node.type === "Text" ? undefined : children.find((one) => typeof one === "string");
  if (stray) throw new Error(`a phone closes the app: words outside a Text: "${String(stray)}"`);
  const title = node.type === "HeaderBar" ? String(node.props.title) : "";
  return `${title}${textOf(children)}\n`;
}
/** All that can be read now, one text on each line. Not what is under another screen. */
export const words = (): string =>
  textOf(shown?.toJSON() as Node)
    // What nobody sees: where a line may end, and where it may not.
    .replace(/[\u200b\u2060]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\n+/g, "\n")
    .replace(/^\n/, "");

const isUnder = (node: ReactTestInstance | null): boolean =>
  node !== null &&
  ((String(node.type) === "ScreenView" && node.props.isCovered) || isUnder(node.parent));

/** What they can reach: all of it, or only the newest sheet that is over it. */
const reachable = (): ReactTestInstance =>
  root()
    .findAll((node) => String(node.type) === "Modal" && node.props.visible !== false)
    .at(-1) ?? root();

/** Without the spaces that only keep two words in one line. */
const plain = (label: unknown) => String(label).replace(/\u00a0/g, " ");

/** What can be pressed, by its accessibility label or by the text in it. */
export function button(label: string): ReactTestInstance {
  const [found] = reachable().findAll(
    (node) =>
      String(node.type) === "Pressable" &&
      !isUnder(node) &&
      (plain(node.props.accessibilityLabel) === label ||
        node.findAll((inner) => inner.props.children === label).length > 0),
  );
  if (!found) throw new Error(`no button "${label}" in:\n${words()}`);
  return found;
}

export async function press(label: string): Promise<void> {
  const { disabled, onPress } = button(label).props;
  if (disabled) throw new Error(`"${label}" can't be pressed`);
  await act(async () => onPress());
  await settle();
}

export const field = (label: string): ReactTestInstance =>
  root().find(
    (node) => String(node.type) === "TextInput" && node.props.accessibilityLabel === label,
  );

export const type = (label: string, text: string) =>
  act(async () => field(label).props.onChangeText(text));

const flat = (style: unknown) =>
  StyleSheet.flatten(
    (typeof style === "function" ? style({ pressed: false }) : style) as never,
  ) as Record<string, unknown>;
/** How it looks while nobody presses it. */
export const lookOf = ({ props }: ReactTestInstance) => flat(props.style);
/** The part of a phone that it stands in. */
export function partAround({ parent }: ReactTestInstance): ReactTestInstance {
  if (!parent) throw new Error("nothing is around it");
  return typeof parent.type === "string" ? parent : partAround(parent);
}
/** How that looks: it says where a button stands, and cuts off its ripple. */
export const around = (node: ReactTestInstance) => lookOf(partAround(node));

/** Several fields report what is in them before the app draws again. */
export const typeAtOnce = (...all: [label: string, text: string][]) =>
  act(async () => {
    const heard = all.map(([label, text]) => [field(label), text] as const);
    for (const [one, text] of heard) one.props.onChangeText(text);
  });

/** The app goes to the back, or comes to the front. A test lets time go by between the two. */
export async function goTo(state: "active" | "background" | "inactive"): Promise<void> {
  await act(async () => {
    AppState.currentState = state;
    [...hearing].forEach((heard) => heard(state));
  });
  await settle();
}

/** They leave the app, for example for the website, and come back. */
export async function comeBack(): Promise<void> {
  await act(async () => {
    for (const state of ["background", "active"]) [...hearing].forEach((heard) => heard(state));
  });
  await settle();
}

/**
 * Everything that can be pressed is large enough, and has a name and a role. Only a calendar and
 * the numbers of a scale may be narrower.
 */
export function pressablesWithoutNameOrRoom(): string[] {
  const heightOf = (style: unknown): number =>
    Array.isArray(style)
      ? Math.max(0, ...style.map(heightOf))
      : style && typeof style === "object"
        ? Math.max(...["height", "minHeight"].map((key) => Number(Reflect.get(style, key) ?? 0)))
        : 0;
  return root()
    .findAll((node) => String(node.type) === "Pressable")
    .filter(({ props }) => props.accessibilityRole !== "tab")
    .filter(({ props }) => {
      const style =
        typeof props.style === "function" ? props.style({ pressed: false }) : props.style;
      return !(props.accessibilityRole && props.accessibilityLabel && heightOf(style) >= 48);
    })
    .map(({ props }) => String(props.accessibilityLabel));
}
