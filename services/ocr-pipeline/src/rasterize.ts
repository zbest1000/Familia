// Reads the pages of a PDF: the typed text of each, and a picture of those that need
// Tesseract, because they are scanned at least in part.
//
// Lazy-imports node-canvas so the worker still installs and runs in dev environments where
// the native cairo/pixman toolchain is unavailable (e.g. Windows laptops
// without MSVC + GTK). Production runs in a Linux container where the
// Dockerfile installs libcairo/libjpeg/libpango/libgif and canvas builds.
//
// Types are intentionally loose: canvas is an optional dep so its types
// aren't guaranteed to be present at compile time.

import { ReadError } from "./errors.js";
import { filledIn } from "./form-values.js";
import { collectGarbage, startPage } from "./large-pictures.js";
import { type Document, MIN_USEFUL_TEXT, type Page } from "./pages.js";
import { openPdf } from "./pdfjs.js";
import { MAX_PAGES, MAX_PIXELS_READ, readablePicture } from "./picture.js";
import { hasUnreadPicture, wereDecoded } from "./pictures-on-page.js";

import type { PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

// 2x produces ~150 DPI on letter — good for tesseract. A page can claim to be
// metres wide, so a large one is drawn smaller.
const SCALE = 2;

/**
 * For a picture on a page: PDF.js needs far more memory for each pixel than sharp.
 * A colour scan of an A4 page at 600 dots per inch has 35 million.
 */
const MAX_PIXELS_ON_PAGE = 36_000_000;

// `any` because the optional dep isn't guaranteed to be installed at compile
// time. The runtime type matches the documented node-canvas API.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- optional dependency, no types
type CanvasModule = any;

type Context = {
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  getTransform(): { a: number };
};

type CanvasAndContext = {
  canvas: { width: number; height: number } | null;
  context: Context | null;
};

/**
 * Without enough memory, a drawing is left out without a word. From then on its canvas
 * takes nothing any more, not even another scale.
 */
function isBroken(context: Context | null): boolean {
  if (!context) return false;
  context.setTransform(2, 0, 0, 2, 0, 0);
  return context.getTransform().a !== 2;
}

let canvasModulePromise: Promise<CanvasModule | null> | null = null;
async function loadCanvas(): Promise<CanvasModule | null> {
  if (canvasModulePromise) return canvasModulePromise;
  canvasModulePromise = (async () => {
    try {
      // Dynamic import keeps pnpm + tsc happy when the optional dep isn't built.
      return await import("canvas" as string);
    } catch {
      return null;
    }
  })();
  return canvasModulePromise;
}

// pdfjs-dist needs a CanvasFactory abstraction so it can request canvases of
// arbitrary sizes from the host. This is the standard Node shim — see the
// example in pdfjs-dist/examples/node/pdf2png.mjs.
function makeCanvasFactory(canvasMod: CanvasModule) {
  return class NodeCanvasFactory {
    /** Was one of the canvases broken? PDF.js would not catch an error thrown here. */
    static wasBroken = false;
    create(width: number, height: number) {
      const c = canvasMod.createCanvas(width, height);
      return { canvas: c, context: c.getContext("2d") };
    }
    reset(canvasAndContext: CanvasAndContext, width: number, height: number) {
      NodeCanvasFactory.wasBroken ||= isBroken(canvasAndContext.context);
      canvasAndContext.canvas!.width = width;
      canvasAndContext.canvas!.height = height;
    }
    // PDF.js draws on several canvases for one page, and hands each of them back here.
    destroy(canvasAndContext: CanvasAndContext) {
      NodeCanvasFactory.wasBroken ||= isBroken(canvasAndContext.context);
      if (canvasAndContext.canvas) {
        canvasAndContext.canvas.width = 0;
        canvasAndContext.canvas.height = 0;
      }
      canvasAndContext.canvas = null;
      canvasAndContext.context = null;
    }
  };
}

type TypedText = { text: string; words: Parameters<typeof hasUnreadPicture>[2] };

async function typedText(page: PDFPageProxy): Promise<TypedText> {
  const { items } = await page.getTextContent();
  let text = "";
  const words: TypedText["words"] = [];
  // pdfjs items have either { str } (TextItem) or { type } (TextMarkedContent).
  for (const item of items) {
    if (!("str" in item)) continue;
    text += item.str + (item.hasEOL ? "\n" : " ");
    if (item.str.trim()) words.push(item.transform as TypedText["words"][number]);
  }
  return { text, words };
}

function viewportOf(page: PDFPageProxy) {
  const { width, height } = page.getViewport({ scale: 1 });
  const scale = Math.min(SCALE, Math.sqrt(MAX_PIXELS_READ / (width * height)));
  return page.getViewport({ scale });
}

/** One page at a time, so that only one is in memory. */
export async function readPdf(buffer: Buffer): Promise<Document> {
  const canvasMod = await loadCanvas();
  const Factory = makeCanvasFactory(canvasMod);

  const factoryInstance = new Factory();
  const { doc, leftOut } = await openPdf(buffer, {
    CanvasFactory: Factory,
    maxImageSize: MAX_PIXELS_ON_PAGE,
  });

  // Its pages only say that another program is needed.
  const isOtherForm = await doc.getMetadata().then(
    ({ info }) => {
      const { IsXFAPresent, IsAcroFormPresent } = info as Record<string, unknown>;
      return IsXFAPresent === true && IsAcroFormPresent !== true;
    },
    () => false,
  );

  async function isScanned(page: PDFPageProxy, { text, words }: TypedText): Promise<boolean> {
    if (text.replace(/\s+/g, " ").trim().length < MIN_USEFUL_TEXT) return true;
    const operators = await page.getOperatorList();
    const decoded = await wereDecoded(operators, page);
    const unread = hasUnreadPicture(operators, page.getViewport({ scale: 1 }), words);
    // Frees the pictures of the page.
    page.cleanup();
    return leftOut() !== undefined || !decoded || unread;
  }

  async function draw(page: PDFPageProxy): Promise<Buffer> {
    if (!canvasMod) throw new ReadError("CannotDrawPages");
    const viewport = viewportOf(page);
    const canvasAndContext = factoryInstance.create(
      Math.ceil(viewport.width),
      Math.ceil(viewport.height),
    );
    Factory.wasBroken = false;
    await page.render({ canvasContext: canvasAndContext.context, viewport }).promise;
    if (Factory.wasBroken || isBroken(canvasAndContext.context)) {
      throw new ReadError("PageNotDrawn", { retry: true });
    }
    const png = canvasAndContext.canvas.toBuffer("image/png") as Buffer;
    factoryInstance.destroy(canvasAndContext);
    page.cleanup();
    return readablePicture(png);
  }

  let drawn = 0;
  async function read(number: number): Promise<Page> {
    let typed = "";
    leftOut();
    try {
      const page = await doc.getPage(number);
      const { width, height } = viewportOf(page);
      startPage(width * height);
      const found = await typedText(page);
      typed = found.text;
      const textIncomplete = leftOut(true);
      const filled = await filledIn(page);
      typed = [typed, filled.text].filter(Boolean).join("\n");
      const textMissing =
        textIncomplete ??
        leftOut() ??
        (filled.isComplete && !isOtherForm ? undefined : new ReadError("UnreadableFormValue"));
      if (!(await isScanned(page, found))) {
        page.cleanup();
        return { typed, unread: textMissing };
      }
      if (drawn === MAX_PAGES) {
        page.cleanup();
        return { typed, unread: new ReadError("TooManyPages") };
      }
      drawn++;
      startPage(width * height);
      leftOut();
      const picture = await draw(page);
      collectGarbage();
      // What was drawn is worth reading, also when something is missing.
      return { typed, picture, unread: textMissing ?? leftOut() };
    } catch (unread) {
      // The other pages can still be read.
      return { typed, unread };
    }
  }

  async function* pages(): AsyncGenerator<Page> {
    try {
      for (let i = 1; i <= doc.numPages; i++) yield await read(i);
    } finally {
      await doc.destroy();
    }
  }
  return { totalPages: doc.numPages, pages: pages() };
}
