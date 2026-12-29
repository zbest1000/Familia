// A visit share: made by its person, opened by a doctor with the link and the code, and what
// the doctor writes back.

import { expect, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { send } from "./families";
import { fromPage, look, settled, signUp, test } from "./people";
import { strangers, watch } from "./watch";

const PAGE = "/me/doctor";

async function addHealth(page: Page): Promise<void> {
  const statuses = await page.evaluate(
    async (headers) => {
      const add = async (path: string, body: object) =>
        (
          await fetch(`/api/health/${path}`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        ).status;
      return [
        await add("allergies", { allergen: "Penicillin", allergyType: "drug", status: "active" }),
        await add("conditions", { name: "Asthma", status: "active" }),
        await add("conditions", { name: "Epilepsy", status: "active", sensitivity: "sensitive" }),
        await add("conditions", { name: "Migraine", status: "active", sensitivity: "sensitive" }),
        await add("lab-results", { name: "Ferritin", value: "41", unit: "ng/mL", status: "final" }),
      ];
    },
    await fromPage(page),
  );
  expect(statuses).toEqual([201, 201, 201, 201, 201]);
}

/** From the page for a new one, to the link and the code. */
async function make(page: Page, parts: string[]): Promise<{ url: string; code: string }> {
  await page.goto(`${PAGE}/new`);
  for (const part of parts) await page.getByLabel(part, { exact: true }).check();
  await page.getByRole("button", { name: "Make the link" }).click();
  return shown(page);
}

async function shown(page: Page): Promise<{ url: string; code: string }> {
  await expect(page.getByRole("heading", { name: "For your doctor" })).toBeFocused();
  const url = await page.getByLabel("The same as a link").inputValue();
  return { url, code: (await page.getByTestId("doctor-code").textContent()) ?? "" };
}

async function open(doctor: Page, code: string): Promise<void> {
  await doctor.getByLabel("Code", { exact: true }).fill(code);
  await doctor.getByRole("button", { name: "Open", exact: true }).click();
}

const view = (page: Page) => page.getByTestId("doctor-view");

test("a doctor sees what was chosen, writes back, and it is over when its person ends it", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120_000);
  const picture = (file: string) => info.outputPath(file);
  await signUp(page, "doctor-main@example.com");
  await addHealth(page);
  await page.goto("/me");
  await page.getByRole("link", { name: /^Show your doctor/ }).click();
  await expect(page.getByText("You show nothing to a doctor now.")).toBeVisible();
  await page.getByRole("link", { name: "Show something to a doctor" }).click();

  // Nothing is chosen for them, and no sensitive name is there before they ask for it.
  await expect(page.getByRole("button", { name: "Show them and choose" })).toBeVisible();
  await expect(page.locator('input[type="checkbox"]:checked')).toHaveCount(0);
  await expect(page.getByText("Epilepsy")).toHaveCount(0);
  await expect(
    page.getByText("Your name is always shown, and your date of birth too if you have saved it."),
  ).toBeVisible();
  // The notes are about all the others, so they come after them.
  const parts = page.getByRole("group", { name: "Parts" }).getByRole("checkbox");
  await expect(parts.last()).toHaveAccessibleName("Your notes on all of these");
  await page.getByRole("button", { name: "Make the link" }).click();
  await expect(page.getByText("Choose at least one part.", { exact: true })).toBeVisible();
  await page.getByLabel("Allergies", { exact: true }).check();
  await page.getByLabel("Conditions", { exact: true }).check();
  await page.getByRole("button", { name: "Show them and choose" }).click();
  await page.getByLabel(/Epilepsy/).check();
  await expect(page.getByText("1 sensitive item is left out.")).toBeVisible();
  await look(page, "doctor-new", picture);
  await page.getByRole("button", { name: "Make the link" }).click();
  const { url, code } = await shown(page);
  expect(url).toMatch(/\/d#[\w-]{43}$/);
  expect(code).toMatch(/^\d{3} \d{3}$/);
  expect(page.url()).not.toContain("#");
  await expect(page.getByRole("img", { name: /^Code to scan/ })).toBeVisible();
  await look(page, "doctor-ready", picture);

  const elsewhere = await browser.newContext();
  const { urls, refused } = await watch(elsewhere);
  const doctor = await elsewhere.newPage();
  const answer = await doctor.goto(url);
  expect(answer?.headers()).toMatchObject({
    "x-robots-tag": expect.stringContaining("noindex") as unknown,
    "cache-control": expect.stringContaining("no-store") as unknown,
    "referrer-policy": "no-referrer",
  });
  await expect(doctor.getByRole("heading", { name: "From a patient" })).toBeVisible();
  // Nothing about whose it is before the code.
  await expect(doctor.getByText("Ada")).toHaveCount(0);
  await open(doctor, "12");
  await expect(doctor.getByText("Type the 6 digits.")).toBeVisible();
  await open(doctor, code === "000 000" ? "111 111" : "000 000");
  await expect(doctor.getByText(/^This doesn't open anything/)).toBeVisible();
  await look(doctor, "doctor-code", picture);
  await open(doctor, code);
  await expect(doctor.getByRole("heading", { level: 1 })).toHaveText(/Ada/);
  for (const text of ["Penicillin", "Asthma", "Epilepsy", "This may not be complete."]) {
    await expect(view(doctor)).toContainText(text);
  }
  // Not chosen: one by one, and a whole part, which it says is left out.
  await expect(view(doctor)).not.toContainText("Migraine");
  await expect(view(doctor)).not.toContainText("Ferritin");
  await expect(view(doctor)).toContainText("Left out by the patient");
  await expect(view(doctor)).not.toContainText(/pregnan|check-in/i);

  // A note, and something for the records.
  await doctor.getByRole("button", { name: "Send to the patient" }).click();
  await expect(doctor.getByText("Write your name.")).toBeVisible();
  await doctor.getByLabel("Your name").fill("Dr. Eva Test");
  await doctor.getByLabel("Your note").fill("Drink enough water.");
  await doctor.getByRole("button", { name: "Send to the patient" }).click();
  await expect(doctor.getByText(/^Sent\. The patient can see it now/)).toBeFocused();
  await doctor.getByLabel("What do you want to write?").selectOption("Condition");
  await doctor.getByLabel("Name of the condition").fill("Low iron");
  await doctor.getByRole("button", { name: "Send to the patient" }).click();
  await expect(doctor.getByText(/^Sent\./)).toBeVisible();
  await doctor.getByLabel("What do you want to write?").selectOption("Next appointment");
  await doctor.getByLabel("Kind of visit").selectOption("Specialist");
  await doctor.getByLabel("Date", { exact: true }).fill("2031-03-04");
  await doctor.getByLabel("Time (optional)").fill("09:30");
  await look(doctor, "doctor-open", picture);
  await doctor.getByRole("button", { name: "Send to the patient" }).click();
  await expect(doctor.getByText(/^Sent\./)).toBeVisible();

  // The page asked only this site, and the secret was in no address.
  const token = url.split("#")[1] ?? "";
  expect(urls.length).toBeGreaterThan(3);
  expect(strangers(urls, WEB)).toEqual([]);
  expect(refused).toEqual([]);
  const plain = code.replace(" ", "");
  expect(urls.filter((one) => one.includes(token) && !one.startsWith(url))).toEqual([]);
  expect(urls.filter((one) => one.includes(plain))).toEqual([]);
  expect(await elsewhere.cookies()).toEqual([]);
  expect(
    await doctor.evaluate(() => [localStorage.length, sessionStorage.length]),
    "nothing is kept in the doctor's browser",
  ).toEqual([0, 0]);

  // Its person checks each.
  await page.goto(PAGE);
  await expect(page.getByText(/^Opened once/)).toBeVisible();
  await expect(page.getByText("3 things to check")).toBeVisible();
  await look(page, "doctor-shares", picture);
  await page.getByRole("link", { name: /^From your doctor/ }).click();
  const item = (text: string) => page.getByRole("listitem").filter({ hasText: text });
  await expect(item("Low iron")).toContainText("Dr. Eva Test, not verified");
  await look(page, "doctor-inbox", picture);
  await item("Low iron").getByRole("button", { name: "Add to my records" }).click();
  await expect(page.getByText("It's in your records now.")).toBeFocused();
  await item("Drink enough water.").getByRole("button", { name: "Keep it here" }).click();
  await expect(page.getByText("It's kept here.")).toBeFocused();
  await settled(page);
  await item("March 4, 2031").getByRole("button", { name: "Dismiss" }).click();
  await settled(page);
  await item("March 4, 2031").getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByText("It's deleted.")).toBeFocused();
  await expect(item("March 4, 2031")).toHaveCount(0);
  await page.getByRole("link", { name: "See the record" }).click();
  await expect(page.getByRole("heading", { name: "Low iron" })).toBeVisible();
  await expect(page.getByText("Written by a clinician, not verified")).toBeVisible();
  await expect(page.getByText("Dr. Eva Test, not verified")).toBeVisible();

  // And wherever else it is: in the list, on the timeline and on the emergency card.
  const unverified = "written by a clinician, not verified";
  for (const path of ["/records/conditions", "/records/timeline"]) {
    await page.goto(path);
    const row = page.getByRole("listitem").filter({ hasText: "Low iron" });
    await expect(row.last()).toContainText(unverified);
  }
  const { savedAt, candidates } = await send<{
    savedAt: string | null;
    candidates: { id: string; name: string }[];
  }>(page, "GET", "emergency/card");
  const id = candidates.find(({ name }) => name === "Low iron")?.id;
  await send(page, "PATCH", "emergency/card", {
    since: savedAt,
    choice: {
      ...{ showName: true, showBirthDate: false, bloodType: null, contacts: [] },
      items: [{ kind: "condition", id, sensitive: false }],
    },
  });
  await page.goto("/me/emergency");
  await expect(page.getByTestId("emergency-card")).toContainText(unverified);

  // Shown again, the same.
  await page.goto(PAGE);
  await page.getByRole("button", { name: /^Show the link and the code/ }).click();
  expect(await shown(page)).toEqual({ url, code });
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("doctor-code")).toHaveCount(0);

  await settled(page);
  await page.getByRole("button", { name: /^End the one/ }).click();
  await settled(page);
  await page.getByRole("button", { name: "End it now" }).click();
  await expect(page.getByText(/^It's ended\./)).toBeFocused();
  // What the doctor was typing is not lost, and is not sent.
  await doctor.getByLabel("What do you want to write?").selectOption("Note");
  await doctor.getByLabel("Your note").fill("Too late");
  await doctor.getByRole("button", { name: "Send to the patient" }).click();
  await expect(doctor.getByText(/^It wasn't sent\./)).toBeVisible();
  await expect(doctor.getByLabel("Your note")).toHaveValue("Too late");
  // The records are gone at once, also without loading the page again.
  await expect(doctor.getByRole("heading", { name: "This is closed" })).toBeVisible();
  await expect(view(doctor)).toHaveCount(0);
  await expect(doctor.getByText("Penicillin")).toHaveCount(0);
  await expect(doctor.getByText(/Ada/)).toHaveCount(0);
  await doctor.reload();
  await expect(view(doctor)).toHaveCount(0);
  await open(doctor, code);
  await expect(doctor.getByText(/^This doesn't open anything/)).toBeVisible();
  await elsewhere.close();

  await page.goto("/audit");
  await expect(page.getByText(/^Someone opened what you showed a doctor/).first()).toBeVisible();
});

test("five wrong codes lock it, and its person sees that", async ({ page, browser }) => {
  await signUp(page, "doctor-locked@example.com");
  const { url, code } = await make(page, ["Allergies"]);
  const elsewhere = await browser.newContext();
  const doctor = await elsewhere.newPage();
  await doctor.goto(url);
  for (let i = 0; i < 5; i += 1) {
    const answer = doctor.waitForResponse("**/api/doctor-shares/open");
    await open(doctor, code === "000 000" ? "111 111" : "000 000");
    expect((await answer).status()).toBe(404);
  }
  await expect(doctor.getByText(/^This doesn't open anything/)).toBeVisible();
  await open(doctor, code);
  await expect(doctor.getByText(/^This doesn't open anything/)).toBeVisible();
  await expect(view(doctor)).toHaveCount(0);
  await elsewhere.close();
  await page.goto(PAGE);
  await expect(page.getByText(/^It's locked/)).toBeVisible();
});

test("the doctor's page fits a small screen with large text", async ({ page, browser }) => {
  await signUp(page, "doctor-small@example.com");
  await addHealth(page);
  const { url, code } = await make(page, ["Conditions", "Lab results"]);
  const small = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const doctor = await small.newPage();
  await doctor.goto(url);
  const fits = async () => {
    await doctor.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    const width = await doctor.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(320);
  };
  await fits();
  await open(doctor, code);
  await expect(view(doctor)).toContainText("Ferritin");
  for (const kind of ["note", "medication", "allergy", "measurement", "appointment"]) {
    await doctor.getByLabel("What do you want to write?").selectOption(kind);
    await fits();
  }
  await small.close();
});

test("the records leave the doctor's screen when the time is up", async ({ page, browser }) => {
  await signUp(page, "doctor-time@example.com");
  await addHealth(page);
  const { url, code } = await make(page, ["Allergies"]);
  const elsewhere = await browser.newContext();
  const doctor = await elsewhere.newPage();
  await doctor.clock.install();
  await doctor.goto(url);
  await open(doctor, code);
  await expect(view(doctor)).toContainText("Penicillin");
  await doctor.getByLabel("Your note").fill("Half a sentence");
  await doctor.clock.fastForward(23 * 3_600_000);
  await expect(view(doctor)).toContainText("Penicillin");
  await doctor.clock.fastForward(3_600_000);
  await expect(doctor.getByRole("heading", { name: "This is closed" })).toBeVisible();
  await expect(view(doctor)).toHaveCount(0);
  await expect(doctor.getByLabel("Your note")).toHaveValue("Half a sentence");
  await expect(doctor.getByLabel("Your note")).toBeFocused();
  await elsewhere.close();
});

test("a measurement from a doctor has their name, and says when it was changed", async ({
  page,
  browser,
}) => {
  await signUp(page, "doctor-measure@example.com");
  const { url, code } = await make(page, ["Weight, blood pressure and resting heart rate"]);
  const elsewhere = await browser.newContext();
  const doctor = await elsewhere.newPage();
  await doctor.goto(url);
  await open(doctor, code);
  await doctor.getByLabel("Your name").fill("Dr. Eva Test");
  await doctor.getByLabel("What do you want to write?").selectOption("Measurement");
  await doctor.getByLabel("Resting heart rate").check();
  await doctor.getByLabel("Beats a minute").fill("61");
  await doctor.getByRole("button", { name: "Send to the patient" }).click();
  await expect(doctor.getByText(/^Sent\./)).toBeVisible();

  await page.goto(`${PAGE}/notes`);
  await page.getByRole("button", { name: "Add to my records" }).click();
  await expect(page.getByText("It's in your records now.")).toBeFocused();
  await page.getByRole("link", { name: "See the record" }).click();
  await expect(page.getByText("Written by a clinician, not verified")).toBeVisible();
  await expect(page.getByText("The name they typed: Dr. Eva Test")).toBeVisible();
  await expect(page.getByText(/changed by you/)).toHaveCount(0);
  const measurements = page.url();
  await page.goto("/records/timeline");
  await expect(page.getByText("written by a clinician, not verified")).toBeVisible();
  await page.goto(measurements);
  await page.getByRole("link", { name: /^Change 61/ }).click();
  await page.getByLabel("Beats a minute", { exact: true }).fill("66");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByText("Written by a clinician, not verified · changed by you"),
  ).toBeVisible();
  await doctor.reload();
  await open(doctor, code);
  await expect(view(doctor)).toContainText("66 beats a minute");
  await expect(view(doctor)).toContainText("changed by the patient");
  await elsewhere.close();
});
