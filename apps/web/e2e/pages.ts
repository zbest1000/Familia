// Every page of the site, found on disk so that a new one is tested too.

import { readdirSync } from "node:fs";
import { join } from "node:path";

export const APP = join(__dirname, "../src/app");

/** Paths such as "/health" and "/accept/x". */
export const PAGES = readdirSync(APP, { recursive: true, encoding: "utf8" })
  .filter((file) => /(^|\/)page\.tsx$/.test(file))
  .map((file) =>
    `/${file.replace(/page\.tsx$/, "")}`
      .replace(/\/\([^/]+\)/g, "")
      .replace(/\[[^\]]+\]/g, "x")
      .replace(/(.)\/$/, "$1"),
  )
  .sort();
