// Rasterize PDF pages to PNG buffers so tesseract.js can OCR them.
//
// Used when a PDF has no usable text layer (scanned documents). Lazy-imports
// node-canvas so the worker still installs and runs in dev environments where
// the native cairo/pixman toolchain is unavailable (e.g. Windows laptops
// without MSVC + GTK). Production runs in a Linux container where the
// Dockerfile installs libcairo/libjpeg/libpango/libgif and canvas builds.
//
// Types are intentionally loose: canvas is an optional dep so its types
// aren't guaranteed to be present at compile time.

import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

/** The rest of a longer document is not read. */
const MAX_PAGES = 20;

// 2x produces ~150 DPI on letter — good for tesseract. A page can claim to be
// metres wide, so a large one is drawn smaller: 25 million pixels take 100 MB.
const SCALE = 2;
const MAX_PIXELS = 25_000_000;

// `any` because the optional dep isn't guaranteed to be installed at compile
// time. The runtime type matches the documented node-canvas API.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- optional dependency, no types
type CanvasModule = any;

type CanvasAndContext = {
  canvas: { width: number; height: number } | null;
  context: unknown;
};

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

export async function isRasterizationAvailable(): Promise<boolean> {
  return (await loadCanvas()) !== null;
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
      canvasAndContext.canvas!.width = width;
      canvasAndContext.canvas!.height = height;
    }
    destroy(canvasAndContext: CanvasAndContext) {
      if (canvasAndContext.canvas) {
        canvasAndContext.canvas.width = 0;
        canvasAndContext.canvas.height = 0;
      }
      canvasAndContext.canvas = null;
      canvasAndContext.context = null;
    }
  };
}

/** Draws one page at a time, so that only one is in memory. */
export async function* pagesAsPictures(buffer: Buffer): AsyncGenerator<Buffer> {
  const canvasMod = await loadCanvas();
  const Factory = makeCanvasFactory(canvasMod);

  const data = new Uint8Array(buffer.byteLength);
  data.set(buffer);

  const factoryInstance = new Factory();
  const doc = await getDocument({
    data,
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    CanvasFactory: Factory,
  }).promise;

  try {
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGES); i++) {
      const page = await doc.getPage(i);
      const { width, height } = page.getViewport({ scale: 1 });
      const scale = Math.min(SCALE, Math.sqrt(MAX_PIXELS / (width * height)));
      const viewport = page.getViewport({ scale });
      const canvasAndContext = factoryInstance.create(
        Math.ceil(viewport.width),
        Math.ceil(viewport.height),
      );
      await page.render({ canvasContext: canvasAndContext.context, viewport }).promise;
      const png = canvasAndContext.canvas.toBuffer("image/png") as Buffer;
      factoryInstance.destroy(canvasAndContext);
      page.cleanup();
      yield png;
    }
  } finally {
    await doc.destroy();
  }
}
