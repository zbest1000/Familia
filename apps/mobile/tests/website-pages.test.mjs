// The rows that open the website lead to pages that it has.

import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, it, vi } from "vitest";

import { AREAS } from "../src/features/areas";

vi.mock("expo-constants", () => ({ default: {} }));

it("each area has its page", () => {
  const app = fileURLToPath(new URL("../../web/src/app/(app)", import.meta.url));
  const all = Object.values(AREAS)
    .flat()
    .flatMap((group) => group.areas);
  // Widgets, and what reads the health app of the phone, can't be on the website.
  expect(all.filter(({ page }) => page === null).map(({ key }) => key)).toEqual([
    "glance",
    "healthApps",
  ]);
  const areas = all.filter(({ page }) => page !== null);
  expect(areas.length).toBeGreaterThan(30);
  for (const { page } of areas) {
    const [, records, kind, ...rest] = page.split("/");
    const files = [page, ["", records, "[kind]", ...rest].join("/")];
    expect(kind || records, page).toBeTruthy();
    expect(
      files.some((file) => existsSync(`${app}${file}/page.tsx`)),
      page,
    ).toBe(true);
  }
});
