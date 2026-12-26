// Does a page hold something to read besides its typed text? A scan often has a typed
// header or page number, so having some text says little. This looks for a picture that is
// large enough to be a scan, in a part of the page where nothing is typed.

import { OPS, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

type Matrix = [number, number, number, number, number, number];

const ROWS = 20;
/** Logos are smaller. */
const MIN_ROWS = 2;
const MIN_WIDTH = 1 / 3;

type Area = { left: number; right: number; top: number; bottom: number };

/** `outer` after `inner`. */
const combine = (outer: Matrix, inner: Matrix): Matrix => [
  outer[0] * inner[0] + outer[2] * inner[1],
  outer[1] * inner[0] + outer[3] * inner[1],
  outer[0] * inner[2] + outer[2] * inner[3],
  outer[1] * inner[2] + outer[3] * inner[3],
  outer[0] * inner[4] + outer[2] * inner[5] + outer[4],
  outer[1] * inner[4] + outer[3] * inner[5] + outer[5],
];

/** A picture is drawn in the square from 0 to 1. */
function areaOf([a, b, c, d, e, f]: Matrix): Area {
  const x = [e, e + a, e + c, e + a + c];
  const y = [f, f + b, f + d, f + b + d];
  return {
    left: Math.min(...x),
    right: Math.max(...x),
    top: Math.min(...y),
    bottom: Math.max(...y),
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any -- PDF.js has no types for these */

/** Where one instruction draws pictures, or null if it draws none. PDF.js joins repeated ones. */
function drawnBy(fn: number, args: any): Matrix[] | null {
  const repeated = (a: number, b: number, c: number, d: number, positions: ArrayLike<number>) =>
    Array.from(
      { length: positions.length / 2 },
      (_, i): Matrix => [a, b, c, d, positions[i * 2] ?? 0, positions[i * 2 + 1] ?? 0],
    );
  switch (fn) {
    case OPS.paintImageXObject:
    case OPS.paintInlineImageXObject:
    case OPS.paintImageMaskXObject:
      return [[1, 0, 0, 1, 0, 0]];
    case OPS.paintImageXObjectRepeat:
      return repeated(args[1], 0, 0, args[2], args[3]);
    case OPS.paintImageMaskXObjectRepeat:
      return repeated(args[1], args[2], args[3], args[4], args[5]);
    case OPS.paintInlineImageXObjectGroup:
      return args[1].map((part: { transform: Matrix }) => part.transform);
    case OPS.paintImageMaskXObjectGroup:
      return args[0].map((part: { transform: Matrix }) => part.transform);
    default:
      return null;
  }
}

function pictures(operators: { fnArray: number[]; argsArray: any[] }, page: Matrix): Area[] {
  const found: Area[] = [];
  const saved: Matrix[] = [];
  let current = page;
  operators.fnArray.forEach((fn, i) => {
    const args = operators.argsArray[i];
    if (fn === OPS.save) saved.push(current);
    else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) current = saved.pop() ?? page;
    else if (fn === OPS.transform) current = combine(current, args);
    else if (fn === OPS.paintFormXObjectBegin) {
      saved.push(current);
      if (args[0]) current = combine(current, args[0]);
    } else {
      for (const place of drawnBy(fn, args) ?? []) found.push(areaOf(combine(current, place)));
    }
  });
  return found;
}

/** The names under which PDF.js keeps the pictures that one instruction draws. */
function namesIn(fn: number, args: any): unknown[] {
  if (fn === OPS.paintImageXObject || fn === OPS.paintImageXObjectRepeat) return [args[0]];
  if (fn === OPS.paintImageMaskXObject || fn === OPS.paintImageMaskXObjectRepeat) {
    return [args[0].data];
  }
  if (fn === OPS.paintImageMaskXObjectGroup) return args[0].map((x: { data: unknown }) => x.data);
  return [];
}

/** Waits for each picture of the page. False if PDF.js could not decode one. */
export async function wereDecoded(
  operators: { fnArray: number[]; argsArray: any[] },
  page: PDFPageProxy,
): Promise<boolean> {
  const names = operators.fnArray.flatMap((fn, i) => namesIn(fn, operators.argsArray[i]));
  const decoded = names
    .filter((name) => typeof name === "string")
    .map((name) => {
      const store = name.startsWith("g_") ? page.commonObjs : page.objs;
      return new Promise((resolve) => store.get(name, resolve));
    });
  return (await Promise.all(decoded)).every(Boolean);
}

/* eslint-enable @typescript-eslint/no-explicit-any */

export function hasUnreadPicture(
  operators: { fnArray: number[]; argsArray: unknown[] },
  viewport: { width: number; height: number; transform: number[] },
  /** The place of each typed word, in the units of the page. */
  words: Matrix[],
): boolean {
  const toPage = viewport.transform as Matrix;
  const found = pictures(operators, toPage);
  const typed = words.map((word) => combine(toPage, word)[5]);
  const rowHeight = viewport.height / ROWS;
  let rows = 0;
  for (let row = 0; row < ROWS; row++) {
    const top = row * rowHeight;
    if (typed.some((y) => y >= top && y < top + rowHeight)) continue;
    const middle = top + rowHeight / 2;
    // Some scanners cut a page into strips or tiles.
    let width = 0;
    for (const area of found) {
      if (area.top > middle || area.bottom < middle) continue;
      width += Math.max(0, Math.min(area.right, viewport.width) - Math.max(area.left, 0));
    }
    if (width >= viewport.width * MIN_WIDTH) rows++;
  }
  return rows >= MIN_ROWS;
}
