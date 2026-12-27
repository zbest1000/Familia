// The page where a person makes the summary for their doctor: what goes in, the sensitive
// items one by one, and what the page tells them before and after. What the PDF itself says
// is in the API's doctor-summary.test.ts.

import { readFile } from "node:fs/promises";

import { en } from "@familia/copy";
import { PacketSection } from "@familia/domain";
import { expect, type Page } from "@playwright/test";

import { control, fromPage, signUp, test } from "./people";

const PACKET = "**/api/exports/doctor-packet";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const main = (page: Page) => page.getByRole("main");
const alert = (page: Page) => main(page).getByRole("alert");
const part = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });
const item = (page: Page, name: string) => page.getByRole("checkbox", { name });

const add = (email: string, kind: string, fields: object) =>
  control("import", email, { kind, fields: JSON.stringify(fields) });

/** Someone with three sensitive records, and one that is not. */
async function secretive(page: Page, email: string): Promise<string[]> {
  await signUp(page, email);
  const sensitivity = "sensitive";
  const day = (n: number) => ({ createdAt: `2026-01-0${n}T10:00:00.000Z` });
  const ids = [
    await add(email, "allergy", { allergen: "Zebrapenicillin", sensitivity, ...day(1) }),
    await add(email, "condition", { name: "Zebrosis", sensitivity, ...day(3) }),
    await add(email, "condition", { name: "Zyzebritis", sensitivity, ...day(2) }),
  ];
  await add(email, "condition", { name: "Hay fever" });
  await page.goto("/packet");
  await expect(button(page, "Generate PDF")).toBeEnabled();
  return ids;
}

type Sent = { reason?: string; sections: string[]; includeSensitive: object[] };

/** What is sent for the PDF. Playwright can't read the body that ky sends. */
async function sentBy(page: Page, act: () => Promise<void>): Promise<Sent> {
  await page.evaluate(() => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.method === "POST" && request.url.endsWith("/exports/doctor-packet")) {
        Object.assign(window, { sentForPacket: await request.clone().text() });
      }
      return real(request);
    };
  });
  await act();
  const sent = await page.waitForFunction(() => Reflect.get(window, "sentForPacket") as string);
  return JSON.parse(await sent.jsonValue()) as Sent;
}

/** Makes the PDF, and gives what was sent for it. */
async function make(page: Page): Promise<Sent> {
  const download = page.waitForEvent("download");
  const body = await sentBy(page, () => button(page, "Generate PDF").click());
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^health-summary-\d{4}-\d{2}-\d{2}\.pdf$/);
  expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe("%PDF-");
  return body;
}

test("has every part to begin with, and says what the PDF never has", async ({ page }) => {
  await signUp(page, "packet-parts@example.com");
  await page.goto("/packet");
  await expect(page.getByText("You have no sensitive items.")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(PacketSection.options.length);
  for (const section of PacketSection.options) {
    await expect(part(page, en[`packet.section.${section}`])).toBeChecked();
  }
  await expect(page.getByText(en["packet.neverIn"])).toBeVisible();
  await page.getByLabel("Reason / specialty (optional)").fill("Heart");
  expect(await make(page)).toEqual({
    reason: "Heart",
    sections: PacketSection.options,
    includeSensitive: [],
  });
  await expect(page.getByRole("status")).toHaveText(en["packet.made"]);
  await expect(page.getByRole("status")).toBeFocused();
});

test("tells about a part that is left out, most of all the allergies", async ({ page }) => {
  await signUp(page, "packet-left-out@example.com");
  await page.goto("/packet");
  await part(page, "Visits").uncheck();
  await expect(page.getByText(en["packet.noAllergies"])).toHaveCount(0);
  await part(page, "Allergies").uncheck();
  await expect(page.getByText(en["packet.noAllergies"])).toBeVisible();
  const left = ["allergies", "visits"];
  expect((await make(page)).sections).toEqual(
    PacketSection.options.filter((section) => !left.includes(section)),
  );
  await expect(page.getByRole("status")).toHaveText(en["packet.madeIncomplete"]);
});

test("has the names of sensitive items only in the list that the person opens", async ({
  page,
}) => {
  const email = "packet-sensitive@example.com";
  const [allergy, zebrosis] = await secretive(page, email);
  // Not even hidden in the page.
  expect(await page.content()).not.toMatch(/zebr/i);
  await expect(page.getByText("3 sensitive items are left out.", { exact: false })).toBeVisible();
  await expect(page.getByText(en["packet.sensitive.allergyLeftOut"])).toBeVisible();

  const show = button(page, "Show them and choose");
  await expect(show).toHaveAttribute("aria-expanded", "false");
  await show.click();
  await expect(button(page, "Hide them")).toHaveAttribute("aria-expanded", "true");
  // By kind and by when they were added, and none is chosen.
  const names = ["Allergy: Zebrapenicillin", "Condition: Zyzebritis", "Condition: Zebrosis"];
  await expect(main(page).getByRole("listitem").getByRole("checkbox")).toHaveCount(3);
  for (const [i, name] of names.entries()) {
    const box = main(page).getByRole("listitem").nth(i).getByRole("checkbox");
    await expect(box).toHaveAccessibleName(name);
    await expect(box).not.toBeChecked();
  }
  await expect(main(page)).not.toContainText("Hay fever");

  await item(page, "Zebrapenicillin").check();
  await expect(page.getByText(en["packet.sensitive.allergyLeftOut"])).toHaveCount(0);
  await item(page, "Zebrosis").check();
  await expect(page.getByText(en["packet.sensitive.leftOut.one"])).toBeVisible();

  // A part that is left out takes its items along.
  await part(page, "Allergies").uncheck();
  await expect(item(page, "Zebrapenicillin")).toBeDisabled();
  await expect(item(page, "Zebrapenicillin")).not.toBeChecked();
  await expect(page.getByText(en["packet.sensitive.sectionOff"])).toBeVisible();
  await part(page, "Allergies").check();
  await expect(item(page, "Zebrapenicillin")).toBeChecked();

  expect((await make(page)).includeSensitive).toEqual([
    { kind: "allergy", id: allergy },
    { kind: "condition", id: zebrosis },
  ]);
  await expect(page.getByRole("status")).toHaveText(en["packet.madeIncomplete"]);
  // For the next one, they choose again.
  await expect(item(page, "Zebrapenicillin")).not.toBeChecked();
});

test("keeps the choice while they look at other pages, and only in memory", async ({ page }) => {
  await secretive(page, "packet-draft@example.com");
  await button(page, "Show them and choose").click();
  await item(page, "Zebrosis").check();
  await page.getByRole("link", { name: "Records", exact: true }).click();
  await page.getByRole("link", { name: /^Doctor packet/ }).click();
  await expect(page.getByText("2 sensitive items are left out.", { exact: false })).toBeVisible();
  expect(await page.content()).not.toMatch(/zebr/i);
  await button(page, "Show them and choose").click();
  await expect(item(page, "Zebrosis")).toBeChecked();
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state]),
  );
  expect(stored).not.toMatch(/zebr|condition/i);
});

test("makes no PDF if a chosen item is gone, and shows what there is now", async ({ page }) => {
  const [, zebrosis] = await secretive(page, "packet-gone@example.com");
  await button(page, "Show them and choose").click();
  await item(page, "Zebrosis").check();
  await item(page, "Zyzebritis").check();
  // In another tab.
  const headers = await fromPage(page);
  const gone = await page.request.delete(`/api/health/conditions/${zebrosis}?permanent=true`, {
    headers: { ...headers, Origin: new URL(page.url()).origin },
  });
  expect(gone.ok()).toBe(true);
  await button(page, "Generate PDF").click();
  await expect(alert(page)).toHaveText(en["packet.choiceChanged"]);
  await expect(button(page, "Generate PDF")).toBeFocused();
  await expect(item(page, "Zebrosis")).toHaveCount(0);
  await expect(item(page, "Zyzebritis")).toBeChecked();
  expect((await make(page)).includeSensitive).toHaveLength(1);
});

test("says where the letters are that the PDF can't show, and never a sensitive name", async ({
  page,
}) => {
  const email = "packet-letters@example.com";
  await signUp(page, email);
  const plain = await add(email, "medication", { name: "Zebra 阿司匹林", notes: "药" });
  const secret = await add(email, "condition", { name: "Zebra 艾滋病", sensitivity: "sensitive" });
  await page.goto("/packet");
  await button(page, "Show them and choose").click();
  await item(page, "艾滋病").check();
  await button(page, "Hide them").click();
  await button(page, "Generate PDF").click();
  await expect(alert(page)).toContainText(en["packet.unprintable"]);
  expect(await page.content()).not.toMatch(/zebra|艾|阿/i);
  const link = (name: string) => alert(page).getByRole("link", { name, exact: true });
  await expect(link("Medication: Name, Notes")).toHaveAttribute(
    "href",
    `/records/medications/${plain}`,
  );
  await expect(link("Sensitive condition: Name")).toHaveAttribute(
    "href",
    `/records/conditions/${secret}`,
  );
  await expect(button(page, "Generate PDF")).toBeFocused();
});

test("says below the reason that it can't be shown", async ({ page }) => {
  await signUp(page, "packet-reason@example.com");
  await page.goto("/packet");
  const reason = page.getByLabel("Reason / specialty (optional)");
  await reason.fill("心臓");
  await part(page, "Conditions").uncheck();
  await button(page, "Generate PDF").click();
  await expect(alert(page)).toHaveText(en["packet.unprintable.reason"]);
  await expect(reason).toBeFocused();
  await expect(reason).toHaveValue("心臓");
  await expect(part(page, "Conditions")).not.toBeChecked();
});

test("says what is left out for other reasons, and that a name can't be shown", async ({
  page,
}) => {
  const email = "packet-unchecked@example.com";
  await signUp(page, email, "נועה");
  await add(email, "medication", { name: "Zebra", source: "ocr_extracted_pending" });
  await page.goto("/packet");
  await expect(page.getByText(en["packet.unchecked"])).toBeVisible();
  await expect(page.getByText(en["packet.nameByHand"])).toBeVisible();
  await expect(main(page)).not.toContainText("Zebra");
  await make(page);
  await expect(page.getByRole("status")).toHaveText(en["packet.madeIncomplete"]);
});

test("waits until it can say what will be left out", async ({ page }) => {
  await signUp(page, "packet-load@example.com");
  await page.route(`${PACKET}/sensitive`, (route) => route.fulfill({ status: 400, body: "{}" }));
  await page.goto("/packet");
  await expect(alert(page)).toContainText(en["packet.loadFailed"]);
  await expect(button(page, "Generate PDF")).toBeDisabled();
  await page.unroute(`${PACKET}/sensitive`);
  await button(page, "Try again").click();
  await expect(button(page, "Generate PDF")).toBeEnabled();
});

test("says how long to wait after many PDFs, and only for that", async ({ page }) => {
  await signUp(page, "packet-many@example.com");
  await page.goto("/packet");
  await page.route(PACKET, (route) =>
    route.fulfill({
      status: 429,
      headers: { "Retry-After": "1750" },
      json: { error: "too_many_packets" },
    }),
  );
  await button(page, "Generate PDF").click();
  await expect(alert(page)).toContainText("Try again in 30 minutes.");
});

test("works with the keyboard alone", async ({ page }) => {
  await secretive(page, "packet-keys@example.com");
  const goTo = async (name: string | RegExp, role: "button" | "checkbox") => {
    const target = page.getByRole(role, { name });
    for (let i = 0; i < 60; i++) {
      if (await target.evaluate((el) => el === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`the keyboard doesn't reach ${name}`);
  };
  await goTo("Visits", "checkbox");
  await page.keyboard.press("Space");
  await goTo("Show them and choose", "button");
  await page.keyboard.press("Enter");
  await expect(button(page, "Hide them")).toBeFocused();
  await goTo(/Zebrosis/, "checkbox");
  await page.keyboard.press("Space");
  await goTo("Generate PDF", "button");
  const body = await sentBy(page, () => page.keyboard.press("Enter"));
  expect(body.sections).not.toContain("visits");
  expect(body.includeSensitive).toHaveLength(1);
  await expect(page.getByRole("status")).toBeFocused();
});

for (const [width, size] of [
  [320, "100%"],
  [320, "200%"],
  [375, "100%"],
  [1280, "100%"],
] as const) {
  test(`fits at ${width} px with text at ${size}, with room for a finger`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const email = `packet-${width}-${size.slice(0, 3)}@example.com`;
    await secretive(page, email);
    await add(email, "medication", { name: "Zebra".repeat(30), sensitivity: "sensitive" });
    await page.reload();
    await button(page, "Show them and choose").click();
    await page.evaluate((s) => (document.documentElement.style.fontSize = s), size);
    const wide = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return scrollWidth - clientWidth;
    });
    expect(wide).toBeLessThanOrEqual(0);
    const targets = main(page).locator("label:has(input[type=checkbox]), button, #reason");
    expect(await targets.count()).toBeGreaterThan(12);
    for (const target of await targets.all()) {
      const box = await target.boundingBox();
      expect(box?.height, (await target.textContent()) ?? "").toBeGreaterThanOrEqual(44);
    }
  });
}
