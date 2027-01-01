// What someone answered is never replaced by something that they didn't see: not by a suggestion,
// not by an older tab, and not without a word. Each test compares with the database.

import { en } from "@familia/copy";
import { expect, type Locator, type Page } from "@playwright/test";

import { at, button, group, heading, inDatabase, open, press, rows } from "./health";
import { control, settled, signUp, test } from "./people";

const main = (page: Page) => page.getByRole("main");
const back = (page: Page) => page.getByRole("link", { name: "Back", exact: true }).click();
const alert = (page: Page | Locator) => page.getByRole("alert");
const answersOf = async (email: string) => (await inDatabase(email)).answers;
const organsOf = (page: Page) => group(page, "Which of these do you have?");
const cancer = (on: Page | Locator) => on.getByRole("group", { name: "Have you ever had cancer?" });
const nameBox = (on: Page | Locator) => on.getByLabel("Name", { exact: true });
const ticked = (part: Locator) =>
  part
    .locator("input:checked")
    .evaluateAll((all) => all.map((box) => box.closest("label")?.textContent));
/** What another tab saved, beside what stands in the form. */
const saved = (on: Page | Locator, text: string) =>
  on.getByRole("group", { name: `Saved now: ${text}`, exact: true });
const KEEP = "Keep what's in the form";
const TAKE = "Use what was saved";

test.describe("the sex at birth, changed twice", () => {
  const all = ["cervix", "uterus", "ovaries", "breasts"];
  const change = async (page: Page, email: string) => {
    await signUp(page, email);
    await open(page, 1);
    await page.getByLabel("Female", { exact: true }).check();
    await organsOf(page).getByLabel("Uterus").uncheck(); // she had surgery
    await press(page, "Continue");
    await at(page, 2);
    await open(page, 1);
    await page.getByLabel("Male", { exact: true }).check();
    await button(page, "Choose what usually fits").click();
    await page.getByLabel("Female", { exact: true }).check();
  };

  test("says that the organs were ticked for the other, and offers the saved ones", async ({
    page,
  }) => {
    const email = "sex-twice@example.com";
    await change(page, email);
    const organs = organsOf(page);
    await expect(organs.getByRole("status")).toHaveText(en["health.organs.kept"]);
    await expect(button(organs, "Choose what usually fits")).toHaveCount(0);
    await button(organs, "Use my saved answer").click();
    expect(await ticked(organs)).toEqual(["Cervix", "Ovaries", "Breasts"]);
    await expect(organs.getByRole("status")).toBeEmpty();
    await expect(organs.getByLabel("Cervix")).toBeFocused();
    await press(page, "Continue");
    await at(page, 2);
    expect(await inDatabase(email)).toMatchObject({
      sexAtBirth: "female",
      answers: { organs: { value: all.filter((one) => one !== "uterus") } },
    });
  });

  test("also if they take it back instead", async ({ page }) => {
    const email = "sex-taken-back@example.com";
    await change(page, email);
    await page.getByLabel("Male", { exact: true }).check();
    await button(group(page, "Sex at birth"), "Take my answer back").click();
    await expect(organsOf(page).getByRole("status")).toHaveText(en["health.organs.kept"]);
  });
});

test.describe("an answer that another tab saved meanwhile", () => {
  /** Two tabs on the same screen, of which the other one saves first. */
  async function twoTabs(
    page: Page,
    email: string,
    screen: number,
    first: (other: Page) => Promise<void>,
    second: () => Promise<void>,
  ) {
    await signUp(page, email);
    await open(page, screen);
    const other = await page.context().newPage();
    await open(other, screen);
    await first(other);
    await press(other, "Continue");
    await expect(other).not.toHaveURL(new RegExp(`/${screen}$`));
    await second();
    await press(page, "Continue");
  }
  const had = async (on: Page | Locator, name: string) => {
    await cancer(on).getByLabel("Yes, now or in the past").check();
    await nameBox(on).fill(name);
  };

  test("joins the kinds of cancer", async ({ page }) => {
    const email = "joins-cancers@example.com";
    await twoTabs(
      page,
      email,
      6,
      (other) => had(other, "Melanoma"),
      () => had(page, "Thyroid"),
    );
    await expect(alert(main(page))).toHaveText(en["health.changedSince"]);
    await expect(nameBox(page)).toHaveValue("Melanoma");
    await expect(page.getByLabel("Another kind")).toHaveValue("Thyroid");
    await press(page, "Continue");
    await at(page, 7);
    expect((await answersOf(email)).hadCancer).toMatchObject({
      value: { had: true, which: ["Melanoma", "Thyroid"] },
    });
  });

  test("stands beside a No, also in Me, until they choose", async ({ page, context }) => {
    const email = "no-or-melanoma@example.com";
    await signUp(page, email);
    await page.goto("/me/health");
    const part = page.getByRole("region", { name: "Cancer and genes" });
    await button(part, "Show: Cancer and genes").click();
    await button(part, "Answer: Cancer and genes").click();
    await settled(page);
    const other = await context.newPage();
    await open(other, 6);
    await had(other, "Melanoma");
    await press(other, "Continue");
    await at(other, 7);

    await cancer(part).getByLabel("No", { exact: true }).check();
    await button(part, "Save").click();
    const there = saved(part, "Yes, now or in the past: Melanoma");
    await expect(there).toBeVisible();
    // Saving again is no way around it.
    await settled(page);
    await button(part, "Save").click();
    await expect(there.getByRole("alert")).toHaveText(en["form.clash.choose"]);
    await expect(button(there, KEEP)).toBeFocused();
    expect((await answersOf(email)).hadCancer).toMatchObject({ value: { which: ["Melanoma"] } });
    await settled(page);
    await button(there, TAKE).click();
    await expect(there).toHaveCount(0);
    await expect(nameBox(part)).toHaveValue("Melanoma");
    await settled(page);

    await cancer(part).getByLabel("No", { exact: true }).check();
    await settled(page);
    await button(part, "Save").click();
    await expect(part.getByText("Saved.")).toBeVisible();
    expect((await answersOf(email)).hadCancer).toMatchObject({ value: { had: false } });
  });

  test("stands beside every answer of the basics", async ({ page }) => {
    const email = "all-the-basics@example.com";
    await twoTabs(
      page,
      email,
      1,
      async (other) => {
        await other.getByLabel("Intersex").check();
        await organsOf(other).getByLabel("Ovaries").check();
        await group(other, "Height").getByLabel("I don't know").check();
        await group(other, "Weight").getByLabel("Pounds").fill("150");
      },
      async () => {
        await page.getByLabel("Male", { exact: true }).check();
        await organsOf(page).getByLabel("Prostate").uncheck();
        await organsOf(page).getByLabel("Breasts").check();
        await group(page, "Height").getByLabel("Feet").fill("6");
        await group(page, "Weight").getByLabel("Pounds").fill("160");
      },
    );
    for (const [text, choice] of [
      ["Intersex", KEEP],
      ["Ovaries", TAKE],
      ["I don't know", TAKE],
      ["150 lb", KEEP],
    ] as const) {
      await settled(page);
      await button(saved(page, text), choice).click();
      await expect(saved(page, text)).toHaveCount(0);
    }
    await press(page, "Continue");
    await at(page, 2);
    expect(await inDatabase(email)).toMatchObject({
      sexAtBirth: "male",
      answers: {
        organs: { value: ["ovaries"] },
        heightCm: { state: "unknown" },
        weightKg: { typed: { value: 160 } },
      },
    });
  });

  test("stands beside a sex at birth alone, which has no date", async ({ page }) => {
    const email = "sex-two-tabs@example.com";
    await twoTabs(
      page,
      email,
      1,
      (other) => other.getByLabel("Intersex").check(),
      () => group(page, "Sex at birth").getByLabel("I don't know").check(),
    );
    await expect(saved(page, "Intersex")).toBeVisible();
    expect(await inDatabase(email)).toMatchObject({ sexAtBirth: "intersex" });
  });

  test("stands beside details, a gene and a statement", async ({ page }) => {
    const email = "details-genes@example.com";
    const smokes = async (on: Page, perDay: string) => {
      await on.getByLabel("I do now").check();
      await on.getByLabel("About how many cigarettes a day?").last().fill(perDay);
    };
    await twoTabs(
      page,
      email,
      5,
      async (other) => {
        await smokes(other, "10");
        await other.getByLabel("For about how many years?").last().fill("5");
      },
      () => smokes(page, "20"),
    );
    const there = main(page).getByRole("group", { name: "Saved now:" });
    await expect(there).toContainText("About 10 a day");
    await expect(there).toContainText("About 5 years");
    await expect(page.getByLabel("For about how many years?").last()).toHaveValue("5");
    await settled(page);
    await button(there, KEEP).click();
    await press(page, "Continue");
    await at(page, 6);
    expect((await answersOf(email)).smoking).toMatchObject({ value: { perDay: 20, years: 5 } });

    const gene = (on: Page) => group(on, /gene change/);
    const other = await page.context().newPage();
    await open(other, 6);
    await gene(other).getByLabel("Yes", { exact: true }).check();
    await other.getByLabel("Which one?").last().fill("BRCA2");
    await press(other, "Continue");
    await at(other, 7);
    await gene(page).getByLabel("No, a test found none").check();
    await press(page, "Continue");
    await expect(saved(page, "Yes: BRCA2")).toBeVisible();

    await open(page, 7);
    await open(other, 7);
    await other.getByLabel("I'd rather not say").check();
    await press(other, "Continue");
    await expect(heading(other, "That's it for now")).toBeVisible();
    await page.getByLabel("None that I know of").check();
    await press(page, "Continue");
    await expect(saved(page, "I'd rather not say")).toBeVisible();
    const { riskGene, familyHistoryNone } = await answersOf(email);
    expect(riskGene).toMatchObject({ value: { which: { name: "BRCA2" } } });
    expect(familyHistoryNone).toMatchObject({ state: "declined" });
  });

  test("is seen too when they come back to what they had begun", async ({ page, context }) => {
    const email = "comes-back-health@example.com";
    await signUp(page, email);
    await page.goto("/me/health");
    const part = page.getByRole("region", { name: "Smoking" });
    await button(part, "Answer: Smoking").click();
    await settled(page);
    await part.getByLabel("Never").check();
    const nav = page.getByRole("navigation");
    await nav.getByRole("link", { name: "Home", exact: true }).click();
    await expect(heading(page, "Hello, Ada")).toBeVisible();
    const other = await context.newPage();
    await open(other, 5);
    await other.getByLabel("I do now").check();
    await press(other, "Continue");
    await at(other, 6);
    // The page loads what is saved now, with their own answer still in the form.
    await nav.getByRole("link", { name: "Me", exact: true }).click();
    await main(page).locator('a[href="/me/health"]').click();
    await button(part, "Change: Smoking").click();
    await expect(part.getByLabel("Never")).toBeChecked();
    await expect(saved(part, "I do now")).toBeVisible();
    await settled(page);
    await button(part, "Save").click();
    await expect(alert(part)).toHaveText(en["form.clash.choose"]);
    expect((await answersOf(email)).smoking).toMatchObject({ value: { status: "current" } });
  });
});

test.describe("'Yes, I'll add them' and then one that is over", () => {
  test("is enough on each screen", async ({ page }) => {
    const email = "only-past@example.com";
    await signUp(page, email);
    const over = async () => {
      await page.getByLabel("Do you have this now?").selectOption("No, it's over");
      await press(page, "Save");
      await expect(page.getByText(en["health.records.added"])).toBeVisible();
      await expect(main(page).locator("input:checked")).toHaveCount(0);
      await expect(main(page)).toContainText("In your records, but not as something current");
      await press(page, "Continue");
    };
    await open(page, 4);
    await page.getByLabel("Yes, I'll add my conditions").click();
    await settled(page);
    await nameBox(page).fill("Breast cancer");
    await over();
    await at(page, 5);
    expect(await rows(email, "condition")).toMatchObject([
      { name: "Breast cancer", status: "resolved" },
    ]);
    expect(await inDatabase(email)).toMatchObject({ answers: {}, seenScreens: [4] });

    // It counts as answered, so nobody is sent back to it as skipped.
    await page.goto("/me/health");
    await expect(main(page)).toContainText("You've answered 1 of 7 parts.");
    const part = page.getByRole("region", { name: "Conditions" });
    await expect(part).toContainText(en["health.records.onlyPast"]);
    await expect(part).not.toContainText("Not answered");
    await expect(button(part, "Change: Conditions")).toBeVisible();
  });

  test("the same for an allergy and a medication, also in Me", async ({ page }) => {
    const email = "only-past-me@example.com";
    await signUp(page, email);
    await page.goto("/me/health");
    for (const [title, yes, name, kind, no] of [
      ["Allergies", "Yes, I'll add my allergies", "What you're allergic to", "allergy", "inactive"],
      ["Medications", "Yes, I'll add what I take", "Name", "medication", "stopped"],
    ] as const) {
      const part = page.getByRole("region", { name: title });
      await button(part, `Answer: ${title}`).click();
      await settled(page);
      await part.getByLabel(yes).click();
      await settled(page);
      await part.getByLabel(name, { exact: true }).fill("Penicillin");
      if (kind === "allergy") await part.getByLabel("Type").selectOption({ index: 1 });
      await part.getByLabel(/^Do you (have|take) this now/).selectOption(no);
      await button(part, "Save").click();
      await expect(part.getByText(en["health.records.added"])).toBeVisible();
      await settled(page);
      await button(part, "Save").click();
      await expect(part.getByText("Saved.")).toBeVisible();
      expect(await rows(email, kind)).toHaveLength(1);
    }
    expect(await answersOf(email)).toEqual({});
  });

  test("but not one that was there before", async ({ page }) => {
    const email = "past-before@example.com";
    await signUp(page, email);
    await control("import", email, {
      kind: "condition",
      fields: JSON.stringify({ name: "Asthma", status: "resolved" }),
    });
    await open(page, 4);
    await page.getByLabel("Yes, I'll add my conditions").click();
    await press(page, "Back");
    await expect(page.getByLabel("Yes, I'll add my conditions")).toBeChecked();
    await press(page, "Continue");
    await expect(alert(main(page))).toHaveText(en["health.conditions.addOne"]);
  });
});

test("what is in the records says if it is paused or in remission", async ({ page }) => {
  const email = "marks-in-questions@example.com";
  await signUp(page, email);
  for (const [kind, name, status] of [
    ["condition", "Asthma", "in_remission"],
    ["medication", "Ibuprofen", "paused"],
    ["medication", "Metformin", "active"],
  ]) {
    await control("import", email, { kind, fields: JSON.stringify({ name, status }) });
  }
  const line = (name: string) => main(page).getByRole("listitem").filter({ hasText: name });
  await open(page, 4);
  await expect(main(page)).toContainText(en["health.records.now"]);
  await expect(line("Asthma")).toContainText(en["record.status.in_remission"]);
  await page.goto("/me/health");
  await button(page, "Change: Medications").click();
  await expect(line("Ibuprofen")).toContainText(en["record.status.paused"]);
  await expect(line("Metformin")).not.toContainText(en["record.status.paused"]);
});

test.describe("'Save and finish later' with a problem on another screen", () => {
  test("says there what is wrong", async ({ page }) => {
    const email = "says-why@example.com";
    await signUp(page, email);
    await open(page, 5);
    await page.getByLabel("I do now").check();
    const perDay = page.getByLabel("About how many cigarettes a day?").last();
    await perDay.fill("many");
    await back(page);
    await at(page, 4);
    await press(page, "Finish later");
    await press(page, "Save and finish later");
    await at(page, 5);
    await expect(alert(main(page))).toHaveText("Write a whole number from 1 to 200.");
    await expect(perDay).toBeFocused();
    expect(await answersOf(email)).toEqual({});
    await perDay.fill("10");
    await expect(alert(main(page))).toHaveCount(0);
    await press(page, "Continue");
    await at(page, 6);
    expect((await answersOf(email)).smoking).toMatchObject({ value: { perDay: 10 } });
  });

  test("shows there what another tab saved", async ({ page, context }) => {
    const email = "clash-elsewhere@example.com";
    await signUp(page, email);
    await open(page, 5);
    await page.getByLabel("Never").check();
    await back(page);
    await at(page, 4);
    const other = await context.newPage();
    await open(other, 5);
    await other.getByLabel("I do now").check();
    await press(other, "Continue");
    await at(other, 6);
    await press(page, "Finish later");
    await press(page, "Save and finish later");
    await at(page, 5);
    await expect(saved(page, "I do now")).toBeVisible();
    await expect(button(saved(page, "I do now"), KEEP)).toBeFocused();
    expect((await answersOf(email)).smoking).toMatchObject({ value: { status: "current" } });
  });
});

test.describe("with a wrong clock on the device", () => {
  /** Only the date is wrong: time goes on as fast as ever. */
  const setYear = (page: Page, year: number) =>
    page.addInitScript((to) => {
      const Real = Date;
      const shift = Real.UTC(to, 5, 1) - Real.now();
      window.Date = new Proxy(Real, {
        construct: (target, given) =>
          Reflect.construct(target, given.length ? given : [Real.now() + shift]) as Date,
        get: (target, key) =>
          key === "now" ? () => Real.now() + shift : (Reflect.get(target, key) as unknown),
      });
    }, year);
  const years = (page: Page) => page.getByLabel("For about how many years?").last();
  const stopped = (page: Page) => group(page, "When did you stop?").getByLabel("Year");

  test("that is behind, true answers are saved", async ({ page }) => {
    const email = "clock-behind@example.com";
    await signUp(page, email); // born in 1985
    await setYear(page, 2000);
    await open(page, 5);
    await page.getByLabel("I used to").check();
    await years(page).fill("20");
    await stopped(page).fill("2015");
    await press(page, "Continue");
    await at(page, 6);
    expect((await answersOf(email)).smoking).toMatchObject({
      value: { years: 20, stopped: { value: "2015" } },
    });
  });

  test("that is ahead, it says what can't be, also from another screen", async ({ page }) => {
    const email = "clock-ahead@example.com";
    await signUp(page, email);
    await setYear(page, 2099);
    await open(page, 5);
    await page.getByLabel("I used to").check();
    await years(page).fill("90");
    await press(page, "Continue");
    await expect(alert(main(page))).toHaveText(en["health.smoking.yearsImpossible"]);
    await expect(years(page)).toBeFocused();
    await back(page);
    await at(page, 4);
    await press(page, "Finish later");
    await press(page, "Save and finish later");
    await at(page, 5);
    await expect(alert(main(page))).toHaveText(en["health.smoking.yearsImpossible"]);
    await expect(years(page)).toBeFocused();

    await years(page).fill("20");
    await stopped(page).fill("2090");
    await press(page, "Continue");
    await expect(alert(main(page))).toHaveText(en["date.future"]);
    await expect(stopped(page)).toBeFocused();
    expect(await answersOf(email)).toEqual({});
  });
});

test("what was said about all relatives doesn't go without a word", async ({ page }) => {
  const email = "relatives-a-word@example.com";
  await signUp(page, email);
  const add = async () => {
    await press(page, "Add someone");
    await page.getByLabel("Who had it?").selectOption("Mother");
    await page.getByLabel("Which cancer?").selectOption("Breast cancer");
    await press(page, "Save");
    await expect(page.getByText("Mother: Breast cancer")).toBeVisible();
  };
  const news = page.getByRole("main").getByRole("status");
  await open(page, 7);
  await page.getByLabel("I'd rather not say").check();
  await press(page, "Continue");
  await expect(heading(page, "That's it for now")).toBeVisible();
  await open(page, 7);
  await add();
  const others = `Your earlier "I'd rather not say" was about all of them, so we don't keep it for the others.`;
  await expect(news.filter({ hasText: "It's saved." })).toHaveText(`It's saved. ${others}`);
  expect(await answersOf(email)).toEqual({});

  await settled(page);
  await page.getByLabel("I don't know about the others").check();
  await press(page, "Continue");
  await expect(heading(page, "That's it for now")).toBeVisible();
  await open(page, 7);
  await press(page, "Remove Mother: Breast cancer");
  await press(page, "Remove it for good");
  await expect(news.filter({ hasText: "It's removed." })).toHaveText(
    `It's removed. Your earlier "I don't know about the others" was only about the others, so we don't keep it for all of them.`,
  );
  expect(await answersOf(email)).toEqual({});

  // The same if it wasn't saved yet. Without such an answer there is nothing to say.
  await settled(page);
  await page.getByLabel("I'd rather not say").check();
  await add();
  await expect(news.filter({ hasText: "It's saved." })).toHaveText(`It's saved. ${others}`);
  await press(page, "Remove Mother: Breast cancer");
  await press(page, "Remove it for good");
  await expect(news.filter({ hasText: "It's removed." })).toHaveText("It's removed.");
});
