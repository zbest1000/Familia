// How a test shows a screen, reads it and uses it, without a phone. A test file still mocks
// "../src/lib/api" itself: `vi.mock("../src/lib/api", () => ({ api, signOut: vi.fn() }))`.

import { AppState } from "react-native";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { vi } from "vitest";

import { SignedInAs, type ReadyMe } from "../src/lib/signed-in";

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

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 5)));

/** Shows a screen to someone who is signed in, and waits until it has loaded. */
export async function show(screen: ReactElement, me: Partial<ReadyMe> = {}): Promise<void> {
  await close();
  await act(async () => {
    shown = create(<SignedInAs me={{ ...ADA, ...me } as ReadyMe}>{screen}</SignedInAs>);
  });
  await settle();
}

/** Call it after each test. */
export async function close(): Promise<void> {
  await act(async () => shown?.unmount());
  shown = undefined;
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
  const title = node.type === "HeaderBar" ? String(node.props.title) : "";
  return `${title}${textOf(node.children as Node[])}\n`;
}
/** All that can be read now, one text on each line. Not what is under another screen. */
export const words = (): string => textOf(shown?.toJSON() as Node).replace(/\n+/g, "\n");

const isUnder = (node: ReactTestInstance | null): boolean =>
  node !== null &&
  ((String(node.type) === "ScreenView" && node.props.isCovered) || isUnder(node.parent));

/** What can be pressed, by its accessibility label or by the text in it. */
export function button(label: string): ReactTestInstance {
  const [found] = root().findAll(
    (node) =>
      String(node.type) === "Pressable" &&
      !isUnder(node) &&
      (node.props.accessibilityLabel === label ||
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

/** They leave the app, for example for the website, and come back. */
export async function comeBack(): Promise<void> {
  await act(async () => {
    for (const state of ["background", "active"]) [...hearing].forEach((heard) => heard(state));
  });
  await settle();
}

/** Everything that can be pressed is large enough, and has a name and a role. */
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
      return !(props.accessibilityRole && props.accessibilityLabel && heightOf(style) >= 44);
    })
    .map(({ props }) => String(props.accessibilityLabel));
}
