// Changing what was answered in the health questions: nothing that someone chose is dropped,
// replaced or saved without a word. Each test compares with the database.

import { en } from "@familia/copy";
import { expect, type Locator, type Page } from "@playwright/test";

import { at, button, group, heading, inDatabase, open, press, rows } from "./health";
import { control, settled, signUp, test } from "./people";
import { loseAnswer } from "./record-kinds";

const main = (page: Page) => page.getByRole("main");
const alert = (page: Page) => main(page).getByRole("alert");
const back = (page: Page) => page.getByRole("link", { name: "Back", exact: true }).click();
const cancer = (page: Page) => group(page, "Have you ever had cancer?");
const organsOf = (on: Page | Locator) =>
  on.getByRole("group", { name: "Which of these do you have?" });
const tickedIn = (part: Locator) =>
  part
    .locator("input:checked")
    .evaluateAll((all) => all.map((box) => box.closest("label")?.textContent));
const answersOf = async (email: string) => (await inDatabase(email)).answers;

/** Says "no known allergies" on screen 2, then changes it to "I don't know" and goes back. */
async function changeOnTheWay(page: Page): Promise<void> {
  await open(page, 2);
  await page.getByLabel("I have no known allergies").check();
  await press(page, "Continue");
  await at(page, 3);
  await back(page);
  await at(page, 2);
  await page.getByLabel("I don't know").check();
  await back(page);
  await at(page, 1);
}

test.describe("a changed answer that isn't saved", () => {
  test("is never passed by Continue or Skip", async ({ page }) => {
    const email = "never-passed@example.com";
    await signUp(page, email);
    for (const way of ["Continue", "Skip"]) {
      await changeOnTheWay(page);
      await press(page, way);
      await at(page, 2);
      await expect(page.getByLabel("I don't know")).toBeChecked();
      await press(page, "Continue");
      await at(page, 3);
      expect((await answersOf(email)).noAllergies).toMatchObject({ state: "unknown" });
    }
  });

  test("on an earlier screen is asked about before the end", async ({ page }) => {
    const email = "earlier-screen@example.com";
    await signUp(page, email);
    await open(page, 6);
    await cancer(page).getByLabel("No", { exact: true }).check();
    await back(page);
    await at(page, 5);
    // Forward past it, as the browser's own buttons can.
    await page.goBack();
    await at(page, 6);
    await press(page, "Continue");
    await at(page, 7);
    await back(page);
    await at(page, 6);
    await cancer(page).getByLabel("I'd rather not say").check();
    await page.goBack();
    await at(page, 7);
    await press(page, "Skip");
    await at(page, 6);
    await press(page, "Continue");
    await expect(page).not.toHaveURL(/health\/6/);
    expect((await answersOf(email)).hadCancer).toMatchObject({ state: "declined" });
  });

  test("is named by Finish later, which saves it if they like", async ({ page }) => {
    const email = "names-it@example.com";
    await signUp(page, email);
    await changeOnTheWay(page);
    await press(page, "Finish later");
    await expect(main(page).getByText("isn't saved yet")).toBeVisible();
    await expect(main(page).getByRole("listitem")).toHaveText(["Allergies"]);
    await press(page, "Save and finish later");
    await expect(heading(page, "Hello, Ada")).toBeVisible();
    expect((await answersOf(email)).noAllergies).toMatchObject({ state: "unknown" });

    await changeOnTheWay(page);
    await group(page, "Weight").getByLabel("I don't know").check();
    await press(page, "Finish later");
    await expect(main(page).getByRole("listitem")).toHaveText(["The basics", "Allergies"]);
    await press(page, "Leave without saving");
    await expect(heading(page, "Hello, Ada")).toBeVisible();
    const answers = await answersOf(email);
    expect(answers.noAllergies).toMatchObject({ state: "answered" });
    expect(answers).not.toHaveProperty("weightKg");
  });

  test("with a mistake on another screen leads there", async ({ page }) => {
    const email = "mistake-elsewhere@example.com";
    await signUp(page, email);
    await open(page, 5);
    await page.getByLabel("I do now").check();
    await page.getByLabel("About how many cigarettes a day?").last().fill("many");
    await back(page);
    await at(page, 4);
    await press(page, "Finish later");
    await press(page, "Save and finish later");
    await at(page, 5);
    await expect(page.getByLabel("About how many cigarettes a day?").last()).toHaveValue("many");
    expect(await answersOf(email)).toEqual({});
  });

  test("is asked about by Skip", async ({ page }) => {
    const email = "skip-asks@example.com";
    await signUp(page, email);
    const change = async () => {
      await open(page, 6);
      await cancer(page).getByLabel("No", { exact: true }).check();
      await press(page, "Continue");
      await at(page, 7);
      await back(page);
      await at(page, 6);
      await cancer(page).getByLabel("Yes, now or in the past").check();
      await press(page, "Skip");
      await expect(main(page).getByRole("listitem")).toHaveText(["Cancer and genes"]);
      expect((await answersOf(email)).hadCancer).toMatchObject({ value: { had: false } });
    };
    await change();
    await press(page, "Go on without saving");
    await at(page, 7);
    expect((await answersOf(email)).hadCancer).toMatchObject({ value: { had: false } });
    await back(page);
    await at(page, 6);
    await expect(cancer(page).getByLabel("No", { exact: true })).toBeChecked();
    await change();
    await press(page, "Save and go on");
    await at(page, 7);
    expect((await answersOf(email)).hadCancer).toMatchObject({ value: { had: true } });
  });

  test("can be a form that they began to fill in", async ({ page }) => {
    const email = "half-a-form@example.com";
    await signUp(page, email);
    await open(page, 7);
    await press(page, "Add someone");
    await page.getByLabel("Who had it?").selectOption("Mother");
    await press(page, "Back");
    await press(page, "Continue");
    await expect(main(page).getByRole("listitem")).toHaveText(["Parents, siblings and children"]);
    await press(page, "Finish what I began");
    await expect(page.getByLabel("Who had it?")).toHaveValue("mother");
    await page.getByLabel("Which cancer?").selectOption("Breast cancer");
    await press(page, "Save");
    await expect(page.getByText("It's saved.")).toBeVisible();
    await press(page, "Continue");
    await expect(heading(page, "That's it for now")).toBeVisible();
    expect((await inDatabase(email)).relatives).toMatchObject([{ relative: "mother" }]);
  });
});

test.describe("organs that were suggested", () => {
  test("are not saved with something else, after they were taken away", async ({ page }) => {
    const email = "organs-taken-away@example.com";
    await signUp(page, email);
    await open(page, 1);
    await page.getByLabel("Female", { exact: true }).check();
    const organs = organsOf(page);
    for (const one of ["Cervix", "Uterus", "Ovaries", "Breasts"]) {
      await organs.getByLabel(one).uncheck();
    }
    await press(page, "Continue");
    await at(page, 2);
    expect(await inDatabase(email)).toMatchObject({ sexAtBirth: "female", answers: {} });

    await open(page, 1);
    expect(await tickedIn(organs)).toEqual([]);
    await group(page, "Weight").getByLabel("Pounds").fill("150");
    await press(page, "Continue");
    await at(page, 2);
    expect(Object.keys(await answersOf(email))).toEqual(["weightKg"]);

    await page.goto("/me/health");
    const part = page.getByRole("region", { name: "The basics" });
    await button(part, "Change: The basics").click();
    await settled(page);
    expect(await tickedIn(organsOf(part))).toEqual([]);
    await part.getByLabel("Pounds").fill("151");
    await button(part, "Save").click();
    await expect(part.getByText("Saved.")).toBeVisible();
    expect(Object.keys(await answersOf(email))).toEqual(["weightKg"]);
  });

  test("are offered, and not ticked, if the sex at birth was saved before", async ({ page }) => {
    const email = "organs-offered@example.com";
    await signUp(page, email);
    await open(page, 1);
    const organs = organsOf(page);
    await expect(button(organs, "Choose what usually fits")).toHaveCount(0);
    await page.getByLabel("Male", { exact: true }).check();
    await organs.getByLabel("Prostate").uncheck();
    await press(page, "Continue");
    await at(page, 2);

    await open(page, 1);
    expect(await tickedIn(organs)).toEqual([]);
    await expect(organs.getByRole("status")).toHaveText(en["health.organs.offer"]);
    await group(page, "Weight").getByLabel("I don't know").check();
    await press(page, "Continue");
    await at(page, 2);
    expect(Object.keys(await answersOf(email))).toEqual(["weightKg"]);

    await open(page, 1);
    await button(organs, "Choose what usually fits").click();
    expect(await tickedIn(organs)).toEqual(["Prostate"]);
    await expect(button(organs, "Choose what usually fits")).toHaveCount(0);
    await expect(organs.getByLabel("Cervix")).toBeFocused();
    expect(Object.keys(await answersOf(email))).toEqual(["weightKg"]);
    await press(page, "Continue");
    await at(page, 2);
    expect((await answersOf(email)).organs).toMatchObject({ value: ["prostate"] });
  });

  test("never replace what another tab saved since", async ({ page, context }) => {
    const email = "organs-older-tab@example.com";
    await signUp(page, email);
    await open(page, 1);
    const other = await context.newPage();
    await open(other, 1);
    await organsOf(other).getByLabel("Ovaries").check();
    await press(other, "Continue");
    await at(other, 2);

    await page.getByLabel("Female", { exact: true }).check();
    await group(page, "Weight").getByLabel("Pounds").fill("150");
    await press(page, "Continue");
    await expect(alert(page)).toHaveText(en["health.changedSince"]);
    expect(await tickedIn(organsOf(page))).toEqual(["Ovaries"]);
    expect(await inDatabase(email)).toMatchObject({
      sexAtBirth: null,
      answers: { organs: { value: ["ovaries"] } },
    });
    await press(page, "Continue");
    await at(page, 2);
    expect(await inDatabase(email)).toMatchObject({
      sexAtBirth: "female",
      answers: { organs: { value: ["ovaries"] }, weightKg: { typed: { value: 150 } } },
    });
  });
});

test("a detail from an older tab doesn't take back another detail", async ({ page, context }) => {
  const email = "details-older-tab@example.com";
  await signUp(page, email);
  await open(page, 5);
  await page.getByLabel("I do now").check();
  await page.getByLabel("About how many cigarettes a day?").last().fill("10");
  await press(page, "Continue");
  await at(page, 6);
  await open(page, 5);
  const other = await context.newPage();
  await open(other, 5);
  await other.getByLabel("For about how many years?").last().fill("5");
  await press(other, "Continue");
  await at(other, 6);

  await page.getByLabel("About how many cigarettes a day?").last().fill("20");
  await press(page, "Continue");
  await expect(alert(page)).toHaveText(en["health.changedSince"]);
  await expect(page.getByLabel("For about how many years?").last()).toHaveValue("5");
  await press(page, "Continue");
  await at(page, 6);
  expect((await answersOf(email)).smoking).toMatchObject({ value: { perDay: 20, years: 5 } });
});

test("another sex at birth leaves the organs, says so, and offers what fits", async ({ page }) => {
  const email = "corrects-sex@example.com";
  await signUp(page, email);
  await open(page, 1);
  await page.getByLabel("Female", { exact: true }).check();
  await press(page, "Continue");
  await at(page, 2);
  const all = ["cervix", "uterus", "ovaries", "breasts"];
  expect((await answersOf(email)).organs).toMatchObject({ value: all });

  await open(page, 1);
  const organs = organsOf(page);
  await expect(organs.getByRole("status")).toBeEmpty();
  await page.getByLabel("Male", { exact: true }).check();
  await expect(organs.getByRole("status")).toHaveText(en["health.organs.kept"]);
  expect(await tickedIn(organs)).toEqual(["Cervix", "Uterus", "Ovaries", "Breasts"]);
  await press(page, "Continue");
  await at(page, 2);
  expect(await inDatabase(email)).toMatchObject({
    sexAtBirth: "male",
    answers: { organs: { value: all } },
  });

  await open(page, 1);
  await page.getByLabel("Female", { exact: true }).check();
  // It fits already, so there is nothing to say.
  await expect(organs.getByRole("status")).toBeEmpty();
  await press(page, "Continue");
  await at(page, 2);
  await open(page, 1);
  await page.getByLabel("Male", { exact: true }).check();
  await button(organs, "Choose what usually fits").click();
  expect(await tickedIn(organs)).toEqual(["Prostate"]);
  await expect(organs.getByRole("status")).toBeEmpty();
  await expect(organs.getByLabel("Cervix")).toBeFocused();
  await press(page, "Continue");
  await at(page, 2);
  expect((await answersOf(email)).organs).toMatchObject({ value: ["prostate"] });
});

test("a past cancer that is in the conditions is not offered again", async ({ page }) => {
  const email = "past-cancer@example.com";
  await signUp(page, email);
  await control("import", email, {
    kind: "condition",
    fields: JSON.stringify({ name: "Thyroid cancer", status: "resolved" }),
  });
  await open(page, 6);
  await cancer(page).getByLabel("Yes, now or in the past").check();
  await page.getByLabel("Name", { exact: true }).fill("thyroid cancer");
  await expect(page.getByText('"thyroid cancer" is in your conditions.')).toBeVisible();
  await expect(button(page, /^Add "/)).toHaveCount(0);
  expect(await rows(email, "condition")).toHaveLength(1);
});

test("two open forms in Me each keep to their own fields", async ({ page }) => {
  const email = "two-forms@example.com";
  await signUp(page, email);
  await page.goto("/me/health");
  const [medications, conditions] = ["Medications", "Conditions"].map((name) =>
    page.getByRole("region", { name }),
  ) as [Locator, Locator];
  const allSettled = () => expect(page.locator('[data-settled="false"]')).toHaveCount(0);
  await button(medications, "Answer: Medications").click();
  await button(conditions, "Answer: Conditions").click();
  await allSettled();
  await button(medications, "Add a medication").click();
  await button(conditions, "Add a condition").click();
  await allSettled();
  // As people do: on the label, then the keyboard.
  await conditions
    .locator("label")
    .filter({ hasText: /^Name$/ })
    .click();
  await page.keyboard.type("Diabetes");
  await medications
    .locator("label")
    .filter({ hasText: /^Name$/ })
    .click();
  await page.keyboard.type("Metformin");
  const twice = await page.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map(({ id }) => id);
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  expect(twice).toEqual([]);
  for (const part of [conditions, medications]) {
    await button(part, "Save").click();
    await expect(part.getByText("It's in your records now.")).toBeVisible();
  }
  expect(await rows(email, "condition")).toMatchObject([{ name: "Diabetes" }]);
  expect(await rows(email, "medication")).toMatchObject([{ name: "Metformin" }]);

  // A mistake leads to the field of its own form.
  await allSettled();
  await button(medications, "Add a medication").click();
  await button(conditions, "Add a condition").click();
  await allSettled();
  await button(conditions, "Save").click();
  await expect(conditions.getByLabel("Name", { exact: true })).toBeFocused();
});

test("a record settles a choice of none that wasn't saved yet", async ({ page }) => {
  const email = "none-then-one@example.com";
  await signUp(page, email);
  await open(page, 2);
  await page.getByLabel("I have no known allergies").check();
  await press(page, "Add an allergy");
  await page.getByLabel("What you're allergic to").fill("Penicillin");
  await page.getByLabel("Type").selectOption({ index: 1 });
  await press(page, "Save");
  await expect(page.getByRole("listitem").getByText("Penicillin")).toBeVisible();
  await press(page, "Continue");
  await at(page, 3);
  expect(await answersOf(email)).toEqual({});
  expect(await rows(email, "allergy")).toHaveLength(1);
});

test("a double tap on Finish later doesn't answer what it then asks", async ({ page }) => {
  const email = "double-finish@example.com";
  await signUp(page, email);
  await open(page, 5);
  await page.getByLabel("Never").check();
  await button(page, "Finish later").scrollIntoViewIfNeeded();
  const box = await button(page, "Finish later").boundingBox();
  if (!box) throw new Error("no button");
  for (let i = 0; i < 6; i++) {
    // All over the button, wherever the ones after it are.
    await page.mouse.click(box.x + box.width / 2, box.y + (box.height * (i + 0.5)) / 6);
  }
  await expect(button(page, "Leave without saving")).toBeVisible();
  await expect(page).toHaveURL(/\/health\/5$/);
  expect(await inDatabase(email)).toMatchObject({ answers: {}, seenScreens: [] });
  await press(page, "Stay here");
  await expect(page.getByLabel("Never")).toBeChecked();
});

test("a double tap on Remove doesn't answer if they are sure", async ({ page }) => {
  const email = "double-remove@example.com";
  await signUp(page, email);
  await open(page, 7);
  await press(page, "Add someone");
  await page.getByLabel("Who had it?").selectOption("Mother");
  await page.getByLabel("Which cancer?").selectOption("Breast cancer");
  await press(page, "Save");
  await expect(page.getByText("Mother: Breast cancer")).toBeVisible();
  await settled(page);
  const box = await button(page, "Remove Mother: Breast cancer").boundingBox();
  if (!box) throw new Error("no button");
  // Near its lower edge, where the button that removes it comes.
  await page.mouse.dblclick(box.x + 8, box.y + box.height - 3, { delay: 20 });
  await expect(page.getByText("Remove this entry?")).toBeVisible();
  await settled(page);
  expect((await inDatabase(email)).relatives).toHaveLength(1);
  await expect(page.getByText("Remove this entry?")).toBeVisible();
  await button(page, "Remove it for good").click();
  await expect(page.getByText("It's removed.")).toBeVisible();
});

test("'I'd rather not say' about all relatives isn't said about the others", async ({ page }) => {
  const email = "all-or-others@example.com";
  await signUp(page, email);
  const add = async () => {
    await press(page, "Add someone");
    await page.getByLabel("Who had it?").selectOption("Mother");
    await page.getByLabel("Which cancer?").selectOption("Breast cancer");
    await press(page, "Save");
    await expect(page.getByText("Mother: Breast cancer")).toBeVisible();
    await expect(group(page, "And the others?").locator("input:checked")).toHaveCount(0);
  };
  await open(page, 7);
  await page.getByLabel("I'd rather not say").check();
  await press(page, "Continue");
  await expect(heading(page, "That's it for now")).toBeVisible();
  await open(page, 7);
  await add();
  expect(await answersOf(email)).toEqual({});

  await settled(page);
  // About the others it is said on its own, and it isn't about all of them later either.
  await page.getByLabel("I'd rather not say about the others").check();
  await press(page, "Continue");
  await expect(heading(page, "That's it for now")).toBeVisible();
  expect((await answersOf(email)).familyHistoryNone).toMatchObject({ state: "declined" });
  await open(page, 7);
  await press(page, "Remove Mother: Breast cancer");
  await press(page, "Remove it for good");
  await expect(page.getByText("It's removed.")).toBeVisible();
  await expect(page.locator("input:checked")).toHaveCount(0);
  expect(await answersOf(email)).toEqual({});

  // The same if it wasn't saved yet.
  await page.getByLabel("I'd rather not say").check();
  await add();
  await press(page, "Continue");
  await expect(heading(page, "That's it for now")).toBeVisible();
  expect(await answersOf(email)).toEqual({});
});

test("smoking can't be longer than a life, or have ended before it", async ({ page }) => {
  const email = "impossible-years@example.com";
  await signUp(page, email); // born in 1985
  await open(page, 5);
  await page.getByLabel("I used to").check();
  const years = page.getByLabel("For about how many years?").last();
  await years.fill("90");
  await press(page, "Continue");
  await expect(alert(page)).toHaveText(en["health.smoking.yearsImpossible"]);
  await expect(years).toBeFocused();
  expect(await answersOf(email)).toEqual({});
  await years.fill("30");
  const year = group(page, "When did you stop?").getByLabel("Year");
  await year.fill("1984");
  await press(page, "Continue");
  await expect(alert(page)).toHaveText(en["health.smoking.stoppedImpossible"]);
  await expect(year).toBeFocused();
  expect(await answersOf(email)).toEqual({});
  // What is only unlikely is theirs to know.
  await year.fill("1985");
  await press(page, "Continue");
  await at(page, 6);
  expect((await answersOf(email)).smoking).toMatchObject({
    value: { years: 30, stopped: { value: "1985" } },
  });
});

test.describe("'Yes, I'll add them'", () => {
  test("comes first, opens the form, and is no answer by itself", async ({ page }) => {
    const email = "yes-first@example.com";
    await signUp(page, email);
    const screens = [
      [2, "Yes, I'll add my allergies", "Add an allergy", en["health.allergies.addOne"]],
      [3, "Yes, I'll add what I take", "Add a medication", en["health.medications.addOne"]],
      [4, "Yes, I'll add my conditions", "Add a condition", en["health.conditions.addOne"]],
    ] as const;
    for (const [screen, yes, form, problem] of screens) {
      await open(page, screen);
      await expect(main(page).getByRole("radio").first()).toHaveAccessibleName(yes);
      await page.getByLabel(yes).click(); // which takes the question away
      await expect(page.getByRole("heading", { name: form })).toBeFocused();
      await press(page, "Back");
      await expect(page.getByLabel(yes)).toBeChecked();
      await press(page, "Continue");
      await expect(alert(page)).toHaveText(problem);
      await expect(page.getByLabel(yes)).toBeFocused();
      await expect(page).toHaveURL(new RegExp(`/health/${screen}$`));
      expect(await inDatabase(email)).toMatchObject({ answers: {}, seenScreens: [] });
    }
    await press(page, "Add a condition");
    await page.getByLabel("Name", { exact: true }).fill("Asthma");
    await press(page, "Save");
    await expect(page.getByRole("listitem").getByText("Asthma")).toBeVisible();
    await press(page, "Continue");
    await at(page, 5);
    expect(await rows(email, "condition")).toHaveLength(1);
    expect(await answersOf(email)).toEqual({});
  });

  test("does not open the form while the arrow keys pass over it", async ({ page }) => {
    const email = "yes-keyboard@example.com";
    await signUp(page, email);
    await open(page, 2);
    await page.getByLabel("I have no known allergies").check();
    await page.keyboard.press("ArrowUp");
    await expect(page.getByLabel("Yes, I'll add my allergies")).toBeChecked();
    await expect(page.getByRole("heading", { name: "Add an allergy" })).toHaveCount(0);
    await page.keyboard.press("ArrowDown");
    await press(page, "Continue");
    await at(page, 3);
    expect((await answersOf(email)).noAllergies).toMatchObject({ state: "answered" });
    // The space bar chooses it, as a tap does.
    await expect(heading(page, "Medications")).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expect(page.getByRole("heading", { name: "Add a medication" })).toBeFocused();
  });

  test("is the same in Me", async ({ page }) => {
    const email = "yes-in-me@example.com";
    await signUp(page, email);
    await page.goto("/me/health");
    const part = page.getByRole("region", { name: "Allergies" });
    await button(part, "Answer: Allergies").click();
    await settled(page);
    await part.getByLabel("Yes, I'll add my allergies").click();
    await expect(part.getByRole("heading", { name: "Add an allergy" })).toBeFocused();
    await settled(page);
    await button(part, "Back").click();
    await settled(page);
    await button(part, "Save").click();
    await expect(part.getByRole("alert")).toHaveText(en["health.allergies.addOne"]);
    expect(await answersOf(email)).toEqual({});
  });
});

test.describe("a record that was saved already, with something else in the form now", () => {
  /** The question has a pause of its own, beside the one of the form. */
  const calm = async (page: Page) => {
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    await expect(page.locator('[data-settled="false"]')).toHaveCount(0);
  };
  const title = (on: Page | Locator, name: string) => on.getByRole("heading", { name });

  test("is changed in the health screen, which then goes on", async ({ page }) => {
    const email = "change-that-one@example.com";
    await signUp(page, email);
    await open(page, 3);
    await page.getByLabel("I take none").check();
    await press(page, "Continue");
    await at(page, 4);
    await back(page);
    await at(page, 3);
    await press(page, "Add a medication");
    await page.getByLabel("Name", { exact: true }).fill("Metformin");
    await loseAnswer(page, "POST", "health/medications");
    await press(page, "Save");
    await expect(alert(page)).toHaveText(en["form.unsure"]);
    await page.unrouteAll();
    const [first] = await rows(email, "medication");
    await page.getByLabel("Dose").fill("500 mg");
    await press(page, "Save");
    await expect(title(page, en["form.savedAlready.title"])).toBeFocused();
    await calm(page);
    await button(page, "Change that one").click();

    // In its place, and the way through the questions stays.
    await expect(title(page, "Change a medication")).toBeFocused();
    await expect(page).toHaveURL(/\/setup\/health\/3$/);
    await expect(page.getByLabel("Dose")).toHaveValue("500 mg");
    expect(await rows(email, "medication")).toMatchObject([{ id: first?.id, doseText: null }]);
    await calm(page);

    // Left like this, it isn't saved, and they are asked.
    await button(page, "Back").click();
    await expect(page.getByRole("listitem").getByText("Metformin")).toBeVisible();
    await press(page, "Continue");
    await expect(main(page).getByText(en["health.unsaved"])).toBeVisible();
    await press(page, "Finish what I began");
    await expect(page.getByLabel("Dose")).toHaveValue("500 mg");
    await calm(page);
    await button(page, "Save").click();
    await expect(page.getByRole("status").filter({ hasText: "in your records now" })).toBeVisible();
    expect(await rows(email, "medication")).toMatchObject([
      { id: first?.id, name: "Metformin", doseText: "500 mg" },
    ]);
    expect(await answersOf(email)).toEqual({});
    await press(page, "Continue");
    await at(page, 4);
  });

  test("can be another one, which is added beside it", async ({ page }) => {
    const email = "add-another-health@example.com";
    await signUp(page, email);
    await open(page, 4);
    await press(page, "Add a condition");
    await page.getByLabel("Name", { exact: true }).fill("Asthma");
    await loseAnswer(page, "POST", "health/conditions");
    await press(page, "Save");
    await expect(alert(page)).toHaveText(en["form.unsure"]);
    await page.unrouteAll();
    await page.getByLabel("Name", { exact: true }).fill("Eczema");
    await press(page, "Save");
    await expect(title(page, en["form.savedAlready.title"])).toBeFocused();
    await calm(page);
    await button(page, "Add as another").click();
    await expect(page.getByRole("listitem").getByText("Eczema")).toBeVisible();
    await expect(page.getByRole("listitem").getByText("Asthma")).toBeVisible();
    expect(await rows(email, "condition")).toHaveLength(2);
  });

  test("doesn't lose earlier changes to it, also in Me", async ({ page }) => {
    const email = "two-drafts-health@example.com";
    await signUp(page, email);
    await page.goto("/me/health");
    const part = page.getByRole("region", { name: "Medications" });
    const notes = page.getByLabel("Notes");
    await button(part, "Answer: Medications").click();
    await settled(page);
    await button(part, "Add a medication").click();
    await settled(page);
    await page.getByLabel("Name", { exact: true }).fill("Metformin");
    await loseAnswer(page, "POST", "health/medications");
    await button(part, "Save").click();
    await expect(alert(page)).toHaveText(en["form.unsure"]);
    await page.unrouteAll();

    // They find it in the list and begin to change it there.
    const nav = page.getByRole("navigation");
    await nav.getByRole("link", { name: "Records", exact: true }).click();
    await main(page).locator('a[href="/records/medications"]').click();
    await main(page).getByRole("link", { name: "Metformin" }).click();
    await main(page).getByRole("link", { name: "Change" }).click();
    await notes.fill("Earlier changes");

    await nav.getByRole("link", { name: "Me", exact: true }).click();
    await main(page).locator('a[href="/me/health"]').click();
    await button(part, "Change: Medications").click();
    await settled(page);
    await expect(title(part, "Add a medication")).toBeVisible();
    await notes.fill("Typed here");
    const ask = async () => {
      await calm(page);
      await button(part, "Save").click();
      await expect(title(part, en["form.savedAlready.title"])).toBeFocused();
      await calm(page);
      await button(part, "Change that one").click();
      await expect(title(part, en["form.twoDrafts.title"])).toBeFocused();
      await calm(page);
    };
    await ask();
    await button(part, "Go to the earlier changes").click();
    await expect(title(part, "Change a medication")).toBeFocused();
    await expect(notes).toHaveValue("Earlier changes");
    await calm(page);
    await button(part, "Back").click();
    await settled(page);
    await button(part, "Add a medication").click();
    await expect(notes).toHaveValue("Typed here");

    await ask();
    await button(part, "Use what I typed here").click();
    await expect(title(part, "Change a medication")).toBeFocused();
    await expect(page).toHaveURL(/\/me\/health$/);
    await expect(notes).toHaveValue("Typed here");
    await calm(page);
    await button(part, "Save").click();
    await expect(part.getByText("It's in your records now.")).toBeVisible();
    expect(await rows(email, "medication")).toMatchObject([
      { name: "Metformin", notes: "Typed here" },
    ]);
  });
});
