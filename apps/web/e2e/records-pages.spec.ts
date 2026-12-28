// The pages for each kind of health record: lists, adding, correcting and removing. The
// requests go to the real API, and what is stored is read from its database.

import { en } from "@familia/copy";
import { expect } from "@playwright/test";

import { WEB } from "../playwright.config";

import { control, settled, signUp, test } from "./people";
import {
  ALLERGIES,
  CONDITIONS,
  fillLeast,
  group,
  heading,
  imported,
  KINDS,
  loseAnswer,
  main,
  MEDICATIONS,
  news,
  open,
  type Row,
  rows,
  save,
  sensitive,
  VACCINES,
  VISITS,
} from "./record-kinds";

test.use({ viewport: { width: 375, height: 800 } });

for (const kind of KINDS) {
  const { path, one, name, choose, shown } = kind;

  test(`${path}: added with the least, corrected and removed`, async ({ page }) => {
    const email = `whole-${path}@example.com`;
    await signUp(page, email);
    await page.goto(`/records/${path}`);
    await expect(main(page)).toContainText(en[`${path}.none`]);
    await main(page)
      .getByRole("link", { name: en[`${path}.add`] })
      .click();
    await expect(heading(page, en[`${path}.add`])).toBeFocused();

    // Nothing is filled in or chosen for them.
    for (const box of await main(page).getByRole("textbox").all())
      await expect(box).toHaveValue("");
    for (const box of await main(page).getByRole("combobox").all()) {
      await expect(box).toHaveValue("");
    }
    await expect(sensitive(page)).not.toBeChecked();

    // It says what is missing, and goes there.
    await save(page);
    const first = page.getByLabel((name ?? choose)?.label ?? "", { exact: true });
    await expect(first).toBeFocused();
    await expect(first).toHaveAttribute("aria-invalid", "true");
    if (name && choose) {
      await first.fill(name.value);
      await save(page);
      await expect(page.getByLabel(choose.label, { exact: true })).toBeFocused();
    }

    await fillLeast(page, kind);
    await save(page);
    await expect(heading(page, shown)).toBeFocused();
    await expect(news(page)).toHaveText(/Your record is saved\./);

    // Stored: what they said, and that the status is not known. Nothing else.
    const [row] = await rows(email, kind);
    expect(row).toMatchObject({
      ...(name && { [name.column]: name.value }),
      ...(choose && { [choose.column]: choose.value }),
      ...{ status: "unknown", sensitivity: "standard", sensitivityChosen: true, source: "manual" },
    });
    for (const [column, value] of Object.entries(row ?? {})) {
      if (/notes|reason|severity$|reaction|Date$|onset|At$|Time$|Name$|location|lot/.test(column)) {
        if (!/createdAt|updatedAt|Precision/.test(column)) expect(value, column).toBeNull();
      }
    }
    // The page shows what is known, without rows for what is not.
    await expect(main(page)).toContainText("You added it");
    await expect(main(page)).toContainText(en[`record.notKnown.${path}`]);
    for (const unsaid of ["Notes", "When it began", "How severe it is", "Not answered", "null"]) {
      await expect(main(page)).not.toContainText(unsaid);
    }

    // Among the current ones, marked. Nobody can say that of a vaccine or a visit.
    await page.goto(`/records/${path}`);
    await expect(group(page, kind.unsaid)).toContainText(kind.mark);
    await expect(group(page, kind.over.heading)).toHaveCount(0);

    // Corrected: the same form, with what is known.
    await open(page, kind);
    await main(page).getByRole("link", { name: "Change" }).click();
    await expect(heading(page, en[`${path}.edit`])).toBeFocused();
    if (name) await expect(page.getByLabel(name.label, { exact: true })).toHaveValue(name.value);
    await page.getByLabel(kind.status).selectOption(kind.over.option);
    await page.getByLabel("Notes").fill("Only a test");
    await save(page);
    await expect(heading(page, shown)).toBeFocused();
    await expect(main(page)).toContainText("Only a test");
    await expect(main(page)).toContainText(kind.over.option);
    expect(await rows(email, kind)).toMatchObject([
      { id: row?.id, status: kind.over.value, notes: "Only a test" },
    ]);
    await page.goto(`/records/${path}`);
    await expect(group(page, kind.over.heading)).toContainText(shown);
    await expect(group(page, kind.now.heading)).not.toContainText(shown);
    await expect(main(page)).not.toContainText(kind.mark);

    // Removed, once they have said so.
    await open(page, kind);
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    const question = page.getByRole("heading", { name: "Remove this record?" });
    await expect(question).toBeFocused();
    await expect(main(page)).toContainText("This can't be undone.");
    await page.getByRole("button", { name: "Keep it" }).focus();
    await settled(page);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Remove", exact: true })).toBeFocused();
    expect(await rows(email, kind)).toHaveLength(1);

    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await settled(page);
    await page.getByRole("button", { name: "Remove it for good" }).click();
    await expect(heading(page, en[`${path}.title`])).toBeFocused();
    await expect(news(page)).toHaveText(/The record is removed\./);
    await expect(main(page)).toContainText(en[`${path}.none`]);
    expect(await rows(email, kind)).toEqual([]);
  });

  test(`${path}: what is typed is still there after looking at the list`, async ({ page }) => {
    await signUp(page, `typed-${path}@example.com`);
    await page.goto(`/records/${path}/new`);
    await page.getByLabel("Notes").fill("Half a thought");
    await page.getByRole("link", { name: en[`${path}.all`] }).click();
    await expect(heading(page, en[`${path}.title`])).toBeVisible();
    await main(page)
      .getByRole("link", { name: en[`${path}.add`] })
      .click();
    await expect(page.getByLabel("Notes")).toHaveValue("Half a thought");
    // In no storage of the browser, and not in the address.
    const kept = await page.evaluate(
      () => JSON.stringify({ ...localStorage, ...sessionStorage }) + location.href,
    );
    expect(kept).not.toContain("Half");
  });

  test(`${path}: a sensitive one shows its name only once it is opened`, async ({ page }) => {
    const email = `hidden-${path}@example.com`;
    await signUp(page, email);
    await page.goto(`/records/${path}/new`);
    await fillLeast(page, kind);
    // The word list turns it on, letter by letter, where they can see it.
    const notes = page.getByLabel("Notes");
    await notes.pressSequentially("HI");
    await expect(sensitive(page)).not.toBeChecked();
    await notes.pressSequentially("V");
    await expect(sensitive(page)).toBeChecked();
    await expect(page.getByText(en["sensitive.suggested"])).toBeVisible();
    // Off is their choice, also while they type on.
    await sensitive(page).click();
    await notes.pressSequentially(" test, HIV");
    await expect(sensitive(page)).not.toBeChecked();
    await sensitive(page).click();
    await expect(sensitive(page)).toBeChecked();
    await page.getByLabel(kind.status).selectOption(kind.now.option);
    await save(page);
    await expect(heading(page, shown)).toBeVisible();
    // The page itself shows it. Its title and address and the news don't.
    await expect(page).toHaveTitle(new RegExp(`^${one} · `));
    await expect(news(page)).not.toContainText(shown);
    expect(await rows(email, kind)).toMatchObject([{ sensitivity: "sensitive" }]);

    await page.goto(`/records/${path}`);
    const link = main(page).getByRole("link", { name: en[`${path}.sensitive`] });
    await expect(link).toBeVisible();
    const html = await page.evaluate(() => document.documentElement.outerHTML);
    for (const secret of [name?.value ?? "Dentist", "HIV"]) expect(html).not.toContain(secret);
    await link.click();
    await expect(heading(page, shown)).toBeVisible();
    await expect(main(page)).toContainText("HIV");

    // Home only counts.
    await page.goto("/home");
    await expect(
      main(page).getByRole("link", { name: new RegExp(`^${en[`${path}.title`]} 1 `) }),
    ).toHaveAttribute("href", `/records/${path}`);
    await expect(main(page)).not.toContainText(shown);
    await expect(main(page)).not.toContainText("Sensitive");
  });

  test(`${path}: removed in another tab while it was open for a change`, async ({
    page,
    context,
  }) => {
    const email = `gone-${path}@example.com`;
    await signUp(page, email);
    const id = await imported(email, kind, {
      ...(name && { [name.column]: name.value }),
      ...(choose && { [choose.column]: choose.value }),
      ...{ source: "manual", status: kind.now.value },
    });
    await page.goto(`/records/${path}/${id}/edit`);
    await page.getByLabel("Notes").fill("Typed here");

    const other = await context.newPage();
    await other.goto(`/records/${path}/${id}`);
    await other.getByRole("button", { name: "Remove", exact: true }).click();
    await settled(other);
    await other.getByRole("button", { name: "Remove it for good" }).click();
    await expect(heading(other, en[`${path}.title`])).toBeVisible();

    await save(page);
    await expect(main(page).getByRole("alert")).toContainText(en["form.gone"]);
    await expect(page.getByLabel("Notes")).toHaveValue("Typed here");
    expect(await rows(email, kind)).toEqual([]);

    // It doesn't come back by itself. As a new one it does, with all that was there.
    await page.getByRole("button", { name: "Add it as a new record" }).click();
    await expect(heading(page, shown)).toBeVisible();
    const [row] = await rows(email, kind);
    expect(row).toMatchObject({ notes: "Typed here", status: kind.now.value });
    expect(row?.id).not.toBe(id);

    // The page of the old one leads on. Loaded anew, it can't know if there ever was one.
    await page.goto(`/records/${path}/${id}`);
    await expect(main(page)).toContainText(en["record.notFound"]);
    await expect(main(page)).not.toContainText("removed");
    await expect(main(page).getByRole("link", { name: en[`${path}.all`] })).toBeVisible();
  });

  test(`${path}: a lost answer makes no second copy`, async ({ page }) => {
    const email = `lost-${path}@example.com`;
    await signUp(page, email);
    await page.goto(`/records/${path}/new`);
    await fillLeast(page, kind);
    await loseAnswer(page, "POST", kind.apiPath);
    await save(page);
    await expect(main(page).getByRole("alert")).toHaveText(en["form.unsure"]);
    expect(await rows(email, kind)).toHaveLength(1);
    await page.unrouteAll();
    await save(page);
    await expect(heading(page, shown)).toBeVisible();
    expect(await rows(email, kind)).toHaveLength(1);
  });
}

test("a record that was changed in another tab is not overwritten unseen", async ({
  page,
  context,
}) => {
  const email = "changed-twice@example.com";
  await signUp(page, email);
  const id = await imported(email, MEDICATIONS, {
    ...{ name: "Testamol", status: "active", source: "manual", doseText: "10 mg" },
  });
  await page.goto(`/records/medications/${id}/edit`);
  await page.getByLabel("Notes").fill("Typed here");

  const other = await context.newPage();
  await other.goto(`/records/medications/${id}/edit`);
  await other.getByLabel("Dose").fill("20 mg");
  await save(other);
  await expect(heading(other, "Testamol")).toBeVisible();

  await save(page);
  await expect(main(page).getByRole("alert")).toHaveText(en["form.changedElsewhere"]);
  await expect(page.getByLabel("Dose")).toHaveValue("20 mg");
  await expect(page.getByLabel("Notes")).toHaveValue("Typed here");
  expect(await rows(email, MEDICATIONS)).toMatchObject([{ doseText: "20 mg", notes: null }]);
  await save(page);
  await expect(heading(page, "Testamol")).toBeVisible();
  expect(await rows(email, MEDICATIONS)).toMatchObject([
    { doseText: "20 mg", notes: "Typed here" },
  ]);
});

test("a lost answer to a change or a removal is not called a failure", async ({ page }) => {
  const email = "lost-change@example.com";
  await signUp(page, email);
  const id = await imported(email, CONDITIONS, { name: "Testitis", source: "manual" });
  await page.goto(`/records/conditions/${id}/edit`);
  await page.getByLabel("Notes").fill("Changed");
  await loseAnswer(page, "PATCH", "health/conditions");
  await save(page);
  await expect(main(page).getByRole("alert")).toHaveText(en["form.unsure"]);
  await page.unrouteAll();
  // It was saved, and is not mistaken for a change by someone else.
  await save(page);
  await expect(heading(page, "Testitis")).toBeVisible();
  expect(await rows(email, CONDITIONS)).toMatchObject([{ notes: "Changed" }]);

  const remove = async () => {
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await settled(page);
    await page.getByRole("button", { name: "Remove it for good" }).click();
  };
  // Removed, and only the answer is lost: it looks, and knows.
  await loseAnswer(page, "DELETE", "health/conditions");
  await remove();
  await expect(heading(page, "Conditions")).toBeVisible();
  await expect(news(page)).toContainText("The record is removed.");
  expect(await rows(email, CONDITIONS)).toEqual([]);
});

test("a double tap on Remove removes nothing", async ({ page }) => {
  const email = "double-tap@example.com";
  await signUp(page, email);
  const id = await imported(email, ALLERGIES, { allergen: "Testnuts", source: "manual" });
  await page.goto(`/records/allergies/${id}`);
  await page.getByRole("button", { name: "Remove", exact: true }).dblclick();
  // Also not where the new buttons are.
  const box = await page.getByRole("button", { name: "Remove it for good" }).boundingBox();
  await page.mouse.click((box?.x ?? 0) + 5, (box?.y ?? 0) + 5);
  await expect(page.getByRole("heading", { name: "Remove this record?" })).toBeVisible();
  expect(await rows(email, ALLERGIES)).toHaveLength(1);
});

test("a date is as exact as the person knows it", async ({ page }) => {
  const email = "exact@example.com";
  await signUp(page, email);
  await page.goto("/records/conditions/new");
  await page.getByLabel("Name", { exact: true }).fill("Testitis");
  const began = page.getByRole("group", { name: "When it began" });
  const ended = page.getByRole("group", { name: "When it ended" });
  await page.getByLabel("Do you have this now?").selectOption("No, it's over");

  // What can't be right is said beside the field.
  await began.getByLabel("Month").selectOption("March");
  await save(page);
  await expect(began.getByRole("alert")).toHaveText(en["date.yearNeeded"]);
  await expect(began.getByLabel("Year")).toBeFocused();
  await began.getByLabel("Year").fill("19");
  await save(page);
  await expect(began.getByRole("alert")).toHaveText(en["date.yearWrong"]);
  await began.getByLabel("Year").fill("2019");
  await ended.getByLabel("Year").fill("2018");
  await save(page);
  await expect(ended.getByRole("alert")).toHaveText(en["date.beforeStart"]);
  await ended.getByLabel("Year").fill("2019");
  await ended.getByLabel("Month").selectOption("February");
  await ended.getByLabel("Day").fill("30");
  await save(page);
  await expect(ended.getByRole("alert")).toHaveText(en["date.noSuchDay"]);
  // A year alone stays a year.
  await ended.getByLabel("Month").selectOption("");
  await ended.getByLabel("Day").fill("");
  await save(page);
  await expect(heading(page, "Testitis")).toBeVisible();
  await expect(main(page)).toContainText("March 2019");
  expect(await rows(email, CONDITIONS)).toMatchObject([
    { onsetDatePrecision: "month", resolvedDatePrecision: "year" },
  ]);

  // Going back to the form shows no more than that. "I don't know" takes it away.
  await main(page).getByRole("link", { name: "Change" }).click();
  await expect(ended.getByLabel("Year")).toHaveValue("2019");
  await expect(ended.getByLabel("Month")).toHaveValue("");
  await expect(ended.getByLabel("Day")).toHaveValue("");
  await ended.getByLabel("I don't know").check();
  await expect(ended.getByLabel("Year")).toHaveValue("");
  await save(page);
  await expect(heading(page, "Testitis")).toBeVisible();
  await expect(main(page)).not.toContainText("When it ended");
  expect(await rows(email, CONDITIONS)).toMatchObject([{ resolvedDate: null }]);
});

test("dates read as in the person's country", async ({ page, context }) => {
  const email = "country-dates@example.com";
  await signUp(page, email);
  const id = await imported(email, VACCINES, {
    ...{ name: "Testvax", source: "manual", administeredAt: "2021-06-14T00:00:00.000Z" },
  });
  await page.goto(`/records/vaccines/${id}`);
  await expect(main(page)).toContainText("June 14, 2021");
  await page.goto("/me/profile");
  await page.getByLabel("Country").selectOption("United Kingdom");
  await save(page);
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.goto(`/records/vaccines/${id}`);
  await expect(main(page)).toContainText("14 June 2021");
  const words =
    /\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d/;
  for (const path of ["/me/sessions", "/audit"]) {
    await page.goto(path);
    await expect(main(page)).toContainText(words);
    await expect(main(page)).not.toContainText(/\d\/\d/);
  }
  await context.close();
});

test("a visit keeps the time and offset that it was given with", async ({ browser }) => {
  const context = await browser.newContext({
    timezoneId: "America/Los_Angeles",
    extraHTTPHeaders: { "X-Forwarded-For": "10.7.7.7" },
  });
  const page = await context.newPage();
  const email = "visit-time@example.com";
  await page.goto(WEB);
  await signUp(page, email);
  // Late in the evening in New York, which is the next day in UTC.
  const id = await imported(email, VISITS, {
    ...{ type: "dental", status: "finished", reason: null },
    ...{ startTime: "2025-03-05T04:30:00.000Z", startOffsetMinutes: -300 },
  });
  await page.goto(`/records/visits/${id}`);
  await expect(main(page)).toContainText("March 4, 2025 at 11:30 PM (local time there)");
  // A change of something else leaves it alone.
  await main(page).getByRole("link", { name: "Change" }).click();
  const began = page.getByRole("group", { name: "When it is, or when it began" });
  await expect(began.getByLabel("Day")).toHaveValue("4");
  await expect(began.getByLabel("Hour")).toHaveValue("11");
  await expect(began.getByLabel("Minute")).toHaveValue("30");
  await expect(began.getByLabel("AM or PM")).toHaveValue("pm");
  await page.getByLabel("Notes").fill("Bring the letter");
  await save(page);
  await expect(heading(page, "Dentist")).toBeVisible();
  const before = { startTime: "2025-03-05T04:30:00.000Z", startOffsetMinutes: -300 };
  expect(await rows(email, VISITS)).toMatchObject([before]);
  // A corrected time is still the time there.
  await main(page).getByRole("link", { name: "Change" }).click();
  await began.getByLabel("Hour").fill("10");
  await began.getByLabel("Minute").fill("00");
  await save(page);
  await expect(heading(page, "Dentist")).toBeVisible();
  await expect(main(page)).toContainText("March 4, 2025 at 10:00 PM (local time there)");
  expect(await rows(email, VISITS)).toMatchObject([
    { startTime: "2025-03-05T03:00:00.000Z", startOffsetMinutes: -300 },
  ]);
  await context.close();
});

test("a record from elsewhere shows its source, and what it said before a change", async ({
  page,
}) => {
  const email = "from-elsewhere@example.com";
  await signUp(page, email);
  const id = await imported(email, MEDICATIONS, {
    ...{ name: "Testamol", doseValue: 50, doseUnit: "mcg", route: "oral", status: "active" },
    ...{ notes: "Take with water", sensitivity: "highly_sensitive" },
  });
  await page.goto("/records/medications");
  await expect(main(page)).toContainText("Sensitive medication");
  await expect(main(page)).not.toContainText("Testamol");
  await page.goto(`/records/medications/${id}`);
  await expect(main(page)).toContainText("From another health system");
  await expect(main(page)).toContainText("50 mcg");
  await expect(main(page)).not.toContainText("Before you changed it");

  await main(page).getByRole("link", { name: "Change" }).click();
  await page.getByLabel("Dose").fill("100 mcg");
  await page.getByLabel("Notes").fill("");
  await sensitive(page).click();
  await save(page);
  await expect(heading(page, "Testamol")).toBeVisible();
  await expect(main(page)).toContainText("100 mcg");
  await expect(main(page)).toContainText("Before you changed it: 50 mcg");
  await expect(main(page)).toContainText("Before you changed it: Take with water");
  await expect(main(page)).toContainText("changed by you");
  // Not the switch, and nothing in the words of the database.
  await expect(main(page)).not.toContainText(/highly|sensitivity|doseText|null/);
  await page.goto("/records/medications");
  await expect(main(page)).toContainText("changed by you");
});

test("what a source ruled out or didn't say is right in the list", async ({ page }) => {
  const email = "marks@example.com";
  await signUp(page, email);
  await imported(email, CONDITIONS, { name: "Ruled", verificationStatus: "refuted" });
  await imported(email, CONDITIONS, { name: "Unclear", status: "unknown" });
  await imported(email, CONDITIONS, { name: "Confirmed", verificationStatus: "confirmed" });
  await imported(email, VISITS, { type: "vision", status: "arrived" });
  await imported(email, VISITS, {
    ...{ type: "dental", status: "unknown", startTime: "2019-01-01T00:00:00.000Z" },
    startTimePrecision: "year",
  });
  await page.goto("/records/conditions");
  await expect(group(page, "Now")).toContainText("Confirmed");
  await expect(
    group(page, "Now").getByRole("listitem").filter({ hasText: "Unclear" }),
  ).toContainText("not known if you have it now");
  await expect(group(page, "Past")).toContainText("ruled out");
  await page.goto("/records/visits");
  await expect(group(page, "Coming up")).toContainText("Eye care");
  // A visit in 2019 is not coming up, whatever its status.
  await expect(group(page, "Past")).toContainText("Dentist");
  await expect(group(page, "Past")).toContainText("2019");
  await expect(main(page)).not.toContainText("January 1");
});

test("a paused medicine and a condition in remission are among the current ones, and say so", async ({
  page,
}) => {
  const email = "paused@example.com";
  await signUp(page, email);
  await imported(email, MEDICATIONS, { name: "Pausol", status: "paused" });
  await imported(email, CONDITIONS, { name: "Quietitis", status: "in_remission" });
  for (const [link, name, mark] of [
    ["Medications 1 now", "Pausol", "paused"],
    ["Conditions 1 now", "Quietitis", "in remission"],
  ] as const) {
    await page.goto("/home");
    await main(page).getByRole("link", { name: link, exact: true }).click();
    const item = group(page, "Now").getByRole("listitem").filter({ hasText: name });
    await expect(item).toContainText(mark);
    await expect(group(page, "Past")).toHaveCount(0);
  }
});

test("the place of a sensitive record in a list says nothing about it", async ({ page }) => {
  const email = "place@example.com";
  await signUp(page, email);
  for (const [name, hidden] of [["Diabetes"], ["Hepatitis", true], ["Hernia"]] as const) {
    await imported(email, CONDITIONS, {
      ...{ name, status: "active", sensitivity: hidden ? "sensitive" : "standard" },
    });
  }
  await page.goto("/records/conditions");
  await expect(group(page, "Now").getByRole("link")).toHaveText([
    /^Diabetes/,
    /^Hernia/,
    /^Sensitive condition/,
  ]);
});

test("what nobody knows of a vaccine or a visit is in a part of its own", async ({ page }) => {
  const email = "not-sure@example.com";
  await signUp(page, email);
  await imported(email, VACCINES, { name: "Had", status: "completed" });
  await imported(email, VACCINES, { name: "Unclear", status: "unknown" });
  await imported(email, VISITS, { type: "vision", status: "unknown" });
  await imported(email, VISITS, { type: "dental", status: "finished", reason: "Checkup" });
  await page.goto("/records/vaccines");
  await expect(group(page, "Vaccines you had")).not.toContainText("Unclear");
  await expect(group(page, "Not sure")).toContainText("Unclear");
  await page.goto("/records/visits");
  await expect(group(page, "Not sure")).toContainText("Eye care");
  await expect(group(page, "Coming up")).not.toContainText("Eye care");
  await expect(group(page, "Past")).toContainText("Reason: Checkup");
  // Home counts all that is in these lists.
  await page.goto("/home");
  for (const [link, count] of [
    ["Vaccines 2 on your list", 2],
    ["Visits 2 on your list", 2],
  ] as const) {
    await main(page).getByRole("link", { name: link, exact: true }).click();
    await expect(main(page).getByRole("listitem")).toHaveCount(count);
    await page.goBack();
  }
});

test("Home says of a vaccine that it was not given", async ({ page }) => {
  const email = "not-given@example.com";
  await signUp(page, email);
  await imported(email, VACCINES, { name: "Never", status: "not_done" });
  await page.goto("/home");
  await main(page).getByRole("link", { name: "Vaccines 1 not given", exact: true }).click();
  await expect(main(page).getByRole("listitem")).toHaveText([/^Never/]);
});

test("a source's words are plain, and only where they help", async ({ page }) => {
  const email = "source-words@example.com";
  await signUp(page, email);
  const add = (name: string, codeSystem: string) =>
    imported(email, CONDITIONS, {
      ...{ name, code: "123", codeSystem, verificationStatus: "unknown", status: "active" },
    });
  const ids = [
    await add("One", "http://snomed.info/sct"),
    await add("Two", "http://hl7.org/fhir/sid/icd-10-cm"),
    await add("Three", "https://codes.example/unknown"),
    // Its name in the address doesn't make it that system.
    await add("Four", "https://codes.example/not-icd-10"),
  ];
  await page.goto("/records/conditions");
  await expect(group(page, "Now")).toContainText("Three");
  await expect(main(page)).not.toContainText(/confirm/);
  for (const [i, code] of ["123 (SNOMED CT)", "123 (ICD-10-CM)", "123", "123"].entries()) {
    await page.goto(`/records/conditions/${ids.at(i)}`);
    await expect(main(page)).toContainText(en["record.confirmationNotKnown"]);
    await expect(main(page).getByText(code, { exact: true })).toBeVisible();
    await expect(main(page)).not.toContainText("http");
  }
});

test("the notice about records that were marked stays until it is closed", async ({ page }) => {
  const email = "was-marked@example.com";
  await signUp(page, email);
  await expect(page.getByText(en["sensitive.notice"])).toHaveCount(0);
  await control("marked-sensitive", email);
  for (const path of ["/home", "/records", "/home"]) {
    await page.goto(path);
    await expect(page.getByText(en["sensitive.notice"])).toBeVisible();
  }
  await page
    .locator("aside", { hasText: en["sensitive.notice"] })
    .getByRole("button", { name: "Close" })
    .click();
  await expect(page.getByText(en["sensitive.notice"])).toHaveCount(0);
  await expect
    .poll(async () => (JSON.parse(await control("account", email)) as Row).sensitiveNoticeAt)
    .toBeNull();
  await page.reload();
  await expect(heading(page, "Hello, Ada")).toBeVisible();
  await expect(page.getByText(en["sensitive.notice"])).toHaveCount(0);
});

test("the old addresses lead to the new pages", async ({ page }) => {
  await signUp(page, "old-addresses@example.com");
  for (const [from, to] of [
    ["/health", "/records/conditions"],
    ["/health?add=medication", "/records/conditions"],
    ["/vault", "/records/documents"],
  ] as const) {
    await page.goto(from);
    await expect(page).toHaveURL(`${WEB}${to}`);
  }
  for (const nothing of ["/records/anything", "/records/visits/1", "/records/visits/new/edit"]) {
    await page.goto(nothing);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en["page.notFoundTitle"]);
  }
});

test("without a connection, a form keeps its text and says why", async ({ page, context }) => {
  await signUp(page, "offline-record@example.com");
  await page.goto("/records/vaccines/new");
  await page.getByLabel("Name", { exact: true }).fill("Testvax");
  await context.setOffline(true);
  await save(page);
  await expect(main(page).getByRole("alert")).toHaveText(en["form.offline"]);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Testvax");
  await context.setOffline(false);
  await save(page);
  await expect(heading(page, "Testvax")).toBeVisible();
});

test("a form that is left while it saves says how it went", async ({ page }) => {
  const email = "left-record@example.com";
  await signUp(page, email);
  await page.goto("/records/conditions/new");
  await fillLeast(page, CONDITIONS);
  let answer = () => {};
  const waits = new Promise<void>((done) => (answer = done));
  await page.route("**/api/health/conditions", async (route) => {
    if (route.request().method() === "POST") await waits;
    await route.continue();
  });
  await save(page);
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(heading(page, "Hello, Ada")).toBeVisible();
  answer();
  await expect(news(page)).toContainText("Your record is saved.");
  // Where they are now is where they stay.
  await expect(page).toHaveURL(`${WEB}/home`);
  expect(await rows(email, CONDITIONS)).toHaveLength(1);
});
