// A page counts as read only if everything on it was drawn.

import { createRequire } from "node:module";
import { deflateSync } from "node:zlib";

import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import { extract } from "../src/extract";
import { readInOwnProcess } from "../src/reader";

import { LINES, mixedPdf, pdfWith, picture, scans } from "./support/files";

const PAGE = { width: 350, height: 120 };
const TYPED = "Example Clinic, 1 Example Street, Example Town. Page 1 of 1.";
const HEADER = `BT /F 4 Tf 10 116 Td (${TYPED}) Tj ET `;

const read = (buffer: Buffer, contentType = "application/pdf") => extract({ buffer, contentType });

const cut = (data: Buffer, part: number) => data.subarray(0, Math.floor(data.length * part));

/** Some bytes in the middle are others. */
function damaged(data: Buffer): Buffer {
  const copy = Buffer.from(data);
  const from = Math.floor(copy.length * 0.4);
  for (let i = from; i < from + 40; i++) copy[i] = (i * 97) % 256;
  return copy;
}

let whole: Awaited<ReturnType<typeof scans>>;
beforeAll(async () => {
  whole = await scans();
});
const scan = (name: string) => {
  const found = whole[name];
  if (!found) throw new Error(name);
  return found;
};

const KINDS = [
  "JPEG",
  "JPEG 2000",
  "Flate",
  "Flate without compression",
  "no filter",
  "fax",
  "JBIG2",
];

describe.each(KINDS)("a scan as %s", (name) => {
  it("is read when it is whole", async () => {
    const result = await read(pdfWith(PAGE, scan(name), HEADER));
    expect(result).toMatchObject({ pages: 1, totalPages: 1 });
    expect(result.rawText).toContain(LINES.join("\n"));
  }, 30_000);

  it.each([0.33, 0.9])(
    "is not read when only %d of it is there",
    async (part) => {
      const broken = { ...scan(name), data: cut(scan(name).data, part) };
      const result = await read(pdfWith(PAGE, broken, HEADER));
      expect(result).toMatchObject({ pages: 0, totalPages: 1 });
      expect(result.rawText).toContain(TYPED);
    },
    30_000,
  );
});

// In the other kinds the damage can look like a picture, and nothing says that it is none.
it.each(["Flate", "fax", "JBIG2"])(
  "a damaged %s scan is not read",
  async (name) => {
    const broken = { ...scan(name), data: damaged(scan(name).data) };
    const result = await read(pdfWith(PAGE, broken, HEADER));
    expect(result).toMatchObject({ pages: 0, totalPages: 1 });
  },
  30_000,
);

it("a damaged lossless scan with a predictor is not read", async () => {
  const { width, height, data } = whole["no filter"] as {
    width: number;
    height: number;
    data: Buffer;
  };
  // Each row starts with 0: "as it is".
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) data.copy(rows, y * (width + 1) + 1, y * width, (y + 1) * width);
  const more = `/DecodeParms <</Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns ${width}>>`;
  const scan = {
    width,
    height,
    filter: "FlateDecode",
    more,
    data: deflateSync(rows, { level: 0 }),
  };
  expect(await read(pdfWith(PAGE, scan, HEADER))).toMatchObject({ pages: 1 });
  const broken = { ...scan, data: damaged(scan.data) };
  expect(await read(pdfWith(PAGE, broken, HEADER))).toMatchObject({ pages: 0, totalPages: 1 });
}, 30_000);

it("tells a whole CMYK JPEG from one that is cut off", async () => {
  const { width, height } = scan("JPEG");
  const data = await sharp(picture())
    .flatten({ background: "white" })
    .toColourspace("cmyk")
    .jpeg()
    .toBuffer();
  const whole = { width, height, filter: "DCTDecode", colours: "DeviceCMYK" as const, data };
  expect(await read(pdfWith(PAGE, whole, HEADER))).toMatchObject({ pages: 1, totalPages: 1 });
  const broken = { ...whole, data: cut(data, 0.6) };
  expect(await read(pdfWith(PAGE, broken, HEADER))).toMatchObject({ pages: 0, totalPages: 1 });
}, 30_000);

it.each([
  [1, 1],
  [2, 1],
  [40, 0],
])(
  "a fax that is %d rows short: %d of 1 pages read",
  async (rows, pages) => {
    const fax = scan("fax");
    const longer = { ...fax, height: fax.height + rows };
    const result = await read(pdfWith(PAGE, longer, HEADER));
    expect(result).toMatchObject({ pages, totalPages: 1 });
  },
  30_000,
);

it("a scan of nonsense is not read", async () => {
  for (const name of ["JPEG", "JPEG 2000", "JBIG2", "Flate"]) {
    const broken = { ...scan(name), data: Buffer.from("no picture at all") };
    const result = await read(pdfWith(PAGE, broken, HEADER));
    expect(result, name).toMatchObject({ pages: 0, totalPages: 1 });
  }
}, 30_000);

it("keeps the text of the part of a scan that is there", async () => {
  const lines = ["First line 1234", "Second line 5678", "Third line 9012", "Last line 3456"];
  const data = await sharp(picture(lines)).greyscale().raw().toBuffer();
  const half = {
    width: 700,
    height: 300,
    filter: "FlateDecode",
    data: deflateSync(cut(data, 0.5)),
  };
  const result = await read(pdfWith({ width: 350, height: 150 }, half));
  expect(result.rawText).toContain("First line 1234");
  expect(result).toMatchObject({ pages: 0, totalPages: 1 });
}, 30_000);

it("does not call a page read whose drawing is cut off", async () => {
  const pdf = (await mixedPdf([{ typed: [TYPED] }])).toString("latin1");
  const broken = pdf.replace("Page 1 of 1.) Tj ET", "Page 1 of 1.) Tj ET /None Do");
  expect(broken).not.toBe(pdf);
  expect(await read(Buffer.from(broken, "latin1"))).toMatchObject({ pages: 0, totalPages: 1 });
});

it("counts a page that is missing in the file, and reads the others", async () => {
  const pdf = (await mixedPdf([{ typed: [TYPED] }, { typed: [TYPED] }])).toString("latin1");
  const without = pdf.replace("\n7 0 obj <</Type /Page ", "\n70 0 obj <</Type /Gone ");
  expect(without).not.toBe(pdf);
  const result = await read(Buffer.from(without, "latin1"));
  expect(result.rawText).toContain(TYPED);
  expect(result).toMatchObject({ pages: 1, totalPages: 2 });
});

// The process has 800 MB, which can be too little for the later pages.
it("counts only the pages whose large lossless scan was read", async () => {
  const size = { width: 4960, height: 7050 };
  const pixels = await sharp(picture())
    .flatten({ background: "white" })
    .resize({ ...size, fit: "contain", background: "white" })
    .raw()
    .toBuffer();
  const data = deflateSync(pixels, { level: 1 });
  const scan = { ...size, filter: "FlateDecode", colours: "DeviceRGB" as const, data };
  const buffer = pdfWith({ width: 595, height: 842 }, scan, "", 3);
  const { execArgv } = process;
  process.execArgv = ["--import", createRequire(import.meta.url).resolve("tsx")];
  try {
    const file = { buffer, contentType: "application/pdf" };
    for (const { rawText, pages, totalPages } of await Promise.all([
      readInOwnProcess(file),
      readInOwnProcess(file),
    ])) {
      expect(totalPages).toBe(3);
      expect(pages).toBeGreaterThan(0);
      expect(rawText.split("Cholesterol: 195").length - 1).toBe(pages);
    }
  } finally {
    process.execArgv = execArgv;
  }
}, 180_000);

describe("photos", () => {
  const photo = () => sharp(picture(["First line 1234", ...LINES, "Last line 9876"]));
  const kinds = {
    jpeg: () => photo().jpeg().toBuffer(),
    png: () => photo().png().toBuffer(),
    gif: () => photo().gif().toBuffer(),
  };

  it.each(Object.entries(kinds))(
    "reads what is left of a %s, but not as read",
    async (kind, make) => {
      const file = await make();
      expect(await read(file, `image/${kind}`)).toMatchObject({ pages: 1, totalPages: 1 });
      const result = await read(cut(file, 0.6), `image/${kind}`);
      expect(result.rawText).toContain("First line 1234");
      expect(result.rawText).not.toContain("Last line");
      expect(result).toMatchObject({ pages: 0, totalPages: 1 });
    },
    30_000,
  );
});

it("takes a photo for whole that has the odd header of some phones", async () => {
  const photo = await sharp(picture()).jpeg().toBuffer();
  const start = photo.indexOf(Buffer.from([0xff, 0xda]));
  photo[start + photo.readUInt16BE(start + 2)] = 0;
  await expect(sharp(photo, { failOn: "warning" }).toBuffer()).rejects.toThrow("Invalid SOS");
  expect(await read(photo, "image/jpeg")).toMatchObject({ pages: 1, totalPages: 1 });
}, 30_000);

it("never drops a scanned line because its characters are typed elsewhere", async () => {
  const typed = [
    "Leaflet: ask before you take 10 mg or 130 mg.",
    "Never two tablets. Do not stop.",
  ];
  const photo = ["Take 10 mg", "130", "two tablets", "stop"];
  const { rawText } = await read(await mixedPdf([{ typed, photo }]));
  expect(rawText).toContain(photo.join("\n"));
}, 30_000);
