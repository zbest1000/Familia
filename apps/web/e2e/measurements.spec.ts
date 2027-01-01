// Weight, blood pressure and resting heart rate over time: adding, looking at them as a chart and
// as a table, changing and removing.

import { expect, type Page } from "@playwright/test";

import { heightIn, placesOf, ticksFor } from "../src/lib/measurements/scale";

import { hardToRead } from "./contrast";
import { button, heading } from "./health";
import { fromPage, settled, signUp, test } from "./people";

const LIST = "/records/measurements";
const main = (page: Page) => page.getByRole("main");

test("the numbers beside the chart are round, and a small change stays small", () => {
  expect(ticksFor([70, 70.4], 10)).toEqual([80, 75, 70, 65]);
  for (const [values, least] of [
    [[70, 70.4], 10],
    [[60, 121], 40],
    [[20, 650], 10],
    [[61], 20],
    [[2, 3], 20],
  ] as const) {
    const ticks = ticksFor([...values], least);
    const [top = 0, bottom = 0] = [ticks[0], ticks.at(-1)];
    expect(ticks.length).toBeLessThanOrEqual(5);
    expect(top - bottom).toBeGreaterThanOrEqual(Math.min(least, top));
    expect(bottom).toBeGreaterThanOrEqual(0);
    for (const value of values) {
      expect(heightIn(ticks, value)).toBeGreaterThanOrEqual(0);
      expect(heightIn(ticks, value)).toBeLessThanOrEqual(100);
    }
  }
  expect(placesOf(["2026-01-01", "2026-01-02", "2026-01-05"])).toEqual([2, 26, 98]);
  expect(placesOf(["2026-01-01", "2026-01-01"])).toEqual([50, 50]);
});

/** Through the site's own requests, for whoever is signed in. */
async function add(page: Page, bodies: object[]): Promise<void> {
  const statuses = await page.evaluate(
    async ([all, headers]) => {
      const sent = [];
      for (const body of all) {
        const res = await fetch("/api/health/measurements", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        sent.push(res.status);
      }
      return sent;
    },
    [bodies, await fromPage(page)] as const,
  );
  expect(statuses).toEqual(bodies.map(() => 201));
}

const weight = (value: number, measuredOn: string, unit = "kg") => ({
  reading: { kind: "weight", typed: { value, unit } },
  measuredOn,
});
const pressure = (systolic: number, diastolic: number, measuredOn: string) => ({
  reading: { kind: "blood_pressure", systolic, diastolic },
  measuredOn,
});

async function setHeight(page: Page): Promise<void> {
  const status = await page.evaluate(
    async (headers) =>
      (
        await fetch("/api/health-profile", {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({
            answers: { heightCm: { state: "answered", typed: { value: 175, unit: "cm" } } },
          }),
        })
      ).status,
    await fromPage(page),
  );
  expect(status).toBe(200);
}

test("adding from the Add page, then changing and removing", async ({ page }) => {
  await signUp(page, "measures@example.com");
  await page.goto("/add");
  await page.getByRole("link", { name: /^Measurement/ }).click();
  await expect(heading(page, "Add a measurement")).toBeVisible();

  // What can't be right is said at its field, and nothing is saved.
  await page.getByLabel("Weight", { exact: true }).last().fill("5");
  await button(page, "Save").click();
  await expect(page.getByText(/^Write a weight from 45 to 1430 pounds/)).toBeVisible();
  await page.getByLabel("Blood pressure").check();
  await page.getByLabel("Upper number").fill("79");
  await page.getByLabel("Lower number").fill("121");
  await button(page, "Save").click();
  await expect(page.getByText("The lower number has to be less")).toBeVisible();
  await expect(page.getByLabel("Lower number")).toBeFocused();
  await page.getByLabel("Date").fill("");
  await page.getByLabel("Upper number").fill("121");
  await page.getByLabel("Lower number").fill("79,0");
  await button(page, "Save").click();
  await expect(page.getByText("Add the date when you measured it.")).toBeVisible();
  await page.getByLabel("Date").fill("2026-05-14");
  await page.getByLabel("Note").fill("In the morning");
  await button(page, "Save").click();

  await expect(page).toHaveURL(LIST);
  await expect(page.getByText("Your record is saved.")).toBeVisible();
  await expect(button(page, "Blood pressure")).toHaveAttribute("aria-pressed", "true");
  const entry = main(page).getByRole("listitem");
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText("121 over 79 mmHg");
  await expect(entry).toContainText("May 14, 2026");
  await expect(entry).toContainText("In the morning");
  await expect(page.getByText("The chart starts when there are two.")).toBeVisible();

  // Its kind stays, and the rest can be changed.
  await entry.getByRole("link", { name: "Change 121 over 79 mmHg, May 14, 2026" }).click();
  await expect(heading(page, "Change a measurement")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await page.getByLabel("Lower number").fill("80");
  await button(page, "Save").click();
  await expect(page).toHaveURL(LIST);
  await expect(entry).toContainText("121 over 80 mmHg");

  await entry.getByRole("link").click();
  await settled(page);
  await button(page, "Remove").click();
  await settled(page);
  await button(page, "Remove it for good").click();
  await expect(page).toHaveURL(LIST);
  await expect(page.getByText("The record is removed.")).toBeVisible();
  await expect(page.getByText("You haven't added a weight yet.")).toBeVisible();
});

test("the chart, its table and the BMI", async ({ page }) => {
  await signUp(page, "chart@example.com");
  await add(page, [
    weight(72.5, "2026-01-10"),
    weight(71, "2026-03-02"),
    weight(154.32, "2026-05-14", "lb"),
    pressure(121, 79, "2026-05-01"),
    pressure(118, 81, "2026-05-03"),
  ]);
  await page.goto(LIST);

  // Newest first, each as it was typed. Without a height there is no BMI, and a way to add it.
  const values = main(page).getByRole("listitem");
  await expect(values).toHaveText([/^154\.32 lb/, /^71 kg/, /^72\.5 kg/]);
  await expect(main(page).getByText(/^BMI \d/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Go to your health questions" })).toBeVisible();
  await setHeight(page);
  await page.reload();
  await expect(values).toHaveText([
    /^154\.32 lbBMI 22\.9/,
    /^71 kgBMI 23\.2/,
    /^72\.5 kgBMI 23\.7/,
  ]);

  const chart = page.getByRole("img", { name: /^Line chart of your weight in lb/ });
  await expect(chart).toHaveAccessibleName(/from January 10, 2026 to May 14, 2026/);
  await expect(chart).toBeVisible();
  await expect(page.getByText("Weight in lb")).toBeVisible();
  await button(page, "Show it as a table").click();
  await expect(chart).toHaveCount(0);
  await expect(button(page, "Show it as a chart")).toBeFocused();
  await expect(page.getByRole("row")).toHaveText([
    "DateWeight (lb)BMI",
    "May 14, 2026154.3222.9",
    "March 2, 2026156.5323.2",
    "January 10, 2026159.8423.7",
  ]);

  await button(page, "Blood pressure").click();
  await expect(page.getByRole("img", { name: /^Line chart of your blood pressure/ })).toBeVisible();
  await expect(values.filter({ hasText: "mmHg" })).toHaveText([/^118 over 81/, /^121 over 79/]);
  await expect(main(page).getByText(/^BMI/)).toHaveCount(0);

  // Nothing on it judges a value.
  const words = await main(page).innerText();
  expect(words).not.toMatch(/\b(good|bad|high|low|normal|healthy|target|goal|risk|too)\b/i);
});

const weightBox = (page: Page) => page.getByRole("textbox", { name: "Weight" });

/** Opens the only weight in two tabs. Both begin with what is saved now. */
async function openTwice(page: Page, email: string): Promise<Page> {
  await signUp(page, email);
  await add(page, [{ ...weight(70, "2026-05-14"), notes: "At home" }]);
  await page.goto(LIST);
  await page.getByRole("link", { name: /^Change 70 kg/ }).click();
  await expect(weightBox(page)).toHaveValue("70");
  const other = await page.context().newPage();
  await other.goto(page.url());
  await expect(weightBox(other)).toHaveValue("70");
  return other;
}

async function save(page: Page): Promise<void> {
  await button(page, "Save").click();
  await expect(page).toHaveURL(LIST);
}

test("a change somewhere else is shown before it is replaced", async ({ page }) => {
  const other = await openTwice(page, "twice@example.com");
  await weightBox(page).fill("71");
  await page.getByLabel("Note").fill("At work");
  await weightBox(other).fill("72");
  await other.getByLabel("Note").fill("After lunch");
  await save(other);

  await button(page, "Save").click();
  const notice = main(page).getByRole("alert");
  await expect(notice).toContainText("If you save, you replace this:");
  await expect(notice).toContainText("72 kg");
  await expect(notice).toContainText("After lunch");
  // The date is the same in both.
  await expect(notice).not.toContainText("May 14, 2026");
  await expect(weightBox(page)).toHaveValue("71");
  await expect(page.getByLabel("Note")).toHaveValue("At work");

  // It goes on being there while they type, for what still differs.
  await weightBox(page).fill("72");
  await expect(notice).not.toContainText("72 kg");
  await expect(notice).toContainText("After lunch");
  await weightBox(page).fill("71.5");
  await expect(notice).toContainText("72 kg");
  await save(page);
  await expect(main(page).getByRole("listitem")).toHaveText([/^71\.5 kg.*At work/]);
});

test("a change somewhere else stays where nothing was changed here", async ({ page }) => {
  const other = await openTwice(page, "merges@example.com");
  await weightBox(page).fill("71");
  await other.getByLabel("Date").fill("2026-05-13");
  await other.getByLabel("Note").fill("After lunch");
  await save(other);

  await button(page, "Save").click();
  const notice = main(page).getByRole("alert");
  await expect(notice).toContainText("the rest shows what it says there now");
  await expect(weightBox(page)).toHaveValue("71");
  await expect(page.getByLabel("Date")).toHaveValue("2026-05-13");
  await expect(page.getByLabel("Note")).toHaveValue("After lunch");

  // It changes once more, after they have seen the first change.
  await other.getByRole("link", { name: /^Change 70 kg/ }).click();
  await other.getByLabel("Note").fill("After dinner");
  await save(other);
  await button(page, "Save").click();
  await expect(page.getByLabel("Note")).toHaveValue("After dinner");
  await expect(notice).not.toContainText("you replace this");
  await save(page);
  const entry = main(page).getByRole("listitem");
  await expect(entry).toHaveText([/^71 kg.*May 13, 2026.*After dinner/]);
});

test("an older draft keeps what was changed somewhere else since", async ({ page }) => {
  const other = await openTwice(page, "older@example.com");
  await weightBox(page).fill("71");
  await page.getByRole("link", { name: "All measurements" }).click();
  await expect(page).toHaveURL(LIST);
  await other.getByLabel("Note").fill("After lunch");
  await save(other);

  await page.getByRole("link", { name: /^Change 70 kg/ }).click();
  await expect(main(page).getByRole("alert")).toContainText("changed somewhere else");
  await expect(weightBox(page)).toHaveValue("71");
  await expect(page.getByLabel("Note")).toHaveValue("After lunch");
  await save(page);
  await expect(main(page).getByRole("listitem")).toHaveText([/^71 kg.*After lunch/]);
});

test("fits a small phone and large text, and can be read", async ({ page }) => {
  await signUp(page, "small@example.com");
  await add(page, [
    ...[weight(72.5, "2026-01-10"), weight(71, "2026-03-02")],
    ...[pressure(121, 79, "2026-05-01"), pressure(118, 81, "2026-05-03")],
  ]);
  await setHeight(page);
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of [LIST, `${LIST}/new`]) {
    for (const size of ["100%", "200%"]) {
      await page.goto(path);
      await page.evaluate((fontSize) => {
        document.documentElement.style.fontSize = fontSize;
      }, size);
      await expect(page.getByText("Loading…")).toHaveCount(0);
      const isLoaded =
        path === LIST ? main(page).getByRole("listitem").first() : button(page, "Save");
      await expect(isLoaded).toBeVisible();
      const width = () => page.evaluate(() => document.documentElement.scrollWidth);
      expect(await width(), `${path} ${size}`).toBeLessThanOrEqual(320);
      expect(await hardToRead(page), `${path} ${size}`).toEqual([]);
      if (path === LIST) {
        await button(page, "Show it as a table").click();
        expect(await width(), `table ${size}`).toBeLessThanOrEqual(320);
      }
    }
  }
});
