// PDF.js, and what it leaves out of a page.
//
// PDF.js draws what it can. A picture that it cannot decode, or only the first part of, it
// leaves out or white, and at most prints a warning. A page must not count as read then.
// So every warning that is not known to be harmless counts. For pictures that end too early
// it prints none, and gets one here.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { getDocument, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

import { ReadError } from "./errors.js";

const CUT_OFF = 'warn("Picture cut off or damaged.")';

type Inflated = {
  buffer: Uint8Array;
  bufferLength: number;
  codeBuf: number;
  codeSize: number;
  str: { getByte(): number };
};

/** Adler-32, which follows the data. True if the file has none. Runs inside PDF.js. */
function hasRightChecksum(stream: Inflated): boolean {
  let expected = 0;
  // Whole bytes that were taken from the file already come first.
  let bits = stream.codeSize - (stream.codeSize % 8);
  let ahead = stream.codeBuf >> (stream.codeSize % 8);
  for (let i = 0; i < 4; i++) {
    let byte = ahead & 255;
    if (bits > 0) {
      ahead >>= 8;
      bits -= 8;
    } else {
      byte = stream.str.getByte();
    }
    if (byte === -1) return true;
    expected = expected * 256 + byte;
  }
  let a = 1;
  let b = 0;
  for (let i = 0; i < stream.bufferLength; ) {
    // As many as fit before the sums get too large.
    const end = Math.min(i + 3800, stream.bufferLength);
    for (; i < end; i++) {
      a += stream.buffer[i] as number;
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  return b * 65536 + a === expected;
}

/** Places in PDF.js where a picture is incomplete and nothing is printed. */
const MISSING_WARNINGS: [code: string, withWarning: string][] = [
  // Any picture with less data than its size needs: scans without compression, and faxes.
  [
    "const imageBytes = await this.image.getImageData(length, this.jpxDecoderOptions);",
    `$&\nif (imageBytes.length < length) ${CUT_OFF};`,
  ],
  [
    "const imgArray = image.getBytes(bitStrideLength * h);",
    `$&\nif (imgArray.length < bitStrideLength * h) ${CUT_OFF};`,
  ],
  // JBIG2: a part that ends after the data does, and a fax inside.
  [
    "position += segmentHeader.length;\n      segment.end = position;",
    `$&\nif (position > end) ${CUT_OFF};`,
  ],
  ["currentByte = 0;\n          eof = true;", `$&\n${CUT_OFF};`],
  // Lossless pictures: the data ends too early, or its checksum is wrong.
  ["  #endsStreamOnError(err) {", `$&\n${CUT_OFF};`],
  ["if (block.length < blockLen) {", `$&\n${CUT_OFF};`],
  [
    "  readBlock() {\n    let buffer, hdr, len;",
    `  readBlock() {
      this.readBlockUnchecked();
      if (this.eof && !hasRightChecksum(this)) ${CUT_OFF};
    }
    readBlockUnchecked() {\n    let buffer, hdr, len;`,
  ],
  ["class FlateStream extends DecodeStream {", `${hasRightChecksum.toString()}\n$&`],
];

/** Exact version in package.json: with another one, this throws until somebody looks. */
async function loadDecoder(): Promise<void> {
  const file = createRequire(import.meta.url).resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
  let source = readFileSync(file, "utf8");
  for (const [code, withWarning] of MISSING_WARNINGS) {
    if (source.split(code).length !== 2) throw new ReadError("UnknownPdfjsVersion");
    source = source.replace(code, withWarning);
  }
  // It registers itself as globalThis.pdfjsWorker, which PDF.js then uses.
  await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
}

/** Broken fax lines are only an "Info". */
const BROKEN_FAX = /^Info: (?:bad 2d code|row is wrong length|invalid code)/i;

/**
 * Fonts, because typed text is taken from the file and not from the drawing; colours and
 * effects; and mistakes that PDF.js corrects.
 */
const HARMLESS = [
  /fetchStandardFontData|Cannot (?:load system|substitute the) font|FontFamily|FontDescriptor/,
  /getPathGenerator|buildFontPaths|charToGlyph|glyph|glyf|cmap table|charstring|subr|fd index/i,
  /^Warning: (?:TT:|CFF|parseFDSelect|Found too many parameters|Not enough parameters)/,
  /"Length1" property|post table version|Font file is empty|font file Type|font private use/,
  /BlackPoint|incorrect \/Alternate|blend mode|Knockout|decode map|Decode map/,
  /Indexing all PDF objects|indexObjects|XRef|cache limit reached|circular reference/,
  /Badly formatted number|getHexString|Lexer_getName|Name token is longer/,
  /marked ?content|optional content|visibility expression|StructTree/i,
  /using the Width\/Height of the image data|attempting to re-parse the JPEG/,
  /CropBox|file specification|lineEnding|AnnotationBorderStyle|Popup annotation/,
];

/** What PDF.js left out since the last question, or undefined. */
export type LeftOut = () => ReadError | undefined;

function watch(): LeftOut {
  let first: ReadError | undefined;
  // Nothing else reads this process's output. The messages can quote the file.
  console.log = (printed: unknown) => {
    const message = String(printed);
    const isWarning = message.startsWith("Warning: ");
    if (!isWarning && !BROKEN_FAX.test(message)) return;
    if (HARMLESS.some((pattern) => pattern.test(message))) return;
    if (message.includes("exceeded maximum allowed size"))
      first ??= new ReadError("PictureTooLarge");
    else first ??= new ReadError("PageIncomplete", { retry: /allocation|memory/i.test(message) });
  };
  return () => {
    const answer = first;
    first = undefined;
    return answer;
  };
}

export async function openPdf(
  file: Buffer,
  options: { CanvasFactory: object; maxImageSize: number },
): Promise<{ doc: PDFDocumentProxy; leftOut: LeftOut }> {
  await loadDecoder();
  const leftOut = watch();
  // pdfjs-dist needs a Uint8Array, not a Node Buffer. Slice into a fresh
  // ArrayBuffer to avoid leaking the parent buffer's larger backing store.
  const data = new Uint8Array(file.byteLength);
  data.set(file);
  const doc = await getDocument({
    data,
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    // With "Info", for faxes.
    verbosity: 5,
    ...options,
  }).promise;
  return { doc, leftOut };
}
