// Which pages of a PDF are read as text, which as a picture, and what is said about the rest.

import { deflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { extract } from "../src/extract";

import { LINES, mixedPdf, pdfWith, scannedPdf } from "./support/files";

const read = (buffer: Buffer) => extract({ buffer, contentType: "application/pdf" });

const HEADER = ["Example Clinic, 1 Example Street, Example Town", "Report for Test Person"];

describe("pages with typed text and a picture", () => {
  it("reads the picture under a typed header too", async () => {
    const result = await read(await mixedPdf([{ typed: HEADER, photo: LINES }]));
    expect(result.rawText).toContain("Example Clinic");
    expect(result.rawText).toContain("Cholesterol: 195 mg/dL");
    expect(result).toMatchObject({ textLayerSource: "tesseract", pages: 1, totalPages: 1 });
  }, 60_000);

  it("decides for each page", async () => {
    const letter = { typed: [...HEADER, "HDL: 45 mg/dL"] };
    const result = await read(await mixedPdf([letter, { photo: LINES }, letter]));
    expect(result.rawText).toContain("HDL: 45 mg/dL");
    expect(result.rawText).toContain("LDL: 110 mg/dL");
    expect(result.rawText.indexOf("LDL: 110")).toBeLessThan(result.rawText.lastIndexOf("HDL: 45"));
    expect(result).toMatchObject({ pages: 3, totalPages: 3 });
  }, 60_000);

  it("takes the text that a scanner added to its picture", async () => {
    const over = Array.from({ length: 11 }, (_, i) => `Line ${i} of the text of the scanner`);
    const result = await read(await mixedPdf([{ photo: LINES, over }]));
    expect(result.textLayerSource).toBe("pdf-text-layer");
  }, 60_000);
});

it("keeps the lines of typed text apart", async () => {
  const lines = ["LDL Cholesterol 130", "Total Cholesterol 210", "Glucose 98 mg/dL 70-99"];
  const { rawText } = await read(await mixedPdf([{ typed: lines }]));
  expect(rawText.split("\n").map((line) => line.trim())).toEqual(expect.arrayContaining(lines));
});

describe("pages that were not read", () => {
  it("says how many of a long scan were read", async () => {
    const result = await read(scannedPdf(22, ["Page"]));
    expect(result).toMatchObject({ pages: 20, totalPages: 22 });
  }, 60_000);

  it("reads the typed pages after the 20th picture", async () => {
    const scans = Array.from({ length: 21 }, () => ({ photo: ["Page"] }));
    const result = await read(await mixedPdf([...scans, { typed: HEADER }]));
    expect(result.rawText).toContain("Example Clinic");
    expect(result).toMatchObject({ pages: 21, totalPages: 22 });
  }, 60_000);

  it("reads all of a long typed document", async () => {
    const result = await read(
      await mixedPdf(Array.from({ length: 25 }, () => ({ typed: HEADER }))),
    );
    expect(result).toMatchObject({
      textLayerSource: "pdf-text-layer",
      pages: 25,
      totalPages: 25,
    });
  }, 60_000);

  it("does not call a page number the text of a scan that could not be read", async () => {
    const data = deflateSync(Buffer.alloc(1000));
    const huge = { width: 30_000, height: 30_000, filter: "FlateDecode", data };
    const pdf = pdfWith({ width: 612, height: 792 }, huge, "BT /F 9 Tf 10 9 Td (Page 1) Tj ET ");
    await expect(read(pdf)).rejects.toMatchObject({ message: "PictureTooLarge" });
  }, 60_000);

  it("keeps the typed text of a page whose picture is too large", async () => {
    const data = deflateSync(Buffer.alloc(1000));
    const huge = { width: 30_000, height: 30_000, filter: "FlateDecode", data };
    const typed = `BT /F 9 Tf 10 700 Td (${HEADER.join(" ")}) Tj ET `;
    const result = await read(pdfWith({ width: 612, height: 792 }, huge, typed));
    expect(result.rawText).toContain("Example Clinic");
    expect(result).toMatchObject({ pages: 0, totalPages: 1 });
  }, 60_000);
});
