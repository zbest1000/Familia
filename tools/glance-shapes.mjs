// Writes the icons and the sky of the app to Swift, for the widgets of the iPhone and the watch. So
// each line and colour has one source: src/ui/Icon.tsx and src/ui/Sky.tsx. After a change of one:
//
//   node tools/glance-shapes.mjs
//
// apps/mobile/tests/glance-shapes.test.mjs fails if that was forgotten.
//
// Swift has nothing that reads the path of an SVG. Here it becomes only four kinds of steps, each with
// whole positions: M (go there), L (a line), C (a curve) and Z (back to the start).

import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../apps/mobile/package.json", import.meta.url));
const ts = require("typescript");

export const FILE = new URL(
  "../apps/mobile/native/ios/shared/Shapes.generated.swift",
  import.meta.url,
);
const ui = (name) =>
  readFileSync(new URL(`../apps/mobile/src/ui/${name}`, import.meta.url), "utf8");

/** What a constant in a file of ours is, where it is only made of texts, numbers and objects. */
function constantIn(source, name) {
  const file = ts.createSourceFile("a.tsx", source, ts.ScriptTarget.Latest, true);
  let found;
  const look = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === name) found = node;
    else ts.forEachChild(node, look);
  };
  look(file);
  if (!found?.initializer) throw new Error(`${name} is not there any more`);
  return valueOf(found.initializer);
}
function valueOf(node) {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return valueOf(node.expression);
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (!ts.isObjectLiteralExpression(node)) return undefined;
  return Object.fromEntries(
    node.properties
      .filter(ts.isPropertyAssignment)
      .map((one) => [one.name.getText(), valueOf(one.initializer)]),
  );
}

/** How many numbers belong to each letter. */
const TAKES = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, A: 7, Z: 0 };
const isDigit = (sign) => sign >= "0" && sign <= "9";

/** "M6 3h9" becomes [["M", 6, 3], ["h", 9]], with a letter for each step. */
function stepsIn(path) {
  const steps = [];
  let at = 0;
  const skip = () => {
    while (path[at] === " " || path[at] === ",") at++;
  };
  const number = () => {
    skip();
    const start = at;
    if (path[at] === "-" || path[at] === "+") at++;
    while (isDigit(path[at])) at++;
    if (path[at] === ".") {
      at++;
      while (isDigit(path[at])) at++;
    }
    const read = Number(path.slice(start, at));
    if (start === at || Number.isNaN(read)) throw new Error(`No number at ${start} in ${path}`);
    return read;
  };
  /** In an arc, two of them can stand together, with the next number behind them. */
  const flag = () => {
    skip();
    if (path[at] !== "0" && path[at] !== "1") throw new Error(`No flag at ${at} in ${path}`);
    return Number(path[at++]);
  };
  let letter = "";
  for (skip(); at < path.length; skip()) {
    const isLetter = path[at].toUpperCase() in TAKES;
    if (isLetter) letter = path[at++];
    else if (letter.toUpperCase() === "Z" || !letter)
      throw new Error(`No letter at ${at} in ${path}`);
    const kind = letter.toUpperCase();
    const values = Array.from({ length: TAKES[kind] }, (_, place) =>
      kind === "A" && (place === 3 || place === 4) ? flag() : number(),
    );
    steps.push([letter, ...values]);
    // More numbers after going somewhere are lines from there.
    if (letter === "M") letter = "L";
    if (letter === "m") letter = "l";
  }
  return steps;
}

/** A part of an ellipse as curves, each for a quarter of it at most. As the SVG standard says it (B.2.4). */
function arcAsCurves(x1, y1, [rx, ry, turn, isLarge, isOn, x2, y2]) {
  if (rx === 0 || ry === 0) return [[x1, y1, x2, y2, x2, y2]];
  if (x1 === x2 && y1 === y2) return [];
  const phi = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x = cos * dx + sin * dy;
  const y = -sin * dx + cos * dy;
  // One that is too small to reach both ends is made larger.
  const larger = Math.sqrt(Math.max(1, (x / rx) ** 2 + (y / ry) ** 2));
  const [a, b] = [Math.abs(rx) * larger, Math.abs(ry) * larger];
  const under = (a * b) ** 2 - (a * y) ** 2 - (b * x) ** 2;
  const factor =
    (isLarge === isOn ? -1 : 1) * Math.sqrt(Math.max(0, under / ((a * y) ** 2 + (b * x) ** 2)));
  const cx = (factor * a * y) / b;
  const cy = (-factor * b * x) / a;
  const middle = [cos * cx - sin * cy + (x1 + x2) / 2, sin * cx + cos * cy + (y1 + y2) / 2];
  const start = Math.atan2((y - cy) / b, (x - cx) / a);
  let sweep = Math.atan2((-y - cy) / b, (-x - cx) / a) - start;
  if (isOn && sweep < 0) sweep += 2 * Math.PI;
  if (!isOn && sweep > 0) sweep -= 2 * Math.PI;
  const count = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const each = sweep / count;
  const reach = (4 / 3) * Math.tan(each / 4);
  const place = (u, v) => [
    cos * a * u - sin * b * v + middle[0],
    sin * a * u + cos * b * v + middle[1],
  ];
  return Array.from({ length: count }, (_, index) => {
    const from = start + index * each;
    const to = from + each;
    const end = index === count - 1 ? [x2, y2] : place(Math.cos(to), Math.sin(to));
    return [
      ...place(Math.cos(from) - reach * Math.sin(from), Math.sin(from) + reach * Math.cos(from)),
      ...place(Math.cos(to) + reach * Math.sin(to), Math.sin(to) - reach * Math.cos(to)),
      ...end,
    ];
  });
}

/** The same picture, with only M, L, C and Z. */
export function simple(path) {
  const out = [];
  const add = (letter, ...values) =>
    out.push([letter, ...values.map((value) => Number(value.toFixed(3)) + 0)].join(" "));
  let [x, y, startX, startY] = [0, 0, 0, 0];
  /** The second point of the curve before, which "S" goes on from. */
  let pull = null;
  for (const [letter, ...values] of stepsIn(path)) {
    const kind = letter.toUpperCase();
    const isFromHere = letter !== kind;
    const [fromX, fromY] = isFromHere ? [x, y] : [0, 0];
    const whole = values.map((value, at) => value + (at % 2 === 0 ? fromX : fromY));
    let next = null;
    if (kind === "Z") {
      add("Z");
      [x, y] = [startX, startY];
    } else if (kind === "M") {
      [x, y] = whole;
      [startX, startY] = whole;
      add("M", x, y);
    } else if (kind === "A") {
      const end = [values[5] + fromX, values[6] + fromY];
      const curves = arcAsCurves(x, y, [...values.slice(0, 5), ...end]);
      for (const curve of curves) add("C", ...curve);
      [x, y] = end;
    } else if (kind === "C" || kind === "S") {
      const first = pull ? [2 * x - pull[0], 2 * y - pull[1]] : [x, y];
      const curve = kind === "C" ? whole : [...first, ...whole];
      add("C", ...curve);
      next = curve.slice(2, 4);
      [x, y] = curve.slice(4);
    } else {
      if (kind === "L") [x, y] = whole;
      if (kind === "H") x = values[0] + fromX;
      if (kind === "V") y = values[0] + fromY;
      add("L", x, y);
    }
    pull = next;
  }
  return out.join(" ");
}

const color = (hex) => `0x${hex.slice(1).toUpperCase()}`;
const COLORS = ["high", "low", "far", "middle", "near"];

/** The icons that are used outside the app, by the names that they have in Swift. */
const iconsOf = (icons, kinds) => ({
  clock: icons.clock,
  checkIn: kinds.checkIns.icon,
  card: icons.emergency,
  phone: icons.phone,
  tick: icons.tick,
});

/**
 * The sign of the app: the sun above a hill of Home, in a picture of 400 x 400, as in
 * src/assets/monochrome-icon.png. The hill goes down to the lower edge.
 */
const signOf = (hill) => {
  const [low, bottom] = [177.5, 121];
  let at = 0;
  const lower = simple(hill)
    .split(" ")
    .map((one) => {
      if (one.toUpperCase() !== one.toLowerCase()) return one;
      const isY = at++ % 2 === 1;
      return isY ? String(Number(one) === bottom ? 400 : Number(one) + low) : one;
    });
  const sun = "M179.688 156.25a39.063 39.063 0 1 0 78.125 0a39.063 39.063 0 1 0 -78.125 0Z";
  return `${sun} ${lower.join(" ")}`;
};

/** @param {{ icons: string, sky: string }} sources what is in Icon.tsx and Sky.tsx */
export function swiftFor({ icons, sky }) {
  const lines = iconsOf(constantIn(icons, "ICONS"), constantIn(icons, "LOOKS"));
  const hills = constantIn(sky, "HILL_LINES");
  const skies = constantIn(sky, "SKIES");
  const shape = ([name, path]) => `  static let ${name} = "${simple(path)}"`;
  const inSky = ([name, { sun, ...colors }]) =>
    [
      `    case .${name}:`,
      `      return SkyColors(`,
      `        ${COLORS.map((one) => `${one}: ${color(colors[one])}`).join(", ")},`,
      `        sun: ${color(sun.color)}, glow: ${color(sun.glow)}, ` +
        `sunX: ${Number.parseInt(sun.x, 10) / 100}, sunY: ${sun.y}, sunSize: ${sun.size})`,
    ].join("\n");
  return `${[
    "// Made by tools/glance-shapes.mjs from src/ui/Icon.tsx and src/ui/Sky.tsx. Don't change it here.",
    "// The icons are from Lucide: see src/ui/icons-license.txt.",
    "",
    "/// Lines on a square of 24. `LineStep.read` reads them.",
    "enum IconLines {",
    ...Object.entries(lines).map(shape),
    "}",
    "",
    "/// From the one at the back to the one in front, in a picture of 400 x 120.",
    "enum HillLines {",
    ...Object.entries(hills).map(shape),
    "}",
    "",
    "/// The sun above a hill, in a picture of 400 x 400.",
    "enum SignLines {",
    shape(["sign", signOf(hills.middle)]),
    "}",
    "",
    "extension SkyTime {",
    "  var colors: SkyColors {",
    "    switch self {",
    ...Object.entries(skies).map(inSky),
    "    }",
    "  }",
    "}",
  ].join("\n")}\n`;
}

export const current = () => swiftFor({ icons: ui("Icon.tsx"), sky: ui("Sky.tsx") });

const isCalled =
  process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCalled) writeFileSync(FILE, current());
