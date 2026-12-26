// Files for the tests, made here: synthetic text only.

import { readFile } from "node:fs/promises";
import { crc32, deflateSync } from "node:zlib";

import { type Canvas, createCanvas } from "canvas";
import sharp from "sharp";

export const LINES = ["Lab report", "LDL: 110 mg/dL", "Cholesterol: 195 mg/dL"];

const BLACK_ON_WHITE = { text: "black", background: "white" };

function draw(lines: string[], colours = BLACK_ON_WHITE): Canvas {
  const canvas = createCanvas(700, 60 + lines.length * 60);
  const context = canvas.getContext("2d");
  context.fillStyle = colours.background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = colours.text;
  context.font = "36px sans-serif";
  lines.forEach((line, i) => context.fillText(line, 30, 70 + i * 60));
  return canvas;
}

/** A photo of the lines, as a PNG. */
export const picture = (lines = LINES, colours = BLACK_ON_WHITE): Buffer =>
  draw(lines, colours).toBuffer("image/png");

/** A PNG that stops after its header. */
export const brokenPicture = (): Buffer => picture().subarray(0, 60);

/** A PDF whose pages are pictures, with no text layer. */
export function scannedPdf(pageCount = 1, lines = LINES): Buffer {
  const page = draw(lines);
  const pdf = createCanvas(page.width, page.height, "pdf");
  const context = pdf.getContext("2d");
  for (let i = 0; i < pageCount; i++) {
    if (i > 0) context.addPage(page.width, page.height);
    context.drawImage(page, 0, 0);
  }
  return pdf.toBuffer("application/pdf");
}

type Kind = "jpeg" | "png" | "webp" | "gif" | "tiff" | "bmp";
export const KINDS: Kind[] = ["jpeg", "png", "webp", "gif", "tiff", "bmp"];

/** `content` in the middle of a white picture of this size. A BMP ends after its header. */
export async function sized(
  kind: Kind,
  width: number,
  height: number,
  content?: Buffer,
): Promise<Buffer> {
  if (kind === "bmp") return bmp(width, height);
  const white = sharp({ create: { width, height, channels: 3, background: "white" } });
  return (content ? white.composite([{ input: content }]) : white).toFormat(kind).toBuffer();
}

/** An uncompressed BMP with 24 bits per pixel. Without pixels it is only the header. */
export function bmp(width: number, height: number, rgb?: Buffer): Buffer {
  const row = Math.ceil((width * 3) / 4) * 4;
  const file = Buffer.alloc(54 + (rgb ? row * height : 0), 255);
  file.fill(0, 0, 54);
  file.write("BM");
  file.writeUInt32LE(54, 10);
  file.writeUInt32LE(40, 14);
  file.writeInt32LE(width, 18);
  file.writeInt32LE(height, 22);
  file.writeUInt16LE(1, 26);
  file.writeUInt16LE(24, 28);
  for (let y = 0; rgb && y < height; y++) {
    rgb.copy(file, 54 + (height - 1 - y) * row, y * width * 3, (y + 1) * width * 3);
  }
  return file;
}

/** The PNG, with another size in its header. */
export function lyingPng(png: Buffer, width: number, height: number): Buffer {
  const file = Buffer.from(png);
  file.writeUInt32BE(width, 16);
  file.writeUInt32BE(height, 20);
  file.writeUInt32BE(crc32(file.subarray(12, 29)), 29);
  return file;
}

type PdfPicture = {
  width: number;
  height: number;
  /** None if the pixels are not compressed. */
  filter?: string;
  data: Buffer;
  /** What else its dictionary says. */
  more?: string;
  bits?: number;
  colours?: "DeviceGray" | "DeviceRGB" | "DeviceCMYK";
};

/** One page with one picture on it, drawn after `before`. */
export function pdfWith(
  page: { width: number; height: number },
  picture: PdfPicture,
  before = "",
  pageCount = 1,
): Buffer {
  const content = `${before}q ${page.width} 0 0 ${page.height} 0 0 cm /P Do Q`;
  const { filter, more = "", bits = 8, colours = "DeviceGray" } = picture;
  const dict = `/Width ${picture.width} /Height ${picture.height} /ColorSpace /${colours}`;
  const pages = Array.from({ length: pageCount }, (_, i) => i * 3 + 3);
  const parts = [
    "%PDF-1.4\n1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj\n",
    `2 0 obj <</Type /Pages /Kids [${pages.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageCount}>> endobj\n`,
    ...pages.flatMap((n) => [
      `${n} 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] `,
      `/Resources <</XObject <</P ${n + 2} 0 R>> /Font <</F <</Type /Font /Subtype /Type1 `,
      `/BaseFont /Helvetica>>>>>> /Contents ${n + 1} 0 R>> endobj\n`,
      `${n + 1} 0 obj <</Length ${content.length}>> stream\n${content}\nendstream endobj\n`,
      `${n + 2} 0 obj <</Type /XObject /Subtype /Image ${dict} /BitsPerComponent ${bits} `,
      `${filter ? `/Filter /${filter}` : ""} ${more} /Length ${picture.data.length}>> stream\n`,
      picture.data,
      "\nendstream endobj\n",
    ]),
    "trailer <</Root 1 0 R>>\n",
  ];
  return Buffer.concat(parts.map((part) => Buffer.from(part)));
}

/**
 * A PDF with a text layer. Its font says that "~" is an emoji, which JavaScript holds
 * as two halves, and that "^" is the character U+0000. The page is wide enough for a
 * long line, because PDF.js leaves out what is beside it.
 */
export function pdfWithText(text: string): Buffer {
  const map = "2 beginbfchar <7E> <D83DDE00> <5E> <0000> endbfchar";
  const cmap =
    `/CIDInit /ProcSet findresource begin begincmap 1 begincodespacerange <00> <FF> ` +
    `endcodespacerange 1 beginbfrange <20> <5D> <0020> endbfrange ` +
    `1 beginbfrange <5F> <7D> <005F> endbfrange ${map} endcmap end`;
  const content = `BT /F 1 Tf 10 100 Td (${text}) Tj ET`;
  return Buffer.from(
    [
      "%PDF-1.4\n1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj",
      "2 0 obj <</Type /Pages /Kids [3 0 R] /Count 1>> endobj",
      "3 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 99999 800] /Contents 4 0 R",
      "/Resources <</Font <</F 5 0 R>>>>>> endobj",
      `4 0 obj <</Length ${content.length}>> stream\n${content}\nendstream endobj`,
      "5 0 obj <</Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 6 0 R>> endobj",
      `6 0 obj <</Length ${cmap.length}>> stream\n${cmap}\nendstream endobj`,
      "trailer <</Root 1 0 R>>\n",
    ].join("\n"),
    "latin1",
  );
}

type MixedPage = { typed?: string[]; photo?: string[]; over?: string[] };

/**
 * A PDF in which each page has typed lines at the top, a photo of `photo` below them, or
 * both. The lines in `over` are typed all over the photo, like the text that a scanner
 * adds to its picture.
 */
export async function mixedPdf(pages: MixedPage[]): Promise<Buffer> {
  const parts: (string | Buffer)[] = [
    "%PDF-1.4\n1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj\n",
    `2 0 obj <</Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${i * 3 + 4} 0 R`).join(" ")}]>> endobj\n`,
    "3 0 obj <</Type /Font /Subtype /Type1 /BaseFont /Helvetica>> endobj\n",
  ];
  const type = (lines: string[], top: number) =>
    lines.map((line, i) => `BT /F 16 Tf 30 ${top - i * 24} Td (${line}) Tj ET\n`).join("");
  for (const [i, { typed = [], photo, over = [] }] of pages.entries()) {
    const [page, content, image] = [i * 3 + 4, i * 3 + 5, i * 3 + 6];
    const drawing = draw(photo ?? []);
    const { width, height } = drawing;
    const jpeg = await sharp(drawing.toBuffer("image/png")).greyscale().jpeg().toBuffer();
    const show = photo ? `q ${width} 0 0 ${height} 0 ${700 - height} cm /P Do Q\n` : "";
    const stream = show + type(typed, 860) + type(over, 690);
    parts.push(
      `${page} 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 700 900] /Contents ${content} 0 R `,
      `/Resources <</Font <</F 3 0 R>> /XObject <</P ${image} 0 R>>>>>> endobj\n`,
      `${content} 0 obj <</Length ${stream.length}>> stream\n${stream}\nendstream endobj\n`,
      `${image} 0 obj <</Type /XObject /Subtype /Image /Width ${width} /Height ${height} `,
      `/ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length}>> stream\n`,
      jpeg,
      "\nendstream endobj\n",
    );
  }
  parts.push("trailer <</Root 1 0 R>>\n");
  return Buffer.concat(parts.map((part) => Buffer.from(part)));
}

/** The picture of the lines as each kind of scan that a PDF can hold. */
export async function scans(): Promise<Record<string, PdfPicture>> {
  const { width, height } = draw(LINES);
  const size = { width, height };
  const grey = sharp(picture()).greyscale().toColourspace("b-w");
  const pixels = await grey.clone().raw().toBuffer();
  const fax = await readFile(new URL("./pictures/lines.fax", import.meta.url));
  const jpeg = await grey.clone().jpeg().toBuffer();
  const jp2 = await readFile(new URL("./pictures/lines.jp2", import.meta.url));
  const columns = `/Columns ${width} /Rows ${height}`;
  return {
    JPEG: { ...size, filter: "DCTDecode", data: jpeg },
    "JPEG 2000": { ...size, filter: "JPXDecode", data: jp2 },
    Flate: { ...size, filter: "FlateDecode", data: deflateSync(pixels) },
    "Flate without compression": {
      ...size,
      filter: "FlateDecode",
      data: deflateSync(pixels, { level: 0 }),
    },
    "no filter": { ...size, data: pixels },
    fax: {
      ...size,
      filter: "CCITTFaxDecode",
      data: fax,
      bits: 1,
      more: `/DecodeParms <</K -1 ${columns}>>`,
    },
    JBIG2: { ...size, filter: "JBIG2Decode", data: jbig2(width, height, fax), bits: 1 },
  };
}

/** A JBIG2 page with one region, which is a fax. */
function jbig2(width: number, height: number, fax: Buffer): Buffer {
  const segment = (number: number, type: number, data: Buffer) => {
    const header = Buffer.alloc(11);
    header.writeUInt32BE(number, 0);
    header.writeUInt8(type, 4);
    header.writeUInt8(1, 6);
    header.writeUInt32BE(data.length, 7);
    return Buffer.concat([header, data]);
  };
  const page = Buffer.alloc(19);
  const region = Buffer.alloc(18);
  for (const part of [page, region]) {
    part.writeUInt32BE(width, 0);
    part.writeUInt32BE(height, 4);
  }
  region.writeUInt8(1, 17);
  return Buffer.concat([segment(0, 48, page), segment(1, 38, Buffer.concat([region, fax]))]);
}
