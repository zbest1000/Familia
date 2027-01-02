// The list of features, which each part of the app adds one line to.

import { en } from "@familia/copy";
import { afterEach, describe, expect, it, vi } from "vitest";

import { entriesOf, features, type Feature, type Place } from "../src/features";
import { AREAS } from "../src/features/areas";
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

  it("lead to a screen, and there is none for an area without one", () => {
    expect(rowOf("records", "measurements", [])).toBeUndefined();
    const row = rowOf("records", "measurements", [feature({ params: { a: 1 } })]);
    expect(row?.opens).toEqual({ route: "Measurements", params: { a: 1 } });
    // What it does not say itself comes from the area.
    expect(row).toMatchObject({ about: "measurements.about", kind: "measurements" });
    // In another place it needs a feature of its own.
    expect(rowOf("add", "measurements", [feature({})])).toBeUndefined();
  });

  it("are all there: each area has a screen of the app, and none opens the website by itself", () => {
    const routes = new Set(features.flatMap(screensOf).map(({ route }) => route));
    let count = 0;
    for (const [place, groups] of Object.entries(AREAS)) {
      for (const { key } of groups.flatMap(({ areas }) => areas)) {
        const row = rowOf(place as Place, key, features);
        // Widgets, and the health app of the phone, only have a row on a phone that has them.
        if (!row && ["glance", "healthApps"].includes(key)) continue;
        expect(row?.opens, `${place}/${key}`).not.toHaveProperty("page");
        expect(routes.has(row?.opens.route ?? ""), `${place}/${key}`).toBe(true);
        count++;
      }
    }
    expect(count).toBeGreaterThan(30);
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
