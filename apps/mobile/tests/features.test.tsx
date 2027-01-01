// The list of features, which each part of the app adds one line to.

import { en } from "@familia/copy";
import { afterEach, describe, expect, it, vi } from "vitest";

import { entriesOf, features, type Feature, type Place } from "../src/features";
import { MainNavigator } from "../src/navigation/MainNavigator";

import { close, press, show, words } from "./helpers";

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/lib/api", () => ({
  // Nothing yet in any list. Home asks for the answers besides.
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

afterEach(close);

const screensOf = (feature: Feature) => [feature, ...(feature.more ?? [])];

describe("every feature", () => {
  it("has a name of its own for each of its screens, and none of the app's", () => {
    const routes = features.flatMap(screensOf).map(({ route }) => route);
    const own = ["Places", "Home", "Records", "Add", "Family", "Me"];
    expect(routes.filter((route) => own.includes(route))).toEqual([]);
    // Also if it is the same component: each has its title and params.
    expect(routes.filter((route, at) => routes.indexOf(route) !== at)).toEqual([]);
  });

  it("is alone in its row", () => {
    const rows = features.flatMap(({ key, place }) => [place].flat().map((one) => `${one}/${key}`));
    expect(new Set(rows).size).toBe(rows.length);
  });

  it("has words, and a screen that opens", async () => {
    for (const { title, screen } of features.flatMap(screensOf)) {
      expect(en).toHaveProperty([title]);
      expect(screen).toBeTruthy();
    }
  });
});

describe("the rows of a place", () => {
  const Screen = () => null;
  const feature = (some: Partial<Feature>): Feature => ({
    ...{ key: "measurements", place: "records", title: "measurements.title" },
    ...{ route: "Measurements", screen: Screen },
    ...some,
  });
  const rowOf = (place: Place, key: string, from: Feature[]) =>
    entriesOf(place, from)
      .flat()
      .find((entry) => entry.key === key);

  it("lead to the website until there is a screen", () => {
    expect(rowOf("records", "measurements", [])?.opens).toEqual({ page: "/records/measurements" });
    const row = rowOf("records", "measurements", [feature({ params: { a: 1 } })]);
    expect(row?.opens).toEqual({ route: "Measurements", params: { a: 1 } });
    // What it does not say itself comes from the area.
    expect(row).toMatchObject({ about: "measurements.about", kind: "measurements" });
    // Another place still leads to the website.
    expect(rowOf("add", "measurements", [feature({})])?.opens).toHaveProperty("page");
  });

  it("have a new one at the end for a new area, and one in each of its places", () => {
    const both = feature({ key: "wearables", place: ["records", "me"] });
    for (const place of ["records", "me"] as const) {
      expect(
        entriesOf(place, [both])
          .at(-1)
          ?.map(({ key }) => key),
      ).toEqual(["wearables"]);
    }
    expect(entriesOf("home", [])).toEqual([]);
  });
});

it("a screen that is opened from a row has its title above it", async () => {
  await show(<MainNavigator />);
  await press("Add");
  await press("Check-in, How you feel today");
  expect(words().trim().split("\n")[0]).toBe("How are you today?");
});
