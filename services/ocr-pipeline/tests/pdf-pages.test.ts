// Which pages of a PDF are read as text, which as a picture, and what is said about the rest.

import { deflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { extract } from "../src/extract";

import { LINES, mixedPdf, pdfWith, scannedPdf } from "./support/files";

const read = (buffer: Buffer) => extract({ buffer, contentType: "application/pdf" });

const HEADER = ["Example Clinic, 1 Example Street, Example Town", "Report for Test Person"];
const count = (text: string, part: string) => text.split(part).length - 1;

describe("pages with typed text and a picture", () => {
  it("reads the picture under a typed header too", async () => {
    const result = await read(await mixedPdf([{ typed: HEADER, photo: LINES }]));
    expect(result.rawText).toContain("Example Clinic");
    expect(result.rawText).toContain("Cholesterol: 195 mg/dL");
    expect(result.analytes.map((x) => `${x.name} ${x.value} ${x.unit}`)).toEqual([
      "Cholesterol (total) 195 mg/dL",
      "LDL 110 mg/dL",
    ]);
    // The header is on the picture of the page too.
    expect(count(result.rawText, "Example Clinic")).toBe(1);
    expect(result).toMatchObject({ textLayerSource: "tesseract", pages: 1, totalPages: 1 });
  }, 30_000);

  it("decides for each page", async () => {
    const letter = { typed: [...HEADER, "HDL: 45 mg/dL"] };
    const result = await read(await mixedPdf([letter, { photo: LINES }, letter]));
    expect(result.rawText).toContain("HDL: 45 mg/dL");
    expect(result.rawText).toContain("LDL: 110 mg/dL");
    expect(result.rawText.indexOf("LDL: 110")).toBeLessThan(result.rawText.lastIndexOf("HDL: 45"));
    expect(result).toMatchObject({ pages: 3, totalPages: 3 });
  }, 30_000);

  it("takes the text that a scanner added to its picture", async () => {
    const over = Array.from({ length: 11 }, (_, i) => `Line ${i} of the text of the scanner`);
    const result = await read(await mixedPdf([{ photo: LINES, over }]));
    expect(result.textLayerSource).toBe("pdf-text-layer");
  }, 30_000);
});

it("reads each line of a table for itself", async () => {
  const table = ["LDL Cholesterol 130", "Total Cholesterol 210", "Glucose 98 mg/dL 70-99"];
  const { analytes } = await read(await mixedPdf([{ typed: table }]));
  expect(analytes.map((x) => [x.name, x.value, x.unit, x.flag].join(" "))).toEqual([
    "Glucose 98 mg/dL normal",
    "Cholesterol (total) 210  ",
    "LDL 130  ",
  ]);
});

it("does not join the end of one line to the next", async () => {
  const lines = ["Results of the blood test on lipids: LDL", "210 mg/dL Total Cholesterol, above"];
  expect((await read(await mixedPdf([{ typed: lines }]))).analytes).toEqual([]);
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
  }, 30_000);

  it("does not call a page number the text of a scan that could not be read", async () => {
    const data = deflateSync(Buffer.alloc(1000));
    const huge = { width: 30_000, height: 30_000, filter: "FlateDecode", data };
    const pdf = pdfWith({ width: 612, height: 792 }, huge, "BT /F 9 Tf 10 9 Td (Page 1) Tj ET ");
    await expect(read(pdf)).rejects.toMatchObject({ message: "PictureTooLarge" });
  }, 30_000);

  it("keeps the typed text of a page whose picture is too large", async () => {
    const data = deflateSync(Buffer.alloc(1000));
    const huge = { width: 30_000, height: 30_000, filter: "FlateDecode", data };
    const typed = `BT /F 9 Tf 10 700 Td (${HEADER.join(" ")}) Tj ET `;
    const result = await read(pdfWith({ width: 612, height: 792 }, huge, typed));
    expect(result.rawText).toContain("Example Clinic");
    expect(result).toMatchObject({ pages: 0, totalPages: 1 });
  }, 30_000);
});
