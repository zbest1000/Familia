// What the app still leaves to the website: a short list, and each page of it is there. A new one needs a
// reason in the design, so it has to be written down here too.

import { existsSync, globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, it, vi } from "vitest";

import { WEBSITE_PAGES } from "../src/lib/website";

vi.mock("expo-constants", () => ({ default: {} }));

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

it("the app opens only these pages of the website, and it has them", () => {
  expect([...WEBSITE_PAGES].sort()).toEqual([
    "/home",
    "/packet",
    "/records/connect",
    "/setup/account",
    "/signup",
  ]);
  for (const page of WEBSITE_PAGES) {
    const places = ["/(app)", "/(auth)", "/(setup)"].map((group) =>
      at(`../../web/src/app${group}${page}/page.tsx`),
    );
    expect(
      places.some((place) => existsSync(place)),
      page,
    ).toBe(true);
  }
});

it("only these screens open one", () => {
  const src = at("../src");
  const opens = globSync("**/*.{ts,tsx}", { cwd: src })
    .filter((file) => file !== "lib/website.ts")
    .flatMap((file) => {
      const pages = readFileSync(`${src}/${file}`, "utf8").matchAll(/openWebsite\(([^)]*)\)/g);
      return [...pages].map(([, page]) => `${file} ${page}`);
    });
  expect(opens.sort()).toEqual([
    // Agreeing again, or finishing the account: it is given which of the two.
    "screens/AccountScreen.tsx page",
    'screens/SignInScreen.tsx "/signup"',
    'screens/connect/ConnectScreen.tsx "/records/connect"',
    // On a phone that can't share files.
    'screens/doctor/PacketScreen.tsx "/packet"',
  ]);
});
