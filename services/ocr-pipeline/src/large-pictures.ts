// Keeps PDF.js within the memory of the reading process. At the limit any allocation can
// be the one that is refused, and if it is one of V8's own, the process ends, and with it
// the pages that were read already. So a picture that needs more than is left is not
// decoded at all, and one that is much finer than the page is drawn is made smaller at once.

import { readFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

const MB = 1024 * 1024;

/** For V8 and the libraries, whatever the pictures take. */
const RESERVE = 60 * MB;

/** Above this, what decoding a picture leaves behind is worth collecting at once. */
const LARGE = 4_000_000;

/** PDF.js: ImageKind. The third, with transparency, is left as it is. */
const ONE_BIT = 1;
const RGB = 2;

type Pixels = { width: number; height: number; kind: number; data: Uint8Array | null };

setFlagsFromString("--expose-gc");
/** V8 does not know how much of the limit its garbage takes. */
export const collectGarbage = runInNewContext("gc") as () => void;

const numberIn = (file: string, pattern: RegExp): number | undefined => {
  const found = pattern.exec(readFileSync(file, "utf8"))?.[1];
  return found === undefined ? undefined : Number(found);
};

/** Bytes until the limit that reader.ts sets. Without one, as on other systems, no end. */
function memoryLeft(): number {
  if (process.platform !== "linux") return Infinity;
  const limit = numberIn("/proc/self/limits", /^Max data size\s+(\d+)/m);
  const taken = numberIn("/proc/self/status", /^VmData:\s+(\d+) kB/m);
  return limit === undefined || taken === undefined ? Infinity : limit - taken * 1024;
}

/** How many pixels the page is drawn with. */
let drawn = Infinity;
/** The largest canvas that the page's pictures need. PDF.js makes one at a time. */
let canvas = 0;

export function startPage(pixelsDrawn: number): void {
  collectGarbage();
  drawn = pixelsDrawn;
  canvas = 0;
}

/** By how much a picture is made smaller. It keeps twice the detail that is drawn. */
const divisorFor = (pixels: number): number =>
  Math.max(1, Math.floor(Math.sqrt(pixels / (4 * drawn))));

const hasRoom = (needed: number): boolean => {
  if (memoryLeft() >= needed) return true;
  collectGarbage();
  return memoryLeft() >= needed;
};

/** To decode a picture, and then to draw all of the page. */
function roomFor(toDecode: number, canvasPixels: number): number {
  // A canvas has 4 bytes for each pixel. PDF.js makes a second one, a quarter of its size.
  canvas = Math.max(canvas, canvasPixels * 5);
  // cairo copies the drawn page once.
  return Math.max(toDecode, canvasPixels * 3 + canvas + drawn * 4) + RESERVE;
}

/** PDF.js then leaves the picture out and prints this, so that the page is not read. */
const tooLarge = () => new RangeError("Picture exceeded maximum allowed size");

let freeMore: () => Promise<boolean> = () => Promise.resolve(false);

/** What to give back when a picture needs more memory than is left. True if it had some. */
export function whenShort(free: () => Promise<boolean>): void {
  freeMore = free;
}

/** Averages squares of `by` times `by` pixels. */
export function madeSmaller<T extends Pixels>(picture: T, by: number): T {
  const { width, height, kind, data } = picture;
  if (by < 2 || !data || (kind !== ONE_BIT && kind !== RGB)) return picture;
  const [newWidth, newHeight] = [Math.ceil(width / by), Math.ceil(height / by)];
  const rowBytes = kind === RGB ? width * 3 : Math.ceil(width / 8);
  const result = new Uint8ClampedArray(newWidth * newHeight * 3);
  const sums = new Float64Array(newWidth * 3);
  for (let y = 0; y < newHeight; y++) {
    sums.fill(0);
    const rows = Math.min(by, height - y * by);
    for (let row = y * by; row < y * by + rows; row++) {
      let from = row * rowBytes;
      for (let x = 0; x < width; x++) {
        const to = Math.floor(x / by) * 3;
        if (kind === RGB) {
          sums[to]! += data[from++]!;
          sums[to + 1]! += data[from++]!;
          sums[to + 2]! += data[from++]!;
        } else if ((data[from + (x >> 3)]! >> (7 - (x & 7))) & 1) {
          sums[to]! += 255;
          sums[to + 1]! += 255;
          sums[to + 2]! += 255;
        }
      }
    }
    for (let i = 0; i < sums.length; i++) {
      const columns = Math.min(by, width - Math.floor(i / 3) * by);
      result[y * newWidth * 3 + i] = sums[i]! / (rows * columns);
    }
  }
  return { ...picture, width: newWidth, height: newHeight, kind: RGB, data: result };
}

/** How many times the size of its pixels a picture takes while it is decoded. */
const TIMES = { jpeg: 3, jpx: 7, other: 2 };
type Kind = keyof typeof TIMES;

/** PDF.js: PDFImage. */
type Image = {
  width: number;
  height: number;
  numComps: number;
  bpc: number;
  smask?: unknown;
  mask?: unknown;
};

/** The most that decoding takes, measured with large pictures of each kind. */
function bytesToDecode({ width, height, numComps, bpc, smask, mask }: Image, kind: Kind): number {
  const pixels = width * height;
  const raw = (pixels * numComps * bpc) / 8;
  // Other colours are made into three in a buffer of their own.
  const colours = pixels * (numComps === 1 ? 5 : 3);
  return raw * TIMES[kind] + colours + (smask || mask ? pixels * 6 : 0);
}

let last: Promise<unknown> = Promise.resolve();

/** PDF.js would decode all pictures of a page at the same time. */
export function decodeOne<T extends Pixels>(
  image: Image,
  kind: Kind,
  decode: () => Promise<T>,
): Promise<T> {
  const pixels = image.width * image.height;
  // With transparency it stays as large as it is.
  const by = image.smask || image.mask ? 1 : divisorFor(pixels);
  const decoded = last.then(async () => {
    const needed = roomFor(bytesToDecode(image, kind), pixels / by ** 2);
    if (!hasRoom(needed)) {
      const freed = await freeMore();
      // The thread that ended gives its memory back a little later.
      for (let i = 0; freed && i < 20 && !hasRoom(needed); i++) await setTimeout(50);
      if (!hasRoom(needed)) throw tooLarge();
    }
    const picture = madeSmaller(await decode(), by);
    if (pixels > LARGE) collectGarbage();
    return picture;
  });
  last = decoded.catch(() => {});
  return decoded;
}

/** A picture of one bit, which PDF.js uses as a stencil. */
export function checkStencil(width: number, height: number): void {
  if (!hasRoom(roomFor((width * height) / 4, width * height))) throw tooLarge();
}
