// The name is not decided yet, so changing one line must be enough.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_NAME } from "@familia/copy";
import { expect, test } from "@playwright/test";

import { PAGES } from "./pages";

const ROOT = join(__dirname, "../../..");

test("the name is written in one place in everything that runs", () => {
  const files = execFileSync(
    "git",
    [
      "ls-files",
      "--cached",
      "--others",
      "--exclude-standard",
      "apps/*/src",
      "apps/mobile/*.js*",
      "apps/mobile/*.ts*",
      "packages",
      "services",
    ],
    { cwd: ROOT, encoding: "utf8" },
  )
    .split("\n")
    .filter((file) => /\.(tsx?|js|json)$/.test(file) && !/\/(tests|e2e)\//.test(file));
  expect(files).toContain("apps/mobile/app.json");
  const elsewhere = files.filter((file) => file !== "packages/copy/src/app-name.ts");
  expect(elsewhere.length).toBe(files.length - 1);
  const found = elsewhere.filter((file) =>
    withoutComments(readFileSync(join(ROOT, file), "utf8"))
      // Class names in the code, such as FamiliaClient, are not shown to anyone.
      .match(/\bFAMILIA\b(?!_)|\bFamilia\b/),
  );
  expect(found).toEqual([]);
});

const withoutComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");

test("each page has its own title, with the name in it, and the first one has the name", async ({
  page,
}) => {
  const visit = async (paths: string[]) => {
    const titles: Record<string, string> = {};
    for (const path of paths) {
      const res = await page.request.get(path, { failOnStatusCode: false });
      titles[path] = /<title>([^<]*)<\/title>/.exec(await res.text())?.[1] ?? "";
      expect(titles[path], path).toContain(APP_NAME);
    }
    return titles;
  };
  const titles = await visit([...PAGES, "/no-such-page"]);
  expect(titles["/"]).toBe(APP_NAME);
  expect(titles["/records/medications"]).toBe(`Medications · ${APP_NAME}`);
  expect(new Set(Object.values(titles)).size).toBe(PAGES.length + 1);
  // As the browser shows it.
  await page.goto("/signin");
  await expect(page).toHaveTitle(`Sign in · ${APP_NAME}`);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(APP_NAME);
});
