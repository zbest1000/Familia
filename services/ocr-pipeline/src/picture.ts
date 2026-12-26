// Makes any picture small enough to read: grey, upright and of a limited size.
//
// Tesseract takes 4 bytes for each pixel of a colour picture, and more on top. sharp
// decodes a picture row by row and only keeps the smaller one.

import sharp, { type Sharp } from "sharp";

import { ReadError } from "./errors.js";

/** Above this a picture is not read at all. Phones take up to 50 million. */
export const MAX_PIXELS = 64_000_000;

/** Tesseract gets no more than this: an A4 page at 500 dots per inch. */
export const MAX_PIXELS_READ = 24_000_000;

/**
 * For each page of a TIFF: A4 at 300 dots per inch. Its later pages are decoded while
 * Tesseract is in memory.
 */
const MAX_PIXELS_PER_PAGE = 9_000_000;

/** Of a PDF or a TIFF. The rest of a longer document is not read. */
export const MAX_PAGES = 20;

const KINDS = ["jpeg", "png", "webp", "gif", "tiff"];

// A document is read once, so nothing is worth keeping.
sharp.cache(false);
sharp.concurrency(1);

/** One picture, or each page of a TIFF: one at a time, so that only one is in memory. */
export async function* readablePictures(file: Buffer): AsyncGenerator<Buffer> {
  // sharp would throw an error of its own.
  if (file.length === 0) throw new ReadError("UnreadablePicture");
  const source = file.toString("latin1", 0, 2) === "BM" ? await bmpAsPng(file) : file;
  const { format, pages = 1 } = await headerOf(open(source));
  const count = format === "tiff" ? Math.min(pages, MAX_PAGES) : 1;
  for (let page = 0; page < count; page++) {
    yield await readablePicture(source, page, count > 1 ? MAX_PIXELS_PER_PAGE : MAX_PIXELS_READ);
  }
}

const open = (file: Buffer, page = 0) =>
  sharp(file, { page, limitInputPixels: false, failOn: "truncated" });

/** Reads only the header. */
const headerOf = (picture: Sharp) =>
  picture.metadata().catch(() => {
    throw new ReadError("UnreadablePicture");
  });

export async function readablePicture(
  file: Buffer,
  page = 0,
  maxPixels = MAX_PIXELS_READ,
): Promise<Buffer> {
  const picture = open(file, page);
  const header = await headerOf(picture);
  if (!KINDS.includes(header.format)) throw new ReadError("UnreadablePicture");
  // The size as seen: a phone held on its side only notes that in the header.
  const { width, height } = header.autoOrient;
  refuseIfTooLarge(width, height);

  const scale = Math.min(1, Math.sqrt(maxPixels / (width * height)));
  return (
    picture
      .autoOrient()
      .resize({ width: Math.max(1, Math.floor(width * scale)) })
      .flatten({ background: "white" })
      // Text as bright as its background, such as red on green, is lost. In colour, large
      // pages went above the memory limit.
      .greyscale()
      .toColourspace("b-w")
      .png({ compressionLevel: 1 })
      .toBuffer()
      .catch(() => {
        throw new ReadError("UnreadablePicture");
      })
  );
}

/** Of a PNG, which is what this file makes. */
export const pixelsOf = (png: Buffer): number => png.readUInt32BE(16) * png.readUInt32BE(20);

export const smaller = (png: Buffer, scale: number): Promise<Buffer> =>
  sharp(png, { limitInputPixels: false })
    .resize({ width: Math.max(1, Math.round(png.readUInt32BE(16) * scale)) })
    .png({ compressionLevel: 1 })
    .toBuffer();

function refuseIfTooLarge(width: number, height: number): void {
  if (width * height > MAX_PIXELS) throw new ReadError("PictureTooLarge");
}

/** sharp cannot open a BMP, but canvas can. */
async function bmpAsPng(file: Buffer): Promise<Buffer> {
  if (file.length < 26) throw new ReadError("UnreadablePicture");
  // The height is negative when the rows are stored from the top.
  refuseIfTooLarge(Math.abs(file.readInt32LE(18)), Math.abs(file.readInt32LE(22)));
  const { createCanvas, loadImage } = await import("canvas" as string); // optional, so maybe without types
  const image = await loadImage(file).catch(() => {
    throw new ReadError("UnreadablePicture");
  });
  const canvas = createCanvas(image.width, image.height);
  canvas.getContext("2d").drawImage(image, 0, 0);
  return canvas.toBuffer("image/png", { compressionLevel: 1 });
}
