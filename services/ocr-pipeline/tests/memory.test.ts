// How much memory one document can take. The pod has 2 GB for the worker and two
// reading processes, and is restarted, with both documents, when they need more.

import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readPictureFile } from "../src/picture";
import { MEMORY_LIMIT_MB, readInOwnProcess } from "../src/reader";

import { bmp, KINDS, LINES, lyingPng, pdfWith, picture, sized } from "./support/files";

const TOO_LARGE = { message: "PictureTooLarge", retry: false };
const LETTER = { width: 612, height: 792 };

let folder: string;
const execArgv = process.execArgv;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "ocr-memory-"));
  process.execArgv = ["--import", createRequire(import.meta.url).resolve("tsx")];
});
afterAll(async () => {
  process.execArgv = execArgv;
  await rm(folder, { recursive: true, force: true });
});

const read = (buffer: Buffer, contentType = "image/png") =>
  readInOwnProcess({ buffer, contentType });

/** Runs `reading` and returns its result and the most memory that its process had. */
async function measured<T>(reading: Promise<T>): Promise<{ result: T; peakMb: number }> {
  let peakMb = 0;
  const timer = setInterval(() => {
    const children = execFileSync("ps", ["-o", "rss=", "--ppid", String(process.pid)]);
    for (const kb of children.toString().trim().split(/\s+/)) {
      peakMb = Math.max(peakMb, Number(kb) / 1024);
    }
  }, 50);
  try {
    return { result: await reading, peakMb };
  } finally {
    clearInterval(timer);
  }
}

describe("pictures", () => {
  it.each(KINDS)(
    "reads a %s",
    async (kind) => {
      const image = sharp(picture()).flatten({ background: "white" }).removeAlpha();
      const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
      const file =
        kind === "bmp"
          ? bmp(info.width, info.height, data)
          : await sized(kind, info.width, info.height, picture());
      expect((await read(file)).rawText).toContain(LINES[1]);
    },
    30_000,
  );

  it.each(KINDS)(
    "gives up a %s of 81 million pixels at once",
    async (kind) => {
      const file = await sized(kind, 9000, 9000);
      const { peakMb } = await measured(expect(read(file)).rejects.toMatchObject(TOO_LARGE));
      expect(peakMb).toBeLessThan(300);
    },
    60_000,
  );

  it.each([
    [12, 4000, 3000],
    [24, 5712, 4284],
    [50, 8160, 6144],
  ])(
    "reads a photo of %d million pixels",
    async (_, width, height) => {
      const content = await sharp(picture())
        .resize({ width: width / 2 })
        .toBuffer();
      const photo = await sized("jpeg", width, height, content);
      const { result, peakMb } = await measured(read(photo, "image/jpeg"));
      for (const line of LINES) expect(result.rawText).toContain(line);
      expect(peakMb).toBeLessThan(MEMORY_LIMIT_MB);
    },
    60_000,
  );

  it("reads a photo that was taken with the phone on its side", async () => {
    const photo = await sharp(picture())
      .rotate(90)
      .withMetadata({ orientation: 8 })
      .jpeg()
      .toBuffer();
    expect((await read(photo, "image/jpeg")).rawText).toContain(LINES[1]);
  }, 60_000);

  it("does not believe a header", async () => {
    await expect(read(lyingPng(picture(), 30_000, 30_000))).rejects.toMatchObject(TOO_LARGE);
    // Much more data than the header says.
    const more = lyingPng(await sized("png", 9000, 9000), 300, 300);
    const { peakMb } = await measured(read(more).catch(() => null));
    expect(peakMb).toBeLessThan(300);
  }, 60_000);
});

it("makes the pages of a TIFF smaller than a single picture", async () => {
  const page = await sized("png", 7000, 5000);
  const tiff = await sharp([page, page], { join: { animated: true } })
    .tiff()
    .toBuffer();
  const sizes: number[] = [];
  for await (const { picture: ready } of (await readPictureFile(tiff)).pages) {
    const { width, height } = await sharp(ready).metadata();
    sizes.push(width * height);
  }
  expect(sizes).toHaveLength(2);
  expect(Math.max(...sizes)).toBeLessThanOrEqual(9_000_000);
}, 60_000);

describe("pages of a scanned PDF", () => {
  const pdf = (buffer: Buffer) => read(buffer, "application/pdf");
  const jpeg = async (width: number, height: number) => ({
    width,
    height,
    filter: "DCTDecode",
    data: await sharp(picture())
      .resize({ width, height, fit: "fill" })
      .greyscale()
      .jpeg()
      .toBuffer(),
  });

  it("draws a page of 100 metres no larger than any other", async () => {
    const page = { width: 283_000, height: 97_000 };
    const { result, peakMb } = await measured(pdf(pdfWith(page, await jpeg(1400, 480))));
    expect(result.rawText).toContain("Cholesterol: 195");
    expect(peakMb).toBeLessThan(MEMORY_LIMIT_MB);
  }, 60_000);

  it("gives up a page with a picture of 900 million pixels", async () => {
    const data = deflateSync(Buffer.alloc(1000));
    const huge = { width: 30_000, height: 30_000, filter: "FlateDecode", data };
    await expect(pdf(pdfWith(LETTER, huge))).rejects.toMatchObject(TOO_LARGE);
  }, 60_000);

  // Nothing of it is decoded, so that the process does not end at its limit.
  it("gives up a page whose picture needs more memory than there is", async () => {
    const data = deflateSync(Buffer.alloc(1000));
    const size = { width: 4960, height: 7050, bits: 16, colours: "DeviceCMYK" as const };
    const large = { ...size, filter: "FlateDecode", data };
    const { peakMb } = await measured(
      expect(pdf(pdfWith(LETTER, large))).rejects.toMatchObject(TOO_LARGE),
    );
    expect(peakMb).toBeLessThan(500);
  }, 30_000);

  it("ends when a picture is larger than the page says", async () => {
    const lie = { ...(await jpeg(16_000, 16_000)), width: 100, height: 100 };
    const { peakMb } = await measured(pdf(pdfWith(LETTER, lie)).catch(() => null));
    expect(peakMb).toBeLessThan(MEMORY_LIMIT_MB);
  }, 60_000);
});

it("ends a process that takes too much memory, and only that one", async () => {
  const log = join(folder, "taken.txt");
  const greedy = join(folder, "greedy.cjs");
  await writeFile(
    greedy,
    `process.stdin.once("data", () => {
       const taken = [];
       for (;;) {
         taken.push(Buffer.alloc(10_000_000, 1));
         require("node:fs").writeFileSync(${JSON.stringify(log)}, String(taken.length * 10));
       }
     });`,
  );
  const file = { buffer: picture(), contentType: "image/png" };
  const [result] = await Promise.all([
    readInOwnProcess(file),
    expect(readInOwnProcess(file, { script: greedy, timeLimitMs: 50_000 })).rejects.toMatchObject({
      message: "ReaderCrashed",
    }),
  ]);
  expect(result.rawText).toContain(LINES[1]);
  expect(Number(await readFile(log, "utf8"))).toBeLessThan(MEMORY_LIMIT_MB);
}, 60_000);
