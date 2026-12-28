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

const KINDS = ["conditions", "medications", "allergies", "vaccines", "visits", "results"];
/** Of nothing: its pages say that it isn't there. */
const NO_ID = "00000000-0000-4000-8000-000000000000";
/** Which pages a folder such as "[kind]" stands for. A page for anything else is "x". */
const KNOWN: Record<string, string[]> = {
  "/legal/x": ["/legal/family_name_age", "/legal/health_data", "/legal/terms"],
  "/records/check-ins/x": [`/records/check-ins/${NO_ID}`],
  "/records/check-ins/x/edit": [`/records/check-ins/${NO_ID}/edit`],
  "/records/x": KINDS.map((kind) => `/records/${kind}`),
  "/records/x/new": KINDS.map((kind) => `/records/${kind}/new`),
  "/records/x/x": [`/records/conditions/${NO_ID}`],
  "/records/x/x/edit": [`/records/visits/${NO_ID}/edit`],
  "/setup/health/x": [1, 2, 3, 4, 5, 6, 7].map((screen) => `/setup/health/${screen}`),
  "/records/care-team/x": [`/records/care-team/${NO_ID}`],
  "/records/care-team/x/edit": [`/records/care-team/${NO_ID}/edit`],
  "/records/documents/x": [`/records/documents/${NO_ID}`],
  "/records/measurements/x/edit": [`/records/measurements/${NO_ID}/edit`],
  "/records/doses/x": [`/records/doses/${NO_ID}`],
  "/records/insurance/x": [`/records/insurance/${NO_ID}`],
  "/records/insurance/x/edit": [`/records/insurance/${NO_ID}/edit`],
  "/records/connect/check/x/x": [`/records/connect/check/allergies/${NO_ID}`],
};

/** What can be read on a page, apart from the banner that every page has. */
export const withoutBanner = (text: string) => text.replaceAll(en["testers.banner"], "").trim();

/** Paths such as "/home" and "/accept". */
export const PAGES = paths(files);

/** In groups that can be tested side by side: a new page makes one more, not a longer test. */
export const inGroups = (pages: string[], size = 10): string[][] =>
  pages.length > size ? [pages.slice(0, size), ...inGroups(pages.slice(size), size)] : [pages];

/** Behind sign-in, with the bar: on every site, and only with family features. */
export const SIGNED_IN = paths(
  files.filter((file) => file.startsWith("(app)") && !/^\(app\)\/(\(gated\)|setup)\//.test(file)),
);
export const SIGNED_IN_FAMILY = paths(files.filter((file) => file.startsWith("(app)/(gated)")));
