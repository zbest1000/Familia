// One document in a process of its own: the real one with real Tesseract, and
// stand-ins that hang or crash.

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import sharp from "sharp";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { readInOwnProcess } from "../src/reader";

import { brokenPicture, LINES, pdfWith, pdfWithText, picture, scannedPdf } from "./support/files";

let folder: string;
const execArgv = process.execArgv;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "ocr-reader-"));
  // The child runs the TypeScript source.
  process.execArgv = ["--import", createRequire(import.meta.url).resolve("tsx")];
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  process.execArgv = execArgv;
  await rm(folder, { recursive: true, force: true });
});

async function script(name: string, code: string): Promise<string> {
  const path = join(folder, `${name}.cjs`);
  await writeFile(path, code);
  return path;
}

/** Runs the code first in the real process and in the thread of tesseract.js. */
const sabotage = async (name: string, code: string) =>
  vi.stubEnv("NODE_OPTIONS", `--require ${await script(name, code)}`);

/** Ends a worker that hangs before the test is over, so that its output is in the error. */
const ENDS = { timeout: 50_000, killSignal: "SIGKILL" } as const;

/** For a worker that is killed as soon as `file` is there, however slow the machine is. */
const diesOnce = (file: string) =>
  `setInterval(() => {
     if (require("node:fs").existsSync(${JSON.stringify(file)})) process.kill(process.pid, "SIGKILL");
   }, 20);`;

const png = (buffer: Buffer) => ({ buffer, contentType: "image/png" });

it("reads a picture", async () => {
  const result = await readInOwnProcess(png(picture()));
  expect(result).toMatchObject({ textLayerSource: "tesseract", pages: 1 });
  expect(result.rawText).toContain("LDL: 110 mg/dL");
}, 60_000);

it("reads the first 20 pages of a scanned PDF", async () => {
  const buffer = scannedPdf(22, ["Page"]);
  const result = await readInOwnProcess({ buffer, contentType: "application/pdf" });
  expect(result.pages).toBe(20);
  expect(result.rawText.match(/Page/g)).toHaveLength(20);
}, 60_000);

it.each([
  ["a broken picture", brokenPicture(), "image/png", "UnreadablePicture"],
  ["a broken PDF", Buffer.from("%PDF-1.7 x"), "application/pdf", "UnreadablePdf/"],
  ["another type of file", Buffer.from("text"), "text/plain", "UnsupportedType"],
])(
  "does not try %s again",
  async (_, buffer, contentType, message) => {
    const reading = readInOwnProcess({ buffer, contentType });
    await expect(reading).rejects.toMatchObject({
      name: "ReadError",
      message: expect.stringContaining(message),
      retry: false,
    });
  },
  60_000,
);

it("notices that Tesseract cannot start", async () => {
  await sabotage(
    "no-language",
    `const fs = require("node:fs"); const { readFile } = fs;
     fs.readFile = (path, ...rest) => String(path).includes("traineddata")
       ? rest.at(-1)(new Error("no such file")) : readFile(path, ...rest);`,
  );
  await expect(readInOwnProcess(png(picture()))).rejects.toMatchObject({
    message: "TesseractCannotStart",
    retry: true,
  });
}, 60_000);

it.each([
  ["when it starts", `if (parentPort) throw new Error("crashed");`],
  [
    "while it reads",
    `parentPort?.on("message", ({ action }) => {
       if (action === "recognize") process.kill(process.pid, "SIGSEGV");
     });`,
  ],
])(
  "notices that Tesseract's thread crashed %s",
  async (when, code) => {
    await sabotage(
      `crash ${when}`.replaceAll(" ", "-"),
      `const { parentPort } = require("node:worker_threads"); ${code}`,
    );
    await expect(readInOwnProcess(png(picture()))).rejects.toMatchObject({
      message: "ReaderCrashed",
      retry: true,
    });
  },
  60_000,
);

it("does not take what Tesseract found without enough memory for a reading", async () => {
  // As at the memory limit. Tesseract then goes on, and answers with some or none of the text.
  await sabotage(
    "no-more-memory",
    `const { grow } = WebAssembly.Memory.prototype;
     WebAssembly.Memory.prototype.grow = function (pages) {
       if (this.buffer.byteLength + pages * 65_536 > 80_000_000) throw new RangeError("no more");
       return grow.call(this, pages);
     };`,
  );
  expect((await readInOwnProcess(png(picture()))).rawText).toBe(LINES.join("\n"));
  const large = await sharp(picture()).resize({ width: 8000 }).png().toBuffer();
  await expect(readInOwnProcess(png(large))).rejects.toMatchObject({ message: "ReaderCrashed" });
}, 60_000);

it("does not take a page for empty that could not be drawn", async () => {
  const data = await sharp(picture()).greyscale().jpeg().toBuffer();
  const page = { width: 350, height: 120 };
  const scan = { width: 700, height: 240, filter: "DCTDecode", data };
  const pdf = (before: string) =>
    readInOwnProcess({ buffer: pdfWith(page, scan, before), contentType: "application/pdf" });
  expect((await pdf("")).rawText).toBe(LINES.join("\n"));
  // Drawing on a surface of no width leaves the canvas as it is without enough memory:
  // nothing that follows is drawn.
  await expect(pdf("q 1 1 1 1 0 0 cm 0 0 9 9 re f Q ")).rejects.toMatchObject({
    message: "PageNotDrawn",
  });
}, 60_000);

it("stops a process that never answers, even one that is busy", async () => {
  const pidFile = join(folder, "pid");
  const hangs = await script(
    "hangs",
    `process.stdin.once("data", () => {
       require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
       for (;;);
     });`,
  );
  const reading = readInOwnProcess(png(picture()), { script: hangs, timeLimitMs: 5_000 });
  await expect(reading).rejects.toMatchObject({ message: "TimeLimit", retry: false });
  const pid = Number(await readFile(pidFile, "utf8"));
  expect(() => process.kill(pid, 0)).toThrow("ESRCH");
});

it("ends a busy process even when nobody stops it", async () => {
  const pidFile = join(folder, "outlives");
  // Without tsx it starts well before its time limit.
  const busy = await script(
    "busy",
    `require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); for (;;);`,
  );
  const worker = await script(
    "worker",
    `import(${JSON.stringify(new URL("../src/reader.ts", import.meta.url).href)}).then((reader) => {
       process.execArgv = [];
       reader.readInOwnProcess({ buffer: Buffer.from("x"), contentType: "image/png" },
         { script: ${JSON.stringify(busy)}, timeLimitMs: 2_000 });
     });
     ${diesOnce(pidFile)}`,
  );
  await promisify(execFile)(process.execPath, [...process.execArgv, worker], ENDS).catch(
    () => null,
  );
  const pid = Number(await readFile(pidFile, "utf8"));
  expect(process.kill(pid, 0)).toBe(true);
  await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow("ESRCH"), 40_000);
}, 60_000);

it("ends when its worker was killed while Tesseract reads", async () => {
  const pidFile = join(folder, "orphan");
  const isReading = join(folder, "is-reading");
  await sabotage(
    "waits",
    `const { parentPort } = require("node:worker_threads");
     if (!parentPort) require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
     parentPort?.on("message", ({ action }) => {
       if (action !== "recognize") return;
       require("node:fs").writeFileSync(${JSON.stringify(isReading)}, "");
       Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
     });`,
  );
  const worker = await script(
    "killed-worker",
    `import(${JSON.stringify(new URL("../src/reader.ts", import.meta.url).href)}).then((reader) =>
       reader.readInOwnProcess({ buffer: Buffer.from("${picture().toString("base64")}", "base64"),
         contentType: "image/png" }));
     ${diesOnce(isReading)}`,
  );
  let workerPid;
  await new Promise((done) => {
    workerPid = execFile(process.execPath, [...process.execArgv, worker], ENDS, done).pid;
  });
  expect(existsSync(isReading)).toBe(true);
  const pid = Number(await readFile(pidFile, "utf8"));
  expect(pid).not.toBe(workerPid);
  await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow("ESRCH"), 15_000);
}, 60_000);

it("passes on nothing that the libraries print", async () => {
  const prints = await script(
    "prints",
    `process.stdin.once("data", () => {
       console.log("a line from the document"); console.error("another line");
       require("node:fs").closeSync(3);
     });`,
  );
  const worker = await script(
    "listens",
    `import(${JSON.stringify(new URL("../src/reader.ts", import.meta.url).href)}).then((reader) =>
       reader.readInOwnProcess({ buffer: Buffer.from("x"), contentType: "image/png" },
         { script: ${JSON.stringify(prints)} })).catch((err) => console.log(err.message));`,
  );
  const args = [...process.execArgv, worker];
  const { stdout, stderr } = await promisify(execFile)(process.execPath, args, ENDS);
  expect({ stdout, stderr }).toEqual({ stdout: "ReaderCrashed\n", stderr: "" });
}, 60_000);

it("gives the process no variable with a password", async () => {
  vi.stubEnv("WORKER_DATABASE_URL", "postgres://secret");
  const list = join(folder, "variables");
  const tells = await script(
    "tells",
    `require("node:fs").writeFileSync(${JSON.stringify(list)}, Object.keys(process.env).join());`,
  );
  await readInOwnProcess(png(picture()), { script: tells }).catch(() => null);
  const names = (await readFile(list, "utf8")).split(",");
  expect(names).toContain("PATH");
  expect(names).not.toContain("WORKER_DATABASE_URL");
});

const GOOD = {
  result: {
    rawText: "text",
    rawTextLength: 4,
    pages: 1,
    totalPages: 1,
    textLayerSource: "tesseract",
    durationMs: 1,
    analytes: [],
    modelVersion: "test",
  },
};
const answers = (name: string, code: string) =>
  script(
    name,
    `const { writeSync } = require("node:fs"); const GOOD = ${JSON.stringify(GOOD)};
     process.stdin.once("data", () => { ${code}; });`,
  );

it("takes a good answer", async () => {
  const file = await answers(
    "good",
    `writeSync(3, JSON.stringify(GOOD)); require("node:fs").closeSync(3)`,
  );
  expect(await readInOwnProcess(png(picture()), { script: file })).toEqual(GOOD.result);
});

it.each([
  ["no JSON", `writeSync(3, "hello")`],
  ["null", `writeSync(3, "null")`],
  ["another shape", `writeSync(3, JSON.stringify({ result: { rawText: 5 } }))`],
  [
    "a text that was not cut",
    `GOOD.result.rawText = "x".repeat(50_001); writeSync(3, JSON.stringify(GOOD))`,
  ],
  [
    "a sentence as the error",
    `writeSync(3, JSON.stringify({ failure: { errorClass: "a line from it", retry: false } }))`,
  ],
])("counts %s as a crash", async (name, code) => {
  const file = await answers(name.replaceAll(" ", "-"), `${code}; require("node:fs").closeSync(3)`);
  await expect(readInOwnProcess(png(picture()), { script: file })).rejects.toMatchObject({
    message: "ReaderCrashed",
    retry: true,
  });
});

it("does not take an endless answer", async () => {
  const file = await answers("endless", `for (;;) writeSync(3, "x".repeat(100_000))`);
  const before = process.memoryUsage().rss;
  await expect(
    readInOwnProcess(png(picture()), { script: file, timeLimitMs: 50_000 }),
  ).rejects.toMatchObject({ message: "ReaderCrashed" });
  expect(process.memoryUsage().rss - before).toBeLessThan(100_000_000);
}, 60_000);

it("cuts a long text before it sends it, and says how long it was", async () => {
  const buffer = pdfWithText("and more ".repeat(20_000));
  const result = await readInOwnProcess({ buffer, contentType: "application/pdf" });
  expect(result.rawText).toHaveLength(50_000);
  expect(result.rawTextLength).toBeGreaterThan(170_000);
}, 60_000);

it("leaves out a lab value that is no value", async () => {
  const buffer = pdfWithText(`LDL: 110 mg/dL TSH: ${"9".repeat(5_000)} and more and more`);
  const result = await readInOwnProcess({ buffer, contentType: "application/pdf" });
  expect(result.analytes.map((found) => found.name)).toEqual(["LDL"]);
}, 60_000);

it.each(["image/png", "application/pdf"])(
  "does not try an empty %s again",
  async (contentType) => {
    const reading = readInOwnProcess({ buffer: Buffer.alloc(0), contentType });
    await expect(reading).rejects.toMatchObject({ retry: false });
  },
  60_000,
);

it("reads the first 20 pages of a TIFF", async () => {
  const page = await sharp(picture(["Page"]))
    .removeAlpha()
    .toBuffer();
  const pages = Array.from({ length: 22 }, () => page);
  const tiff = await sharp(pages, { join: { animated: true } })
    .tiff()
    .toBuffer();
  const result = await readInOwnProcess({ buffer: tiff, contentType: "image/tiff" });
  expect(result.pages).toBe(20);
  expect(result.totalPages).toBe(22);
  expect(result.rawText.match(/Page/g)).toHaveLength(20);
}, 60_000);

// Tesseract misreads letters that are some hundred pixels high: it left out the line
// "LDL: 110 mg/dL" of the first picture, and read "LDL: 1710 mg/dL" in the second.
it.each(["lines-lato.png", "lines-inter.png"])(
  "reads very large letters as they are, in %s",
  async (name) => {
    const lines = await readFile(new URL(`./support/pictures/${name}`, import.meta.url));
    const data = await sharp(lines).resize({ width: 1400 }).jpeg().toBuffer();
    // A page of 100 metres, drawn as large as we allow.
    const page = pdfWith(
      { width: 283_000, height: 97_000 },
      { width: 1400, height: 480, filter: "DCTDecode", data },
    );
    const photo = await sharp(lines).resize({ width: 8000 }).png().toBuffer();
    const results = [
      await readInOwnProcess({ buffer: page, contentType: "application/pdf" }),
      await readInOwnProcess(png(photo)),
    ];
    for (const { rawText } of results) expect(rawText).toBe(LINES.join("\n"));
  },
  60_000,
);

it("guesses nothing from white text on a transparent background", async () => {
  const buffer = picture(LINES, { text: "white", background: "transparent" });
  expect((await readInOwnProcess(png(buffer))).rawText.trim()).toBe("");
}, 60_000);

it("writes no language file where the worker runs", async () => {
  const cwd = process.cwd();
  process.chdir(folder);
  try {
    await readInOwnProcess(png(picture()));
    expect(existsSync("eng.traineddata")).toBe(false);
  } finally {
    process.chdir(cwd);
  }
}, 60_000);
