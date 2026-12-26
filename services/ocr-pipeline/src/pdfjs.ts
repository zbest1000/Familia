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
import { checkStencil, decodeOne } from "./large-pictures.js";

const CUT_OFF = 'warn("Picture cut off or damaged.")';

type Inflated = {
  buffer: Uint8Array;
  bufferLength: number;
  codeBuf: number;
  codeSize: number;
  str: { getByte(): number };
};

/** Adler-32, which follows the data. True if the file has none. */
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

/** What the changed places call. PDF.js is loaded apart from this file. */
const HELPERS = {
  hasRightChecksum,
  decodeOne,
  checkStencil,
  spareBytes: (isFax: boolean, rowBytes: number) => (isFax ? 2 * Math.ceil(rowBytes) : 0),
};

const CHANGES: [code: string, changed: string][] = [
  // Incomplete pictures of which nothing is printed.
  // Any picture with less data than its size needs: scans without compression, and faxes.
  // The decoder makes three colours of the four of a CMYK JPEG. The last rows of a fax can
  // be missing in a good one.
  [
    "const imageBytes = await this.image.getImageData(length, this.jpxDecoderOptions);",
    `$&
    const wanted = forceRGB ? drawWidth * drawHeight * 3 : length;
    if (imageBytes.length < wanted - ocr.spareBytes(this.image instanceof CCITTFaxStream, wanted / this.height)) ${CUT_OFF};`,
  ],
  [
    "const imgArray = image.getBytes(bitStrideLength * h);",
    `$&
    if (imgArray.length < bitStrideLength * h - ocr.spareBytes(image instanceof CCITTFaxStream, bitStrideLength)) ${CUT_OFF};`,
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
      if (this.eof && !ocr.hasRightChecksum(this)) ${CUT_OFF};
    }
    readBlockUnchecked() {\n    let buffer, hdr, len;`,
  ],
  // Large pictures: see large-pictures.ts.
  [
    "imgData = await imageObj.createImageData(false, this.options.isOffscreenCanvasSupported);",
    `imgData = await ocr.decodeOne(imageObj, imageObj.image instanceof JpegStream ? "jpeg" : imageObj.image instanceof JpxStream ? "jpx" : "other", () =>
        imageObj.createImageData(false, this.options.isOffscreenCanvasSupported));`,
  ],
  ["const bitStrideLength = w + 7 >> 3;", "$&\nocr.checkStencil(w, h);"],
  // The decoder of JPEG 2000 keeps all the memory that it once had.
  [
    "this.buffer = JpxImage.decode(bytes, decoderOptions);",
    "$&\nif (this.buffer.length > 4e6) JpxImage.cleanup();",
  ],
  // The same with a predictor, which otherwise needs three times the memory.
  [
    "class PredictorStream extends DecodeStream {",
    `$&
  async getImageData(length) {
    if (this.str instanceof FlateStream && this.bufferLength === 0) {
      const rows = Math.ceil(length / this.rowBytes);
      const data = await this.str.asyncGetBytes(rows * (this.rowBytes + 1));
      if (data) {
        this.str = new Stream(data);
        this.buffer = new Uint8Array(rows * this.rowBytes);
      }
    }
    return this.getBytes(length);
  }`,
  ],
  // Forms: see form-values.ts.
  [
    "data.fieldValue = this._decodeFormValue(fieldValue);",
    `if (fieldValue instanceof BaseStream) fieldValue = fieldValue.getString();
    $&
    data.ownValue = data.fieldValue;
    data.isUnreadable = fieldValue !== undefined && fieldValue !== null && data.fieldValue === null;
    data.state = this._decodeFormValue(dict.get("AS"));
    const names = getInheritableProperty({ dict, key: "Opt", getArray: true });
    data.stateNames = Array.isArray(names) ? names.map((name) => this._decodeFormValue(name)) : [];`,
  ],
  // Lossless pictures: straight into one buffer, instead of one for the parts and another.
  [
    "const data = await this.asyncGetBytes();\n    return data?.subarray",
    "const data = await this.asyncGetBytes(length);\n    return data?.subarray",
  ],
  [
    "async asyncGetBytes() {\n    this.str.reset();",
    "async asyncGetBytes(length) {\n    this.str.reset();",
  ],
  [
    "const chunks = [];\n      let totalLength = 0;",
    `if (length) {
        const data = new Uint8Array(length);
        let offset = 0;
        for await (const chunk of readable) {
          data.set(chunk.subarray(0, length - offset), offset);
          offset = Math.min(length, offset + chunk.length);
        }
        return data.subarray(0, offset);
      }
      $&`,
  ],
];

/** Exact version in package.json: with another one, this throws until somebody looks. */
async function loadDecoder(): Promise<void> {
  const file = createRequire(import.meta.url).resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
  let source = readFileSync(file, "utf8");
  for (const [code, changed] of CHANGES) {
    if (source.split(code).length !== 2) throw new ReadError("UnknownPdfjsVersion");
    source = source.replace(code, changed);
  }
  source = source.replace(/^/, "const ocr = globalThis.ocr;\n");
  Object.assign(globalThis, { ocr: HELPERS });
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
  // Said only of values and notes that form-values.ts takes from the file.
  /^Warning: (?:_getAppearance|FreeTextAnnotation): OffscreenCanvas is not supported/,
  /^Warning: (?:Unknown field name, falling back|Push buttons without action)/,
  /CropBox|file specification|lineEnding|AnnotationBorderStyle|Popup annotation/,
];

/** Typed text can then have other letters. Elsewhere only the look is another. */
const MISSING_FONT = /^Warning: Font "[^"]*" is not available -- attempting to fallback/;

/** What PDF.js left out since the last question, or undefined. */
export type LeftOut = (wasTypedText?: boolean) => ReadError | undefined;

function watch(): LeftOut {
  let first: ReadError | undefined;
  let missingFont: ReadError | undefined;
  // Nothing else reads this process's output. The messages can quote the file.
  console.log = (printed: unknown) => {
    const message = String(printed);
    const isWarning = message.startsWith("Warning: ");
    if (!isWarning && !BROKEN_FAX.test(message)) return;
    if (HARMLESS.some((pattern) => pattern.test(message))) return;
    if (MISSING_FONT.test(message)) missingFont ??= new ReadError("MissingFont");
    else if (message.includes("exceeded maximum allowed size"))
      first ??= new ReadError("PictureTooLarge");
    else first ??= new ReadError("PageIncomplete", { retry: /allocation|memory/i.test(message) });
  };
  return (wasTypedText = false) => {
    const answer = first ?? (wasTypedText ? missingFont : undefined);
    first = missingFont = undefined;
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
