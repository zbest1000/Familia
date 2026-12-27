// Scanning a family's code with a camera that plays a picture of one, and pasting the link.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium, expect, type BrowserContext, type Page, type Request } from "@playwright/test";
import { encode } from "uqr";

import { WEB } from "../playwright.config";

import { makeFamily, someone } from "./families";
import { signUp, test } from "./people";
import { watch } from "./watch";

const [WIDTH, HEIGHT, SQUARE] = [640, 480, 8];

/** A film of one picture: a code in the middle of a grey room. */
function film(text: string): Buffer {
  const { size, data } = encode(text, { ecc: "M", border: 4 });
  const [left, top] = [(WIDTH - size * SQUARE) >> 1, (HEIGHT - size * SQUARE) >> 1];
  const light = Buffer.alloc(WIDTH * HEIGHT, 128);
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      for (let line = 0; line < SQUARE; line++) {
        const start = (top + y * SQUARE + line) * WIDTH + left + x * SQUARE;
        light.fill(dark ? 16 : 235, start, start + SQUARE);
      }
    }),
  );
  const frame = Buffer.concat([
    Buffer.from("FRAME\n"),
    light,
    Buffer.alloc((WIDTH * HEIGHT) / 2, 128),
  ]);
  return Buffer.concat([
    Buffer.from(`YUV4MPEG2 W${WIDTH} H${HEIGHT} F10:1 Ip A1:1 C420\n`),
    ...Array.from({ length: 5 }, () => frame),
  ]);
}

/** A browser whose camera shows this code, and that may use it. */
async function withCamera(text: string, look: (context: BrowserContext) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), "camera-"));
  const file = join(folder, "code.y4m");
  writeFileSync(file, film(text));
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      // Without the browser's own question, which nobody could answer here.
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-video-capture=${file}`,
    ],
  });
  try {
    await look(await browser.newContext({ baseURL: WEB, permissions: ["camera"] }));
  } finally {
    await browser.close();
    rmSync(folder, { recursive: true });
  }
}

const scan = (page: Page) => page.getByRole("button", { name: "Scan a code" });
const picture = (page: Page) => page.getByLabel(/^What the camera sees/);
const alert = (page: Page) => page.locator("main").getByRole("alert");

/** Keeps every camera that the page gets, to see whether they are off. */
const keepCameras = (context: BrowserContext) =>
  context.addInitScript(() => {
    const cameras: MediaStreamTrack[] = [];
    Object.assign(window, { cameras });
    // The empty page before the first one has none.
    const devices = navigator.mediaDevices as MediaDevices | undefined;
    if (!devices) return;
    const open = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async (wanted) => {
      const stream = await open(wanted);
      cameras.push(...stream.getTracks());
      return stream;
    };
  });
const cameras = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { cameras: MediaStreamTrack[] }).cameras.map((track) => track.readyState),
  );

test("a scanned code opens the family, and the picture goes nowhere", async ({ page }) => {
  await signUp(page, "shows-code@example.com");
  const { url } = await makeFamily(page, "Scanned");
  await withCamera(url, async (context) => {
    await keepCameras(context);
    const { urls, refused } = await watch(context);
    const sent: Request[] = [];
    context.on("request", (req) => {
      if (req.method() !== "GET") sent.push(req);
    });
    const other = await context.newPage();
    await other.goto("/join");
    await other.waitForLoadState("networkidle");
    // Neither the camera nor what reads its pictures, before someone asks for it.
    expect(await cameras(other)).toEqual([]);
    const scripts = urls.length;
    await scan(other).click();
    await expect(other.getByRole("heading", { name: "Scanned" })).toBeVisible();
    expect(urls.length).toBeGreaterThan(scripts);
    expect(await cameras(other)).toEqual(["ended"]);
    // Only the token was sent, to ask what the link opens.
    expect(sent.map((req) => req.url())).toEqual([`${WEB}/api/families/preview`]);
    expect(Number(await sent[0]?.headerValue("content-length"))).toBeLessThan(100);
    expect(urls.filter((one) => !one.startsWith(`${WEB}/`))).toEqual([]);
    expect(refused).toEqual([]);
  });
});

test("a code from another site is refused by name of the problem", async ({ page }) => {
  await withCamera(`https://other.example/join#${"a".repeat(43)}`, async (context) => {
    await keepCameras(context);
    const { urls } = await watch(context);
    const other = await context.newPage();
    await other.goto("/join");
    await scan(other).click();
    await expect(alert(other)).toHaveText(
      "This belongs to another site, so we didn't open it. Use the link or code of a family.",
    );
    expect(await cameras(other)).toEqual(["ended"]);
    await expect(scan(other)).toBeFocused();
    await expect(other).toHaveURL(`${WEB}/join`);
    expect(urls.filter((url) => url.includes("other.example"))).toEqual([]);
  });
  await page.close();
});

test("the camera also stops if what reads its pictures can't be loaded", async ({ page }) => {
  await withCamera("x", async (context) => {
    await keepCameras(context);
    const other = await context.newPage();
    await other.goto("/join");
    await other.waitForLoadState("networkidle");
    // The camera is ready only after the reader has failed.
    await other.evaluate(() => {
      const open = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = async (wanted) => {
        await new Promise((done) => setTimeout(done, 500));
        return open(wanted);
      };
    });
    await other.route("**/_next/static/chunks/**", (route) => route.abort());
    await scan(other).click();
    await expect(alert(other)).toHaveText("The camera doesn't work here. Paste the link instead.");
    await expect.poll(() => cameras(other)).toEqual(["ended"]);
  });
  await page.close();
});

test("the camera stops when it is closed, and when the page is hidden", async ({ page }) => {
  // Nothing in its picture is a code that it can read.
  await withCamera("x", async (context) => {
    await context.addInitScript(() => {
      // As if the code were never found.
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function () {
        return undefined;
      } as typeof draw;
    });
    await keepCameras(context);
    const other = await context.newPage();
    await other.goto("/join");
    await scan(other).click();
    await expect(other.getByText("Point the camera at the code.")).toBeVisible();
    expect(await cameras(other)).toEqual(["live"]);
    const video = await picture(other).evaluate((element) => {
      const { playsInline, muted } = element as HTMLVideoElement;
      return { playsInline, muted, attribute: element.hasAttribute("playsinline") };
    });
    expect(video).toEqual({ playsInline: true, muted: true, attribute: true });
    await other.getByRole("button", { name: "Stop the camera" }).click();
    await expect(picture(other)).toHaveCount(0);
    expect(await cameras(other)).toEqual(["ended"]);
    await expect(scan(other)).toBeFocused();

    await scan(other).click();
    await expect(other.getByText("Point the camera at the code.")).toBeVisible();
    await other.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(alert(other)).toHaveText("The camera has stopped. You can scan again.");
    expect(await cameras(other)).toEqual(["ended", "ended"]);
  });
  await page.close();
});

test("a slow phone gets longer pauses between two looks at the picture", async ({ page }) => {
  await withCamera("x", async (context) => {
    await context.addInitScript(() => {
      const looks: { began: number; ended: number }[] = [];
      Object.assign(window, { looks });
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function () {
        const began = performance.now();
        while (performance.now() - began < 300);
        looks.push({ began, ended: performance.now() });
      } as typeof draw;
    });
    const other = await context.newPage();
    await other.goto("/join");
    await scan(other).click();
    const looks = () =>
      other.evaluate(
        () => (window as unknown as { looks: { began: number; ended: number }[] }).looks,
      );
    await expect.poll(async () => (await looks()).length).toBeGreaterThan(3);
    const [first, second, third] = await looks();
    expect((second?.began ?? 0) - (first?.ended ?? 0)).toBeGreaterThan(550);
    expect((third?.began ?? 0) - (second?.ended ?? 0)).toBeGreaterThan(550);
  });
  await page.close();
});

test("without a camera, or if it is refused, the link can be pasted", async ({ page, browser }) => {
  const creator = await someone(browser, "pasted-creator@example.com", "Grace");
  const { url } = await makeFamily(creator, "Pasted");
  await page.goto("/join");
  const field = page.getByLabel("Link to the family");
  await expect(field).toBeVisible();
  for (const [name, words] of [
    ["NotAllowedError", "This page isn't allowed to use the camera."],
    ["NotFoundError", "We found no camera. Paste the link instead."],
    ["NotReadableError", "The camera doesn't work here. Paste the link instead."],
  ] as const) {
    await page.evaluate((error) => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("raw", error));
    }, name);
    await scan(page).click();
    await expect(alert(page)).toContainText(words);
    await expect(field).toBeVisible();
  }

  const open = page.getByRole("button", { name: "Open the link" });
  const token = new URL(url).hash;
  for (const [text, words] of [
    ["", "Paste the link first."],
    ["hello", "This isn't a link."],
    [`https://other.example/join${token}`, "This belongs to another site"],
    [`${WEB}.other.example/join${token}`, "This isn't a link."],
    [`${WEB.replace("http://", "http://x@other.example/")}/join${token}`, "another site"],
    [`${WEB}/home${token}`, "This isn't a link to join a family."],
    [`${WEB}/join#abc`, "This isn't a link to join a family."],
    [`javascript:alert(1)//${WEB}/join${token}`, "This isn't a link."],
  ] as const) {
    await field.fill(text);
    await open.click();
    await expect(page.locator("#join-link-problem"), text).toContainText(words);
    await expect(field).toBeFocused();
  }
  await field.fill(`  ${url} `);
  await field.press("Enter");
  await expect(page.getByRole("heading", { name: "Pasted" })).toBeVisible();
  await expect(page).toHaveURL(`${WEB}/join`);
  await creator.close();
});

test("only the pages that scan may use a camera, whichever way they were reached", async ({
  page,
}) => {
  await signUp(page, "camera-policy@example.com");
  const policy = async (path: string) =>
    (await page.request.get(path)).headers()["permissions-policy"];
  for (const path of ["/join", "/setup/family"]) {
    expect(await policy(path), path).toBe("camera=(self), microphone=(), geolocation=()");
  }
  for (const path of ["/", "/home", "/family", "/family/new", "/setup/account", "/signin"]) {
    expect(await policy(path), path).toBe("camera=(), microphone=(), geolocation=()");
  }
  const allowed = () =>
    page.evaluate(() => {
      type Policy = { allowsFeature: (name: string) => boolean };
      return (document as unknown as { featurePolicy: Policy }).featurePolicy.allowsFeature(
        "camera",
      );
    });
  await page.goto("/family");
  expect(await allowed()).toBe(false);
  await page.getByRole("link", { name: "Join a family" }).click();
  await expect(scan(page)).toBeVisible();
  expect(await allowed()).toBe(true);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "You're not in a family yet" })).toBeVisible();
  expect(await allowed()).toBe(false);
});
