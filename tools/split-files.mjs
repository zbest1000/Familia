// Looks at the files of the app that are there once for each kind of phone, such as `draw.tsx` and
// `draw.android.tsx`, in a finished bundle:
//
//   node tools/split-files.mjs android <the folder of `expo export --platform android --dump-sourcemap`>
//
// Metro tries one extension after the other, and for each one first the file for the phone. So beside
// a `draw.ts`, a `draw.android.tsx` is never found: no test and no type says so, and the phone does
// nothing. This fails if a bundle has the file that is meant for the other phones.

import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const APP = "apps/mobile";
const KINDS = ["android", "ios", "native"];
const CODE = ["ts", "tsx", "mjs", "js", "jsx", "cjs"];

/** All code of the app, from its folder on. */
export function filesOfApp() {
  const root = fileURLToPath(new URL(`../${APP}/`, import.meta.url));
  const inside = ["src", "modules"].flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true, encoding: "utf8" }).map((file) =>
      [folder, ...file.split(sep)].join("/"),
    ),
  );
  return [...readdirSync(root), ...inside].filter((file) => CODE.includes(partsOf(file).extension));
}

/** @param {string} file */
function partsOf(file) {
  const slash = file.lastIndexOf("/") + 1;
  const words = file.slice(slash).split(".");
  const extension = words.length > 1 ? (words.pop() ?? "") : "";
  const kind = words.length > 1 && KINDS.includes(words.at(-1) ?? "") ? words.pop() : undefined;
  return { file, name: file.slice(0, slash) + words.join("."), kind, extension };
}

/**
 * The files with the same name, for each name that has one for a kind of phone.
 *
 * @param {string[]} files
 */
export function splitFiles(files) {
  /** @type {Map<string, ReturnType<typeof partsOf>[]>} */
  const byName = new Map();
  for (const one of files.map(partsOf)) {
    byName.set(one.name, [...(byName.get(one.name) ?? []), one]);
  }
  return [...byName.values()].filter((same) => same.some(({ kind }) => kind));
}

/**
 * Those of which Metro may take the wrong one.
 *
 * @param {string[]} files
 */
export const unlike = (files) =>
  splitFiles(files)
    .filter((same) => new Set(same.map(({ extension }) => extension)).size > 1)
    .map((same) => `${same.map(({ file }) => file).join(" and ")} need the same extension`);

/**
 * What is wrong in the bundle for one kind of phone.
 *
 * @param {string} platform
 * @param {string[]} files of the app
 * @param {string[]} sources of the bundle, as its source map names them
 */
export function faults(platform, files, sources) {
  const inBundle = new Set(sources);
  /** @param {string} file */
  const has = (file) => inBundle.has(`/${APP}/${file}`);
  // Or nothing would ever be found, if the map names them in another way one day.
  if (!has("index.js")) return [`The source map doesn't name /${APP}/index.js`];
  return splitFiles(files).flatMap((same) => {
    const best = [platform, "native"].find((kind) => same.some((one) => one.kind === kind));
    if (!best) return [];
    return same
      .filter(({ file, kind }) => kind !== best && has(file))
      .map(({ file, name }) => `${file} is in the bundle, instead of ${name}.${best}`);
  });
}

/** @param {string} folder */
function sourcesIn(folder) {
  const maps = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".map"),
  );
  return maps.flatMap((map) => JSON.parse(readFileSync(join(folder, map), "utf8")).sources);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [platform, folder] = process.argv.slice(2);
  if (!["android", "ios"].includes(platform ?? "") || !folder) {
    throw new Error("Which bundle? Give android or ios, and the folder that it is in");
  }
  const files = filesOfApp();
  const wrong = [...unlike(files), ...faults(platform, files, sourcesIn(folder))];
  if (wrong.length > 0) {
    console.error(wrong.join("\n"));
    process.exitCode = 1;
  } else console.log(`The bundle for ${platform} has the files that are meant for it.`);
}
