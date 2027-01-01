// What a photo says besides the picture, such as where and when it was taken and with which phone,
// is taken out before it is uploaded. The pickers can't do that: on Android they copy it into the
// new file, and on iPhone they give a HEIC photo as it is. The picture itself is not touched.

const TAKEN = ["image/jpeg", "image/png", "image/webp", "image/heic"] as const;
export type ImageType = (typeof TAKEN)[number];

const viewOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const textAt = (bytes: Uint8Array, at: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(at, at + length));

function together(parts: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

const HEIC_BRANDS = ["heic", "heix", "heim", "heis", "mif1"];

/** What kind of image it is, by its first bytes, or null if it isn't one that the API takes. */
export function typeOfImage(bytes: Uint8Array): ImageType | null {
  if (textAt(bytes, 0, 3) === "\xff\xd8\xff") return "image/jpeg";
  if (textAt(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (textAt(bytes, 0, 4) === "RIFF" && textAt(bytes, 8, 4) === "WEBP") return "image/webp";
  if (bytes.length < 16 || textAt(bytes, 4, 4) !== "ftyp") return null;
  const end = Math.min(viewOf(bytes).getUint32(0), bytes.length, 256);
  const brands = [textAt(bytes, 8, 4)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(textAt(bytes, at, 4));
  // The same box holds AVIF, which the API doesn't take.
  if (brands.includes("avif")) return null;
  return brands.some((brand) => HEIC_BRANDS.includes(brand)) ? "image/heic" : null;
}

/**
 * The image without what it says besides the picture. Fails if it isn't built as it should be:
 * then nobody knows what else is in it.
 */
export function cleanImage(bytes: Uint8Array, type: ImageType): Uint8Array {
  if (type === "image/jpeg") return cleanJpeg(bytes);
  if (type === "image/png") return cleanPng(bytes);
  if (type === "image/webp") return cleanWebp(bytes);
  return cleanHeic(bytes);
}

const broken = () => new Error("not built like an image");

// ---- JPEG: segments that each begin with 0xFF and a marker ----

const EXIF = "Exif\0\0";

/** Which way up the picture is, from 1 to 8. */
function orientationIn(segment: Uint8Array): number {
  try {
    const tiff = segment.subarray(4 + EXIF.length);
    const view = viewOf(tiff);
    const isLittle = textAt(tiff, 0, 2) === "II";
    const start = view.getUint32(4, isLittle);
    const count = view.getUint16(start, isLittle);
    for (let i = 0; i < count; i++) {
      const at = start + 2 + i * 12;
      if (view.getUint16(at, isLittle) === 0x0112) return view.getUint16(at + 8, isLittle);
    }
  } catch {
    // Not readable, so no program turns it either.
  }
  return 1;
}

/** An EXIF segment that says only which way up the picture is. */
const onlyOrientation = (orientation: number): Uint8Array =>
  Uint8Array.from([
    ...[0xff, 0xe1, 0, 34],
    ...[...EXIF].map((letter) => letter.charCodeAt(0)),
    ...[0x4d, 0x4d, 0, 42, 0, 0, 0, 8],
    ...[0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0],
    ...[0, 0, 0, 0],
  ]);

/** The segments that the picture and its colors need. Any other APP segment or comment goes. */
function isNeeded(marker: number, segment: Uint8Array): boolean {
  if (marker === 0xfe) return false;
  if (marker < 0xe0 || marker > 0xef) return true;
  if (marker === 0xe2) return textAt(segment, 4, 11) === "ICC_PROFILE";
  return marker === 0xe0 || marker === 0xee;
}

/** Where the picture data that begins at `from` ends: at the next marker that isn't part of it. */
function endOfScan(bytes: Uint8Array, from: number): number {
  let at = bytes.indexOf(0xff, from);
  while (at >= 0) {
    const next = bytes.at(at + 1);
    if (next === undefined) break;
    const isData = next === 0 || (next >= 0xd0 && next <= 0xd7);
    if (!isData && next !== 0xff) return at;
    at = bytes.indexOf(0xff, at + (isData ? 2 : 1));
  }
  return bytes.length;
}

function cleanJpeg(bytes: Uint8Array): Uint8Array {
  const view = viewOf(bytes);
  const kept: Uint8Array[] = [];
  let orientation = 1;
  let hasPicture = false;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (view.getUint8(at) !== 0xff) throw broken();
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) {
      at++;
      continue;
    }
    // The end. What comes after it can be another picture, or a film with a place of its own.
    if (marker === 0xd9) break;
    const end = at + 2 + view.getUint16(at + 2);
    if (end > bytes.length) break;
    const segment = bytes.subarray(at, end);
    if (isNeeded(marker, segment)) kept.push(segment);
    else if (marker === 0xe1 && textAt(segment, 4, EXIF.length) === EXIF) {
      orientation = orientationIn(segment);
    }
    at = end;
    if (marker !== 0xda) continue;
    hasPicture = true;
    at = endOfScan(bytes, end);
    kept.push(bytes.subarray(end, at));
  }
  if (!hasPicture) throw broken();
  const isTurned = orientation > 1 && orientation <= 8;
  return together([
    bytes.subarray(0, 2),
    ...(isTurned ? [onlyOrientation(orientation)] : []),
    ...kept,
    Uint8Array.of(0xff, 0xd9),
  ]);
}

// ---- PNG and WebP: a list of parts with a name and a length ----

const PNG_PARTS = [
  ...["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "cICP", "sBIT"],
  ...["pHYs", "bKGD"],
];

function cleanPng(bytes: Uint8Array): Uint8Array {
  const view = viewOf(bytes);
  const kept = [bytes.subarray(0, 8)];
  let at = 8;
  let name = "";
  while (name !== "IEND") {
    if (at + 12 > bytes.length) throw broken();
    const end = at + 12 + view.getUint32(at);
    if (end > bytes.length) throw broken();
    name = textAt(bytes, at + 4, 4);
    if (PNG_PARTS.includes(name)) kept.push(bytes.subarray(at, end));
    at = end;
  }
  return together(kept);
}

const WEBP_PARTS = ["VP8 ", "VP8L", "VP8X", "ICCP", "ALPH", "ANIM", "ANMF"];
/** In "VP8X": that there is EXIF, and that there is XMP. */
const SAYS_MORE = 0x08 | 0x04;

function cleanWebp(bytes: Uint8Array): Uint8Array {
  const view = viewOf(bytes);
  const kept: Uint8Array[] = [];
  let at = 12;
  while (at + 8 <= bytes.length) {
    const name = textAt(bytes, at, 4);
    const size = view.getUint32(at + 4, true);
    // To an even length.
    const end = at + 8 + size + (size % 2);
    if (at + 8 + size > bytes.length) throw broken();
    if (WEBP_PARTS.includes(name)) {
      const part = bytes.slice(at, end);
      if (name === "VP8X") part.set([viewOf(part).getUint8(8) & ~SAYS_MORE], 8);
      kept.push(part);
    }
    at = end;
  }
  if (kept.length === 0) throw broken();
  const clean = together([bytes.subarray(0, 12), ...kept]);
  viewOf(clean).setUint32(4, clean.length - 8, true);
  return clean;
}

// ---- HEIC: boxes, of which one lists the parts and another one says where each is ----

/** `start` is where its content begins. All of them count from the start of the file. */
type Box = { name: string; at: number; start: number; end: number };

function boxesIn(bytes: Uint8Array, from: number, to: number): Box[] {
  const view = viewOf(bytes);
  const boxes: Box[] = [];
  let at = from;
  while (at + 8 <= to) {
    const size = view.getUint32(at);
    const isLong = size === 1;
    const length = isLong ? Number(view.getBigUint64(at + 8)) : size || to - at;
    const start = at + (isLong ? 16 : 8);
    if (at + length < start || at + length > to) throw broken();
    boxes.push({ name: textAt(bytes, at + 4, 4), at, start, end: at + length });
    at += length;
  }
  return boxes;
}

function boxNamed(boxes: Box[], name: string): Box {
  const found = boxes.find((box) => box.name === name);
  if (!found) throw broken();
  return found;
}

/** Reads numbers of 0 to 8 bytes, one after the other. */
function numbersOf(bytes: Uint8Array, { start, end }: Box) {
  const view = viewOf(bytes);
  let at = start;
  return {
    next(size: number): number {
      if (at + size > end) throw broken();
      let value = 0;
      for (let i = 0; i < size; i++) value = value * 256 + view.getUint8(at + i);
      at += size;
      return value;
    },
  };
}

/** The parts that aren't pictures or how to put them together: EXIF, XMP and the like. */
function partsThatSayMore(bytes: Uint8Array, iinf: Box): Set<number> {
  const numbers = numbersOf(bytes, iinf);
  const version = numbers.next(1);
  const listAt = iinf.start + (version === 0 ? 6 : 8);
  const found = new Set<number>();
  for (const infe of boxesIn(bytes, listAt, iinf.end)) {
    if (infe.name !== "infe") throw broken();
    const entry = numbersOf(bytes, infe);
    const entryVersion = entry.next(1);
    if (entryVersion < 2) throw broken();
    entry.next(3);
    const idSize = entryVersion === 2 ? 2 : 4;
    const id = entry.next(idSize);
    const type = textAt(bytes, infe.start + 4 + idSize + 2, 4);
    if (["Exif", "mime", "uri "].includes(type)) found.add(id);
  }
  return found;
}

/** Zeros in place of those parts, so that all others stay where the file says that they are. */
function wipeParts(bytes: Uint8Array, wanted: Set<number>, iloc: Box, idat: Box | undefined) {
  const numbers = numbersOf(bytes, iloc);
  const version = numbers.next(1);
  numbers.next(3);
  const sizes = numbers.next(2);
  const [offsetSize, lengthSize] = [sizes >> 12, (sizes >> 8) & 15];
  const [baseSize, indexSize] = [(sizes >> 4) & 15, version === 0 ? 0 : sizes & 15];
  const count = numbers.next(version < 2 ? 2 : 4);
  const wiped = new Set<number>();
  for (let i = 0; i < count; i++) {
    const id = numbers.next(version < 2 ? 2 : 4);
    // Where it counts from: 0 is the file, 1 the box "idat".
    const method = version === 0 ? 0 : numbers.next(2) & 15;
    const otherFile = numbers.next(2);
    const base = numbers.next(baseSize);
    const extents = numbers.next(2);
    for (let j = 0; j < extents; j++) {
      numbers.next(indexSize);
      const offset = numbers.next(offsetSize);
      const length = numbers.next(lengthSize);
      if (!wanted.has(id)) continue;
      const from = method === 0 ? 0 : method === 1 ? idat?.start : undefined;
      if (from === undefined || otherFile !== 0 || length === 0) throw broken();
      const at = from + base + offset;
      if (at + length > bytes.length) throw broken();
      bytes.fill(0, at, at + length);
      wiped.add(id);
    }
  }
  if (wiped.size !== wanted.size) throw broken();
}

function cleanHeic(bytes: Uint8Array): Uint8Array {
  const clean = bytes.slice();
  const boxes = boxesIn(clean, 0, clean.length);
  const meta = boxNamed(boxes, "meta");
  const inMeta = boxesIn(clean, meta.start + 4, meta.end);
  const wanted = partsThatSayMore(clean, boxNamed(inMeta, "iinf"));
  const idat = inMeta.find(({ name }) => name === "idat");
  wipeParts(clean, wanted, boxNamed(inMeta, "iloc"), idat);
  // Others are those of a phone's maker, such as a film with a place of its own.
  for (const { name, at, start, end } of boxes) {
    if (["ftyp", "meta", "mdat"].includes(name)) continue;
    clean.set([0x66, 0x72, 0x65, 0x65], at + 4); // "free"
    clean.fill(0, start, end);
  }
  return clean;
}
