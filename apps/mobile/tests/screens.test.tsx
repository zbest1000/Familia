import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FamilyScreen } from "../src/screens/FamilyScreen";
import { HomeScreen } from "../src/screens/HomeScreen";
import { SignUpScreen } from "../src/screens/SignUpScreen";

import type { ReactElement, ReactNode } from "react";

const { api, clearSession } = vi.hoisted(() => ({
  api: { me: vi.fn(), listMedications: vi.fn() },
  clearSession: vi.fn(async () => {}),
}));
vi.mock("../src/lib/api", () => ({ api, clearSession, setSession: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let shown: ReactTestRenderer;

async function show(screen: ReactElement): Promise<void> {
  await act(async () => {
    shown = create(screen);
  });
}

function textOf(node: ReactNode | ReturnType<ReactTestRenderer["toJSON"]>): string {
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "children" in node) {
    return `${textOf(node.children as ReactNode)}\n`;
  }
  return typeof node === "string" ? node : "";
}
const words = () => textOf(shown.toJSON());

async function press(label: string): Promise<void> {
  const [button] = shown.root.findAll(
    (node) =>
      String(node.type) === "Pressable" &&
      node.findAll((inner) => inner.props.children === label).length > 0,
  );
  if (!button) throw new Error(`no button "${label}" in:\n${words()}`);
  await act(async () => button.props.onPress());
}

const me = { firstName: "Ada", familyEnabled: false };
const medication = {
  id: "1",
  name: "Levothyroxine",
  status: "active",
  source: "manual",
  doseText: null,
};
/** Everything a person could take for "I have none of these". */
const EMPTY = /none yet|\bno \w+|\(0\)/i;

beforeEach(() => {
  api.me.mockResolvedValue(me);
  api.listMedications.mockResolvedValue([medication]);
});
afterEach(async () => {
  await act(async () => shown.unmount());
  vi.clearAllMocks();
});

describe("the home screen", () => {
  it("lists the medications", async () => {
    await show(<HomeScreen />);
    expect(words()).toContain("Hello, Ada");
    expect(words()).toContain("Current medications (1)");
    expect(words()).toContain("Levothyroxine");
  });

  it("says that there are none only when that is so", async () => {
    api.listMedications.mockResolvedValue([]);
    await show(<HomeScreen />);
    expect(words()).toContain("Current medications (0)");
    expect(words()).toContain("None yet.");
  });

  it.each(["me", "listMedications"] as const)(
    "doesn't look empty when %s fails, and can try again",
    async (call) => {
      // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
      api[call].mockRejectedValue(new Error("offline"));
      await show(<HomeScreen />);
      expect(words()).toContain("We couldn't load your data.");
      expect(words()).not.toMatch(EMPTY);

      // Still offline.
      await press("Try again");
      expect(words()).toContain("We couldn't load your data.");
      expect(words()).not.toMatch(EMPTY);

      api.me.mockResolvedValue(me);
      api.listMedications.mockResolvedValue([medication]);
      await press("Try again");
      expect(words()).not.toContain("We couldn't load your data.");
      expect(words()).toContain("Levothyroxine");
    },
  );

  it("goes to sign-in when the session has ended", async () => {
    api.me.mockRejectedValue({ response: { status: 401 } });
    await show(<HomeScreen />);
    expect(clearSession).toHaveBeenCalledOnce();
  });

  it("doesn't say that there are no alerts, which it doesn't know", async () => {
    api.me.mockResolvedValue({ ...me, familyEnabled: true });
    await show(<HomeScreen />);
    expect(words()).toContain("You can see your alerts on the website.");
    expect(words()).not.toMatch(EMPTY);
  });
});

it("the family screen doesn't say that there are no relatives, which it doesn't know", async () => {
  await show(<FamilyScreen />);
  expect(words()).toContain("You can see your family on the website.");
  expect(words()).not.toMatch(EMPTY);
});

it("signing up promises the same as the website", async () => {
  await show(<SignUpScreen onSwitchToSignIn={() => {}} />);
  expect(words()).toContain("We will never sell your data");
  expect(words()).not.toMatch(/encrypt|export|delete/i);
});
