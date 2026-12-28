// What the pages of records do when an answer is lost, or when a record says something else
// than the person began with. Nothing may be overwritten, dropped or claimed unseen.

import { en } from "@familia/copy";
import { expect, type Locator, type Page } from "@playwright/test";

import { settled, signUp, test } from "./people";
import {
  ALLERGIES,
  CONDITIONS,
  fillLeast,
  heading,
  imported,
  KINDS,
  loseAnswer,
  main,
  MEDICATIONS,
  news,
  rows,
  save,
  sensitive,
  VISITS,
} from "./record-kinds";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const alert = (page: Page) => main(page).getByRole("alert");
const question = (page: Page) =>
  page.getByRole("heading", { name: en["form.savedAlready.title"], exact: true });

/** Today where the browser is, as the API stores a day. */
const today = (page: Page, days = 0) =>
  page.evaluate((more) => {
    const now = new Date();
    return new Date(
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + more),
    ).toISOString();
  }, days);

test.use({ viewport: { width: 375, height: 800 } });

for (const kind of KINDS) {
  const { path } = kind;

  /** Saves one with these notes and loses the answer. Then types other ones over it. */
  const typeOver = async (page: Page, email: string) => {
    await signUp(page, email);
    await page.goto(`/records/${path}/new`);
    await fillLeast(page, kind);
    await page.getByLabel("Notes").fill("The first");
    await loseAnswer(page, "POST", kind.apiPath);
    await save(page);
    await expect(alert(page)).toHaveText(en["form.unsure"]);
    await page.unrouteAll();
    await page.getByLabel("Notes").fill("The second");
    await save(page);
    await expect(question(page)).toBeFocused();
    expect(await rows(email, kind)).toMatchObject([{ notes: "The first" }]);
    await expect(page.getByLabel("Notes")).toHaveValue("The second");
    // Enter in a field doesn't choose for them.
    await expect(button(page, "Save")).toHaveCount(0);
    await settled(page);
  };

  test(`${path}: another one typed over the first is added beside it`, async ({ page }) => {
    const email = `another-${path}@example.com`;
    await typeOver(page, email);
    await button(page, "Add as another").click();
    await expect(heading(page, kind.shown)).toBeVisible();
    expect((await rows(email, kind)).map(({ notes }) => notes).sort()).toEqual([
      "The first",
      "The second",
    ]);
  });

  test(`${path}: a correction typed over the first changes it`, async ({ page }) => {
    const email = `correction-${path}@example.com`;
    await typeOver(page, email);
    const [first] = await rows(email, kind);
    await button(page, "Change that one").click();
    await expect(heading(page, en[`${path}.edit`])).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`/records/${path}/${first?.id}/edit$`));
    await expect(page.getByLabel("Notes")).toHaveValue("The second");
    // It is what the first form said, so nothing clashes.
    await expect(alert(page)).toHaveCount(0);
    await save(page);
    await expect(heading(page, kind.shown)).toBeVisible();
    expect(await rows(email, kind)).toMatchObject([{ id: first?.id, notes: "The second" }]);
    // And the form for a new one is empty.
    await page.goto(`/records/${path}`);
    await main(page)
      .getByRole("link", { name: en[`${path}.add`] })
      .click();
    await expect(page.getByLabel("Notes")).toHaveValue("");
  });
}

test("a first one that was changed elsewhere meanwhile shows what clashes", async ({
  page,
  context,
}) => {
  const email = "first-changed@example.com";
  await signUp(page, email);
  await page.goto("/records/medications/new");
  await fillLeast(page, MEDICATIONS);
  await loseAnswer(page, "POST", "health/medications");
  await save(page);
  await expect(alert(page)).toBeVisible();
  await page.unrouteAll();
  const id = (await rows(email, MEDICATIONS))[0]?.id;

  const other = await context.newPage();
  await other.goto(`/records/medications/${id}/edit`);
  await other.getByLabel("Notes").fill("Changed there");
  await other.getByLabel("Dose").fill("5 mg");
  await save(other);
  await expect(heading(other, "Testamol")).toBeVisible();

  await page.getByLabel("Notes").fill("Typed here");
  await save(page);
  await expect(question(page)).toBeFocused();
  await settled(page);
  await button(page, "Change that one").click();
  await expect(alert(page)).toHaveText(en["form.clash"]);
  await expect(page.getByLabel("Dose")).toHaveValue("5 mg");
  await expect(main(page)).toContainText("Saved somewhere else: Changed there");
  await button(page, "Keep what's in the form").click();
  await save(page);
  await expect(heading(page, "Testamol")).toBeVisible();
  expect(await rows(email, MEDICATIONS)).toMatchObject([
    { id, notes: "Typed here", doseText: "5 mg" },
  ]);
});

test("a first one that was removed meanwhile is said to be, and the text stays", async ({
  page,
  context,
}) => {
  const email = "first-removed@example.com";
  await signUp(page, email);
  await page.goto("/records/allergies/new");
  await fillLeast(page, ALLERGIES);
  await loseAnswer(page, "POST", "health/allergies");
  await save(page);
  await expect(alert(page)).toBeVisible();
  await page.unrouteAll();
  await page.getByLabel("Notes").fill("Typed here");
  await save(page);
  await expect(question(page)).toBeFocused();

  const other = await context.newPage();
  await other.goto(`/records/allergies/${(await rows(email, ALLERGIES))[0]?.id}`);
  await button(other, "Remove").click();
  await settled(other);
  await button(other, "Remove it for good").click();
  await expect(heading(other, "Allergies")).toBeVisible();

  await settled(page);
  await button(page, "Change that one").click();
  await expect(alert(page)).toHaveText(en["form.savedAlready.gone"]);
  await expect(button(page, "Save")).toBeFocused();
  await save(page);
  await expect(heading(page, "Testnuts")).toBeVisible();
  expect(await rows(email, ALLERGIES)).toMatchObject([{ notes: "Typed here" }]);
});

test("where both changed the same, they see both and choose", async ({ page, context }) => {
  const email = "clash@example.com";
  await signUp(page, email);
  const id = await imported(email, MEDICATIONS, {
    ...{ name: "Testamol", status: "active", source: "manual", doseText: "10 mg" },
  });
  const edit = `/records/medications/${id}/edit`;
  await page.goto(edit);
  const began = page.getByRole("group", { name: en["field.startDate"] });
  await page.getByLabel("Dose").fill("15 mg");
  await page.getByLabel("Notes").fill("Typed here");
  await began.getByLabel("Year").fill("2019");

  const other = await context.newPage();
  const there = async (notes: string, dose: string) => {
    await other.goto(edit);
    await other.getByLabel("Dose").fill(dose);
    await other.getByLabel("Notes").fill(notes);
    await other.getByRole("group", { name: en["field.startDate"] }).getByLabel("Year").fill("2020");
    await save(other);
    await expect(heading(other, "Testamol")).toBeVisible();
  };
  await there("Changed there", "20 mg");
  const [before] = await rows(email, MEDICATIONS);

  await save(page);
  await expect(alert(page)).toHaveText(en["form.clash"]);
  for (const value of ["20 mg", "Changed there", "2020"]) {
    await expect(main(page)).toContainText(`Saved somewhere else: ${value}`);
  }
  await expect(page.getByLabel("Dose")).toHaveValue("15 mg");
  // Not saved until they have chosen, and it goes to the first that is open.
  await save(page);
  await expect(page.getByLabel("Dose")).toBeFocused();
  await expect(alert(page).first()).toHaveText(en["form.clash.choose"]);
  expect(await rows(email, MEDICATIONS)).toEqual([before]);

  const clash = (value: string) =>
    page.getByRole("group", { name: `Saved somewhere else: ${value}` });
  await clash("20 mg").getByRole("button", { name: en["form.clash.mine"] }).click();
  await expect(page.getByLabel("Dose")).toBeFocused();
  await clash("2020").getByRole("button", { name: en["form.clash.theirs"] }).click();
  await expect(began.getByLabel("Year")).toHaveValue("2020");
  await expect(began.getByLabel("Year")).toBeFocused();

  // What is still open is so after another page, and after one more change there.
  await page.getByRole("link", { name: "All medications" }).click();
  await expect(heading(page, "Medications")).toBeVisible();
  await there("Changed again", "20 mg");
  await main(page).getByRole("link", { name: "Testamol" }).click();
  await main(page).getByRole("link", { name: "Change" }).click();
  await expect(clash("Changed again")).toBeVisible();
  await expect(page.getByRole("group", { name: /^Saved somewhere else/ })).toHaveCount(1);
  await expect(page.getByLabel("Dose")).toHaveValue("15 mg");
  await clash("Changed again").getByRole("button", { name: en["form.clash.mine"] }).click();
  await save(page);
  await expect(heading(page, "Testamol")).toBeVisible();
  const [after] = await rows(email, MEDICATIONS);
  expect(after).toMatchObject({ doseText: "15 mg", notes: "Typed here" });
  expect(after?.startDate).toMatch(/^2020/);
});

test("a change that arrives between the look and the saving is not overwritten", async ({
  page,
  context,
}) => {
  const email = "between@example.com";
  await signUp(page, email);
  const id = await imported(email, CONDITIONS, { name: "Testitis", source: "manual" });
  await page.goto(`/records/conditions/${id}/edit`);
  await page.getByLabel("Notes").fill("Typed here");
  const other = await context.newPage();
  await other.goto(`/records/conditions/${id}/edit`);
  await other.getByLabel("Notes").fill("Changed there");
  // At the last moment, when a look before saving would be over.
  let once = false;
  await page.route("**/api/health/conditions/**", async (route) => {
    if (route.request().method() === "PATCH" && !once) {
      once = true;
      await save(other);
      await expect(heading(other, "Testitis")).toBeVisible();
    }
    await route.fallback();
  });
  await save(page);
  await expect(alert(page)).toHaveText(en["form.clash"]);
  expect(await rows(email, CONDITIONS)).toMatchObject([{ notes: "Changed there" }]);
});

/** On the page of a record: the request arrives only when `arrive` is called. */
async function delay(page: Page, method: string, path: string): Promise<() => Promise<void>> {
  let arrive = async () => {};
  await page.route(`**/api/${path}/**`, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    const request = route.request();
    const [url, headers, body] = [request.url(), await request.allHeaders(), request.postData()];
    arrive = async () => {
      const options = { method, headers, ...(body !== null && { data: body }) };
      expect((await page.request.fetch(url, options)).ok()).toBe(true);
    };
    await route.abort();
  });
  return () => arrive();
}

test("a removal without an answer is not said to have failed", async ({ page }) => {
  const email = "slow-removal@example.com";
  await signUp(page, email);
  const id = await imported(email, CONDITIONS, { name: "Testitis", source: "manual" });
  await page.goto(`/records/conditions/${id}`);
  await button(page, "Remove").click();
  const arrive = await delay(page, "DELETE", "health/conditions");
  await settled(page);
  await button(page, "Remove it for good").click();
  await expect(alert(page)).toHaveText(en["record.removeNotYet"]);
  await expect(main(page)).not.toContainText("couldn't");
  await expect(button(page, "Keep it")).toHaveCount(0);

  // They can look as often as they like.
  await settled(page);
  await button(page, "Look again").click();
  await expect(alert(page)).toHaveText(en["record.removeNotYet"]);
  await expect(button(page, "Look again")).toBeFocused();
  await arrive();
  await settled(page);
  await button(page, "Look again").click();
  await expect(heading(page, "Conditions")).toBeFocused();
  await expect(news(page)).toContainText("The record is removed.");
  expect(await rows(email, CONDITIONS)).toEqual([]);
});

test("a removal that is refused is said to have failed", async ({ page }) => {
  const email = "refused-removal@example.com";
  await signUp(page, email);
  const id = await imported(email, CONDITIONS, { name: "Testitis", source: "manual" });
  await page.goto(`/records/conditions/${id}`);
  await button(page, "Remove").click();
  await page.route("**/api/health/conditions/**", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({ status: 400, json: { error: "bad_request" } })
      : route.fallback(),
  );
  await settled(page);
  await button(page, "Remove it for good").click();
  await expect(alert(page)).toHaveText(en["record.removeFailed"]);
  await expect(button(page, "Look again")).toHaveCount(0);
  await page.unrouteAll();
  // No answer to anything: nobody knows.
  await page.route("**/api/health/conditions/**", (route) => route.abort());
  await settled(page);
  await button(page, "Remove it for good").click();
  await expect(alert(page)).toHaveText(en["record.removeUnsure"], { timeout: 15_000 });
});

/** Opens the question about when they stopped. */
async function askWhen(page: Page) {
  await button(page, "Mark as completed").click();
  await expect(page.getByRole("heading", { name: en["record.completeTitle"] })).toBeFocused();
  await settled(page);
  const stopped = page.getByRole("group", { name: "When you stopped" });
  return { stopped, year: stopped.getByLabel("Year") };
}

test("marking as completed asks for the day, and changes only that", async ({ page }) => {
  const email = "completed@example.com";
  await signUp(page, email);
  // Planned for later: neither kept, nor replaced without a word.
  const id = await imported(email, MEDICATIONS, {
    ...{ name: "Testamol", source: "manual", status: "active" },
    ...{ startDate: "2019-03-01T00:00:00.000Z", stopDate: await today(page, 30) },
  });
  await page.goto(`/records/medications/${id}`);
  const [before] = await rows(email, MEDICATIONS);
  const sent: unknown[] = [];
  await page.route("**/api/health/**", async (route) => {
    const request = route.request();
    if (request.method() !== "GET") sent.push([request.method(), request.postDataJSON()]);
    await route.fallback();
  });
  let { stopped, year } = await askWhen(page);
  const now = await today(page);
  await expect(year).toHaveValue(now.slice(0, 4));
  await expect(stopped.getByLabel("Month")).toHaveValue(String(Number(now.slice(5, 7))));
  await expect(stopped.getByLabel("Day")).toHaveValue(String(Number(now.slice(8, 10))));
  await expect(main(page)).toContainText(en["record.completeAbout.today"]);
  await button(page, "Not now").click();
  await expect(button(page, "Mark as completed")).toBeFocused();
  expect(sent).toEqual([]);

  // What can't be right is said beside it.
  ({ stopped, year } = await askWhen(page));
  await year.fill("2018");
  await save(page);
  await expect(stopped.getByRole("alert")).toHaveText(en["date.beforeStart"]);
  await expect(year).toBeFocused();
  await year.fill(String(Number(now.slice(0, 4)) + 1));
  await settled(page);
  await save(page);
  await expect(stopped.getByRole("alert")).toHaveText(en["date.notOverYet"]);
  await year.fill("2020");
  await stopped.getByLabel("Month").selectOption("");
  await stopped.getByLabel("Day").fill("");
  await settled(page);
  await save(page);
  await expect(page.getByRole("status").filter({ hasText: "marked as completed" })).toBeFocused();
  await expect(button(page, "Mark as completed")).toHaveCount(0);
  const stopDate = { value: "2020", precision: "year" };
  const ifUpdatedAt = before?.updatedAt;
  // Where they are, because its dose times end by the clock there.
  const timeZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  expect(sent).toEqual([["PATCH", { status: "completed", stopDate, ifUpdatedAt, timeZone }]]);
  const [after] = await rows(email, MEDICATIONS);
  expect(after).toEqual({
    ...{ ...before, status: "completed", updatedAt: after?.updatedAt },
    ...{ stopDate: "2020-01-01T00:00:00.000Z", stopDatePrecision: "year" },
  });
});

test("marking as completed can leave the day open, and keeps one that has passed", async ({
  page,
}) => {
  const email = "completed-open@example.com";
  await signUp(page, email);
  const fields = { source: "manual", status: "active" };
  const planned = await imported(email, MEDICATIONS, {
    ...{ ...fields, name: "Planned", stopDate: await today(page, 30) },
  });
  const past = await imported(email, MEDICATIONS, {
    ...{ ...fields, name: "Past", stopDate: "2021-06-14T00:00:00.000Z" },
  });
  await page.goto(`/records/medications/${planned}`);
  const { stopped } = await askWhen(page);
  await stopped.getByLabel("I don't know").check();
  await save(page);
  await expect(main(page)).toContainText(en["record.completed"]);
  await page.goto(`/records/medications/${past}`);
  const { year } = await askWhen(page);
  await expect(year).toHaveValue("2021");
  await expect(main(page)).toContainText(en["record.completeAbout.saved"]);
  await save(page);
  await expect(main(page)).toContainText(en["record.completed"]);
  const stops = (await rows(email, MEDICATIONS)).map(({ name, stopDate }) => [name, stopDate]);
  expect(Object.fromEntries(stops)).toEqual({
    Planned: null,
    Past: "2021-06-14T00:00:00.000Z",
  });
});

test("marking as completed without an answer is not said to have failed", async ({ page }) => {
  const email = "slow-completed@example.com";
  await signUp(page, email);
  const id = await imported(email, MEDICATIONS, { name: "Testamol", source: "manual" });
  await page.goto(`/records/medications/${id}`);
  await askWhen(page);
  const arrive = await delay(page, "PATCH", "health/medications");
  await save(page);
  await expect(alert(page)).toHaveText(en["record.completeNotYet"]);
  await expect(main(page)).not.toContainText("couldn't");
  await arrive();
  await settled(page);
  await button(page, "Look again").click();
  await expect(page.getByRole("status").filter({ hasText: "marked as completed" })).toBeFocused();
  expect(await rows(email, MEDICATIONS)).toMatchObject([{ status: "completed" }]);
});

test("marking as completed doesn't overwrite a change from elsewhere", async ({
  page,
  context,
}) => {
  const email = "completed-changed@example.com";
  await signUp(page, email);
  const id = await imported(email, MEDICATIONS, {
    ...{ name: "Testamol", source: "manual", status: "active" },
  });
  await page.goto(`/records/medications/${id}`);
  const other = await context.newPage();
  await other.goto(`/records/medications/${id}/edit`);
  await other.getByLabel("Notes").fill("Changed there");
  await save(other);
  await expect(heading(other, "Testamol")).toBeVisible();

  await askWhen(page);
  await save(page);
  await expect(alert(page)).toHaveText(en["record.completeChanged"]);
  await expect(alert(page)).toBeFocused();
  await expect(main(page)).toContainText("Changed there");
  expect(await rows(email, MEDICATIONS)).toMatchObject([{ status: "active", stopDate: null }]);

  // Removed there: here it is known that there was one.
  await askWhen(page);
  await button(other, "Remove").click();
  await settled(other);
  await button(other, "Remove it for good").click();
  await expect(heading(other, "Medications")).toBeVisible();
  await save(page);
  await expect(main(page)).toContainText(en["record.gone"]);
});

test("a time or date that is only half filled in is not dropped", async ({ page }) => {
  const email = "half-time@example.com";
  await signUp(page, email);
  await page.goto("/records/visits/new");
  await fillLeast(page, VISITS);
  const began = page.getByRole("group", { name: "When it is, or when it began" });
  const [hour, minute, half] = ["Hour", "Minute", "AM or PM"].map((name) =>
    began.getByLabel(name, { exact: true }),
  ) as [Locator, Locator, Locator];
  await began.getByLabel("Year").fill("2025");
  await began.getByLabel("Month").selectOption("March");
  await began.getByLabel("Day").fill("4");
  await hour.fill("10");
  await minute.fill("30");
  const refused = async (field: Locator, message: string) => {
    await save(page);
    await expect(began.getByRole("alert")).toHaveText(message);
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    expect(await rows(email, VISITS)).toEqual([]);
  };
  await refused(half, en["date.notWhole"]);

  // Another page and back: all of it is still there.
  await page.getByRole("link", { name: "All visits" }).click();
  await expect(heading(page, "Visits")).toBeVisible();
  await page.getByRole("link", { name: "Add a visit" }).click();
  await expect(hour).toHaveValue("10");
  await expect(minute).toHaveValue("30");
  await expect(half).toHaveValue("");
  await refused(half, en["date.notWhole"]);
  await minute.fill("");
  await half.selectOption("PM");
  await refused(minute, en["date.notWhole"]);
  await minute.fill("75");
  await refused(minute, en["date.timeWrong"]);
  await minute.fill("30");
  await hour.fill("13");
  await refused(hour, en["date.timeWrong"]);

  // "I don't know" takes all of it away.
  await began.getByLabel("I don't know").check();
  await expect(hour).toHaveValue("");
  await save(page);
  await expect(heading(page, "Dentist")).toBeVisible();
  expect(await rows(email, VISITS)).toMatchObject([{ startTime: null }]);

  await main(page).getByRole("link", { name: "Change" }).click();
  await began.getByLabel("Year").fill("2025");
  await began.getByLabel("Month").selectOption("March");
  await began.getByLabel("Day").fill("4");
  await hour.fill("12");
  await minute.fill("05");
  await half.selectOption("AM");
  await save(page);
  await expect(heading(page, "Dentist")).toBeVisible();
  await expect(main(page)).toContainText("March 4, 2025 at 12:05 AM");

  // The birth date in the profile alike.
  await page.goto("/me/profile");
  const birth = page.getByLabel("Date of birth");
  await birth.fill("");
  await birth.focus();
  await page.keyboard.type("0504");
  await save(page);
  await expect(alert(page)).toHaveText(en["date.notWhole"]);
  await expect(birth).toBeFocused();
});

test("new words in a saved record suggest the switch, unless they have used it", async ({
  page,
}) => {
  const email = "new-words@example.com";
  await signUp(page, email);
  const id = await imported(email, CONDITIONS, {
    ...{ name: "Depression", source: "manual", sensitivity: "standard" },
  });
  await page.goto(`/records/conditions/${id}/edit`);
  const name = page.getByLabel("Name", { exact: true });
  // What was there when they left it off is no reason.
  await page.getByLabel("Notes").fill("Since spring");
  await expect(sensitive(page)).not.toBeChecked();
  await name.fill("HIV infection");
  await expect(sensitive(page)).toBeChecked();
  await expect(page.getByText(en["sensitive.suggested"])).toBeVisible();
  await sensitive(page).click();
  await name.fill("HIV infection, treated");
  await expect(sensitive(page)).not.toBeChecked();
  await save(page);
  await expect(heading(page, "HIV infection, treated")).toBeVisible();
  expect(await rows(email, CONDITIONS)).toMatchObject([{ sensitivity: "standard" }]);
});

test("where the clock has 24 hours, so does the form", async ({ page }) => {
  const email = "clock-24@example.com";
  await signUp(page, email);
  await page.goto("/me/profile");
  await page.getByLabel("Country").selectOption("United Kingdom");
  await save(page);
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.goto("/records/visits/new");
  await fillLeast(page, VISITS);
  const began = page.getByRole("group", { name: "When it is, or when it began" });
  await expect(began.getByLabel("AM or PM")).toHaveCount(0);
  await began.getByLabel("Year").fill("2025");
  await began.getByLabel("Month").selectOption("March");
  await began.getByLabel("Day").fill("4");
  await began.getByLabel("Hour").fill("23");
  await began.getByLabel("Minute").fill("30");
  await save(page);
  await expect(main(page)).toContainText("4 March 2025 at 23:30");
  // A change of the minutes alone keeps the hour.
  await main(page).getByRole("link", { name: "Change" }).click();
  await expect(began.getByLabel("Hour")).toHaveValue("23");
  await began.getByLabel("Minute").fill("45");
  await expect(began.getByLabel("Hour")).toHaveValue("23");
  await save(page);
  await expect(main(page)).toContainText("4 March 2025 at 23:45");
});

test("changes of the first one that aren't saved are not replaced unseen", async ({ page }) => {
  const email = "two-drafts@example.com";
  await signUp(page, email);
  await page.goto("/records/conditions/new");
  await fillLeast(page, CONDITIONS);
  await loseAnswer(page, "POST", "health/conditions");
  await save(page);
  await expect(alert(page)).toHaveText(en["form.unsure"]);
  await page.unrouteAll();
  const [first] = await rows(email, CONDITIONS);

  // They find it in the list and begin to change it there.
  await page.getByRole("link", { name: "All conditions" }).click();
  await main(page).getByRole("link", { name: "Testitis" }).click();
  await main(page).getByRole("link", { name: "Change" }).click();
  await expect(heading(page, "Change a condition")).toBeVisible();
  const notes = page.getByLabel("Notes");
  await notes.fill("Earlier changes");
  const backToNew = async () => {
    await page.getByRole("link", { name: "All conditions" }).click();
    await page.getByRole("link", { name: "Add a condition" }).click();
  };
  await backToNew();
  await notes.fill("Typed here");
  const ask = async () => {
    await save(page);
    await expect(question(page)).toBeFocused();
    await settled(page);
    await button(page, "Change that one").click();
    const which = page.getByRole("heading", { name: en["form.twoDrafts.title"] });
    await expect(which).toBeFocused();
    await settled(page);
  };
  await ask();
  await button(page, "Back").click();
  await expect(question(page)).toBeFocused();
  await settled(page);
  await button(page, "Change that one").click();
  await settled(page);

  // The earlier ones: both are still there.
  await button(page, "Go to the earlier changes").click();
  await expect(page).toHaveURL(new RegExp(`${first?.id}/edit$`));
  await expect(notes).toHaveValue("Earlier changes");
  await backToNew();
  await expect(notes).toHaveValue("Typed here");

  await ask();
  await button(page, "Use what I typed here").click();
  await expect(page).toHaveURL(new RegExp(`${first?.id}/edit$`));
  await expect(notes).toHaveValue("Typed here");
  await save(page);
  await expect(heading(page, "Testitis")).toBeVisible();
  expect(await rows(email, CONDITIONS)).toMatchObject([{ id: first?.id, notes: "Typed here" }]);
});

/** Chooses another country while the page stays, and comes back to the new visit. */
async function moveTo(page: Page, country: string) {
  await page.getByRole("navigation").getByRole("link", { name: "Me", exact: true }).click();
  await main(page).locator('a[href="/me/profile"]').click();
  await page.getByLabel("Country").selectOption(country);
  await save(page);
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "Records", exact: true }).click();
  await main(page).locator('a[href="/records/visits"]').click();
  await page.getByRole("link", { name: "Add a visit" }).click();
  await expect(heading(page, "Add a visit")).toBeVisible();
}

test("a time that goes on with another clock is never guessed", async ({ page }) => {
  const email = "two-clocks@example.com";
  await signUp(page, email);
  await page.goto("/records/visits/new");
  await moveTo(page, "United Kingdom");
  await fillLeast(page, VISITS);
  const began = page.getByRole("group", { name: "When it is, or when it began" });
  const [hour, minute, half] = ["Hour", "Minute", "AM or PM"].map((name) =>
    began.getByLabel(name, { exact: true }),
  ) as [Locator, Locator, Locator];
  await began.getByLabel("Year").fill("2025");
  await began.getByLabel("Month").selectOption("March");
  await began.getByLabel("Day").fill("4");
  const asksFor = async (field: Locator) => {
    await save(page);
    await expect(began.getByRole("alert")).toHaveText(en["date.notWhole"]);
    await expect(field).toBeFocused();
    expect(await rows(email, VISITS)).toEqual([]);
  };

  // Without an hour nobody knows which half of the day it is.
  await minute.fill("30");
  await moveTo(page, "United States");
  await hour.fill("11");
  await expect(half).toHaveValue("");
  await asksFor(half);
  // Nor on a clock with 24 hours what this 11 is.
  await moveTo(page, "United Kingdom");
  await expect(minute).toHaveValue("30");
  await expect(hour).toHaveValue("");
  await asksFor(hour);

  // All of it is known: the same time, as the other clock says it.
  await hour.fill("23");
  await moveTo(page, "United States");
  await expect(hour).toHaveValue("11");
  await expect(half).toHaveValue("pm");
  await hour.fill("10");
  await save(page);
  await expect(main(page)).toContainText("March 4, 2025 at 10:30 PM");
});

/** Keeps the first request of this kind for one record waiting, until `release`. */
async function hold(page: Page, method: string, id: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let seen = () => {};
  const asked = new Promise<void>((resolve) => (seen = resolve));
  let isFirst = true;
  await page.route(
    ({ pathname }) => pathname.endsWith(`/conditions/${id}`),
    async (route) => {
      if (route.request().method() !== method || !isFirst) return route.fallback();
      isFirst = false;
      seen();
      await released;
      await route.continue();
    },
  );
  return { asked, release: () => release() };
}

/** Opens the form of the saved condition through the list. */
async function openSaved(page: Page) {
  await page.getByRole("link", { name: "All conditions" }).click();
  await main(page).getByRole("link", { name: "Testitis" }).click();
  await main(page).getByRole("link", { name: "Change" }).click();
  await expect(heading(page, "Change a condition")).toBeVisible();
}

/** The form for a new one, with other notes than those that were saved. */
async function askAboutFirst(page: Page, email: string): Promise<string> {
  await signUp(page, email);
  await page.goto("/records/conditions/new");
  await fillLeast(page, CONDITIONS);
  await loseAnswer(page, "POST", "health/conditions");
  await save(page);
  await expect(alert(page)).toHaveText(en["form.unsure"]);
  await page.unrouteAll();
  await page.getByLabel("Notes").fill("Typed here");
  await save(page);
  await expect(question(page)).toBeFocused();
  await settled(page);
  const [first] = await rows(email, CONDITIONS);
  return String(first?.id);
}

test("what they type in the first one while it is looked up stays", async ({ page }) => {
  const id = await askAboutFirst(page, "late-look@example.com");
  const notes = page.getByLabel("Notes");
  const late = await hold(page, "GET", id);
  await button(page, "Change that one").click();
  await late.asked;
  await openSaved(page);
  await notes.fill("Typed meanwhile");
  late.release();
  await expect(button(page, "Close this message")).toBeVisible();
  await expect(notes).toHaveValue("Typed meanwhile");
  await expect(news(page)).toContainText(en["left.record.savedAlready"]);
  // The other text is still there too, and the question is asked.
  await news(page).getByRole("link", { name: "Go to your record" }).click();
  await expect(heading(page, "Add a condition")).toBeVisible();
  await expect(notes).toHaveValue("Typed here");
  await save(page);
  await expect(question(page)).toBeFocused();
  await settled(page);
  await button(page, "Change that one").click();
  await expect(page.getByRole("heading", { name: en["form.twoDrafts.title"] })).toBeFocused();
  await settled(page);

  // They agreed to replace what was there then, not what they typed since.
  const again = await hold(page, "GET", id);
  await button(page, "Use what I typed here").click();
  await again.asked;
  await openSaved(page);
  await notes.fill("Typed later still");
  again.release();
  await expect(news(page)).toContainText(en["left.record.savedAlready"]);
  await expect(notes).toHaveValue("Typed later still");
});

/**
 * Saves changes of the first one, which the API doesn't get yet. Meanwhile, "Typed here" takes
 * their place in its form.
 */
async function replaceWhileSaving(page: Page, email: string) {
  const id = await askAboutFirst(page, email);
  const notes = page.getByLabel("Notes");
  await openSaved(page);
  await notes.fill("Earlier changes");
  const late = await hold(page, "PATCH", id);
  await save(page);
  await late.asked;
  await page.getByRole("link", { name: "All conditions" }).click();
  await page.getByRole("link", { name: "Add a condition" }).click();
  await save(page);
  await expect(question(page)).toBeFocused();
  await settled(page);
  await button(page, "Change that one").click();
  await settled(page);
  await button(page, "Use what I typed here").click();
  await expect(page).toHaveURL(new RegExp(`${id}/edit$`));
  await expect(notes).toHaveValue("Typed here");
  return { id, notes, release: late.release };
}

test("what takes the place of a change that is being saved stays", async ({ page }) => {
  const { notes, release } = await replaceWhileSaving(page, "late-save@example.com");
  release();
  await expect(news(page)).toContainText(en["left.record.saved"]);
  await expect(notes).toBeEnabled();
  await expect(notes).toHaveValue("Typed here");
});

test("it stays too if the change is refused, because the record was changed elsewhere", async ({
  page,
  context,
}) => {
  const email = "late-conflict@example.com";
  const { id, notes, release } = await replaceWhileSaving(page, email);
  const other = await context.newPage();
  await other.goto(`/records/conditions/${id}/edit`);
  await other.getByLabel("Name", { exact: true }).fill("Otheritis");
  await save(other);
  await expect(heading(other, "Otheritis")).toBeVisible();

  release();
  await expect(news(page)).toContainText(en["left.record.changed"]);
  await expect(notes).toBeEnabled();
  await expect(notes).toHaveValue("Typed here");
  expect(await rows(email, CONDITIONS)).toMatchObject([{ name: "Otheritis", notes: null }]);
  // Nor is what came from elsewhere overwritten by it, unseen.
  await save(page);
  await expect(alert(page)).toHaveText(en["form.changedElsewhere"]);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Otheritis");
  await expect(notes).toHaveValue("Typed here");
  await save(page);
  await expect(heading(page, "Otheritis")).toBeVisible();
  expect(await rows(email, CONDITIONS)).toMatchObject([{ name: "Otheritis", notes: "Typed here" }]);
});

test("it stays too if the record is gone by then", async ({ page, context }) => {
  const email = "late-gone@example.com";
  const { id, notes, release } = await replaceWhileSaving(page, email);
  const other = await context.newPage();
  await other.goto(`/records/conditions/${id}`);
  await button(other, "Remove").click();
  await settled(other);
  await button(other, "Remove it for good").click();
  await expect(heading(other, "Conditions")).toBeVisible();

  release();
  await expect(news(page)).toContainText(en["left.record.changed"]);
  await expect(notes).toBeEnabled();
  await expect(notes).toHaveValue("Typed here");
  await save(page);
  await expect(alert(page)).toHaveText(en["form.gone"]);
  await expect(notes).toHaveValue("Typed here");
  expect(await rows(email, CONDITIONS)).toEqual([]);
});

test("what they type while the record is being removed stays", async ({ page }) => {
  const email = "late-removal@example.com";
  await signUp(page, email);
  const id = await imported(email, CONDITIONS, { name: "Testitis", source: "manual" });
  await page.goto(`/records/conditions/${id}`);
  await button(page, "Remove").click();
  await settled(page);
  const late = await hold(page, "DELETE", id);
  await button(page, "Remove it for good").click();
  await late.asked;
  await openSaved(page);
  await page.getByLabel("Notes").fill("Typed meanwhile");
  late.release();
  await expect(news(page)).toContainText(en["left.removal.done"]);
  await expect(page.getByLabel("Notes")).toHaveValue("Typed meanwhile");
  await save(page);
  await expect(alert(page)).toHaveText(en["form.gone"]);
  await expect(page.getByLabel("Notes")).toHaveValue("Typed meanwhile");
});
