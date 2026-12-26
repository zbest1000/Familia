// A long text must not take much longer than its length says. Somebody can make a document
// for that, and it would keep the others waiting.

import sharp from "sharp";
import { expect, it, vi } from "vitest";

import { extract } from "../src/extract";

import { pdfWith, picture } from "./support/files";

const LETTERS = 200_000;
const SCANNED = "aaaaaaaab\n".repeat(LETTERS / 10);

const jpeg = () => sharp(picture()).greyscale().jpeg().toBuffer();

// Tesseract would take minutes to find this much.
vi.mock("tesseract.js", async (original) => ({
  ...(await original<object>()),
  createWorker: () =>
    Promise.resolve({
      recognize: () => Promise.resolve({ data: { text: SCANNED, tsv: "" } }),
      terminate: () => Promise.resolve(),
    }),
}));

it("puts a long typed text and a long scanned one together at once", async () => {
  const row = "a".repeat(LETTERS / 40);
  const rows = Array.from({ length: 40 }, (_, i) => `BT /F 1 Tf 9 ${990 - i} Td (${row}) Tj ET `);
  const photo = { width: 700, height: 240, filter: "DCTDecode", data: await jpeg() };
  const buffer = pdfWith({ width: 6000, height: 1000 }, photo, rows.join(""));
  const start = Date.now();
  const { rawText, rawTextLength } = await extract({ buffer, contentType: "application/pdf" });
  expect(rawText).toContain(row);
  expect(rawTextLength).toBeGreaterThan(1.9 * LETTERS);
  expect(Date.now() - start).toBeLessThan(10_000);
}, 300_000);
