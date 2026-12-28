// The timeline: everything a person has in one list, its filter and its search.

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { hardToRead } from "./contrast";
import { fromPage, signUp, test } from "./people";

const PATH = "/records/timeline";
const main = (page: Page) => page.getByRole("main");
const row = (page: Page) => main(page).getByRole("listitem");
const year = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const show = (page: Page) => page.getByLabel("Show", { exact: true });
const search = (page: Page) => page.getByRole("searchbox", { name: "Search" });

/** Requests from the page itself, one after the other. */
async function add(page: Page, records: [path: string, body: object][]): Promise<void> {
  const statuses = await page.evaluate(
    async ([headers, all]) => {
      const found = [];
      for (const [path, body] of all) {
        const init = {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
        };
        const res = await fetch(`/api/health/${path}`, { ...init, body: JSON.stringify(body) });
        found.push(res.status);
      }
      return found;
    },
    [await fromPage(page), records] as const,
  );
  expect(statuses).toEqual(records.map(() => 201));
}

const upload = async (page: Page, title: string, sensitivity: string) =>
  page.evaluate(
    async ([headers, name, how]) => {
      const form = new FormData();
      form.append("kind", "prescription");
      form.append("title", name);
      form.append("sensitivity", how);
      form.append("file", new Blob(["x"], { type: "application/pdf" }), "scan.pdf");
      const init = { method: "POST", headers, body: form };
      const res = await fetch("/api/vault/documents", init);
      if (!res.ok) throw new Error(`the upload answered ${res.status}`);
    },
    [await fromPage(page), title, sensitivity] as const,
  );

const day = (value: string) => ({
  value,
  precision: value.length === 7 ? "month" : "day",
});
const VISIT = { type: "dental", status: "finished", startTimePrecision: "day" };

test("everything is there, newest first, and can be filtered and searched", async ({ page }) => {
  await signUp(page, "timeline@example.com");
  await add(page, [
    [
      "conditions",
      { name: "Asthma", status: "active", onset: { value: "2019", precision: "year" } },
    ],
    [
      "medications",
      {
        ...{ name: "Ibuprofen", status: "completed", prescriber: "Dr. Zoë Chen" },
        ...{ startDate: day("2019-03-04"), stopDate: day("2021-05-06") },
      },
    ],
    ["allergies", { allergen: "Peanuts", allergyType: "food", status: "active" }],
    [
      "immunizations",
      {
        ...{ name: "Tetanus", status: "completed" },
        administeredAt: day("2019-03"),
      },
    ],
    ["visits", { ...VISIT, startTime: "2021-05-20T00:00:00.000Z", reason: "Broken tooth" }],
    [
      "visits",
      { ...VISIT, type: "vision", status: "planned", startTime: "2098-01-02T00:00:00.000Z" },
    ],
  ]);
  await upload(page, "Scan of the knee", "standard");

  await page.goto("/records");
  await page.getByRole("link", { name: /^Timeline/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Timeline" })).toBeFocused();
  await expect(page).toHaveTitle(/^Timeline · /);

  // A medication has a row for its start and one for its end.
  const now = String(new Date().getFullYear());
  await expect(row(page)).toHaveCount(8);
  await expect(main(page).getByRole("heading", { level: 2 })).toHaveText([
    ...["2098", now, "2021", "2019", "Date not known"],
  ]);
  await expect(year(page, "2098")).toContainText("planned");
  await expect(year(page, now)).toContainText("Scan of the knee");
  await expect(year(page, "2021").getByRole("heading", { level: 3 })).toHaveText(["May"]);
  const of2021 = year(page, "2021").getByRole("listitem");
  await expect(of2021.first()).toContainText("Visit · May 20, 2021 · Reason: Broken tooth");
  await expect(of2021.last()).toContainText("Medication · End: May 6, 2021");
  await expect(year(page, "2019").getByRole("heading", { level: 3 })).toHaveText([
    ...["March", "Month not known"],
  ]);
  await expect(year(page, "2019").getByRole("link")).toHaveText([
    /^IbuprofenMedication · Start: March 4, 2019/,
    /^TetanusVaccine · March 2019/,
    /^AsthmaCondition · Start: 2019/,
  ]);
  await expect(year(page, "Date not known")).toContainText("Peanuts");
  // Each has the icon of its kind.
  expect(await row(page).locator("svg").count()).toBe(8);
  expect(await hardToRead(page)).toEqual([]);
  expect(await main(page).locator("[style]").count()).toBe(0);

  // What they look for is about their health: from here on, the page asks nobody anything.
  await page.waitForLoadState("networkidle");
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await show(page).selectOption("Medications");
  await expect(row(page)).toHaveCount(2);
  await show(page).selectOption("Everything");

  // Every word counts, without accents, also what only the record's own page shows.
  await search(page).fill("zoe IBU");
  await expect(row(page)).toHaveCount(2);
  await expect(page.getByRole("status").filter({ hasText: "2 found" })).toBeVisible();
  await expect(row(page).first()).toContainText(`Found in: ${en["field.prescriber"]}`);
  await search(page).fill("march 2019");
  await expect(row(page)).toHaveCount(2);
  await expect(main(page)).not.toContainText("Found in");
  await search(page).fill("tooth");
  await expect(row(page)).toHaveCount(1);
  await expect(page.getByText("1 found")).toBeVisible();
  await show(page).selectOption("Vaccines");
  await expect(row(page)).toHaveCount(0);
  await expect(page.getByText(en["timeline.notFound"])).toBeVisible();
  await expect(page).toHaveURL(`${WEB}${PATH}`);
  await expect(page).toHaveTitle(/^Timeline · /);
  await show(page).selectOption("Everything");
  await expect(row(page)).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  expect(urls).toEqual([]);

  await row(page).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Dentist" })).toBeVisible();
});

test("measurements, lab results and check-ins are there too", async ({ page }) => {
  await signUp(page, "timeline-more@example.com");
  await add(page, [
    [
      "measurements",
      {
        reading: { kind: "blood_pressure", systolic: 121, diastolic: 79 },
        ...{ measuredOn: "2021-05-06", notes: "After a walk" },
      },
    ],
    [
      "lab-results",
      {
        ...{ name: "Testosol", value: "5.1", unit: "mmol/L", status: "final" },
        takenOn: day("2020-02"),
      },
    ],
    [
      "lab-results",
      {
        ...{ name: "Zebra-test", value: "9", status: "final", sensitivity: "sensitive" },
        takenOn: day("2012-03-04"),
      },
    ],
    ["check-ins", { pain: 7, symptoms: ["headache"], freeText: "Slept badly" }],
  ]);
  await page.goto(PATH);
  await expect(row(page)).toHaveCount(4);
  await expect(year(page, "2021").getByRole("listitem")).toContainText(
    "Measurement · May 6, 2021 · Blood pressure",
  );
  await expect(year(page, "2020").getByRole("listitem")).toContainText("Testosol");
  const now = year(page, String(new Date().getFullYear()));
  await expect(now).toContainText("Pain 7 of 10 · Headache");
  await expect(now).toContainText("Sensitive lab result");
  // A note is only on its own page. The search says that it is there.
  expect(await page.content()).not.toMatch(/Zebra|2012|Slept|walk/);
  await show(page).selectOption("Measurements");
  await expect(row(page)).toHaveCount(1);
  await show(page).selectOption("Everything");
  await search(page).fill("slept");
  await expect(row(page)).toHaveCount(1);
  await expect(row(page)).toContainText(`Found in: ${en["journal.note"]}`);
  await row(page).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Check-in" })).toBeVisible();
  await expect(main(page)).toContainText("Slept badly");
});

test("all check-ins are there, however many they are", async ({ page }) => {
  await signUp(page, "timeline-many@example.com");
  await add(page, [["check-ins", { pain: 7 }]]);
  // As the API does it: 200 at once, the newest first, and `until` counts itself.
  const asked: (string | null)[] = [];
  let one: object | undefined;
  await page.route("**/api/health/check-ins?*", async (route) => {
    const res = await route.fetch();
    one ??= ((await res.json()) as object[])[0];
    const until = new URL(route.request().url()).searchParams.get("until");
    asked.push(until);
    const all = Array.from({ length: 450 }, (_, i) => ({
      ...one,
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      scoredAt: new Date(Date.UTC(2024, 0, 450 - i, 12)).toISOString(),
    }));
    const found = all.filter(({ scoredAt }) => !until || scoredAt <= until).slice(0, 200);
    await route.fulfill({ response: res, json: found });
  });
  await page.goto(PATH);
  await search(page).fill("check-in");
  await expect(page.getByRole("status").filter({ hasText: "450 found" })).toBeVisible();
  expect(asked).toHaveLength(3);
});

test("a sensitive record shows only its kind, on the day it was added", async ({ page }) => {
  await signUp(page, "timeline-hidden@example.com");
  const hidden = { sensitivity: "sensitive", notes: "Zebra notes" };
  await add(page, [
    [
      "conditions",
      { ...hidden, name: "Zebra-one", status: "resolved", resolved: day("2011-03-04") },
    ],
    [
      "medications",
      {
        ...{ ...hidden, name: "Zebra-two", status: "stopped", prescriber: "Dr. Zebra" },
        ...{ startDate: day("2012-03-04"), stopDate: day("2013-03-04") },
      },
    ],
    [
      "allergies",
      {
        ...{ ...hidden, allergen: "Zebra-three", allergyType: "food", status: "active" },
        ...{ reaction: "Zebra hives", severity: "severe" },
      },
    ],
    [
      "immunizations",
      { ...hidden, name: "Zebra-four", status: "not_done", administeredAt: day("2014-03-04") },
    ],
    [
      "visits",
      { ...VISIT, ...hidden, startTime: "2015-03-04T00:00:00.000Z", reason: "Zebra reason" },
    ],
  ]);
  await upload(page, "Zebra-six", "sensitive");
  await page.goto(PATH);
  // One row each, also for the medication with two dates.
  await expect(row(page)).toHaveCount(6);
  await expect(main(page).getByRole("heading", { level: 2 })).toHaveText([
    String(new Date().getFullYear()),
  ]);
  await expect(page.getByText(en["timeline.sensitiveHint"])).toBeVisible();
  for (const name of ["condition", "medication", "allergy", "vaccine", "visit", "document"]) {
    await expect(row(page).filter({ hasText: `Sensitive ${name}` })).toContainText(/Added \w/);
  }
  // The names of the site's own files and its nonce are random letters and digits, and can
  // contain a year by chance.
  const html = (await page.content())
    .replaceAll(/\/_next\/static\/[^"'\\]+/g, "")
    .replaceAll(/nonce="[^"]*"/g, "");
  expect(html).not.toMatch(
    /Zebra|Dentist|201[1-5]|Severe|hives|not given|resolved|stopped|Prescription|\bEnd:/i,
  );

  // The search doesn't give away that one of them has it either.
  await search(page).fill("zebra");
  await expect(row(page)).toHaveCount(0);
  await search(page).fill("2012");
  await expect(row(page)).toHaveCount(0);
  await search(page).fill("sensitive medication");
  await expect(row(page)).toHaveCount(1);
  await row(page).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Zebra-two" })).toBeVisible();
});

test("what can't be loaded is named, and nobody else's records are there", async ({
  page,
  browser,
}) => {
  await signUp(page, "timeline-fails@example.com");
  await add(page, [
    ["conditions", { name: "Asthma", status: "active" }],
    ["visits", { ...VISIT, startTime: "2021-05-20T00:00:00.000Z" }],
  ]);
  await page.route("**/api/health/visits", (r) => r.fulfill({ status: 500, body: "{}" }));
  await page.goto(PATH);
  const alert = main(page).getByRole("alert");
  await expect(alert).toContainText("This is missing: Visits.", { timeout: 15_000 });
  await expect(main(page)).toContainText("Asthma");
  await show(page).selectOption("Visits");
  await expect(main(page)).not.toContainText(en["timeline.noneOfKind"]);
  await page.unroute("**/api/health/visits");
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(row(page)).toHaveCount(1);
  await expect(row(page)).toContainText("Dentist");
  await expect(alert).toHaveCount(0);
  await show(page).selectOption("Vaccines");
  await expect(page.getByText(en["timeline.noneOfKind"])).toBeVisible();

  const other = await browser.newPage();
  await signUp(other, "timeline-other@example.com", "Bob");
  await other.goto(PATH);
  await expect(other.getByText(en["timeline.none"])).toBeVisible();
  await expect(row(other)).toHaveCount(0);
  await expect(other.getByRole("link", { name: "Add something" })).toHaveAttribute("href", "/add");
  await other.close();
});

test("a long timeline comes in parts, and fits a narrow screen and large text", async ({
  page,
}) => {
  await signUp(page, "timeline-long@example.com");
  await add(page, [["medications", { name: "Wolfeschlegel".repeat(8), status: "active" }]]);
  // Many more like it, which would take long to add.
  await page.route("**/api/health/medications", async (route) => {
    const res = await route.fetch();
    const [one] = (await res.json()) as { name: string }[];
    const many = Array.from({ length: 130 }, (_, i) => ({
      ...one,
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      name: `${one?.name} ${i}`,
    }));
    await route.fulfill({ response: res, json: many });
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(PATH);
  await expect(row(page)).toHaveCount(100);
  const more = page.getByRole("button", { name: "Show more" });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(row(page)).toHaveCount(130);
  await expect(row(page).nth(100).getByRole("link")).toBeFocused();
  await expect(more).toHaveCount(0);
  await search(page).fill("wolf 129");
  await expect(row(page)).toHaveCount(1);

  for (const size of ["100%", "200%"]) {
    await page.evaluate((to) => document.documentElement.style.setProperty("font-size", to), size);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, `at ${size}`).toBeLessThanOrEqual(320);
    for (const target of [show(page), search(page), row(page).getByRole("link")]) {
      expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  }
});
