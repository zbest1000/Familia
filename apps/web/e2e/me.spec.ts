// Me: what we know about a person, what they agreed to, and how they sign in.

import { APP_NAME, LEGAL, WITHDRAWING } from "@familia/copy";
import { ageOn } from "@familia/domain";
import { expect, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { question } from "./check-in";
import { control, settled, signUp, test } from "./people";

const SUPPORT = "support@example.com";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const main = (page: Page) => page.getByRole("main");
const place = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true });

type Account = {
  firstName: string;
  lastName: string | null;
  dateOfBirth: string;
  country: string;
  preferredUnits: string;
  sexAtBirth: string | null;
  genderIdentity: string | null;
  genderDeclined: boolean;
  consentRecords: { kind: string; withdrawnAt: string | null }[];
};
const account = async (email: string) => JSON.parse(await control("account", email)) as Account;

async function openProfile(page: Page): Promise<void> {
  await place(page, "Me").click();
  await page.getByRole("link", { name: /^Profile/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
}

async function save(page: Page): Promise<void> {
  await button(page, "Save").click();
  await expect(main(page).getByText("Saved.", { exact: true })).toBeFocused();
}

/** What the page sent to change the account. Playwright can't read it from the request. */
async function watchChanges(page: Page): Promise<unknown[]> {
  const sent: unknown[] = [];
  await page.exposeFunction("sentChange", (body: string) => sent.push(JSON.parse(body)));
  await page.addInitScript(() => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      if (input instanceof Request && input.method === "PATCH") {
        const { sentChange } = window as unknown as { sentChange: (body: string) => unknown };
        await sentChange(await input.clone().text());
      }
      return real(input, init);
    };
  });
  await page.reload();
  return sent;
}

test("Me leads to everything about the account", async ({ page }) => {
  await signUp(page, "me@example.com");
  await place(page, "Me").click();
  for (const [name, path, heading] of [
    [/^Profile/, "/me/profile", "Profile"],
    [/^Privacy choices/, "/me/privacy", "Privacy choices"],
    [/^Sign-in security/, "/me/security", "Second sign-in step"],
    [/^Devices/, "/me/sessions", "Signed-in devices"],
    [/^Activity log/, "/audit", "Activity log"],
  ] as const) {
    await main(page).getByRole("link", { name }).click();
    await expect(page).toHaveURL(`${WEB}${path}`);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeFocused();
    await place(page, "Me").click();
    await expect(page.getByRole("heading", { level: 1, name: "Me" })).toBeFocused();
  }
  const support = main(page).getByRole("link", { name: SUPPORT });
  await expect(support).toHaveAttribute("href", `mailto:${SUPPORT}`);
  await button(page, "Sign out").click();
  await expect(page).toHaveURL(`${WEB}/signin`);
});

test("signing out that fails says so", async ({ page }) => {
  await signUp(page, "me-stays@example.com");
  await place(page, "Me").click();
  // Home has a button of the same name, and its message goes away together with Home.
  await expect(page.getByRole("heading", { level: 1, name: "Me" })).toBeVisible();
  await page.route("**/api/web/auth/session", (route) => route.abort());
  await button(page, "Sign out").click();
  await expect(main(page).getByRole("alert")).toContainText("You're still signed in.");
});

test("the profile shows what we have, and saves only what changed", async ({ page }) => {
  const email = "profile@example.com";
  await signUp(page, email);
  const sent = await watchChanges(page);
  await openProfile(page);
  await expect(page.getByLabel("First name")).toHaveValue("Ada");
  await expect(page.getByLabel("Last name")).toHaveValue("");
  await expect(page.getByLabel("Date of birth")).toHaveValue("1985-05-01");
  await expect(page.getByLabel("Country")).toHaveValue("US");
  await expect(page.getByLabel("Units")).toHaveValue("imperial");
  await expect(page.getByLabel("Sex at birth")).toHaveValue("");
  await expect(page.getByLabel("Sex at birth").locator("option:checked")).toHaveText(
    "Not answered",
  );
  await expect(page.getByLabel("Gender", { exact: true })).toHaveValue("");

  // Nothing to save is no request.
  await button(page, "Save").click();
  await expect(main(page).getByText("You haven't changed anything.")).toBeFocused();
  expect(sent).toEqual([]);

  await page.getByLabel("First name").fill(" Augusta ");
  await page.getByLabel("Last name").fill("Example");
  await save(page);
  expect(sent).toEqual([{ firstName: "Augusta", lastName: "Example" }]);
  expect(await account(email)).toMatchObject({ firstName: "Augusta", lastName: "Example" });
  await place(page, "Home").click();
  await expect(page.getByRole("heading", { name: "Hello, Augusta" })).toBeVisible();
  await openProfile(page);
  await expect(page.getByLabel("First name")).toHaveValue("Augusta");

  await page.getByLabel("Last name").fill("");
  await save(page);
  expect(await account(email)).toMatchObject({ lastName: null });
});

test("a mistake is said at its field, and nothing is sent", async ({ page }) => {
  await signUp(page, "profile-wrong@example.com");
  const sent = await watchChanges(page);
  await openProfile(page);
  for (const [label, value, message, right] of [
    ["First name", " ", "Write your first name.", "Ada"],
    ["Date of birth", "", "Enter your date of birth", "1985-05-01"],
    ["Date of birth", "1899-01-01", "Check your date of birth.", "1985-05-01"],
    ["Gender", "x".repeat(101), '"Gender" is too long.', ""],
  ] as const) {
    await page.getByLabel(label, { exact: true }).fill(value);
    await button(page, "Save").click();
    await expect(main(page).getByRole("alert")).toContainText(message);
    await expect(page.getByLabel(label, { exact: true })).toBeFocused();
    await page.getByLabel(label, { exact: true }).fill(right);
  }
  expect(sent).toEqual([]);
});

test("a changed date of birth is said in words, with the age", async ({ page }) => {
  const email = "profile-date@example.com";
  await signUp(page, email);
  await openProfile(page);
  const today = await page.evaluate(() => {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((n) => String(n).padStart(2, "0"))
      .join("-");
  });
  await page.getByLabel("Date of birth").fill("1990-03-04");
  await expect(
    page.getByText(`4 March 1990, you are ${ageOn("1990-03-04", today)}.`),
  ).toBeVisible();
  await save(page);
  expect(await account(email)).toMatchObject({ dateOfBirth: "1990-03-04T00:00:00.000Z" });
});

test("a date under 18 changes nothing, and support is offered", async ({ page }) => {
  const email = "profile-young@example.com";
  await signUp(page, email);
  await openProfile(page);
  await page.getByLabel("First name").fill("Augusta");
  await page.getByLabel("Date of birth").fill("2019-03-04");
  await button(page, "Save").click();
  const said = main(page).getByRole("alert");
  await expect(said).toContainText(`${APP_NAME} is for adults for now`);
  await expect(said).toContainText("nothing has changed");
  // It opens the mail app. The page stays, so the browser has nothing to ask.
  const questions: string[] = [];
  page.on("dialog", (dialog) => {
    questions.push(dialog.type());
    void dialog.dismiss();
  });
  await said.getByRole("link", { name: SUPPORT }).click();
  await page.waitForTimeout(500);
  expect(questions).toEqual([]);
  expect(await account(email)).toMatchObject({
    firstName: "Ada",
    dateOfBirth: "1985-05-01T00:00:00.000Z",
  });
  // The account goes on, and what they typed can be put right.
  await page.getByLabel("Date of birth").fill("1985-05-02");
  await save(page);
  expect(await account(email)).toMatchObject({
    firstName: "Augusta",
    dateOfBirth: "1985-05-02T00:00:00.000Z",
  });
});

test("a second tap right after Withdraw presses nothing", async ({ page }) => {
  const email = "taps-twice@example.com";
  await signUp(page, email);
  await page.goto("/me/privacy");
  const ask = button(page, "Withdraw this agreement");
  await expect(ask).toBeVisible();
  await settled(page);
  // Both taps in one go, with the second one on the button that would do harm.
  await page.evaluate(() => {
    const tap = (name: string) => {
      const found = [...document.querySelectorAll("button")].find((el) => el.textContent === name);
      found?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      found?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
      return found !== undefined;
    };
    tap("Withdraw this agreement");
    setTimeout(() => Object.assign(window, { tapped: tap("Yes, withdraw it") }), 200);
  });
  await page.waitForFunction(() => "tapped" in window);
  expect(await page.evaluate(() => "tapped" in window && window.tapped)).toBe(true);
  await settled(page);
  await expect(page.getByText(WITHDRAWING)).toBeVisible();
  const { consentRecords } = await account(email);
  expect(consentRecords.map((c) => c.withdrawnAt)).toEqual([null, null]);
});

test("a date that is corrected and left with Back: what is saved is on the page", async ({
  page,
}) => {
  const email = "profile-back@example.com";
  await signUp(page, email);
  await openProfile(page);
  const date = page.getByLabel("Date of birth");
  for (const [typed, words] of [
    ["1990-03-04", /^4 March 1990, /],
    ["1991-03-04", /^4 March 1991, /],
  ] as const) {
    await date.fill(typed);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1, name: "Me" })).toBeVisible();
    await page.goForward();
    await expect(date).toHaveValue(typed);
    await expect(page.getByText(words)).toBeVisible();
  }
  await save(page);
  expect(await account(email)).toMatchObject({ dateOfBirth: "1991-03-04T00:00:00.000Z" });
});

test("after a save that fails, the focus is back on the button", async ({ page }) => {
  await signUp(page, "profile-fails@example.com");
  await openProfile(page);
  await page.getByLabel("Last name").fill("Example");
  await page.route("**/api/account", (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.fallback(),
  );
  await button(page, "Save").focus();
  await page.keyboard.press("Enter");
  await expect(main(page).getByRole("alert")).toHaveText(
    "We don't know if your profile was saved. Save it again to be sure.",
  );
  await expect(button(page, "Save")).toBeFocused();
});

test("a new country brings its usual units, which can be changed", async ({ page }) => {
  const email = "profile-moved@example.com";
  await signUp(page, email);
  await openProfile(page);
  const units = page.getByLabel("Units");
  await page.getByLabel("Country").selectOption("Germany");
  await expect(units).toHaveValue("metric");
  await page.getByLabel("Country").selectOption("United States");
  await expect(units).toHaveValue("imperial");
  await page.getByLabel("Country").selectOption("Germany");
  await units.selectOption("imperial");
  await page.getByLabel("Country").selectOption("France");
  await expect(units).toHaveValue("imperial"); // their own choice
  await units.selectOption("metric");
  await save(page);
  expect(await account(email)).toMatchObject({ country: "FR", preferredUnits: "metric" });
  await page.reload();
  await expect(page.getByLabel("Country")).toHaveValue("FR");
  await units.selectOption("imperial");
  await save(page);
  expect(await account(email)).toMatchObject({ country: "FR", preferredUnits: "imperial" });
});

test("sex at birth and gender: an answer, rather not say, and not answered", async ({ page }) => {
  const email = "profile-optional@example.com";
  await signUp(page, email);
  await openProfile(page);
  await expect(
    page.getByText("we use your sex at birth to suggest which organs to choose"),
  ).toBeVisible();
  const sex = page.getByLabel("Sex at birth");
  const gender = page.getByLabel("Gender", { exact: true });
  const declined = page.getByRole("checkbox", { name: "I'd rather not say my gender" });
  const answers = async () => {
    const { sexAtBirth, genderIdentity, genderDeclined } = await account(email);
    return [sexAtBirth, genderIdentity, genderDeclined];
  };
  /** Saves, and looks at what is there after loading the page again. */
  const saved = async (sexSays: string, genderSays: string, isDeclined: boolean) => {
    await save(page);
    await page.reload();
    await expect(sex.locator("option:checked")).toHaveText(sexSays);
    await expect(gender).toHaveValue(genderSays);
    await expect(declined).toBeChecked({ checked: isDeclined });
    return answers();
  };
  await expect(sex.locator("option:checked")).toHaveText("Not answered");
  await expect(declined).not.toBeChecked();
  expect(await answers()).toEqual([null, null, false]);

  // Also while nothing was answered before.
  await sex.selectOption("I'd rather not say");
  await declined.check();
  expect(await saved("I'd rather not say", "", true)).toEqual(["prefer_not_to_say", null, true]);

  // Typing is another answer.
  await sex.selectOption("Female");
  await gender.fill("Woman");
  await expect(declined).not.toBeChecked();
  expect(await saved("Female", "Woman", false)).toEqual(["female", "Woman", false]);

  await sex.selectOption("I don't know");
  await declined.check();
  await expect(gender).toHaveValue("");
  expect(await saved("I don't know", "", true)).toEqual(["unknown", null, true]);

  // And no answer again.
  await sex.selectOption("Not answered");
  await declined.uncheck();
  expect(await saved("Not answered", "", false)).toEqual([null, null, false]);
});

test("what is typed in the profile stays too, and needs a connection", async ({
  page,
  context,
}) => {
  await signUp(page, "profile-draft@example.com");
  await openProfile(page);
  await page.getByLabel("Last name").fill("Zebra");
  await place(page, "Home").click();
  await openProfile(page);
  await expect(page.getByLabel("Last name")).toHaveValue("Zebra");
  await context.setOffline(true);
  await button(page, "Save").click();
  await expect(main(page).getByRole("alert")).toContainText("You're offline");
  await expect(page.getByLabel("Last name")).toHaveValue("Zebra");
  await context.setOffline(false);
  await save(page);
});

test("the choices show each text, with its version and the day", async ({ page }) => {
  const email = "choices@example.com";
  await signUp(page, email);
  await page.goto("/me/privacy");
  const day = await page.evaluate(() =>
    new Intl.DateTimeFormat("en-GB", { dateStyle: "long" }).format(new Date()),
  );
  for (const kind of ["terms", "health_data"] as const) {
    const { title, version } = LEGAL[kind];
    const card = main(page).getByRole("region", { name: title });
    await expect(card).toContainText(`You agreed on ${day}.`);
    await expect(card).toContainText(`Version ${version}`);
    const read = card.getByRole("link", { name: `Read "${title}" (opens in a new tab)` });
    await expect(read).toHaveAttribute("href", `/legal/${kind}?version=${version}`);
  }
  await expect(main(page).getByRole("region")).toHaveCount(2);
  // The terms end only with the account, which support deletes.
  const terms = main(page).getByRole("region", { name: LEGAL.terms.title });
  await expect(terms.getByRole("button")).toHaveCount(0);
  await expect(terms).toContainText("write to support and ask us to delete your account");
  await expect(terms.getByRole("link", { name: SUPPORT })).toBeVisible();
});

test("withdrawing says first what happens, and closes the health pages", async ({
  page,
  context,
}) => {
  const email = "withdraws@example.com";
  await signUp(page, email);
  const other = await context.newPage();
  await other.goto("/checkin");
  await expect(question(other, "Pain")).toBeVisible();
  await page.bringToFront();
  await place(page, "Me").click();
  await main(page)
    .getByRole("link", { name: /^Privacy choices/ })
    .click();

  const open = async () => (await account(email)).consentRecords.filter((c) => !c.withdrawnAt);
  // The words of the text that they agreed to, from what happens on.
  expect(LEGAL.health_data.body.some((text) => text.endsWith(` ${WITHDRAWING}`))).toBe(true);
  expect(WITHDRAWING).toMatch(/^Your health pages then close/);
  await expect(page.getByText(WITHDRAWING)).toHaveCount(0);
  // Someone who taps everything twice has not said yes, nor no.
  await settled(page);
  await button(page, "Withdraw this agreement").dblclick();
  await expect(page.getByText(WITHDRAWING)).toBeVisible();
  expect(await open()).toHaveLength(2);
  await settled(page);
  await expect(page.locator(":focus")).toHaveText("Withdraw this agreement?");
  await button(page, "Keep it").click();
  await expect(page.getByText(WITHDRAWING)).toHaveCount(0);
  await expect(button(page, "Withdraw this agreement")).toBeFocused();
  expect(await open()).toHaveLength(2);

  // Without an answer, they stay where they are and can try again.
  await page.route("**/api/account/consents/health_data", (route) => route.abort());
  await settled(page);
  await button(page, "Withdraw this agreement").click();
  await settled(page);
  await button(page, "Yes, withdraw it").click();
  await expect(main(page).getByRole("alert")).toHaveText(
    "We don't know if that worked. Try again.",
  );
  await expect(button(page, "Yes, withdraw it")).toBeFocused();
  await page.unrouteAll();
  await settled(page);
  await button(page, "Yes, withdraw it").click();
  const closed = "You withdrew your agreement";
  await expect(page.getByRole("heading", { name: closed })).toBeFocused();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  expect((await open()).map(({ kind }) => kind)).toEqual(["terms"]);
  // The other tab closes too.
  await expect(other.getByRole("heading", { name: closed })).toBeVisible();

  await settled(page);
  await page.getByLabel(/^I agree that .* keeps my health data/).check();
  await button(page, "Agree again").click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy choices" })).toBeVisible();
  await expect(button(page, "Withdraw this agreement")).toBeVisible();
});
