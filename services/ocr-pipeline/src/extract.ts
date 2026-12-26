// Reads the text of one document. Runs in a process of its own: see reader.ts.
//
// Strategy:
//   - PDF → pdfjs-dist (Mozilla's PDF.js, Apache-2.0). Robust text-layer
//     extractor used inside Firefox; handles every well-formed PDF we've
//     thrown at it. Most digital lab/discharge PDFs decode in <100ms.
//   - PDF without a usable text layer (scanned) → each page is drawn as a
//     picture (rasterize.ts) and read by Tesseract.
//   - Image (PNG/JPEG/TIFF/etc.) → Tesseract directly via tesseract.js
//     (Apache-2.0, WASM port of Google's Tesseract).
//
// Nothing here may make a request to another computer. The language file comes
// from an npm package, and PDF.js gets the file's bytes, never an address.
//
// Structured-field extraction layers regex pattern matching on top of the
// raw text. Phase-2 work would swap regex for a NER model (GLiNER /
// LayoutLM) once we add a Python sidecar. For Sprint-1, regex covers the
// 90/10 case for common lab markers.

import { createRequire } from "node:module";
import { dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { createWorker, OEM, type Worker } from "tesseract.js";

import { errorClass, ReadError } from "./errors.js";
import { readAgainAt } from "./large-letters.js";
import { pixelsOf, readablePictures, smaller } from "./picture.js";
import { isRasterizationAvailable, pagesAsPictures } from "./rasterize.js";
import { MAX_TEXT } from "./storable.js";

import type { ExtractedAnalyte, ExtractionResult } from "./answer.js";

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

/** Reads the pictures one after another. */
async function readPictures(pictures: AsyncGenerator<Buffer>): Promise<string[]> {
  // Before Tesseract starts, so that the memory for the two does not add up. Most
  // documents have one picture.
  let next = await pictures.next();
  // If tesseract.js cannot start, createWorker() never settles. Only its error
  // handler hears of it.
  let cannotStart: () => void = () => {};
  const startFailed = new Promise<never>((_, reject) => {
    cannotStart = () => reject(new ReadError("TesseractCannotStart", { retry: true }));
  });
  const worker: Worker = await Promise.race([
    createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: THREAD,
      langPath: LANGUAGE_FOLDER,
      cacheMethod: "none",
      errorHandler: () => cannotStart(),
    }),
    startFailed,
  ]);
  const texts: string[] = [];
  while (!next.done) {
    texts.push(await readPicture(worker, next.value));
    next = await pictures.next();
  }
  await worker.terminate();
  return texts;
}

const MIN_USEFUL_TEXT = 40; // chars — below this we treat the text layer as empty

async function extractPdfText(buffer: Buffer): Promise<{ text: string; pages: number }> {
  // pdfjs-dist needs a Uint8Array, not a Node Buffer. Slice into a fresh
  // ArrayBuffer to avoid leaking the parent buffer's larger backing store.
  const data = new Uint8Array(buffer.byteLength);
  data.set(buffer);
  const doc = await getDocument({
    data,
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
  }).promise;
  try {
    const pages = doc.numPages;
    const parts: string[] = [];
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      // pdfjs items have either { str } (TextItem) or { type } (TextMarkedContent).
      const pageText = content.items.map((it) => ("str" in it ? it.str : "")).join(" ");
      parts.push(pageText);
      page.cleanup();
    }
    return { text: parts.join("\n"), pages };
  } finally {
    await doc.destroy();
  }
}

export async function extract(args: {
  buffer: Buffer;
  contentType: string;
}): Promise<ExtractionResult> {
  const start = Date.now();
  const isPdf = args.contentType === "application/pdf" || isPdfMagic(args.buffer);
  const isImage = args.contentType.startsWith("image/");

  let rawText = "";
  let pages = 1;
  let source: ExtractionResult["textLayerSource"] = "none";
  let modelVersion = "none";

  if (isPdf) {
    const parsed = await extractPdfText(args.buffer).catch(unreadablePdf);
    pages = parsed.pages;
    if (parsed.text.replace(/\s+/g, " ").trim().length >= MIN_USEFUL_TEXT) {
      rawText = parsed.text;
      source = "pdf-text-layer";
      modelVersion = "pdfjs-dist@4";
    } else {
      // Scanned PDF (no text layer) → draw each page and OCR with tesseract.
      // Slower than text-layer extraction (~1-3s/page) but handles the long
      // tail of doctor's-office scans and faxes.
      if (!(await isRasterizationAvailable())) throw new ReadError("CannotDrawPages");
      const texts = await readPictures(pagesAsPictures(args.buffer)).catch(unreadablePdf);
      rawText = texts.join("\n\n");
      pages = texts.length;
      source = "tesseract";
      modelVersion = "pdfjs-dist@4+tesseract.js@5/eng";
    }
  } else if (isImage) {
    const texts = await readPictures(readablePictures(args.buffer));
    rawText = texts.join("\n\n");
    pages = texts.length;
    source = "tesseract";
    modelVersion = "tesseract.js@5/eng";
  } else {
    throw new ReadError("UnsupportedType");
  }

  // In all of the text, before it is cut.
  const analytes = extractAnalytes(rawText);
  rawText = rawText.trim();
  return {
    rawText: rawText.slice(0, MAX_TEXT),
    rawTextLength: rawText.length,
    pages,
    textLayerSource: source,
    durationMs: Date.now() - start,
    analytes,
    modelVersion,
  };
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

// ─── Lab-marker regex extractors ─────────────────────────────────────────

// Pragmatic patterns. Each entry is { pattern, name }. Pattern's first
// capture group is the numeric value, second (optional) is the unit.
// Confidence assigned based on how strict the pattern is.
type Extractor = {
  name: string;
  pattern: RegExp;
  defaultUnit?: string;
  confidence: number;
  flagFromValue?: (n: number) => "high" | "low" | "normal";
};

/** A longer row of digits is no lab value. */
const MAX_VALUE = 20;

const EXTRACTORS: Extractor[] = [
  // HbA1c — diabetes
  {
    name: "HbA1c",
    pattern: /\b(?:HbA1c|A1C)[^\d-]{0,15}([0-9]{1,2}\.[0-9])\s*(%)?/i,
    defaultUnit: "%",
    confidence: 0.9,
    flagFromValue: (n) => (n >= 6.5 ? "high" : n < 4 ? "low" : "normal"),
  },
  // Fasting glucose
  {
    name: "Glucose (fasting)",
    pattern:
      /\b(?:Fasting\s+Glucose|Glucose\s*\(fasting\)|Glucose)[^\d-]{0,15}([0-9]{2,3})\s*(mg\/?dL)?/i,
    defaultUnit: "mg/dL",
    confidence: 0.7,
    flagFromValue: (n) => (n >= 126 ? "high" : n < 70 ? "low" : "normal"),
  },
  // Total cholesterol
  {
    name: "Cholesterol (total)",
    pattern: /\b(?:Total\s+Cholesterol|Cholesterol)[^\d-]{0,15}([0-9]{2,3})\s*(mg\/?dL)?/i,
    defaultUnit: "mg/dL",
    confidence: 0.75,
    flagFromValue: (n) => (n >= 240 ? "high" : "normal"),
  },
  // LDL
  {
    name: "LDL",
    pattern: /\bLDL[^\d-]{0,15}([0-9]{2,3})\s*(mg\/?dL)?/i,
    defaultUnit: "mg/dL",
    confidence: 0.85,
    flagFromValue: (n) => (n >= 160 ? "high" : "normal"),
  },
  // HDL
  {
    name: "HDL",
    pattern: /\bHDL[^\d-]{0,15}([0-9]{2,3})\s*(mg\/?dL)?/i,
    defaultUnit: "mg/dL",
    confidence: 0.85,
    flagFromValue: (n) => (n < 40 ? "low" : "normal"),
  },
  // Triglycerides
  {
    name: "Triglycerides",
    pattern: /\b(?:Triglycerides|TG)[^\d-]{0,15}([0-9]{2,4})\s*(mg\/?dL)?/i,
    defaultUnit: "mg/dL",
    confidence: 0.8,
    flagFromValue: (n) => (n >= 200 ? "high" : "normal"),
  },
  // TSH
  {
    name: "TSH",
    pattern: /\bTSH[^\d-]{0,15}([0-9]+(?:\.[0-9]+)?)\s*(mIU\/?L|µIU\/?mL|uIU\/?mL)?/i,
    defaultUnit: "mIU/L",
    confidence: 0.85,
    flagFromValue: (n) => (n > 4.5 ? "high" : n < 0.4 ? "low" : "normal"),
  },
  // Blood pressure (single shot — captures systolic/diastolic)
  {
    name: "Blood pressure",
    pattern: /\b(?:BP|Blood\s+Pressure)[^\d-]{0,15}([0-9]{2,3}\/[0-9]{2,3})\s*(mmHg)?/i,
    defaultUnit: "mmHg",
    confidence: 0.85,
  },
  // Heart rate
  {
    name: "Heart rate",
    pattern: /\b(?:HR|Heart\s+Rate|Pulse)[^\d-]{0,15}([0-9]{2,3})\s*(bpm)?/i,
    defaultUnit: "bpm",
    confidence: 0.7,
    flagFromValue: (n) => (n > 100 ? "high" : n < 50 ? "low" : "normal"),
  },
  // Vitamin D
  {
    name: "Vitamin D, 25-OH",
    pattern: /\b(?:Vitamin\s+D|25-?OH)[^\d-]{0,15}([0-9]+(?:\.[0-9]+)?)\s*(ng\/?mL)?/i,
    defaultUnit: "ng/mL",
    confidence: 0.75,
    flagFromValue: (n) => (n < 30 ? "low" : "normal"),
  },
];

export function extractAnalytes(text: string): ExtractedAnalyte[] {
  if (!text) return [];
  const found: ExtractedAnalyte[] = [];
  for (const ex of EXTRACTORS) {
    const m = ex.pattern.exec(text);
    if (!m) continue;
    const valueRaw = m[1] ?? "";
    if (valueRaw.length > MAX_VALUE) continue;
    const unitRaw = (m[2] ?? "").trim() || (ex.defaultUnit ?? "") || null;
    const numericValue = /^\d+(\.\d+)?$/.test(valueRaw) ? Number.parseFloat(valueRaw) : null;
    const flag = numericValue !== null && ex.flagFromValue ? ex.flagFromValue(numericValue) : null;
    found.push({
      name: ex.name,
      value: valueRaw,
      numericValue,
      unit: unitRaw,
      flag,
      confidence: ex.confidence,
      matchedPattern: ex.pattern.source,
    });
  }
  return found;
}
