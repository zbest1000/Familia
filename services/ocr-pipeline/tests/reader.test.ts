// One document in a process of its own: the real one with real Tesseract, and
// stand-ins that hang or crash.

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { readInOwnProcess } from "../src/reader";

import { brokenPicture, picture, scannedPdf } from "./support/files";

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

const png = (buffer: Buffer) => ({ buffer, contentType: "image/png" });

it("reads a picture", async () => {
  const result = await readInOwnProcess(png(picture()));
  expect(result).toMatchObject({ textLayerSource: "tesseract", pages: 1 });
  expect(result.rawText).toContain("LDL: 110 mg/dL");
}, 30_000);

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
  30_000,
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
}, 30_000);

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
  30_000,
);

it("stops a process that never answers, even one that is busy", async () => {
  const pidFile = join(folder, "pid");
  const hangs = await script(
    "hangs",
    `process.on("message", () => {
       require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
       for (;;);
     });`,
  );
  const reading = readInOwnProcess(png(picture()), { script: hangs, timeLimitMs: 1_500 });
  await expect(reading).rejects.toMatchObject({ message: "TimeLimit", retry: false });
  const pid = Number(await readFile(pidFile, "utf8"));
  expect(() => process.kill(pid, 0)).toThrow("ESRCH");
});

it("gives the process no passwords", async () => {
  vi.stubEnv("WORKER_DATABASE_URL", "postgres://secret");
  const tells = await script(
    "tells",
    `process.on("message", () => process.send({ result: Object.keys(process.env) }));`,
  );
  const names = await readInOwnProcess(png(picture()), { script: tells });
  expect(names).toContain("PATH");
  expect(names).not.toContain("WORKER_DATABASE_URL");
});
