// Every page of the site, found on disk so that a new one is tested too.

import { readdirSync } from "node:fs";
import { join } from "node:path";

import { en } from "@familia/copy";

export const APP = join(__dirname, "../src/app");

const files = readdirSync(APP, { recursive: true, encoding: "utf8" }).filter((file) =>
  /(^|\/)page\.tsx$/.test(file),
);

const paths = (some: string[]) =>
  some
    .map((file) =>
      `/${file.replace(/page\.tsx$/, "")}`
        .replace(/\/\([^/]+\)/g, "")
        .replace(/\[[^\]]+\]/g, "x")
        .replace(/(.)\/$/, "$1"),
    )
    .flatMap((path) => KNOWN[path] ?? path)
    .sort();

/** Which pages a folder such as "[kind]" stands for. A page for anything else is "x". */
const KNOWN: Record<string, string[]> = {
  "/legal/x": ["/legal/family_name_age", "/legal/health_data", "/legal/terms"],
};

/** What can be read on a page, apart from the banner that every page has. */
export const withoutBanner = (text: string) => text.replaceAll(en["testers.banner"], "").trim();

/** Paths such as "/health" and "/accept". */
export const PAGES = paths(files);

/** Behind sign-in: on every site, and only with family features. */
export const SIGNED_IN = paths(
  files.filter((file) => file.startsWith("(app)") && !file.startsWith("(app)/(gated)")),
);
export const SIGNED_IN_FAMILY = paths(files.filter((file) => file.startsWith("(app)/(gated)")));
