// Reads the text of one document. Runs in a process of its own: see reader.ts.
//
// Strategy:
//   - PDF → each page for itself: PDF.js (Mozilla, Apache-2.0) takes its typed text, and
//     draws the page for Tesseract if it is scanned, or partly so (rasterize.ts).
//   - Picture → Tesseract directly via tesseract.js (Apache-2.0, WASM port of Google's
//     Tesseract).
//   - Lab values are then found in the text by patterns (lab-values.ts).
//
// Nothing here may make a request to another computer. The language file comes
// from an npm package, and PDF.js gets the file's bytes, never an address.

import { createRequire } from "node:module";
import { dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

import { createWorker, OEM, type Worker } from "tesseract.js";

import { errorClass, ReadError } from "./errors.js";
import { extractAnalytes } from "./lab-values.js";
import { readAgainAt } from "./large-letters.js";
import { type Document, MIN_USEFUL_TEXT } from "./pages.js";
import { pixelsOf, readPictureFile, smaller } from "./picture.js";
import { readPdf } from "./rasterize.js";
import { MAX_TEXT } from "./storable.js";

import type { ExtractionResult } from "./answer.js";

// The file that tesseract.js would otherwise download from cdn.jsdelivr.net.
const LANGUAGE_FOLDER = dirname(
  createRequire(import.meta.url).resolve(
    "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  ),
);

// .ts under tsx, .js when built
const THREAD = fileURLToPath(
  new URL(`./tesseract-thread${extname(import.meta.url)}`, import.meta.url),
);

/** The text, and a table with the size of each word. */
const OUTPUT = { text: true, blocks: false, hocr: false, tsv: true };

/** At most 3 times: smaller each time, while its letters are too large to be read well. */
async function readPicture(worker: Worker, picture: Buffer): Promise<string> {
  let text = "";
  for (let time = 1; ; time++) {
    const { data } = await worker.recognize(picture, {}, OUTPUT).catch(() => {
      throw new ReadError("UnreadablePicture");
    });
    text = data.text.trim() || text;
    const scale = readAgainAt(data.tsv ?? "", pixelsOf(picture));
    if (scale === null || time === 3) return text;
    picture = await smaller(picture, scale);
  }
}

async function startTesseract(): Promise<Worker> {
  // If tesseract.js cannot start, createWorker() never settles. Only its error
  // handler hears of it.
  let cannotStart: () => void = () => {};
  const startFailed = new Promise<never>((_, reject) => {
    cannotStart = () => reject(new ReadError("TesseractCannotStart", { retry: true }));
  });
  return Promise.race([
    createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: THREAD,
      langPath: LANGUAGE_FOLDER,
      cacheMethod: "none",
      errorHandler: () => cannotStart(),
    }),
    startFailed,
  ]);
}

const squeezed = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** The typed text is on the picture of the page too. */
function withoutTyped(read: string, typed: string): string {
  const known = squeezed(typed);
  return read
    .split("\n")
    .filter((line) => !squeezed(line) || !known.includes(squeezed(line)))
    .join("\n")
    .trim();
}

type Reading = { text: string; pagesRead: number; usedTesseract: boolean };

async function readPages({ pages }: Document): Promise<Reading> {
  const texts: string[] = [];
  let pagesRead = 0;
  let firstFailure: unknown;
  // It starts after the first picture is ready, so that the memory for the two does not
  // add up. Most documents have one picture.
  let worker: Worker | undefined;
  for await (const { typed, picture, unread } of pages) {
    let text = typed.trim();
    if (picture) {
      worker ??= await startTesseract();
      const read = await readPicture(worker, picture);
      text = [text, withoutTyped(read, text)].filter(Boolean).join("\n");
    }
    if (unread) firstFailure ??= unread;
    else pagesRead++;
    texts.push(text);
  }
  await worker?.terminate();
  const text = texts.filter(Boolean).join("\n\n");
  if (pagesRead === 0 && firstFailure && text.length < MIN_USEFUL_TEXT) throw firstFailure;
  return { text, pagesRead, usedTesseract: worker !== undefined };
}

export async function extract(args: {
  buffer: Buffer;
  contentType: string;
}): Promise<ExtractionResult> {
  const start = Date.now();
  const isPdf = args.contentType === "application/pdf" || isPdfMagic(args.buffer);
  if (!isPdf && !args.contentType.startsWith("image/")) throw new ReadError("UnsupportedType");

  const document = isPdf
    ? await readPdf(args.buffer).catch(unreadablePdf)
    : await readPictureFile(args.buffer);
  const { text, pagesRead, usedTesseract } = await readPages(document).catch(
    isPdf ? unreadablePdf : rethrow,
  );
  const libraries = [isPdf && "pdfjs-dist@4", usedTesseract && "tesseract.js@5/eng"];
  return {
    rawText: text.slice(0, MAX_TEXT),
    rawTextLength: text.length,
    pages: pagesRead,
    totalPages: document.totalPages,
    textLayerSource: usedTesseract ? "tesseract" : "pdf-text-layer",
    durationMs: Date.now() - start,
    // In all of the text, before it is cut.
    analytes: extractAnalytes(text),
    modelVersion: libraries.filter(Boolean).join("+"),
  };
}

function rethrow(err: unknown): never {
  throw err;
}

function unreadablePdf(err: unknown): never {
  if (err instanceof ReadError) throw err;
  // PDF.js names the reason, such as PasswordException. Its message can quote the file.
  throw new ReadError(`UnreadablePdf/${errorClass(err)}`);
}

function isPdfMagic(buf: Buffer): boolean {
  // PDFs start with %PDF
  return (
    buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46
  );
}
