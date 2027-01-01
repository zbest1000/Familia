// With text at 200%, as set in a browser, nothing may need scrolling sideways.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { en } from "@familia/copy";
import { addDays, calendarDay } from "@familia/domain";
import { expect, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { CARD_PHOTO } from "./card";
import { clear, tap } from "./check-in";
import { ask, makeFamily } from "./families";
import { APP, PAGES } from "./pages";
import {
  agree,
  APP_CODE,
  appCode,
  askForCode,
  connect,
  control,
  enterCode,
  fillDetails,
  finishLater,
  fromPage,
  signIn,
  settled,
  skipFamily,
  signUp,
  signUpOnPages,
  startSetup,
  test,
  turnOn,
} from "./people";
import { addRecords } from "./records";
import { confirm, fill, makeLink, press, signUpAsTeen } from "./teens";

/** What sticks out, so that a failure says where to look. */
const tooWide = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
    // A dialog scrolls by itself, so the page does not get wider.
    return [document.documentElement, ...document.querySelectorAll("dialog[open]")]
      .filter((box) => box.scrollWidth > box.clientWidth)
      .flatMap((box) => {
        const right = box.getBoundingClientRect().left + box.clientWidth;
        const out = [...box.querySelectorAll("*")].filter(
          (el) => el.getBoundingClientRect().right > right + 1,
        );
        return out.length > 0 ? out : [box];
      })
      .map(
        (el) =>
          `${el.tagName} ${Math.round(el.getBoundingClientRect().right)} ${el.textContent?.slice(0, 40)}`,
      );
  });

for (const width of [375, 320]) {
  test(`at ${width} px, every page fits`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 800 });
    const bad: Record<string, string[]> = {};
    const check = async (name: string) => {
      const found = await tooWide(page);
      if (found.length > 0) bad[name] = found;
    };
    const visit = async (path: string) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Loading…")).toHaveCount(0);
      await check(path);
    };
    for (const path of ["/", "/signin", "/signup", "/accept", "/no-such-page"]) await visit(path);
    await page.goto("/signin");
    await askForCode(page, `someone.with.a.long.address.${width}@mail.example.com`);
    await check("the code");
    const email = `large-${width}@example.com`;
    await signUp(page, email, "Maximiliana-Alexandra");
    await addRecords(page);
    for (const path of PAGES) await visit(path);
    await turnOn(page, email);
    await check("the second step");
    await page.getByRole("button", { name: "Get new recovery codes" }).click();
    await expect(page.getByRole("listitem")).toHaveCount(10);
    await check("the codes");
    expect(bad).toEqual({});
  });
}

for (const width of [375, 320]) {
  test(`at ${width} px, the pages of a teen and their guardian fit`, async ({ page, browser }) => {
    test.setTimeout(120_000);
    const viewport = { width, height: 800 };
    await page.setViewportSize(viewport);
    const bad: Record<string, string[]> = {};
    const check = async (on: Page, name: string) => {
      const found = await tooWide(on);
      if (found.length > 0) bad[name] = found;
    };
    const teen = "Wolfeschlegelsteinhausen";
    await signUpAsTeen(page, `teen.large.${width}@example.com`, teen);
    const link = await makeLink(page);
    await press(page, en["teen.link.end"]);
    await expect(page.getByText(en["teen.link.stops"])).toBeVisible();
    await check(page, "waiting, with a link and a question");
    const other = await browser.newPage({ baseURL: WEB, viewport });
    await other.goto(link);
    await expect(other.getByText(en["teen.confirm.signedOut"])).toBeVisible();
    await check(other, "the link, signed out");
    await signUp(other, `guardian.large.${width}@example.com`, "Maximiliana-Alexandra");
    await other.goto(link);
    await press(other, en["teen.confirm.yes"]);
    await expect(other.getByText(en["teen.confirm.relationship.missing"])).toBeVisible();
    await check(other, "confirming, with a mistake");
    await confirm(other, teen);
    await check(other, "confirmed");
    await other.goto("/me/guardian");
    await press(other, fill(en["teen.mine.end.of"], { name: teen }));
    await expect(other.getByText(en["teen.mine.end.does"])).toBeVisible();
    await check(other, "the teen, with a question");
    await page.goto("/me/guardian");
    await expect(page.getByText(en["teen.mine.guardian.sees"])).toBeVisible();
    await check(page, "the guardian");
    await press(other, en["teen.mine.end"]);
    await expect(other.getByText(fill(en["teen.mine.end.done"], { name: teen }))).toBeVisible();
    await check(other, "the teen, after it has ended");
    expect(bad).toEqual({});
    await other.close();
  });
}

/** Every form and dialog in the source. The test below opens each of them. */
const FORMS = {
  "app/(app)/checkin/page.tsx": 1,
  "app/(app)/me/doctor/new/page.tsx": 1,
  "app/(app)/me/security/page.tsx": 1,
  "app/(app)/me/profile/page.tsx": 1,
  "app/(app)/packet/page.tsx": 1,
  "app/(auth)/signin/page.tsx": 2,
  "app/(auth)/signup/page.tsx": 2,
  "app/d/page.tsx": 1,
  "lib/account-closed.tsx": 1,
  "lib/alert-form.tsx": 1,
  "lib/agree-form.tsx": 1,
  "lib/care-team/form.tsx": 1,
  "lib/check-ins/edit-page.tsx": 1,
  "lib/check-ins/summary.tsx": 1,
  "lib/checkups/forms.tsx": 1, // used by three forms
  "lib/create-family.tsx": 1,
  "lib/details-form.tsx": 1,
  "lib/document-list.tsx": 1,
  "lib/doctor/write.tsx": 1,
  "lib/doses/set-page.tsx": 2,
  "lib/emergency/edit-card.tsx": 1,
  "lib/family-link.tsx": 1,
  "lib/family-person.tsx": 1,
  "lib/fresh-auth.tsx": 2,
  "lib/health/relatives.tsx": 1,
  "lib/health/screen-form.tsx": 1,
  "lib/insurance/photo.tsx": 1,
  "lib/insurance/plan-form.tsx": 1,
  "lib/join-family.tsx": 1,
  "lib/measurements/measurement-form.tsx": 1,
  "lib/pregnancy/check-in-page.tsx": 1,
  "lib/pregnancy/date-form.tsx": 1,
  "lib/records/record-form.tsx": 1,
  "lib/records/record-page.tsx": 1,
  "lib/reminders/reminder-form.tsx": 1,
  "lib/scan-code.tsx": 1,
  "lib/session.tsx": 1,
  "lib/sharing/kinds-form.tsx": 1, // for a family and for one person
  "lib/teen/confirm.tsx": 1, // opened in the test of teen accounts
};

test("a new form or dialog is added to the test below", () => {
  const src = join(APP, "..");
  const found = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => [file, readFileSync(join(src, file), "utf8").match(/<(form|dialog)\s/g)?.length])
    .filter(([, count]) => count);
  expect(Object.fromEntries(found)).toEqual(FORMS);
});

for (const width of [375, 320]) {
  test(`at ${width} px, every form and dialog fits`, async ({ page, browser }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 800 });
    const bad: Record<string, string[]> = {};
    const check = async (name: string, on = page) => {
      const found = await tooWide(on);
      if (found.length > 0) bad[name] = found;
    };
    const button = (name: string | RegExp, on = page) =>
      on.getByRole("button", { name, exact: true });
    const alert = page.getByRole("main").getByRole("alert");
    const email = `maximiliana.alexandra.forms.${width}@mail.example.com`;

    // Signing up and in, with what can go wrong.
    await page.goto("/signup");
    await page.getByLabel("Email").fill("ada@example");
    await button("Send code").click();
    await expect(alert).toBeVisible();
    await check("sign-up, with a mistake");
    const code = await askForCode(page, email);
    await check("the code to sign up");
    await enterCode(page, "2222-2222", "Continue");
    await expect(alert).toBeVisible();
    await check("a wrong code to sign up");
    await enterCode(page, code, "Continue");
    await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
    await button("Continue").click();
    await expect(alert).toBeVisible();
    await check("the details, with a mistake");
    await fillDetails(page, { firstName: "Maximiliana-Alexandra", dateOfBirth: "1985-09-30" });
    await settled(page);
    await button("Continue").click();
    await expect(alert).toHaveCount(2);
    await check("the agreements, with both missing");
    await agree(page);
    await expect(page.getByRole("heading", { name: "Your family" })).toBeVisible();
    await check("the step about a family");
    await button("Join a family").click();
    await check("joining a family, at sign-up");
    await button("Back to the choices").click();
    await skipFamily(page);
    await finishLater(page);
    await expect(page.getByRole("heading", { name: "Hello, Maximiliana" })).toBeVisible();
    await signUpAgain(page, email);
    await check("there is an account already");
    await page.goto("/signin");
    await askForCode(page, email);
    await button("Send a new code").click();
    await expect(page.getByRole("status")).toContainText("We sent a new code");
    await check("the code to sign in, sent again");

    // An account from before, and one whose agreement was withdrawn.
    const before = await browser.newPage({ baseURL: WEB, viewport: { width, height: 800 } });
    const old = `maximiliana.from.before.${width}@mail.example.com`;
    await signUp(before, old, "Maximiliana-Alexandra");
    await control("from-before", old);
    await before.goto("/setup/account");
    await before.getByLabel("Date of birth").fill("1985-09-30");
    await before.getByLabel("Country").selectOption("United States");
    await button("Continue", before).click();
    await expect(before.getByText("Is 30 September 1985 right?")).toBeVisible();
    await check("is the date right", before);
    await settled(before);
    await button("Yes, that's right", before).click();
    await expect(before.getByRole("heading", { name: "Your privacy" })).toBeVisible();
    await check("the agreements of an account from before", before);
    await agree(before);
    await expect(before.getByRole("heading", { name: "Hello, Maximiliana" })).toBeVisible();
    await before.evaluate(
      async (headers) => {
        await fetch("/api/account/consents/health_data", { method: "DELETE", headers });
      },
      await fromPage(before),
    );
    await before.reload();
    await expect(button("Agree again", before)).toBeVisible();
    await settled(before);
    await button("Agree again", before).click();
    await expect(before.getByRole("main").getByRole("alert")).toBeVisible();
    await check("withdrawn, with the agreement missing", before);
    await before.close();

    // Before there are any.
    await page.goto("/setup/health/2");
    await settled(page);
    await page.getByLabel("Yes, I'll add my allergies").click();
    await settled(page);
    await button("Back").click();
    await settled(page);
    await button("Continue").click();
    await expect(alert).toBeVisible();
    await check("allergies, with none added");

    // What is written down.
    let medication = "";
    for (const kind of [
      "conditions",
      "medications",
      "allergies",
      "vaccines",
      "visits",
      "results",
    ]) {
      await page.goto(`/records/${kind}/new`);
      await button("Save").click();
      await expect(alert).toBeVisible();
      await check(`${kind}, with something missing`);
      const name = page.locator("#name, #allergen");
      if (await name.count()) await name.fill("Levothyroxinesodiummonohydrate".repeat(4));
      const type = page.locator("#allergyType, #type");
      if (await type.count()) await type.selectOption({ index: 1 });
      await page.locator("#notes").fill("HIV");
      const day = page.getByLabel("Day", { exact: true }).first();
      await day.fill("31");
      await button("Save").click();
      await expect(alert).toBeVisible();
      await check(`${kind}, with a mistake in a date`);
      await day.fill("");
      await page.getByLabel("Year", { exact: true }).first().fill("2019");
      await button("Save").click();
      await expect(button("Remove")).toBeVisible();
      await check(`${kind}: one of them`);
      if (kind === "medications") {
        medication = page.url().split("/").at(-1) ?? "";
        await button("Mark as completed").click();
        await settled(page);
        await page.getByLabel("Year", { exact: true }).fill("2018");
        await button("Save").click();
        await expect(alert).toBeVisible();
        await check("when it was stopped, with a mistake");
        await settled(page);
        await button("Not now").click();
      }
      await button("Remove").click();
      await expect(button("Keep it")).toBeVisible();
      await check(`${kind}: removing it`);
    }
    for (const kind of ["Resting heart rate", "Weight", "Blood pressure"]) {
      await page.goto("/records/measurements/new");
      await page.getByRole("radio", { name: kind }).check();
      await button("Save").click();
      await expect(alert).toBeVisible();
      await check(`${kind}, with something missing`);
    }
    await page.getByLabel("Upper number").fill("121");
    await page.getByLabel("Lower number").fill("79");
    await page.getByLabel("Note").fill("Levothyroxinesodiummonohydrate".repeat(4));
    await button("Save").click();
    await expect(page.getByText("121 over 79 mmHg")).toBeVisible();
    await check("the measurements");
    await page.getByRole("link", { name: /^Change 121/ }).click();
    await settled(page);
    await button("Remove").click();
    await expect(button("Keep it")).toBeVisible();
    await check("a measurement: removing it");
    // When one of them is taken.
    await page.goto(`/records/doses/${medication}`);
    await page.getByLabel("Every few hours or days").check();
    await button("Save dose times").click();
    await expect(alert).toBeVisible();
    await check("doses every few hours, with a mistake");
    await page.getByLabel("At set times").check();
    await button("Add another time").click();
    await button("Save dose times").click();
    await expect(alert).toBeVisible();
    await check("dose times, with one missing");
    await page.getByLabel("Time 1", { exact: true }).fill("08:00");
    await page.getByLabel("Time 2", { exact: true }).fill("22:30");
    await button("Save dose times").click();
    await expect(page.getByText("The dose times are saved.")).toBeVisible();
    await page.getByLabel("How many I have").check();
    await button("Save refill").click();
    await expect(alert).toBeVisible();
    await check("the refill, with a mistake");
    await page.goto("/records/doses");
    await expect(page.getByRole("button", { name: /^Taken: / })).toHaveCount(2);
    await check("the doses of today");
    // The care team, and choosing from it.
    await page.goto("/records/care-team/new");
    await page.getByLabel("Phone").fill("5".repeat(61));
    await page
      .getByLabel("Name of the person")
      .fill("Wolfeschlegelsteinhausenbergerdorff".repeat(3));
    await button("Save").click();
    await expect(alert).toBeVisible();
    await check("someone of the care team, with a mistake");
    await page.getByLabel("Phone").fill("+1 555 010 0199 extension 12345678");
    await page.getByLabel("Website").fill(`portal.example.org/${"x".repeat(200)}`);
    await button("Save").click();
    await expect(button("Remove")).toBeVisible();
    await check("someone of the care team");
    await settled(page);
    await button("Remove").click();
    await expect(button("Keep it")).toBeVisible();
    await check("removing someone from the care team");
    await page.goto("/records/care-team");
    await expect(page.getByRole("link", { name: /^Call/ })).toBeVisible();
    await check("the care team");
    await page.goto("/records/visits/new");
    await button(/^Choose from your care team/).click();
    await expect(button(/^Wolfe/)).toBeVisible();
    await check("choosing from the care team");
    await page.goto("/records/insurance/new");
    await button("Save").click();
    await expect(alert).toBeVisible();
    await check("an insurance plan, with something missing");
    await page.getByLabel("Kind of plan").selectOption("Medical");
    await page.getByLabel("Insurer").fill("Krankenversicherungsgesellschaft".repeat(3));
    await page.getByLabel("Member ID").fill("XYZ123456789".repeat(5));
    await page.getByLabel("Photo of the front").setInputFiles(CARD_PHOTO);
    await button("Save").click();
    await button("Front of the card").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await check("a photo of an insurance card");
    await button("Close").click();
    await check("an insurance card");
    await settled(page);
    await button("Remove").click();
    await expect(button("Keep it")).toBeVisible();
    await check("an insurance card: removing it");
    await page.goto("/records/insurance");
    await button(/^Show the member ID/).click();
    await expect(button(/^Hide the member ID/)).toBeVisible();
    await check("the insurance plans");
    // The health questions, with what they open and what can go wrong.
    await page.goto("/setup/health/1");
    await settled(page);
    await page.getByLabel("Pounds").fill("1");
    await button("Continue").click();
    await expect(alert).toBeVisible();
    await check("the basics, with a mistake");
    await page.goto("/setup/health/6");
    await settled(page);
    const second = await page.context().newPage();
    await second.goto("/setup/health/6");
    await settled(second);
    await second.getByLabel("Yes, now or in the past").check();
    await second.getByLabel("Name", { exact: true }).fill("Osteosarcoma".repeat(6));
    await button("Continue", second).click();
    await expect(second).toHaveURL(/7$/);
    await second.close();
    await page.getByLabel("No", { exact: true }).check();
    await button("Continue").click();
    await expect(page.getByText("Saved now: ")).toBeVisible();
    await settled(page);
    await button("Continue").click();
    await expect(alert).toHaveCount(2);
    await check("an answer that another tab saved");
    await settled(page);
    await button("Use what was saved").click();
    await settled(page);
    await page.getByLabel("Yes, now or in the past").check();
    await page.getByLabel("Name", { exact: true }).fill("Adenocarcinoma".repeat(6));
    await page.getByLabel("Yes", { exact: true }).check();
    await check("cancer and genes");
    await button("Finish later").click();
    await expect(button("Stay here")).toBeVisible();
    await check("leaving with something typed");
    await settled(page);
    await button("Stay here").click();
    await settled(page);
    await button(/^Add "Adeno/).click();
    await settled(page);
    await check("a condition from an answer");
    await page.goto("/setup/health/7");
    await settled(page);
    await button("Add someone").click();
    await settled(page);
    await button("Save").click();
    await expect(alert).toBeVisible();
    await check("a relative, with a mistake");
    // Reminders: one of their own, and before it is deleted.
    await page.goto("/me/reminders");
    await button("Add a reminder").click();
    await page.getByLabel("Something else").check();
    await page.getByLabel("Your text").fill("Wolfeschlegelsteinhausenbergerdorff".repeat(2));
    await button("Add another time").click();
    await button("Save").click();
    await expect(alert).toBeVisible();
    await check("a reminder, with a mistake");
    await page.getByLabel("Again and again between two times").check();
    await page.getByLabel("Email me this reminder").check();
    await button("Save").click();
    await expect(button("Stop all reminder emails")).toBeVisible();
    await check("the reminders");
    await button(/^Delete: Wolfe/).click();
    await check("before a reminder is deleted");
    // Checkups: a date, what the doctor said, and one of their own.
    await page.goto("/me/checkups");
    await button("I had this done: Eye exam").click();
    await button("Save").click();
    await expect(alert).toBeVisible();
    await check("when a checkup was done, with a mistake");
    await button("Cancel").click();
    await page.getByText("More: Eye exam").click();
    await button("Change: Eye exam").click();
    await page.getByLabel("Every how many months?").fill("0");
    await button("Save").click();
    await expect(alert).toBeVisible();
    await check("the time until the next checkup, with a mistake");
    await button("Cancel").click();
    await button("Add a checkup").click();
    await button("Save").click();
    await expect(alert).toBeVisible();
    await check("a checkup of their own, with a mistake");
    await page.getByLabel("Name", { exact: true }).fill("Echocardiographyultrasound".repeat(3));
    await button("Save").click();
    await expect(page.getByRole("status")).toBeVisible();
    await button("Show sexual health checkups").click();
    await expect(button("No answer").first()).toBeVisible();
    await check("checkups, with sexual health");
    await page.goto("/checkin");
    await tap(page, "Pain", 7);
    await button("Save check-in").click();
    await expect(button("Save check-in")).toHaveCount(0);
    await check("a check-in was saved");
    await page.getByRole("link", { name: "See your past check-ins" }).click();
    await page.getByRole("radio", { name: "Choose dates" }).check();
    await button("Show summary").click();
    await expect(page.getByText("Choose a day.")).toBeVisible();
    await check("the days of a summary, with a mistake");
    await page.locator("li a", { hasText: "Pain 7 of 10" }).click();
    await button("Delete").click();
    await settled(page);
    await check("the question before a check-in is deleted");
    await button("Keep it").click();
    await page.getByRole("link", { name: "Correct" }).click();
    await clear(page, "Pain");
    await button("Save").click();
    await expect(alert).toBeVisible();
    await check("a check-in to correct, with a mistake");
    await tap(page, "Pain", 7);
    await page.goto("/me/weeks");
    await button("Start").click();
    await expect(alert).toBeVisible();
    await check("following a pregnancy, without a date");
    await page.locator("#weeks-date").fill(addDays(calendarDay(new Date()), 100));
    await button("Start").click();
    await expect(button("End this")).toBeVisible();
    await page.goto("/me/weeks/check-in");
    await button("Save check-in").click();
    await expect(alert).toBeVisible();
    await check("a check-in there, with nothing in it");
    await page.goto("/records/documents");
    await page.locator("#document-title").fill("x".repeat(201));
    await page.getByLabel("File (a PDF or a photo)").setInputFiles({
      name: "a.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    });
    await button("Upload").click();
    await expect(alert).toBeVisible();
    await check("a document, with a mistake");
    await page.goto("/packet");
    await page.locator("#reason").fill("x".repeat(201));
    await button("Generate PDF").click();
    await expect(alert).toBeVisible();
    await check("the packet, with a mistake");
    await page.locator("#reason").fill("");
    await page.goto("/me/emergency/edit");
    await button("Add a person").click();
    await button("See the card").click();
    await expect(alert).toBeVisible();
    await check("the emergency card, with a mistake");
    await page.getByLabel("Name", { exact: true }).fill("Maximiliana-Alexandra".repeat(4));
    await page.getByLabel("Who they are to you (optional)").fill("Grandmother".repeat(3));
    await page.getByLabel("Phone number").fill("+1 (555) 010-0123 ext. 123456");
    await button("See the card").click();
    await expect(button("Save the card")).toBeVisible();
    await check("the emergency card, before it is saved");
    await button("Save the card").click();
    await expect(button("Keep it on this device")).toBeVisible();
    await check("the emergency card");
    await page.goto("/me/emergency/code");
    await button("Turn the code on").click();
    await expect(button("Save as a picture")).toBeVisible();
    await check("the code of the emergency card");
    // What a doctor sees, and writes.
    await page.goto("/me/doctor/new");
    await button("Make the link").click();
    await expect(alert).toBeVisible();
    await check("something for a doctor, with nothing chosen");
    await page.getByLabel("Conditions", { exact: true }).check();
    await button("Make the link").click();
    await expect(page.getByTestId("doctor-code")).toBeVisible();
    await check("the link and the code for a doctor");
    const doctor = await browser.newPage({ viewport: { width, height: 800 } });
    await doctor.goto(await page.getByLabel("The same as a link").inputValue());
    await button("Open", doctor).click();
    await expect(doctor.getByRole("main").getByRole("alert")).toBeVisible();
    await check("the doctor's page, with a mistake in the code", doctor);
    await doctor
      .getByLabel("Code", { exact: true })
      .fill((await page.getByTestId("doctor-code").textContent()) ?? "");
    await button("Open", doctor).click();
    await expect(doctor.getByTestId("doctor-view")).toBeVisible();
    await button("Send to the patient", doctor).click();
    await expect(doctor.getByRole("main").getByRole("alert").first()).toBeVisible();
    await check("the doctor's page, with a mistake in a note", doctor);
    await doctor.getByLabel("Your name").fill("Wolfeschlegelsteinhausen".repeat(4));
    await doctor.getByLabel("Your note").fill("Levothyroxinesodiummonohydrate".repeat(4));
    await button("Send to the patient", doctor).click();
    await expect(doctor.getByText(/^Sent\./)).toBeVisible();
    await check("the doctor's page, after a note", doctor);
    await doctor.close();
    await page.goto("/me/doctor/notes");
    await expect(button("Dismiss")).toBeVisible();
    await check("what a doctor wrote");
    await page.goto("/me/profile");
    await page.getByLabel("Date of birth").fill("2019-03-04");
    await button("Save").click();
    await expect(alert).toBeVisible();
    await check("the profile, with a date under 18");
    await page.getByLabel("Date of birth").fill("");
    await button("Save").click();
    await expect(page.getByLabel("Date of birth")).toBeFocused();
    await check("the profile, with a mistake");
    await page.getByLabel("Date of birth").fill("1985-09-30");
    await page.goto("/me/privacy");
    await settled(page);
    await button("Withdraw this agreement").click();
    await expect(button("Keep it")).toBeVisible();
    await check("the question before withdrawing");

    // An old connection, a private note, and an alert.
    const other = await browser.newPage({ baseURL: WEB, viewport: { width, height: 800 } });
    const relative = `relative.forms.${width}@example.com`;
    await signUp(other, relative, "Wolfeschlegelsteinhausen");
    await control("note", email, { other: relative, type: "grandchild" });
    await page.goto("/family");
    await expect(page.getByRole("heading", { name: "Your private notes" })).toBeVisible();
    await check("a private note");
    await connect(email, relative, { proposed: "1" });
    for (const each of [other, page]) {
      await each.goto("/family");
      await expect(each.getByRole("button", { name: /^Decline/ })).toBeVisible();
      await check("an old connection", each);
      await settled(each);
      await each.getByRole("button", { name: /^Agree/ }).click();
      await expect(each.getByRole("status")).toBeVisible();
      await check("agreed", each);
    }
    await button("Send an alert").click();
    await page.locator("#alert-kind").selectOption({ index: 1 });
    await button("Send").click();
    await expect(alert).toBeVisible();
    await check("an alert to nobody");
    await page.locator("#alert-to input").check();
    await page.locator("#alert-topic").fill("x".repeat(301));
    await button("Send").click();
    await expect(alert).toBeVisible();
    await check("an alert, with a mistake");
    await settled(page);
    await button(/^Delete: /).click();
    await check("the question before deleting a note");

    // A family with a long name, from both sides.
    await page.goto("/family/new");
    await settled(page);
    await button("Create the family").click();
    await expect(alert).toBeVisible();
    await check("a new family, without a name");
    await page.getByLabel("Name of the family").fill("Wolfeschlegelsteinhausenbergerdorff");
    await settled(page);
    await button("Create the family").click();
    await expect(alert).toBeVisible();
    await check("a new family, with the agreement missing");
    await page.goto("/family");
    const family = await makeFamily(page, "Wolfeschlegelsteinhausenbergerdorff 1985");
    await ask(other, family);
    await page.goto("/home");
    await expect(page.getByText(/^Someone asked to join/)).toBeVisible();
    await check("home, with something new");
    await page.goto(`/family/${family.id}`);
    await expect(page.getByText("Asking to join")).toBeVisible();
    await check("a family's page, with a request");
    await settled(page);
    await button(/^Approve: /).click();
    await expect(page.getByRole("status")).toBeVisible();
    await button("Show the code large").click();
    await check("the code, large");
    await page.keyboard.press("Escape");
    await button(/^More about /).click();
    await button(/^What is .* to you\?$/).click();
    await check("how they are related");
    await button("Cancel").click();
    await settled(page);
    await button(/^Block /).click();
    await page.getByText("What a block can't hide").click();
    await check("the question before blocking");
    await page.goto("/family/sharing");
    await button(/^Choose for /)
      .first()
      .click();
    await check("what to share with a family");
    await button("Cancel").click();
    await button(/^Choose for /)
      .last()
      .click();
    await button("Show my sensitive records").click();
    await expect(button("Hide them")).toBeVisible();
    await expect(page.getByText("Loading…")).toHaveCount(0);
    await check("what to share with one person");
    await other.goto(family.url);
    await settled(other);
    await button("Ask to join", other).click();
    await expect(other.getByRole("main").getByRole("alert")).toBeVisible();
    await check("asking to join, with a mistake", other);
    await other.goto("/join");
    await settled(other);
    await button("Not now", other).click();
    await expect(other).toHaveURL(`${WEB}/family`);
    await other.goto("/join");
    await button("Open the link", other).click();
    await expect(other.getByRole("main").getByRole("alert")).toBeVisible();
    await check("joining a family, with a mistake", other);
    await other.goto("/setup/family");
    await expect(other.getByText(/^You're in Wolfe.* now\.$/)).toBeVisible();
    await check("in a family already, at sign-up", other);
    await button("Back to the choices", other).click();
    await button("Create a family", other).click();
    await other.getByLabel("Name of the family").fill("Wolfeschlegelsteinhausenbergerdorff");
    await settled(other);
    await other.getByLabel(/^I agree that this family sees/).check();
    await settled(other);
    await button("Create the family", other).click();
    await expect(other.getByRole("heading", { name: "Your family is created" })).toBeVisible();
    await check("a new family, at sign-up", other);

    // The second step, and the dialog that asks whether it is them.
    await page.goto("/me/security");
    await control("not-fresh", email);
    await button("Set up the second step").click();
    await expect(button("Email me a code")).toBeVisible();
    await check("the dialog");
    await button("Email me a code").click();
    await expect(page.getByLabel(`Code sent to ${email}`)).toBeVisible();
    await check("the dialog with the code");
    await enterCode(page, "2222-2222", "Confirm");
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
    await check("the dialog with a wrong code");
    await enterCode(page, await control("code", email), "Confirm");
    await expect(button("Turn on")).toBeVisible();
    await check("the setup");
    await button("Cancel").click();
    const { secret } = await startSetup(page, email);
    await page.getByLabel("Six-digit code").fill("000000");
    await button("Turn on").click();
    await expect(alert).toBeVisible();
    await check("the setup with a wrong code");
    await page.getByLabel("Six-digit code").fill(await appCode(email, secret));
    await button("Turn on").click();
    await expect(page.getByText("The second step is on, and your other devices")).toBeVisible();
    await button("Get new recovery codes").click();
    await expect(button("Keep the old codes")).toBeVisible();
    await check("new codes");
    await button("Keep the old codes").click();
    await button("Turn off the second step").click();
    await expect(button("Keep it on")).toBeVisible();
    await check("turning it off");
    await control("not-fresh", email);
    await button("Turn off").click();
    await expect(page.getByRole("dialog").getByLabel(APP_CODE)).toBeVisible();
    await check("the dialog for the app");
    await button("Cancel").click();
    await page.goto(`/undo-second-step#${"A".repeat(43)}`);
    await button("This wasn't me: turn it off").click();
    await expect(page.getByText("This link doesn't work any more.")).toBeVisible();
    await check("a link that ended");

    // What takes the place of a page. The other tab is this browser's too.
    const tab = await page.context().newPage();
    await page.goto("/checkin");
    await expect(button("Save check-in")).toBeVisible();
    await page.route("**/api/users/me", (route) => route.abort());
    await signIn(tab, email);
    await expect(tab.getByLabel(APP_CODE)).toBeVisible();
    await check("the second step to sign in", tab);
    await signUpOnPages(tab, `someone.else.forms.${width}@example.com`);
    await expect(button("Try again")).toBeVisible({ timeout: 15_000 });
    await check("hidden, without an answer");
    await page.unrouteAll();
    await button("Try again").click();
    await expect(page.getByRole("heading", { name: "Someone else is signed in" })).toBeVisible();
    await check("someone else");
    await other.close();
    expect(bad).toEqual({});
  });
}

async function signUpAgain(page: Page, email: string): Promise<void> {
  await page.goto("/signup");
  await enterCode(page, await askForCode(page, email), "Continue");
  await expect(page.getByRole("link", { name: "Sign in instead" })).toBeVisible();
}
