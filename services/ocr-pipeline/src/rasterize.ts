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

import { getDocument, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

import { ReadError } from "./errors.js";
import { type Document, MIN_USEFUL_TEXT, type Page } from "./pages.js";
import { MAX_PAGES, MAX_PIXELS_READ, readablePicture } from "./picture.js";
import { hasUnreadPicture } from "./pictures-on-page.js";

// 2x produces ~150 DPI on letter — good for tesseract. A page can claim to be
// metres wide, so a large one is drawn smaller.
const SCALE = 2;

/**
 * For a picture on a page: PDF.js needs far more memory for each pixel than sharp.
 * A colour scan of an A4 page at 600 dots per inch has 35 million.
 */
const MAX_PIXELS_ON_PAGE = 36_000_000;

/**
 * PDF.js leaves a picture above its limit out, and only prints that it did. The answer is
 * for the time since the last question.
 */
function watchForLeftOutPictures(): () => boolean {
  let leftOut = false;
  // Nothing else reads this process's output.
  console.log = (message: unknown) => {
    if (String(message).includes("Image exceeded maximum allowed size")) leftOut = true;
  };
  return () => {
    const answer = leftOut;
    leftOut = false;
    return answer;
  };
}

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
function refuseIfBroken(context: Context | null): void {
  if (!context) return;
  context.setTransform(2, 0, 0, 2, 0, 0);
  if (context.getTransform().a !== 2) throw new ReadError("PageNotDrawn", { retry: true });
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
    create(width: number, height: number) {
      const c = canvasMod.createCanvas(width, height);
      return { canvas: c, context: c.getContext("2d") };
    }
    reset(canvasAndContext: CanvasAndContext, width: number, height: number) {
      refuseIfBroken(canvasAndContext.context);
      canvasAndContext.canvas!.width = width;
      canvasAndContext.canvas!.height = height;
    }
    // PDF.js draws on several canvases for one page, and hands each of them back here.
    destroy(canvasAndContext: CanvasAndContext) {
      refuseIfBroken(canvasAndContext.context);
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

/** One page at a time, so that only one is in memory. */
export async function readPdf(buffer: Buffer): Promise<Document> {
  const canvasMod = await loadCanvas();
  const Factory = makeCanvasFactory(canvasMod);

  // pdfjs-dist needs a Uint8Array, not a Node Buffer. Slice into a fresh
  // ArrayBuffer to avoid leaking the parent buffer's larger backing store.
  const data = new Uint8Array(buffer.byteLength);
  data.set(buffer);

  const factoryInstance = new Factory();
  const pictureLeftOut = watchForLeftOutPictures();
  const doc = await getDocument({
    data,
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    CanvasFactory: Factory,
    maxImageSize: MAX_PIXELS_ON_PAGE,
  }).promise;

  async function isScanned(page: PDFPageProxy, { text, words }: TypedText): Promise<boolean> {
    if (text.replace(/\s+/g, " ").trim().length < MIN_USEFUL_TEXT) return true;
    pictureLeftOut();
    const operators = await page.getOperatorList();
    const unread = hasUnreadPicture(operators, page.getViewport({ scale: 1 }), words);
    // Frees the pictures of the page.
    page.cleanup();
    return pictureLeftOut() || unread;
  }

  async function draw(page: PDFPageProxy): Promise<Buffer> {
    if (!canvasMod) throw new ReadError("CannotDrawPages");
    const { width, height } = page.getViewport({ scale: 1 });
    const scale = Math.min(SCALE, Math.sqrt(MAX_PIXELS_READ / (width * height)));
    const viewport = page.getViewport({ scale });
    const canvasAndContext = factoryInstance.create(
      Math.ceil(viewport.width),
      Math.ceil(viewport.height),
    );
    pictureLeftOut();
    await page.render({ canvasContext: canvasAndContext.context, viewport }).promise;
    refuseIfBroken(canvasAndContext.context);
    if (pictureLeftOut()) throw new ReadError("PictureTooLarge");
    const png = canvasAndContext.canvas.toBuffer("image/png") as Buffer;
    factoryInstance.destroy(canvasAndContext);
    page.cleanup();
    return readablePicture(png);
  }

  async function* pages(): AsyncGenerator<Page> {
    let drawn = 0;
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const typed = await typedText(page);
        if (!(await isScanned(page, typed))) {
          page.cleanup();
          yield { typed: typed.text };
        } else if (drawn === MAX_PAGES) {
          page.cleanup();
          yield { typed: typed.text, unread: new ReadError("TooManyPages") };
        } else {
          drawn++;
          yield await draw(page).then(
            (picture): Page => ({ typed: typed.text, picture }),
            // The other pages can still be read.
            (unread: unknown): Page => ({ typed: typed.text, unread }),
          );
        }
      }
    } finally {
      await doc.destroy();
    }
  }
  return { totalPages: doc.numPages, pages: pages() };
}
