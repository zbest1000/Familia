// One component that serves several features, as a list for each kind of record would, and the
// ways from it to other screens.

import { BackHandler } from "react-native";
import { act } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";

import { useGo } from "../src/navigation/go";
import { MainNavigator } from "../src/navigation/MainNavigator";
import { Button, Screen, Text } from "../src/ui";

import { close, press, root, show, words } from "./helpers";

import type { Feature, ScreenProps } from "../src/features/types";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({
  api: new Proxy(
    {},
    {
      get: (_, call) => async () => {
        if (call === "getHealthProfile") return { answers: {}, familyHistory: [] };
        return call === "getMedicationDay" ? { doses: [], medications: [] } : [];
      },
    },
  ),
  signOut: vi.fn(),
}));

function List({ route }: ScreenProps<{ kind?: string }>) {
  const go = useGo();
  return (
    <Screen>
      <Text>{`params ${JSON.stringify(route.params)}`}</Text>
      <Button label="To the vaccines" onPress={() => go.to("Vaccines")} />
      <Button label="To the records" onPress={() => go.to("Records")} />
    </Screen>
  );
}
vi.mock("../src/features/all", async (original) => {
  const feature = (some: Partial<Feature>) => ({ place: "records", screen: List, ...some });
  return {
    // The others stay: each area has a feature, and Home leads to some of them.
    ...(await original<object>()),
    allergies: feature({
      ...{ key: "allergies", title: "allergies.title", about: "timeline.about" },
      ...{ route: "Allergies", params: { kind: "allergies" } },
    }),
    vaccines: feature({
      ...{ key: "vaccines", title: "vaccines.title", about: "timeline.about" },
      route: "Vaccines",
    }),
    results: feature({
      ...{ key: "results", title: "results.title", about: "timeline.about" },
      ...{ route: "Results", params: { kind: "results", isLast: true } },
    }),
  };
});

afterEach(close);

const back = async () => {
  let handled = false;
  await act(async () => {
    handled = (BackHandler as unknown as { press: () => boolean }).press();
  });
  return handled;
};
const top = () => words().trim().split("\n").slice(0, 2);

it("has the title and the params of the feature that was opened", async () => {
  await show(<MainNavigator />);
  await press("Records");
  await press("Allergies");
  expect(top()).toEqual(["Allergies", 'params {"kind":"allergies"}']);
  // Also from another screen, and nothing of the others gets into it.
  await press("To the vaccines");
  expect(top()).toEqual(["Vaccines", "params {}"]);
  await back();
  await back();
  await press("Lab results");
  expect(top()).toEqual(["Lab results", 'params {"kind":"results","isLast":true}']);
});

it("goes back to the one set of places, from where Back leads Home and out of the app", async () => {
  await show(<MainNavigator />);
  await press("Records");
  await press("Allergies");
  await press("To the vaccines");
  await press("To the records");
  expect(root().findAll(({ props }) => props.accessibilityRole === "tablist")).toHaveLength(1);
  expect(root().findAll((node) => node.type === List)).toHaveLength(0);
  expect(words()).toContain("What you've written down and uploaded.");
  expect(await back()).toBe(true);
  expect(words()).toContain("Hello, Ada");
  expect(await back()).toBe(false);
});
