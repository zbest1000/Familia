// The health questions: the second stage of signing up, and the same questions in Me.

import { en, t } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { NO_FAMILY_WEB, PORTS } from "../playwright.config";

import { hardToRead } from "./contrast";
import { at, button, group, heading, inDatabase, open, press, rows } from "./health";
import {
  agree,
  confirmEmail,
  control,
  fillDetails,
  finishLater,
  fromPage,
  settled,
  signIn,
  signUp,
  skipFamily,
  test,
  turnOn,
} from "./people";

test("signing up goes on with the seven screens, and all of them are saved", async ({ page }) => {
  test.setTimeout(90_000);
  const email = "all-seven@example.com";
  await page.goto("/signup");
  await confirmEmail(page, email);
  await fillDetails(page);
  await agree(page);
  await expect(page.getByText("Your account, step 4 of 4")).toBeVisible();
  await skipFamily(page);

  await at(page, 1);
  await page.getByLabel("Female", { exact: true }).check();
  await group(page, "Height").getByLabel("Feet").fill("5");
  await group(page, "Height").getByLabel("Inches").fill("7.5");
  await group(page, "Weight").getByLabel("Pounds").fill("150");
  await press(page, "Continue");

  await at(page, 2);
  await page.getByLabel("I have no known allergies").check();
  await press(page, "Continue");

  await at(page, 3);
  await press(page, "Add a medication");
  await page.getByLabel("Name", { exact: true }).fill("Levothyroxine");
  await page.getByLabel("Do you take this now?").selectOption({ index: 1 });
  await press(page, "Save");
  await expect(page.getByText("It's in your records now.")).toBeVisible();
  await expect(page.getByRole("listitem").getByText("Levothyroxine")).toBeVisible();
  // There is something now, so "none" can't be said.
  await expect(page.getByLabel("I take none")).toHaveCount(0);
  await press(page, "Continue");

  await at(page, 4);
  await page.getByLabel("None that I know of").check();
  await press(page, "Continue");

  await at(page, 5);
  await page.getByLabel("I used to").check();
  await page.getByLabel("About how many cigarettes a day?").last().fill("10");
  await group(page, "For about how many years?").getByLabel("I don't know").check();
  await group(page, "When did you stop?").getByLabel("Year").fill("2010");
  await press(page, "Continue");

  await at(page, 6);
  await group(page, "Have you ever had cancer?").getByLabel("Yes, now or in the past").check();
  await page.getByLabel("Name", { exact: true }).fill("Thyroid cancer");
  await group(page, /gene change/)
    .getByLabel("I'd rather not say")
    .check();
  await press(page, "Continue");

  await at(page, 7);
  await press(page, "Add someone");
  await page.getByLabel("Who had it?").selectOption("Mother");
  await page.getByLabel("Which cancer?").selectOption("Breast cancer");
  await page.getByLabel("How old were they when it was found?").last().fill("52");
  await press(page, "Save");
  await expect(page.getByText("Mother: Breast cancer")).toBeVisible();
  await expect(page.getByText("Found at age 52")).toBeVisible();
  await press(page, "Continue");

  await expect(heading(page, "That's it for now")).toBeVisible();
  await expect(page.getByText("You've answered all 7 parts.")).toBeVisible();
  await page.getByRole("link", { name: "Go to Home" }).click();
  await expect(heading(page, "Hello, Ada")).toBeVisible();
  await expect(page.getByRole("link", { name: "Medications 1 now" })).toBeVisible();
  await expect(page.getByText("Finish setting up")).toHaveCount(0);

  await page.goto("/me/health");
  await expect(page.getByRole("region", { name: "The basics" })).toContainText(
    "Body mass index (BMI)23.1Worked out from your height and weight.",
  );

  const saved = await inDatabase(email);
  expect(saved.sexAtBirth).toBe("female");
  expect(saved.answers).toMatchObject({
    organs: { state: "answered", value: ["cervix", "uterus", "ovaries", "breasts"] },
    heightCm: { state: "answered", typed: { value: 67.5, unit: "in" } },
    weightKg: { state: "answered", typed: { value: 150, unit: "lb" } },
    noAllergies: { state: "answered", value: true },
    noConditions: { state: "answered", value: true },
    smoking: {
      state: "answered",
      value: {
        status: "former",
        perDay: 10,
        years: "unknown",
        stopped: { value: "2010", precision: "year" },
      },
    },
    hadCancer: { state: "answered", value: { had: true, which: ["Thyroid cancer"] } },
    riskGene: { state: "declined" },
  });
  expect(Object.keys(saved.answers)).toHaveLength(8);
  expect(saved.relatives).toMatchObject([
    { relative: "mother", condition: "breast", ageAtDiagnosis: 52, ageNotGiven: null },
  ]);
  expect(saved.seenScreens).toEqual([1, 2, 3, 4, 5, 6, 7]);
  // The app makes no condition out of an answer.
  expect(await rows(email, "condition")).toEqual([]);
});

test("skipping all seven stores no answer, and Home says 0 of 7", async ({ page }) => {
  const email = "skips-all@example.com";
  await signUp(page, email);
  await open(page, 1);
  for (let screen = 1; screen <= 7; screen++) {
    await at(page, screen);
    // Nothing is chosen beforehand.
    await expect(page.locator("input:checked")).toHaveCount(0);
    await press(page, "Skip");
  }
  await expect(heading(page, "That's it for now")).toBeVisible();
  await expect(page.getByText("You've answered 0 of 7 parts.")).toBeVisible();
  await page.getByRole("link", { name: "Go to Home" }).click();
  await expect(page.getByText("You've answered 0 of 7 short screens")).toBeVisible();
  const saved = await inDatabase(email);
  expect(saved).toMatchObject({ sexAtBirth: null, answers: {}, relatives: [] });
  expect(saved.seenScreens).toHaveLength(7);
  // All were seen, so it goes on with the first that was skipped.
  await page.getByRole("link", { name: "Go on" }).click();
  await at(page, 1);
});

test("finishing later goes on in another browser, and then with the skipped ones", async ({
  page,
  browser,
}) => {
  const email = "finishes-later@example.com";
  await signUp(page, email);
  await open(page, 1);
  await press(page, "Skip");
  await at(page, 2);
  await page.getByLabel("I have no known allergies").check();
  await press(page, "Continue");
  await at(page, 3);
  await press(page, "Finish later");
  await expect(page.getByText("You've answered 1 of 7 short screens")).toBeVisible();

  const other = await browser.newPage();
  await signIn(other, email);
  await other.getByRole("link", { name: "Go on" }).click();
  for (const screen of [4, 5, 6, 7]) {
    await at(other, screen);
    if (screen === 5) await other.getByLabel("Never").check();
    await press(other, screen === 5 ? "Continue" : "Skip");
  }
  await expect(other.getByText("You've answered 2 of 7 parts.")).toBeVisible();
  await other.getByRole("link", { name: "Go through the ones you skipped" }).click();
  // Without the two that are answered.
  for (const screen of [1, 3, 4, 6, 7]) {
    await at(other, screen);
    await press(other, "Skip");
  }
  await expect(heading(other, "That's it for now")).toBeVisible();
  await other.close();
});

test("Back keeps what was typed, and Forward too", async ({ page }) => {
  const email = "back-keeps@example.com";
  await signUp(page, email);
  await open(page, 5);
  await page.getByLabel("I do now").check();
  await page.getByLabel("About how many cigarettes a day?").last().fill("7");
  await page.getByRole("link", { name: "Back" }).click();
  await at(page, 4);
  await press(page, "Skip");
  await at(page, 5);
  await expect(page.getByLabel("I do now")).toBeChecked();
  await expect(page.getByLabel("About how many cigarettes a day?").last()).toHaveValue("7");
  await page.goBack();
  await at(page, 4);
  await page.goForward();
  await at(page, 5);
  await expect(page.getByLabel("About how many cigarettes a day?").last()).toHaveValue("7");
  expect((await inDatabase(email)).answers).toEqual({});
  // What is saved is there on the way back as well.
  await press(page, "Continue");
  await at(page, 6);
  await page.getByRole("link", { name: "Back" }).click();
  await at(page, 5);
  await expect(page.getByLabel("I do now")).toBeChecked();
});

test("leaving with something typed asks first, and does what they choose", async ({ page }) => {
  const email = "leaves-typed@example.com";
  await signUp(page, email);
  await open(page, 5);
  await page.getByLabel("Never").check();
  await press(page, "Finish later");
  const question = page.locator("[data-focus]", { hasText: en["health.unsaved"] });
  await expect(question).toBeFocused();
  await expect(question.getByRole("listitem")).toHaveText(["Smoking"]);
  await press(page, "Stay here");
  await expect(button(page, "Finish later")).toBeFocused();
  await expect(page.getByLabel("Never")).toBeChecked();
  await press(page, "Finish later");
  await press(page, "Leave without saving");
  await expect(heading(page, "Hello, Ada")).toBeVisible();
  expect((await inDatabase(email)).answers).toEqual({});

  await open(page, 5);
  await page.getByLabel("Never").check();
  await press(page, "Finish later");
  await press(page, "Save and finish later");
  await expect(heading(page, "Hello, Ada")).toBeVisible();
  expect((await inDatabase(email)).answers).toMatchObject({
    smoking: { value: { status: "never" } },
  });
});

test.describe("organs", () => {
  test("are suggested from the sex at birth, can be changed, and are saved only on Continue", async ({
    page,
  }) => {
    const email = "organs@example.com";
    await signUp(page, email);
    await open(page, 1);
    const organs = group(page, "Which of these do you have?");
    const ticked = () =>
      organs
        .locator("input:checked")
        .evaluateAll((all) => all.map((box) => box.closest("label")?.textContent));
    expect(await ticked()).toEqual([]);
    await page.getByLabel("Female", { exact: true }).check();
    expect(await ticked()).toEqual(["Cervix", "Uterus", "Ovaries", "Breasts"]);
    await expect(organs.getByRole("status")).toContainText("only a suggestion");
    await page.getByLabel("Male", { exact: true }).check();
    expect(await ticked()).toEqual(["Prostate"]);
    // Nothing is guessed for anyone else.
    for (const other of ["Intersex", "I don't know", "I'd rather not say"]) {
      await group(page, "Sex at birth").getByLabel(other).check();
      expect(await ticked()).toEqual([]);
      await expect(organs.getByRole("status")).toBeEmpty();
    }
    await page.getByLabel("Female", { exact: true }).check();
    expect((await inDatabase(email)).answers).toEqual({});

    // After surgery. From then on it's their own answer, whatever the sex at birth.
    await organs.getByLabel("Cervix").uncheck();
    await organs.getByLabel("Uterus").uncheck();
    await expect(organs.getByRole("status")).toBeEmpty();
    await page.getByLabel("Male", { exact: true }).check();
    expect(await ticked()).toEqual(["Ovaries", "Breasts"]);
    expect((await inDatabase(email)).answers).toEqual({});
    await press(page, "Continue");
    await at(page, 2);
    const saved = await inDatabase(email);
    expect(saved.sexAtBirth).toBe("male");
    expect(saved.answers).toMatchObject({ organs: { value: ["ovaries", "breasts"] } });
  });

  test("nothing ticked, none of these, not knowing and not saying are four things", async ({
    page,
  }) => {
    const email = "organs-none@example.com";
    await signUp(page, email);
    const organs = group(page, "Which of these do you have?");
    const save = async () => {
      await press(page, "Continue");
      await at(page, 2);
      const { answers } = await inDatabase(email);
      await open(page, 1);
      return answers.organs;
    };
    await open(page, 1);
    // A suggestion that they take away is no answer.
    await page.getByLabel("Male", { exact: true }).check();
    await organs.getByLabel("Prostate").uncheck();
    expect(await save()).toBeUndefined();
    // It is asked again, with the suggestion, until they answer it.
    await organs.getByLabel("None of these").check();
    expect(await save()).toMatchObject({ state: "answered", value: [] });
    await expect(organs.getByLabel("None of these")).toBeChecked();
    await organs.getByLabel("I don't know").check();
    await expect(organs.getByLabel("None of these")).not.toBeChecked();
    expect(await save()).toMatchObject({ state: "unknown" });
    await organs.getByLabel("I'd rather not say").check();
    expect(await save()).toMatchObject({ state: "declined" });
    await expect(organs.getByLabel("I'd rather not say")).toBeChecked();
  });

  test("skipping the screen saves no suggestion", async ({ page }) => {
    const email = "organs-skip@example.com";
    await signUp(page, email);
    await open(page, 1);
    await page.getByLabel("Male", { exact: true }).check();
    await press(page, "Skip");
    await press(page, "Go on without saving");
    await at(page, 2);
    expect(await inDatabase(email)).toMatchObject({ sexAtBirth: null, answers: {} });
  });
});

test("a height is saved as it was typed, whatever unit is looked at", async ({ page }) => {
  const email = "units@example.com";
  await signUp(page, email);
  await open(page, 1);
  const [height, weight] = [group(page, "Height"), group(page, "Weight")];
  await button(height, "Use centimeters").click();
  await height.getByLabel("Centimeters").fill("171,5");
  await button(height, "Use feet and inches").click();
  await expect(height.getByLabel("Feet")).toHaveValue("5");
  await expect(height.getByLabel("Inches")).toHaveValue("7.5");
  await weight.getByLabel("Pounds").fill("12");
  await press(page, "Continue");
  // The problem is named, and the keyboard is there.
  await expect(weight.getByRole("alert")).toHaveText("Write a weight from 45 to 1430 pounds.");
  await expect(weight.getByLabel("Pounds")).toBeFocused();
  await weight.getByLabel("I'd rather not say").check();
  await expect(weight.getByLabel("Pounds")).toHaveValue("");
  await press(page, "Continue");
  await at(page, 2);
  expect((await inDatabase(email)).answers).toMatchObject({
    heightCm: { typed: { value: 171.5, unit: "cm" } },
    weightKg: { state: "declined" },
  });
  await page.goto("/me/health");
  await expect(page.getByText("171.5 cm")).toBeVisible();
});

test("another unit is rounded as people do, and one from elsewhere is never saved again", async ({
  page,
}) => {
  const email = "imported-height@example.com";
  await signUp(page, email);
  await open(page, 1);
  const height = group(page, "Height");
  await height.getByLabel("Feet").fill("5");
  await height.getByLabel("Inches").fill("7.5");
  await button(height, "Use centimeters").click();
  await expect(height.getByLabel("Centimeters")).toHaveValue("171.5"); // 171.45
  await press(page, "Skip");
  await press(page, "Go on without saving");
  await at(page, 2);

  // More digits than the API takes from a person, and a day without a time.
  const heightCm = {
    state: "answered",
    value: 111.506,
    typed: { value: 111.506, unit: "cm" },
    at: "2020-02-03",
  };
  await control("health", email, { answers: JSON.stringify({ heightCm }) });
  await page.goto("/me/health");
  await expect(page.getByText("111.5 cm")).toBeVisible();
  await expect(page.getByText("Answered on February 3, 2020")).toBeVisible();
  await open(page, 1);
  await expect(height.getByLabel("Centimeters")).toHaveValue("111.5");
  await group(page, "Weight").getByLabel("I don't know").check();
  await press(page, "Continue");
  await at(page, 2);
  const { answers } = await inDatabase(email);
  expect(answers.heightCm).toEqual(heightCm);
  expect(answers.weightKg).toMatchObject({ state: "unknown" });
});

test("the three ways to say nothing are kept apart, and an answer can be taken back", async ({
  page,
}) => {
  const email = "three-ways@example.com";
  await signUp(page, email);
  await page.goto("/me/health");
  const part = page.getByRole("region", { name: "Smoking" });
  const answer = async (option: string | null) => {
    await button(part, /^(Answer|Change): Smoking$/).click();
    await settled(page);
    if (option) await part.getByLabel(option).check();
    else await button(part, "Take my answer back").click();
    await button(part, "Save").click();
    await expect(part.getByText("Saved.")).toBeVisible();
    return (await inDatabase(email)).answers.smoking?.state;
  };
  await expect(part).toContainText("Not answered");
  expect(await answer("I don't know")).toBe("unknown");
  await expect(part).toContainText("I don't know");
  expect(await answer("I'd rather not say")).toBe("declined");
  await expect(part).toContainText("I'd rather not say");
  expect(await answer("Never")).toBe("answered");
  expect(await answer(null)).toBeUndefined();
  await expect(part).toContainText("Not answered");
});

test("each screen says why it asks, and who can see the answers", async ({ page }) => {
  await signUp(page, "why@example.com");
  const whys = [
    ...[en["health.basics.why"], en["health.allergies.why"], en["health.medications.why"]],
    ...[en["health.conditions.why"], en["health.smoking.why"], en["health.cancer.why"]],
    en["health.relatives.why"],
  ];
  for (const [i, why] of whys.entries()) {
    await open(page, i + 1);
    await expect(page.getByText(why)).toBeVisible();
    await expect(page.getByText(en["health.onlyYou"])).toBeVisible();
    // Nothing about what it asks is in the tab or the address.
    expect(await page.title()).toMatch(/^Your health, step \d of 7 · /);
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(
      `/setup/health/${i + 1}`,
    );
  }
});

test("a cancer can be added to the conditions, and only by saving that form", async ({ page }) => {
  const email = "to-conditions@example.com";
  await signUp(page, email);
  await open(page, 6);
  await group(page, "Have you ever had cancer?").getByLabel("Yes, now or in the past").check();
  await page.getByLabel("Name", { exact: true }).fill("Thyroid cancer");
  const add = button(page, 'Add "Thyroid cancer" to your conditions too');
  await add.click();
  await expect(page.getByRole("heading", { name: "Add a condition" })).toBeFocused();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Thyroid cancer");
  await expect(page.getByRole("switch", { name: "Sensitive" })).toBeChecked();
  expect(new URL(page.url()).search).toBe("");
  await settled(page);
  await button(page, "Back").click();
  expect(await rows(email, "condition")).toEqual([]);
  // What they typed before is still there.
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Thyroid cancer");
  await settled(page);
  await add.click();
  await settled(page);
  await button(page, "Save").click();
  await expect(page.getByText('"Thyroid cancer" is in your conditions.')).toBeVisible();
  await expect(add).toHaveCount(0);
  expect(await rows(email, "condition")).toMatchObject([
    { name: "Thyroid cancer", sensitivity: "sensitive", source: "manual" },
  ]);
  // The question itself is not answered yet.
  expect((await inDatabase(email)).answers).toEqual({});
  await press(page, "Continue");
  await at(page, 7);
  expect((await inDatabase(email)).answers).toMatchObject({ hadCancer: { value: { had: true } } });
});

test("the last screen offers the second step, but not to those who have it", async ({ page }) => {
  const email = "offers-step@example.com";
  await signUp(page, email);
  await page.goto("/setup/done");
  await page.getByRole("link", { name: "Set up the second step" }).click();
  await expect(page).toHaveURL(/\/me\/security$/);
  await turnOn(page, email);
  await page.goto("/setup/done");
  await expect(heading(page, "That's it for now")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("link", { name: "Set up the second step" })).toHaveCount(0);
});

test("closing the card on Home leaves the questions in Me", async ({ page, browser }) => {
  const email = "dismisses@example.com";
  await signUp(page, email);
  await button(page, "Don't show this again").click();
  await expect(
    page.getByText("You can answer the questions in Me whenever you like."),
  ).toBeFocused();
  await expect(page.getByText("Finish setting up")).toHaveCount(0);
  const other = await browser.newPage();
  await signIn(other, email);
  await expect(heading(other, "Hello, Ada")).toBeVisible();
  await other.waitForLoadState("networkidle");
  await expect(other.getByText("Finish setting up")).toHaveCount(0);
  await other.getByRole("link", { name: "Me", exact: true }).click();
  await other.getByRole("link", { name: /^Your health questions/ }).click();
  await expect(other.getByRole("region")).toHaveCount(7);
  await other.close();
});

test("a new record ends the statement that there is none, and the page says so", async ({
  page,
}) => {
  const email = "ends@example.com";
  await signUp(page, email);
  await open(page, 2);
  await page.getByLabel("I have no known allergies").check();
  await press(page, "Continue");
  await at(page, 3);
  await page.getByRole("link", { name: "Back" }).click();
  await at(page, 2);
  await press(page, "Add an allergy");
  await page.getByLabel("What you're allergic to").fill("Penicillin");
  await page.getByLabel("Type").selectOption({ index: 1 });
  await press(page, "Save");
  await expect(page.getByRole("status").filter({ hasText: "in your records now" })).toContainText(
    'Before, you had answered "I have no known allergies". That answer has ended.',
  );

  // And from the pages of the records, where the message says nothing about health.
  await open(page, 3);
  await page.getByLabel("I take none").check();
  await press(page, "Continue");
  await at(page, 4);
  await page.goto("/records/medications/new");
  await page.getByLabel("Name", { exact: true }).fill("Metformin");
  await button(page, "Save").click();
  await expect(page.getByTestId("news")).toContainText(en["left.record.ended"]);
});

test("a statement that a document ended is told until it was seen", async ({ page }) => {
  const email = "ended-elsewhere@example.com";
  await signUp(page, email);
  await open(page, 2);
  await page.getByLabel("I have no known allergies").check();
  await press(page, "Continue");
  await at(page, 3);
  await control("import", email, { kind: "allergy", fields: "{}" });
  await page.goto("/home");
  await expect(page.getByText(en["home.ended"])).toBeVisible();
  await page.getByRole("link", { name: "Look at your answers" }).click();
  const part = page.getByRole("region", { name: "Allergies" });
  await expect(part).toContainText("An answer here has ended.");
  await button(part, "Change: Allergies").click();
  await expect(part).toContainText('You had answered "I have no known allergies".');
  await settled(page);
  await button(part, "OK, I've seen it").click();
  await expect(part.getByText("You had answered")).toHaveCount(0);
  // The button is gone, and the keyboard goes on at the questions below it.
  const questions = part.locator("fieldset").first();
  await expect(questions).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(questions.locator(":focus")).toHaveCount(1);
  await page.goto("/home");
  await expect(page.getByText("Finish setting up")).toBeVisible();
  await expect(page.getByText(en["home.ended"])).toHaveCount(0);
});

test("a statement beside a new record is refused, and the page shows what is there", async ({
  page,
}) => {
  const email = "contradicts@example.com";
  await signUp(page, email);
  await open(page, 4);
  await page.getByLabel("None that I know of").check();
  // On another device meanwhile.
  await control("import", email, { kind: "condition", fields: '{"name":"Asthma"}' });
  await press(page, "Continue");
  await expect(page.getByRole("alert").filter({ hasText: "didn't save" })).toBeVisible();
  await expect(page.getByRole("listitem").getByText("Asthma")).toBeVisible();
  await expect(page.getByLabel("None that I know of")).toHaveCount(0);
  expect((await inDatabase(email)).answers).toEqual({});
});

test("relatives can be changed and removed, and the others stay a question", async ({ page }) => {
  const email = "relatives@example.com";
  await signUp(page, email);
  await open(page, 7);
  await page.getByLabel("None that I know of").check();
  await press(page, "Continue");
  await open(page, 7);
  await press(page, "Add someone");
  await press(page, "Save");
  await expect(page.getByLabel("Who had it?")).toBeFocused();
  await page.getByLabel("Who had it?").selectOption("A sibling");
  await page.getByLabel("Which cancer?").selectOption("Colorectal cancer");
  await group(page, "How old were they").getByLabel("I don't know").check();
  await press(page, "Save");
  await expect(page.getByText('you had answered "None that I know of"')).toBeVisible();
  await expect(page.getByText("Age: I don't know")).toBeVisible();
  await settled(page);
  await page.getByLabel("I'd rather not say about the others").check();
  await press(page, "Continue");
  await expect(heading(page, "That's it for now")).toBeVisible();
  let saved = await inDatabase(email);
  expect(saved.answers).toMatchObject({ familyHistoryNone: { state: "declined" } });
  expect(saved.relatives).toMatchObject([{ relative: "sibling", ageNotGiven: "unknown" }]);

  await open(page, 7);
  await button(page, "Change A sibling: Colorectal cancer").click();
  await page.getByLabel("How old were they when it was found?").last().fill("61");
  await press(page, "Save");
  await expect(page.getByText("Found at age 61")).toBeVisible();
  await settled(page);
  await button(page, "Remove A sibling: Colorectal cancer").click();
  await expect(page.getByText("Remove this entry?")).toBeFocused();
  await press(page, "Remove it for good");
  await expect(page.getByText("It's removed.")).toBeFocused();
  saved = await inDatabase(email);
  expect(saved.relatives).toEqual([]);
});

test.describe("a request without an answer", () => {
  const loseAnswer = (page: Page, url: RegExp, method: string) => {
    let lost = 0;
    return page.route(url, async (route) => {
      if (route.request().method() !== method || lost++ > 0) return route.continue();
      await route.fetch();
      await route.abort();
    });
  };

  test("saves an answer once, and says that it isn't sure", async ({ page }) => {
    const email = "lost-answer-health@example.com";
    await signUp(page, email);
    await open(page, 5);
    await loseAnswer(page, /\/api\/health-profile/, "PATCH");
    await page.getByLabel("Never").check();
    await press(page, "Continue");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(en["form.unsure"]);
    await expect(page.getByLabel("Never")).toBeChecked();
    await press(page, "Continue");
    await at(page, 6);
    expect((await inDatabase(email)).answers).toMatchObject({ smoking: { state: "answered" } });
  });

  test("adds a relative once, and still says what that ended", async ({ page }) => {
    const email = "lost-relative@example.com";
    await signUp(page, email);
    await open(page, 7);
    await page.getByLabel("None that I know of").check();
    await press(page, "Continue");
    await open(page, 7);
    await loseAnswer(page, /\/api\/family-history/, "POST");
    await press(page, "Add someone");
    await page.getByLabel("Who had it?").selectOption("Father");
    await page.getByLabel("Which cancer?").selectOption("Colorectal cancer");
    await press(page, "Save");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(en["form.unsure"]);
    await press(page, "Save");
    await expect(page.getByText("That answer has ended.")).toBeVisible();
    expect((await inDatabase(email)).relatives).toHaveLength(1);
  });

  test("adds a condition once", async ({ page }) => {
    const email = "lost-condition@example.com";
    await signUp(page, email);
    await open(page, 6);
    await group(page, "Have you ever had cancer?").getByLabel("Yes, now or in the past").check();
    await page.getByLabel("Name", { exact: true }).fill("Melanoma");
    await button(page, 'Add "Melanoma" to your conditions too').click();
    await loseAnswer(page, /\/api\/health\/conditions/, "POST");
    await press(page, "Save");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(en["form.unsure"]);
    await press(page, "Save");
    await expect(page.getByText('"Melanoma" is in your conditions.')).toBeVisible();
    expect(await rows(email, "condition")).toHaveLength(1);
  });

  test("and Back instead of a second try: the page has looked again", async ({ page }) => {
    const email = "lost-then-back@example.com";
    await signUp(page, email);
    await open(page, 2);
    await page.getByLabel("I have no known allergies").check();
    await press(page, "Continue");
    await at(page, 3);
    await open(page, 2);
    await loseAnswer(page, /\/api\/health\/allergies/, "POST");
    await press(page, "Add an allergy");
    await page.getByLabel("What you're allergic to").fill("Penicillin");
    await page.getByLabel("Type").selectOption({ index: 1 });
    await press(page, "Save");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(en["form.unsure"]);
    await button(page, "Back").click();
    await expect(page.getByRole("listitem").getByText("Penicillin")).toBeVisible();
    await expect(page.getByText("That answer has ended.")).toBeVisible();
    await expect(page.getByLabel("I have no known allergies")).toHaveCount(0);
  });
});

test("without a connection, what was typed stays, and nothing is said to be saved", async ({
  page,
  context,
}) => {
  const email = "offline-health@example.com";
  await signUp(page, email);
  await open(page, 5);
  await page.getByLabel("Never").check();
  await context.setOffline(true);
  await press(page, "Continue");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(en["form.offline"], {
    timeout: 15_000,
  });
  await expect(page.getByLabel("Never")).toBeChecked();
  await context.setOffline(false);
  await press(page, "Continue");
  await at(page, 6);
});

test("a second press neither skips the next screen nor chooses on it", async ({ page }) => {
  const email = "double@example.com";
  await signUp(page, email);
  await open(page, 1);
  await button(page, "Skip").scrollIntoViewIfNeeded();
  const box = await button(page, "Skip").boundingBox();
  if (!box) throw new Error("no button");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.dblclick(x, y, { delay: 20 });
  await expect(page).toHaveURL(/\/health\/2$/);
  for (let i = 0; i < 3; i++) await page.mouse.click(x, y);
  await at(page, 2);
  await expect(page.locator("input:checked")).toHaveCount(0);
  expect((await inDatabase(email)).seenScreens).toEqual([1]);
});

test("two tabs don't undo each other's answers", async ({ page, context }) => {
  const email = "two-tabs-health@example.com";
  await signUp(page, email);
  await open(page, 6);
  const other = await context.newPage();
  await open(other, 6);
  await group(other, /gene change/)
    .getByLabel("I don't know, or I had no test")
    .check();
  await press(other, "Continue");
  await at(other, 7);
  await group(page, "Have you ever had cancer?").getByLabel("No", { exact: true }).check();
  await press(page, "Continue");
  await at(page, 7);
  expect((await inDatabase(email)).answers).toMatchObject({
    hadCancer: { value: { had: false } },
    riskGene: { state: "unknown" },
  });
});

test("a session that ends leads back to the same screen", async ({ page, context }) => {
  const email = "session-health@example.com";
  await signUp(page, email);
  await open(page, 5);
  await page.getByLabel("Never").check();
  await context.clearCookies();
  await press(page, "Continue");
  await expect(page).toHaveURL(/\/signin\?next=%2Fsetup%2Fhealth%2F5/);
  await signIn(page, email, page.url());
  await at(page, 5);
  await expect(page.getByLabel("Never")).not.toBeChecked();
  expect((await inDatabase(email)).answers).toEqual({});
});

test("in Me, cancer, genes and relatives are hidden until they are asked for", async ({ page }) => {
  const email = "hidden-health@example.com";
  await signUp(page, email);
  await page.evaluate(
    async (headers) => {
      const send = (path: string, method: string, body: object) =>
        fetch(`/api/${path}`, {
          method,
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      await send("health-profile", "PATCH", {
        answers: {
          hadCancer: { state: "answered", value: { had: true, which: ["Melanoma"] } },
          riskGene: { state: "answered", value: { has: true, which: { name: "BRCA2" } } },
        },
      });
      await send("family-history", "POST", { relative: "father", condition: "colorectal" });
    },
    await fromPage(page),
  );
  await page.goto("/me/health");
  await expect(page.getByRole("region")).toHaveCount(7);
  const all = await page.content();
  for (const secret of ["Melanoma", "BRCA2", "Colorectal"]) expect(all).not.toContain(secret);
  const cancer = page.getByRole("region", { name: "Cancer and genes" });
  await button(cancer, "Show: Cancer and genes").click();
  await expect(cancer).toContainText("Yes, now or in the past: Melanoma");
  await expect(cancer).toContainText("Yes: BRCA2");
  await button(cancer, "Hide: Cancer and genes").click();
  await expect(cancer).not.toContainText("BRCA2");
  await expect(button(cancer, "Show: Cancer and genes")).toBeFocused();
  const relatives = page.getByRole("region", { name: "Parents, siblings and children" });
  await button(relatives, /^Show/).click();
  await expect(relatives).toContainText("Father: Colorectal cancer");

  // In the words that they chose.
  await button(cancer, "Show: Cancer and genes").click();
  await button(cancer, "Change: Cancer and genes").click();
  await settled(page);
  await cancer.getByLabel("I don't know, or I had no test").check();
  await button(cancer, "Save").click();
  await expect(cancer).toContainText("I don't know, or I had no test");
  await expect(cancer.getByRole("radio")).toHaveCount(0);
});

test("someone from before isn't sent to the questions, and finds them on Home", async ({
  page,
}) => {
  const email = "older-health@example.com";
  await signUp(page, email);
  await control("older-text", email, { kind: "health_data" });
  await page.goto("/home");
  await expect(page).toHaveURL(/\/setup\/account/);
  await settled(page);
  await page.getByRole("checkbox").check();
  await button(page, "Continue").click();
  await expect(heading(page, "Hello, Ada")).toBeVisible();
  await expect(page.getByText("You've answered 0 of 7 short screens")).toBeVisible();
});

test("where they wanted to go stays the end of the way", async ({ page }) => {
  await page.goto("/signup?next=%2Faudit");
  await confirmEmail(page, "wanted@example.com");
  await fillDetails(page);
  await agree(page);
  await skipFamily(page);
  await at(page, 1);
  await press(page, "Skip");
  await at(page, 2);
  await page.goto("/setup/done?next=%2Faudit");
  await page.getByRole("link", { name: "Go on" }).click();
  await expect(page).toHaveURL(/\/audit$/);
  await page.goto("/setup/health/3?next=%2Faudit");
  await finishLater(page);
  await expect(page).toHaveURL(/\/audit$/);
  // Not round in a circle, and not to another site.
  for (const next of ["/setup/health/1", "//evil.example"]) {
    await page.goto(`/setup/health/3?next=${encodeURIComponent(next)}`);
    await finishLater(page);
    await expect(page).toHaveURL(/\/home$/);
  }
});

test("only the seven screens have a page", async ({ page }) => {
  await signUp(page, "no-eighth@example.com");
  for (const screen of ["0", "8", "x", "11"]) {
    await page.goto(`/setup/health/${screen}`);
    await expect(heading(page, en["page.notFoundTitle"])).toBeVisible();
  }
});

test("without family features, it says nothing about families", async ({ browser }) => {
  const page = await browser.newPage({ baseURL: NO_FAMILY_WEB });
  await signUp(page, "alone-health@example.com");
  await open(page, 7);
  await expect(page.getByText(en["health.onlyYou.noFamily"])).toBeVisible();
  await expect(page.getByText(en["health.onlyYou"])).toHaveCount(0);
  await press(page, "Skip");
  await expect(heading(page, "That's it for now")).toBeVisible();
  const { seenScreens } = await inDatabase("alone-health@example.com", PORTS.noFamilyControl);
  expect(seenScreens).toEqual([7]);
  await page.close();
});

test("without family features, the health questions follow the third step", async ({ browser }) => {
  const page = await browser.newPage({ baseURL: NO_FAMILY_WEB });
  const step = (text: string) => expect(page.getByRole("main").getByText(text)).toBeVisible();
  await page.goto("/signup");
  await step("Your account, step 1 of 3");
  await confirmEmail(page, "three-steps-health@example.com");
  await step("Your account, step 2 of 3");
  await fillDetails(page);
  await step("Your account, step 3 of 3");
  await agree(page);
  await at(page, 1);
  expect(await page.locator("body").innerText()).not.toMatch(/famil(y|ies)\b/i);
  await finishLater(page);
  await expect(page).toHaveURL(`${NO_FAMILY_WEB}/home`);
  await page.close();
});

test("the keyboard alone goes through a screen", async ({ page }) => {
  const email = "keyboard-health@example.com";
  await signUp(page, email);
  await open(page, 5);
  await expect(heading(page, "Smoking")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Never")).toBeChecked();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByLabel("I used to")).toBeChecked();
  await page.keyboard.press("Enter");
  await at(page, 6);
  await expect(heading(page, "Cancer and genes")).toBeFocused();
  expect((await inDatabase(email)).answers).toMatchObject({
    smoking: { value: { status: "former" } },
  });
});

test("the controls are large enough, readable, and fit in large text", async ({ page }) => {
  test.setTimeout(120_000);
  const email = "sizes-health@example.com";
  await signUp(page, email);
  const check = async (name: string) => {
    const small = await page
      .locator("main button, main a, main select, main input:not([type=radio], [type=checkbox])")
      .evaluateAll((all) =>
        all
          .filter((el) => el.getBoundingClientRect().height < 44)
          .map((el) => el.textContent || el.id),
      );
    expect(small, name).toEqual([]);
    const rows = await page
      .locator("main label:has(input)")
      .evaluateAll((all) => all.filter((el) => el.getBoundingClientRect().height < 44).length);
    expect(rows, name).toBe(0);
    expect(await hardToRead(page), name).toEqual([]);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide, name).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  };
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (let screen = 1; screen <= 7; screen++) {
      await open(page, screen);
      if (screen === 5) await page.getByLabel("I used to").check();
      if (screen === 6) {
        await page.getByLabel("Yes, now or in the past").check();
        await page.getByLabel("Name", { exact: true }).fill("Adenocarcinomaofthelung".repeat(4));
        await page.getByLabel("Yes", { exact: true }).check();
      }
      if (screen === 2) {
        await page.getByLabel("Yes, I'll add my allergies").click();
        await press(page, "Back");
        await press(page, "Continue");
        await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
        await press(page, "Skip");
        await expect(button(page, "Go on without saving")).toBeVisible();
      }
      await check(`screen ${screen} at ${width}`);
      if (screen === 7) {
        await press(page, "Add someone");
        await check(`a relative at ${width}`);
      }
    }
    for (const path of ["/setup/done", "/me/health", "/home"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await check(`${path} at ${width}`);
    }
  }
});

test("a few answers take under five minutes, by the count of screens and fields", async ({
  page,
}) => {
  await signUp(page, "counts-fields@example.com");
  let [screens, controls] = [0, 0];
  await page.setViewportSize({ width: 375, height: 800 });
  for (let screen = 1; screen <= 7; screen++) {
    await open(page, screen);
    screens++;
    // A question with choices counts once, and so does each field and group of boxes.
    controls += await page.evaluate(() => {
      const names = new Set(
        [...document.querySelectorAll<HTMLInputElement>("main input[type=radio]")].map(
          ({ name }) => name,
        ),
      );
      const typed = document.querySelectorAll("main input[inputmode], main select").length;
      const boxes = document.querySelectorAll("main fieldset fieldset:has(> label)").length;
      return names.size + typed + boxes;
    });
  }
  expect(screens).toBe(7);
  // Ten seconds to read each screen, and twelve for each thing on it that can be answered.
  expect(controls).toBeLessThanOrEqual(15);
  expect(screens * 10 + controls * 12).toBeLessThan(5 * 60);
});

test("no text on the way uses a dash as punctuation", () => {
  const texts = Object.entries(en).filter(([key]) => /^(health|home\.(setUp|ended))/.test(key));
  expect(texts.length).toBeGreaterThan(100);
  expect(texts.filter(([, text]) => /[–—]| - /.test(text))).toEqual([]);
  expect(t("en", "progress.step", { stage: "Your health", step: 1, of: 7 })).toBe(
    "Your health, step 1 of 7",
  );
});
