// Makes any picture small enough to read: grey, upright and of a limited size.
//
// Tesseract takes 4 bytes for each pixel of a colour picture, and more on top. sharp
// decodes a picture row by row and only keeps the smaller one.

import sharp from "sharp";

import { ReadError } from "./errors.js";

/** Above this a picture is not read at all. Phones take up to 50 million. */
export const MAX_PIXELS = 64_000_000;

/** Tesseract gets no more than this: an A4 page at 500 dots per inch. */
export const MAX_PIXELS_READ = 24_000_000;

const KINDS = ["jpeg", "png", "webp", "gif", "tiff"];

// A document is read once, so nothing is worth keeping.
sharp.cache(false);
sharp.concurrency(1);

export async function readablePicture(file: Buffer): Promise<Buffer> {
  const source = file.toString("latin1", 0, 2) === "BM" ? await bmpAsPng(file) : file;
  const picture = sharp(source, { limitInputPixels: false, failOn: "truncated" });
  // Reads only the header.
  const header = await picture.metadata().catch(() => {
    throw new ReadError("UnreadablePicture");
  });
  if (!KINDS.includes(header.format)) throw new ReadError("UnreadablePicture");
  // The size as seen: a phone held on its side only notes that in the header.
  const { width, height } = header.autoOrient;
  refuseIfTooLarge(width, height);

  const scale = Math.min(1, Math.sqrt(MAX_PIXELS_READ / (width * height)));
  return picture
    .autoOrient()
    .resize({ width: Math.max(1, Math.floor(width * scale)) })
    .flatten({ background: "white" })
    .greyscale()
    .png({ compressionLevel: 1 })
    .toBuffer()
    .catch(() => {
      throw new ReadError("UnreadablePicture");
    });
}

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
