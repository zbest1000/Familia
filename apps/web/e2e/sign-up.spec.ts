// Signing up, screen by screen, and an account that is not finished, or closed.

import { en, LEGAL } from "@familia/copy";
import { expect, type Locator, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { question, tap } from "./check-in";
import { hardToRead } from "./contrast";
import {
  agree,
  askForCode,
  confirmEmail,
  control,
  enterCode,
  fillDetails,
  finishLater,
  fromPage,
  settled,
  signIn,
  signUp,
  signUpOnPages,
  skipFamily,
  test,
} from "./people";

const SLOW = { timeout: 15_000 };
const SUPPORT = "support@example.com";
const OTHER_VERSION = "This isn't the version from the page you came from.";
const COMPLETE = "**/api/web/auth/signup/complete";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const terms = (page: Page) => page.getByLabel("I agree to the terms");
const healthData = (page: Page) => page.getByLabel(/^I agree that .* keeps my health data/);

type Account = {
  firstName: string;
  lastName: string | null;
  dateOfBirth: string | null;
  country: string | null;
  restrictedReason: string | null;
  consentRecords: { kind: string; version: string; withdrawnAt: string | null }[];
} | null;
const account = async (email: string) => JSON.parse(await control("account", email)) as Account;

/** Everything of the page that could tell the next person something. */
const leftovers = (page: Page) =>
  page.evaluate(() =>
    JSON.stringify([
      location.href,
      history.state,
      { ...localStorage },
      { ...sessionStorage },
      document.cookie,
      document.documentElement.outerHTML,
      [...document.querySelectorAll("input, select")].map((el) => (el as HTMLInputElement).value),
    ]),
  );

/** Tab, as a person would, until it is reached. */
async function tabTo(page: Page, name: RegExp): Promise<void> {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const found = await page.evaluate(() => {
      const el = document.activeElement as HTMLInputElement | null;
      return el?.labels?.[0]?.textContent ?? el?.textContent ?? "";
    });
    if (name.test(found)) return;
  }
  throw new Error(`Tab never reached ${name}`);
}

/** As a new text on the server would be, for a page that was opened before it. */
async function changeText(page: Page, version: string, sentence: string): Promise<void> {
  await page.route("**/legal/newest", (route) =>
    route.fulfill({
      json: {
        terms: { ...LEGAL.terms, counts: [LEGAL.terms.version] },
        health_data: { ...LEGAL.health_data, version, body: [sentence], counts: [version] },
      },
    }),
  );
}

test("the whole way at 375 px with the keyboard, on four screens", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const email = "keyboard-up@example.com";
  let screens = 0;
  const screen = async (step: string) => {
    screens += 1;
    await expect(page.getByText(`Your account, step ${step} of 4`)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    expect(await hardToRead(page), step).toEqual([]);
    expect(await page.locator("main [style]").count()).toBe(0);
  };

  await page.goto("/signup");
  await screen("1");
  await tabTo(page, /^Email/);
  await page.keyboard.type(email);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel(`Code sent to ${email}`)).toBeFocused();
  await screen("1");
  await page.keyboard.type(await control("code", email));
  await page.keyboard.press("Enter");

  await expect(heading(page, "About you")).toBeFocused();
  await screen("2");
  await expect(page.getByText(`You're signing up with ${email}.`)).toBeVisible();
  await tabTo(page, /^First name/);
  await page.keyboard.type("Grace");
  await tabTo(page, /^Last name/);
  await page.keyboard.type("Example");
  await tabTo(page, /^Date of birth/);
  await page.keyboard.type("05011985");
  const country = page.getByLabel("Country");
  await expect(country.locator("option:checked")).toHaveText("Choose your country");
  expect(await country.locator("option").count()).toBeGreaterThan(240);
  await tabTo(page, /^Country/);
  await page.keyboard.type("United States");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(country.locator("option:checked")).toHaveText(/^United States/);
  await tabTo(page, /^Continue/);
  await page.keyboard.press("Enter");

  await expect(heading(page, "Your privacy")).toBeFocused();
  await screen("3");
  await settled(page);
  await tabTo(page, /^I agree to the terms/);
  await page.keyboard.press("Space");
  await tabTo(page, /^I agree that/);
  await page.keyboard.press("Space");
  await tabTo(page, /^Continue/);
  await page.keyboard.press("Enter");

  await expect(heading(page, "Your family")).toBeFocused();
  await screen("4");
  await tabTo(page, /^Not now/);
  await page.keyboard.press("Enter");
  await finishLater(page);
  await expect(heading(page, "Hello, Grace")).toBeVisible();
  // The code is asked for on the first one.
  expect(screens).toBe(5);

  expect(await account(email)).toMatchObject({
    firstName: "Grace",
    lastName: "Example",
    dateOfBirth: "1985-05-01T00:00:00.000Z",
    country: "US",
    consentRecords: [
      { kind: "health_data", version: LEGAL.health_data.version, withdrawnAt: null },
      { kind: "terms", version: LEGAL.terms.version, withdrawnAt: null },
    ],
  });
});

test.describe("the page is loaded again", () => {
  test("while the person reads the email: the code still works", async ({ page }) => {
    const email = "reload-code@example.com";
    await page.goto("/signup?next=/records/medications");
    const code = await askForCode(page, email);
    await page.reload();
    await expect(page.getByLabel("Code from our email")).toBeVisible();
    expect(await leftovers(page)).not.toContain(email);
    await enterCode(page, code, "Continue");
    await expect(heading(page, "About you")).toBeVisible();
    await expect(page.getByText(`You're signing up with ${email}.`)).toBeVisible();
    await expect(page).toHaveURL(
      `${WEB}/signup/details?next=${encodeURIComponent("/records/medications")}`,
    );
  });

  test("after the code and after the details: the same sign-up goes on", async ({ page }) => {
    const email = "reload-details@example.com";
    await page.goto("/signup?next=/records/medications");
    await confirmEmail(page, email);
    await page.reload();
    await expect(page.getByText(`You're signing up with ${email}.`)).toBeVisible();
    await fillDetails(page);
    await page.reload();
    // What was typed was only in the page.
    await expect(heading(page, "About you")).toBeVisible();
    await expect(page.getByText("This page was loaded again")).toBeVisible();
    await expect(page.getByText(`You're signing up with ${email}.`)).toBeVisible();
    await expect(page.getByLabel("First name")).toHaveValue("");
    await fillDetails(page);
    await agree(page);
    await skipFamily(page);
    await finishLater(page);
    await expect(page).toHaveURL(`${WEB}/records/medications`);
    await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
  });
});

test("what was typed is there after going back, and nowhere but in the page", async ({ page }) => {
  await page.goto("/signup");
  await confirmEmail(page, "only-memory@example.com");
  await page.getByLabel("Last name").fill("Quillfeather");
  await fillDetails(page, { firstName: "Zebulon", dateOfBirth: "1971-11-23" });
  const seen = await leftovers(page);
  for (const typed of ["Quillfeather", "Zebulon", "1971"]) expect(seen).not.toContain(typed);
  await settled(page);
  await terms(page).check();
  await page.goBack();
  await expect(page.getByLabel("First name")).toHaveValue("Zebulon");
  await expect(page.getByLabel("Last name")).toHaveValue("Quillfeather");
  await expect(page.getByLabel("Date of birth")).toHaveValue("1971-11-23");
  await expect(page.getByLabel("Country")).toHaveValue("US");
  await button(page, "Continue").click();
  await settled(page);
  await button(page, "Back").click();
  await expect(page.getByLabel("First name")).toHaveValue("Zebulon");
});

test("says what is missing on each screen, and sends nothing", async ({ page }) => {
  const email = "missing@example.com";
  let sent = 0;
  await page.route(COMPLETE, (route) => {
    sent += 1;
    return route.continue();
  });
  await page.goto("/signup");
  await confirmEmail(page, email);
  const go = () => button(page, "Continue").click();
  await go();
  await expect(alert(page)).toHaveText("Write your first name.");
  await expect(page.getByLabel("First name")).toBeFocused();
  await page.getByLabel("First name").fill("Ada");
  await expect(alert(page)).toHaveCount(0);
  await go();
  await expect(alert(page)).toHaveText(/^Enter your date of birth/);
  await expect(page.getByLabel("Date of birth")).toBeFocused();
  await page.getByLabel("Date of birth").fill("1985-05-01");
  await go();
  await expect(alert(page)).toHaveText("Choose your country.");
  await expect(page.getByLabel("Country")).toBeFocused();
  await page.getByLabel("Country").selectOption("United States");
  await go();

  await expect(terms(page)).not.toBeChecked();
  await expect(healthData(page)).not.toBeChecked();
  await settled(page);
  await go();
  await expect(alert(page)).toHaveText([
    "To go on, agree to the terms.",
    "To go on, agree that we keep your health data.",
  ]);
  await expect(terms(page)).toBeFocused();
  await settled(page);
  await terms(page).check();
  await go();
  await expect(alert(page)).toHaveText("To go on, agree that we keep your health data.");
  await expect(healthData(page)).toBeFocused();
  expect(sent).toBe(0);
  expect(await account(email)).toBeNull();
});

test("says the date in words and the age, in the same way for every age", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-27T12:00:00"));
  await page.goto("/signup");
  await confirmEmail(page, "in-words@example.com");
  const said = page.getByRole("status").filter({ hasText: "you are" });
  await expect(said).toHaveCount(0);
  for (const [date, words] of [
    ["1990-03-04", "4 March 1990, you are 36."],
    ["2008-12-27", "27 December 2008, you are 18."],
    ["2008-12-28", "28 December 2008, you are 17."],
    ["2019-03-04", "4 March 2019, you are 7."],
  ] as const) {
    await page.getByLabel("Date of birth").fill(date);
    await expect(said).toHaveText(words);
  }
  await page.getByLabel("Date of birth").fill("");
  await expect(said).toHaveCount(0);
  // Half a date is not the same as none.
  await page.getByLabel("First name").fill("Ada");
  await page.getByLabel("Country").selectOption("United States");
  await page.getByLabel("Date of birth").focus();
  await page.keyboard.type("0504");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(en["date.notWhole"]);
  await expect(page.getByLabel("Date of birth")).toBeFocused();
  expect(await page.locator("main").innerText()).not.toMatch(/18|adult|old enough/i);
});

for (const [why, details, title] of [
  // From 13, a guardian can confirm the account: see teen-accounts.spec.ts.
  ["under 13", { dateOfBirth: "2015-06-07" }, en["signup.tooYoung.title"]],
  ["a closed country", { country: "Germany" }, "We're not open there yet"],
] as const) {
  test(`${why}: says so, and keeps nothing, not in the page either`, async ({ page }) => {
    const email = `refused-${why.replaceAll(" ", "-")}@example.com`;
    await page.goto("/signup");
    await confirmEmail(page, email);
    await page.getByLabel("Last name").fill("Quillfeather");
    await fillDetails(page, { firstName: "Zebulon", ...details });
    await agree(page);
    await expect(heading(page, title)).toBeFocused();
    await expect(page.getByText("We haven't made an account")).toBeVisible();
    expect(await hardToRead(page)).toEqual([]);

    const nothingLeft = async () => {
      const left = await leftovers(page);
      for (const typed of ["Zebulon", "Quillfeather", "2015", "1985", "Germany", email]) {
        expect(left).not.toContain(typed);
      }
      await expect(page.getByLabel("First name")).toHaveCount(0);
    };
    await nothingLeft();
    expect(await account(email)).toBeNull();

    // Back does not lead to the form with the old sign-up.
    await page.goBack();
    await expect(heading(page, title)).toBeVisible();
    await nothingLeft();
    await page.reload();
    await expect(heading(page, "This sign-up is over")).toBeVisible();
    await nothingLeft();

    // Starting over takes a new code.
    await page.getByRole("link", { name: "Start over" }).click();
    await signUpOnPages(page, email);
  });
}

test.describe("another tab", () => {
  test("a different address: says so, and makes no account", async ({ page, context }) => {
    const [first, second] = ["tab-first@example.com", "tab-second@example.com"];
    await page.goto("/signup");
    await confirmEmail(page, first);
    await fillDetails(page, { firstName: "Zebulon" });
    const other = await context.newPage();
    await other.goto("/signup");
    await confirmEmail(other, second);
    await agree(page);
    await expect(heading(page, "This sign-up was replaced")).toBeFocused();
    await expect(page.getByText(`can't go on with ${first}`)).toBeVisible();
    expect(await leftovers(page)).not.toContain("Zebulon");
    expect([await account(first), await account(second)]).toEqual([null, null]);
    // The other sign-up is as it was.
    await other.reload();
    await expect(other.getByText(`You're signing up with ${second}.`)).toBeVisible();
    await page.getByRole("link", { name: "Go on with the other address" }).click();
    await expect(page.getByText(`You're signing up with ${second}.`)).toBeVisible();
    await expect(page.getByLabel("First name")).toHaveValue("");
  });

  test("at the last moment: still no account for either", async ({ page, context }) => {
    const [first, second] = ["race-first@example.com", "race-second@example.com"];
    await page.goto("/signup");
    await confirmEmail(page, first);
    await fillDetails(page, { dateOfBirth: "2015-06-07" });
    const other = await context.newPage();
    await page.route(COMPLETE, async (route) => {
      // After everything that the page itself could look at.
      await other.goto("/signup");
      await confirmEmail(other, second);
      const cookies = await context.cookies(WEB);
      const cookie = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
      await route.continue({ headers: { ...route.request().headers(), cookie } });
    });
    await agree(page);
    await expect(heading(page, "This sign-up was replaced")).toBeFocused(SLOW);
    expect([await account(first), await account(second)]).toEqual([null, null]);
    // The birth date was not theirs, so it ended nothing.
    await fillDetails(other);
    await agree(other);
    await skipFamily(other);
    await finishLater(other);
    await expect(heading(other, "Hello, Ada")).toBeVisible();
  });

  test("someone signs up there: this one is emptied, and says who is signed in", async ({
    page,
    context,
  }) => {
    await page.goto("/signup");
    await confirmEmail(page, "tab-half@example.com");
    await page.getByLabel("First name").fill("Zebulon");
    const other = await context.newPage();
    await signUpOnPages(other, "tab-whole@example.com", "Bob");
    await expect(heading(page, "You're signed in")).toBeVisible();
    await expect(page.getByText("You're signed in with tab-whole@example.com.")).toBeVisible();
    expect(await leftovers(page)).not.toContain("Zebulon");
  });
});

test("the next person at this browser can start over", async ({ page }) => {
  const email = "left-behind@example.com";
  for (const step of ["details", "privacy"]) {
    await page.goto("/signup");
    await confirmEmail(page, email);
    if (step === "privacy") await fillDetails(page, { firstName: "Zebulon" });
    await expect(page.getByText(`You're signing up with ${email}.`)).toBeVisible();
    const forgets = page.waitForResponse((res) => res.request().method() === "DELETE");
    await button(page, "Not you? Start over").click();
    expect((await forgets).status()).toBe(204);
    await expect(page).toHaveURL(`${WEB}/signup`);
    await expect(page.getByLabel("Email")).toHaveValue("");
    const left = await leftovers(page);
    for (const typed of [email, "Zebulon"]) expect(left).not.toContain(typed);
    await page.goto("/signup/details");
    await expect(heading(page, "This sign-up is over")).toBeVisible();
  }
});

test("starting over without a connection says that it didn't work", async ({ page }) => {
  const email = "stays-here@example.com";
  await page.goto("/signup");
  await confirmEmail(page, email);
  await page.route("**/api/web/auth/signup", (route) => route.abort());
  await button(page, "Not you? Start over").click();
  await expect(alert(page)).toContainText("Try again", SLOW);
  await expect(button(page, "Not you? Start over")).toBeFocused();
  await expect(page.getByText(`You're signing up with ${email}.`)).toBeVisible();
});

test.describe("making the account", () => {
  const ready = async (page: Page, email: string) => {
    await page.goto("/signup");
    await confirmEmail(page, email);
    await fillDetails(page);
  };

  test("goes on when the answer was lost", async ({ page }) => {
    await ready(page, "lost-complete@example.com");
    await page.route(COMPLETE, async (route) => {
      await route.fetch();
      await route.abort();
    });
    await agree(page);
    await expect(heading(page, "Your family")).toBeVisible(SLOW);
  });

  test("loaded again while it is saved: says who is signed in, and goes on", async ({ page }) => {
    for (const choice of ["Go on", "Sign out"]) {
      const email = `reload-${choice.replace(" ", "-").toLowerCase()}@example.com`;
      await page.goto("/signup?next=%2Frecords");
      await confirmEmail(page, email);
      await fillDetails(page);
      const made = new Promise<void>((resolve) => {
        void page.route(COMPLETE, async (route) => {
          // The account is there, and the page is gone before it hears of it.
          await route.fetch();
          resolve();
        });
      });
      await agree(page);
      await made;
      // Who is signed in can't be asked for at first. That says nothing yet.
      await page.route("**/api/users/me", (route) => route.abort());
      await page.reload();
      await expect(page.getByText("We couldn't load your sign-up.")).toBeVisible(SLOW);
      await expect(heading(page, "This sign-up is over")).toHaveCount(0);
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await button(page, "Try again").click();
      await expect(heading(page, "You're signed in")).toBeFocused();
      await expect(page.getByText(`You're signed in with ${email}.`)).toBeVisible();
      expect(await hardToRead(page)).toEqual([]);

      if (choice === "Go on") {
        await page.getByRole("link", { name: choice }).click();
        await expect(heading(page, "Your family")).toBeVisible(SLOW);
        await expect(page).toHaveURL(/\/setup\/family\?next=%2Frecords$/);
        await page.context().clearCookies();
      } else {
        await button(page, choice).click();
        await expect(heading(page, "Welcome back")).toBeVisible();
        await page.goto("/home");
        await expect(page).toHaveURL(/\/signin/);
      }
    }
  });

  test("goes on at the second try when nothing at all was heard", async ({ page }) => {
    await ready(page, "lost-twice@example.com");
    await page.route(COMPLETE, async (route) => {
      await route.fetch();
      await route.abort();
    });
    await page.route("**/api/users/me", (route) => route.abort());
    await agree(page);
    await expect(alert(page)).toContainText("We don't know if that worked.", SLOW);
    await expect(button(page, "Continue")).toBeFocused();
    await page.unrouteAll();
    await settled(page);
    await button(page, "Continue").click();
    await expect(heading(page, "Your family")).toBeVisible(SLOW);
  });

  test("a text that changed is shown, and needs a new yes", async ({ page }) => {
    const email = "text-changed@example.com";
    await ready(page, email);
    await changeText(page, "2027-01-01", "This sentence is new.");
    const accepted: unknown[] = [];
    await page.route(COMPLETE, async (route) => {
      const body = route.request().postDataJSON() as { accept: { health_data: string } };
      accepted.push(body.accept);
      if (body.accept.health_data !== "2027-01-01") {
        return route.fulfill({ status: 409, json: { error: "text_changed" } });
      }
      // The real API has only today's text.
      const accept = { ...body.accept, health_data: LEGAL.health_data.version };
      return route.continue({ postData: JSON.stringify({ ...body, accept }) });
    });
    await agree(page);
    await expect(page.getByText("This text has changed. Here is the new one.")).toBeVisible();
    await expect(page.getByText("This sentence is new.")).toBeVisible();
    await expect(healthData(page)).not.toBeChecked();
    await expect(healthData(page)).toBeFocused();
    await expect(terms(page)).toBeChecked();
    await expect(page.getByText("There is already an account")).toHaveCount(0);
    expect(await hardToRead(page)).toEqual([]);
    // Its link is for the version that they agree to now.
    await expect(page.getByRole("link", { name: /^Read "/ }).nth(1)).toHaveAttribute(
      "href",
      "/legal/health_data?version=2027-01-01",
    );
    await settled(page);
    await healthData(page).check();
    await button(page, "Continue").click();
    await expect(heading(page, "Your family")).toBeVisible();
    expect(accepted).toEqual([
      { terms: LEGAL.terms.version, health_data: LEGAL.health_data.version },
      { terms: LEGAL.terms.version, health_data: "2027-01-01" },
    ]);
  });

  test("a text that this site doesn't have yet: says to wait", async ({ page }) => {
    await ready(page, "text-late@example.com");
    await page.route(COMPLETE, (route) =>
      route.fulfill({ status: 409, json: { error: "text_changed" } }),
    );
    await agree(page);
    await expect(alert(page)).toContainText("we can't show you the new one yet");
    await expect(button(page, "Continue")).toBeFocused();
  });

  test("someone made an account for this address meanwhile", async ({ page, browser }) => {
    const email = "made-elsewhere@example.com";
    await ready(page, email);
    const other = await browser.newPage();
    await signUp(other, email);
    await other.close();
    await agree(page);
    // Making one account ends every confirmation for its address, or the API sees it.
    await expect(
      page.getByRole("heading", { name: /You have an account already|This sign-up is over/ }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(heading(page, "Welcome back")).toBeVisible();
  });
});

/** An account from before we asked for a country, a birth date and agreements. Signed out. */
async function fromBefore(page: Page, email: string): Promise<void> {
  await signUp(page, email);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin/);
  await control("from-before", email);
}

test.describe("an account from before", () => {
  test("is led through what is missing, and lands where it was going", async ({ page }) => {
    const email = "from-before@example.com";
    await fromBefore(page, email);
    await signIn(page, email, "/signin?next=/records/medications");
    await expect(page).toHaveURL(`${WEB}/setup/account?next=%2Frecords%2Fmedications`);
    await expect(heading(page, "About you")).toBeFocused();
    await expect(page.getByText("Your account, step 1 of 2")).toBeVisible();
    await expect(page.getByLabel("First name")).toHaveValue("Ada");
    await expect(page.getByLabel("Date of birth")).toHaveValue("");
    await expect(page.getByLabel("Country")).toHaveValue("");
    await page.getByLabel("Last name").fill("Example");
    await page.getByLabel("Date of birth").fill("1985-05-01");
    await page.getByLabel("Country").selectOption("United States");
    await button(page, "Continue").click();

    // The date is new to us, so it is asked about before anything else happens.
    await expect(page.getByText("Is 1 May 1985 right?")).toBeFocused();
    await settled(page);
    await button(page, "Change the date").click();
    await expect(page.getByLabel("Date of birth")).toBeFocused();
    await page.getByLabel("Date of birth").fill("1985-05-02");
    await button(page, "Continue").click();
    await expect(page.getByText("Is 2 May 1985 right?")).toBeVisible();
    await settled(page);
    await button(page, "Yes, that's right").click();

    await expect(heading(page, "Your privacy")).toBeFocused();
    await expect(page.getByText("Your account, step 2 of 2")).toBeVisible();
    await expect(page.getByText("When you continue, we save your details.")).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel("Last name")).toHaveValue("Example");
    await button(page, "Continue").click();
    await settled(page);
    await button(page, "Yes, that's right").click();
    await agree(page);
    await expect(page).toHaveURL(`${WEB}/records/medications`);
    await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
    expect(await account(email)).toMatchObject({
      firstName: "Ada",
      lastName: "Example",
      dateOfBirth: "1985-05-02T00:00:00.000Z",
      country: "US",
    });
  });

  test("a last name that is taken out is gone", async ({ page }) => {
    const email = "no-last-name@example.com";
    await fromBefore(page, email);
    await signIn(page, email);
    await expect(heading(page, "About you")).toBeVisible();
    for (const lastName of ["Example", ""]) {
      await page.goto("/setup/account");
      await page.getByLabel("Last name").fill(lastName);
      await page.getByLabel("Date of birth").fill("1985-05-01");
      await page.getByLabel("Country").selectOption("United States");
      await button(page, "Continue").click();
      await settled(page);
      await button(page, "Yes, that's right").click();
      await agree(page);
      await expect(heading(page, "Hello, Ada")).toBeVisible();
      expect((await account(email))?.lastName).toBe(lastName || null);
      await control("from-before", email);
    }
  });

  test("under 18: the account is closed, with a way to support and out", async ({ page }) => {
    const email = "before-young@example.com";
    await fromBefore(page, email);
    await signIn(page, email);
    await page.getByLabel("Date of birth").fill("2015-06-07");
    await page.getByLabel("Country").selectOption("United States");
    await button(page, "Continue").click();
    await settled(page);
    await button(page, "Yes, that's right").click();
    await agree(page);
    const title = "You can't use this account right now";
    await expect(heading(page, title)).toBeVisible();
    expect(await hardToRead(page)).toEqual([]);
    expect(await leftovers(page)).not.toContain("2015");
    expect(await account(email)).toMatchObject({
      dateOfBirth: null,
      restrictedReason: "under_18",
    });
    await expect(page.getByRole("link", { name: SUPPORT })).toHaveAttribute(
      "href",
      `mailto:${SUPPORT}`,
    );

    // The same on every page but those about signing in.
    for (const path of ["/records/medications", "/family", "/audit", "/setup/account"]) {
      await page.goto(path);
      await expect(heading(page, title), path).toBeVisible();
    }
    await page.getByRole("link", { name: "Second sign-in step" }).click();
    await expect(page.getByText("The second step is off.")).toBeVisible();
    await page.goto("/home");
    await page.getByRole("link", { name: "Signed-in devices" }).click();
    await expect(page.getByText("This device")).toBeVisible();
    await page.goto("/home");
    await button(page, "Sign out").click();
    await expect(page).toHaveURL(`${WEB}/signin`);
  });
});

test.describe("a double tap", () => {
  const SIZES = [
    [320, 568],
    [375, 667],
    [1280, 800],
  ] as const;
  const GAPS = [0, 50, 150, 300, 500];

  const middle = async (it: Locator) => {
    await it.scrollIntoViewIfNeeded();
    const box = await it.boundingBox();
    if (!box) throw new Error("it is not there");
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const tapTwice = async (page: Page, it: Locator, gap: number) => {
    const point = await middle(it);
    await page.mouse.click(...point);
    await page.waitForTimeout(gap);
    await page.mouse.click(...point);
  };
  /** Presses each of these right where it is, as soon as it is there. */
  const tapWhatComes = async (page: Page, these: Locator[]) => {
    for (const it of these) await page.mouse.click(...(await middle(it)));
  };
  const nothingAgreed = async (page: Page, when: string) => {
    await expect(heading(page, "Your privacy"), when).toBeVisible();
    await settled(page);
    await expect(terms(page), when).not.toBeChecked();
    await expect(healthData(page), when).not.toBeChecked();
  };

  for (const [width, height] of SIZES) {
    test(`agrees to nothing at sign-up, at ${width}x${height}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      const email = `double-${width}@example.com`;
      await page.goto("/signup");
      await confirmEmail(page, email);
      await fillDetails(page);
      for (const gap of GAPS) {
        await settled(page);
        await button(page, "Back").click();
        await expect(heading(page, "About you")).toBeVisible();
        await tapTwice(page, button(page, "Continue"), gap);
        await nothingAgreed(page, `${gap} ms`);
        // Also with nothing ticked, where the messages move what is below them.
        await tapTwice(page, button(page, "Continue"), gap);
        await expect(alert(page)).toHaveCount(2);
        await nothingAgreed(page, `${gap} ms, missing`);
      }

      // Wherever the boxes are: they are pressed as soon as they are there.
      await button(page, "Back").click();
      await button(page, "Continue").click();
      await expect(terms(page)).toBeVisible();
      await tapWhatComes(page, [terms(page), healthData(page)]);
      await nothingAgreed(page, "at once");

      // And a text that is new takes the place of what they were pressing.
      await changeText(page, "2027-01-01", "This sentence is new.");
      let sent = 0;
      await page.route(COMPLETE, (route) => {
        sent += 1;
        return route.fulfill({ status: 409, json: { error: "text_changed" } });
      });
      await terms(page).check();
      await healthData(page).check();
      await tapTwice(page, button(page, "Continue"), 150);
      await expect(page.getByText("This sentence is new.")).toBeVisible();
      await tapWhatComes(page, [healthData(page)]);
      await settled(page);
      await expect(healthData(page)).not.toBeChecked();
      expect(sent).toBe(1);
      expect(await account(email)).toBeNull();

      // After that, one press is enough, on the label too.
      await page.getByText(/^I agree that .* keeps my health data/).click();
      await expect(healthData(page)).toBeChecked();
    });

    test(`confirms no date and agrees to nothing in setup, at ${width}x${height}`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      const email = `double-setup-${width}@example.com`;
      await fromBefore(page, email);
      await signIn(page, email);
      await page.getByLabel("Date of birth").fill("2019-05-01");
      await page.getByLabel("Country").selectOption("United States");
      const question = page.getByText("Is 1 May 2019 right?");
      for (const gap of GAPS) {
        await tapTwice(page, button(page, "Continue"), gap);
        await settled(page);
        await expect(question, `${gap} ms`).toBeVisible();
        await tapTwice(page, button(page, "Yes, that's right"), gap);
        await nothingAgreed(page, `${gap} ms`);
        await button(page, "Back").click();
        await expect(heading(page, "About you")).toBeVisible();
      }
      await button(page, "Continue").click();
      await expect(question).toBeVisible();
      await tapWhatComes(page, [button(page, "Yes, that's right")]);
      await settled(page);
      await expect(question).toBeVisible();
      await button(page, "Yes, that's right").click();
      await expect(terms(page)).toBeVisible();
      await tapWhatComes(page, [terms(page), healthData(page)]);
      await nothingAgreed(page, "at once");
      expect((await account(email))?.consentRecords).toEqual([]);
    });
  }

  test("agrees to nothing when a hidden page is there again", async ({ page, context }) => {
    const email = "double-hidden@example.com";
    await signUp(page, email);
    await control("older-text", email, { kind: "health_data" });
    await page.goto("/home");
    await expect(healthData(page)).toBeVisible();
    await settled(page);
    await page.route("**/api/users/me", (route) => route.abort());
    const other = await context.newPage();
    await signIn(other, email);
    const again = page.getByRole("button", { name: "Try again" });
    await expect(again).toBeVisible(SLOW);
    await page.bringToFront();
    await page.unrouteAll();
    await again.click();
    await expect(healthData(page)).toBeVisible();
    await tapWhatComes(page, [healthData(page)]);
    await settled(page);
    await expect(healthData(page)).not.toBeChecked();
    await healthData(page).check();
  });

  test("of a key neither, and a screen reader's press counts", async ({ page }) => {
    await page.goto("/signup");
    await confirmEmail(page, "double-key@example.com");
    await fillDetails(page);
    await settled(page);
    await button(page, "Continue").focus();
    // The first one leads to the box that is missing.
    await page.keyboard.press("Space");
    await page.keyboard.press("Space");
    await expect(terms(page)).toBeFocused();
    await settled(page);
    await expect(terms(page)).not.toBeChecked();
    await page.keyboard.press("Space");
    await expect(terms(page)).toBeChecked();
    // As one does it: a click without any pointer.
    await healthData(page).evaluate((box: HTMLInputElement) => box.click());
    await expect(healthData(page)).toBeChecked();
    await button(page, "Continue").evaluate((el: HTMLButtonElement) => el.click());
    await expect(heading(page, "Your family")).toBeVisible();
  });
});

test.describe("details that were corrected after going back", () => {
  test("are the ones that are saved at sign-up, not those from before", async ({ page }) => {
    const email = "corrected@example.com";
    await page.goto("/signup");
    await confirmEmail(page, email);
    await fillDetails(page, { firstName: "Ad", dateOfBirth: "2019-05-01" });
    await page.goBack();
    await page.getByLabel("First name").fill("Ada");
    await page.getByLabel("Date of birth").fill("1985-05-01");
    await page.goForward();
    // Not without Continue.
    await expect(page).toHaveURL(`${WEB}/signup/details`);
    await expect(page.getByLabel("Date of birth")).toHaveValue("1985-05-01");
    await expect(page.getByText("This page was loaded again")).toHaveCount(0);
    await expect(terms(page)).toHaveCount(0);
    await button(page, "Continue").click();
    await agree(page);
    await expect(heading(page, "Your family")).toBeVisible();
    expect(await account(email)).toMatchObject({ dateOfBirth: "1985-05-01T00:00:00.000Z" });
  });

  test("are asked about again in setup, and the account stays open", async ({ page }) => {
    const email = "corrected-setup@example.com";
    await fromBefore(page, email);
    await signIn(page, email);
    await page.getByLabel("Date of birth").fill("2019-05-01");
    await page.getByLabel("Country").selectOption("United States");
    await button(page, "Continue").click();
    await settled(page);
    await button(page, "Yes, that's right").click();
    await expect(heading(page, "Your privacy")).toBeVisible();
    await page.goBack();
    await page.getByLabel("Date of birth").fill("1985-05-01");
    await page.goForward();
    await expect(page).toHaveURL(/step=privacy/);
    await expect(page.getByLabel("Date of birth")).toHaveValue("1985-05-01");
    await expect(terms(page)).toHaveCount(0);
    await button(page, "Continue").click();
    await expect(page.getByText("Is 1 May 1985 right?")).toBeVisible();
    await settled(page);
    await button(page, "Yes, that's right").click();
    // Back works after that too.
    await expect(heading(page, "Your privacy")).toBeVisible();
    await settled(page);
    await button(page, "Back").click();
    await expect(page.getByLabel("Date of birth")).toHaveValue("1985-05-01");
    await page.goForward();
    await agree(page);
    await expect(heading(page, "Hello, Ada")).toBeVisible();
    expect(await account(email)).toMatchObject({
      dateOfBirth: "1985-05-01T00:00:00.000Z",
      restrictedReason: null,
    });
  });

  test("stay when going back to the email, until there is a new code", async ({ page }) => {
    const email = "back-to-email@example.com";
    await page.goto("/signup");
    await confirmEmail(page, email);
    await page.getByLabel("First name").fill("Zebulon");
    await page.goBack();
    await expect(page.getByLabel("Email")).toHaveValue("");
    await page.goForward();
    await expect(page.getByLabel("First name")).toHaveValue("Zebulon");
    await page.goBack();
    await confirmEmail(page, email);
    await expect(page.getByLabel("First name")).toHaveValue("");
  });
});

test("nobody can start over while the account is made, or the other way round", async ({
  page,
}) => {
  await page.goto("/signup");
  await confirmEmail(page, "while-busy@example.com");
  await fillDetails(page);
  const startOver = button(page, "Not you? Start over");
  let release = () => {};
  const held = () => new Promise<void>((resolve) => (release = resolve));

  let wait = held();
  await page.route("**/api/web/auth/signup", async (route) => {
    await wait;
    await route.abort();
  });
  await settled(page);
  await terms(page).check();
  await healthData(page).check();
  await startOver.click();
  await expect(button(page, "Continue")).toBeDisabled();
  release();
  await expect(alert(page)).toContainText("Try again", SLOW);
  await page.unrouteAll();

  wait = held();
  await page.route(COMPLETE, async (route) => {
    await wait;
    await route.continue();
  });
  await settled(page);
  await button(page, "Continue").click();
  await expect(startOver).toBeDisabled();
  // Nor on the page before it.
  await page.goBack();
  await expect(heading(page, "About you")).toBeVisible();
  await expect(startOver).toBeDisabled();
  release();
  await expect(heading(page, "Your family")).toBeVisible();
});

test("signing up never leads back to signing up", async ({ page }) => {
  for (const [n, next] of ["/signup/details", "/signup?next=/records/medications"].entries()) {
    await page.goto(`/signup?next=${encodeURIComponent(next)}`);
    await confirmEmail(page, `next-signup-${n}@example.com`);
    await fillDetails(page);
    await agree(page);
    await skipFamily(page);
    await finishLater(page);
    await expect(page).toHaveURL(`${WEB}/home`);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/signin/);
  }
});

test.describe("a new version of a text", () => {
  test("that the website doesn't have yet: says so, and goes on once it has", async ({ page }) => {
    const email = "api-is-newer@example.com";
    await signUp(page, email);
    let agreed: unknown = null;
    // Only the API has the new text, as while a new version of everything is installed.
    await page.route("**/api/users/me", async (route) => {
      const response = await route.fetch();
      const me = (await response.json()) as object;
      const accountState = agreed ? "ready" : "needs_consent";
      await route.fulfill({ response, json: { ...me, accountState } });
    });
    await page.route("**/api/account/consents", (route) => {
      agreed = route.request().postDataJSON();
      return route.fulfill({ status: 204 });
    });
    await page.goto("/records/medications");
    await expect(page).toHaveURL(`${WEB}/setup/account?next=%2Frecords%2Fmedications`);
    const wait = page.getByText("we can't show you the new one yet");
    await expect(wait).toBeVisible();
    await expect(heading(page, "Your privacy")).toBeVisible();
    await expect(button(page, "Continue")).toHaveCount(0);
    expect(await hardToRead(page)).toEqual([]);
    await button(page, "Try again").click();
    await expect(wait).toBeVisible();
    await expect(button(page, "Try again")).toBeFocused();

    await changeText(page, "2027-01-01", "This sentence is new.");
    await button(page, "Try again").click();
    await expect(page.getByText("This sentence is new.")).toBeVisible();
    await expect(terms(page)).toHaveCount(0);
    await settled(page);
    await healthData(page).check();
    await button(page, "Continue").click();
    await expect(page).toHaveURL(`${WEB}/records/medications`);
    await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
    expect(agreed).toEqual({ kind: "health_data", version: "2027-01-01" });
  });

  test("that asks again: the next request leads to it, without signing out", async ({ page }) => {
    const email = "asks-again@example.com";
    await signUp(page, email);
    await page.goto("/checkin");
    await tap(page, "Pain", 1);
    // Or a request of the page itself is the next one.
    await page.waitForLoadState("networkidle");
    await control("older-text", email, { kind: "health_data" });
    await button(page, "Save check-in").click();
    await expect(page).toHaveURL(`${WEB}/setup/account?next=%2Fcheckin`);
    await expect(heading(page, "Your privacy")).toBeFocused();
    // Only the text that is new, and all of it.
    await expect(page.getByText("This text has changed. Here is the new one.")).toBeVisible();
    await expect(page.getByText(LEGAL.health_data.body[0] ?? "")).toBeVisible();
    await expect(terms(page)).toHaveCount(0);
    await expect(page.getByText(/Your account, step/)).toHaveCount(0);
    await expect(healthData(page)).not.toBeChecked();
    expect(await hardToRead(page)).toEqual([]);
    await settled(page);
    await button(page, "Continue").click();
    await expect(alert(page)).toHaveText("To go on, agree that we keep your health data.");
    await settled(page);
    await healthData(page).check();
    await button(page, "Continue").click();
    await expect(page).toHaveURL(`${WEB}/checkin`);
    await expect(button(page, "Save check-in")).toBeVisible();
    // Details that we have are not asked again.
    expect(await account(email)).toMatchObject({ dateOfBirth: "1985-05-01T00:00:00.000Z" });
  });

  test("that doesn't ask: a notice once, for each person", async ({ page, context }) => {
    const [ada, bob] = ["notice-ada@example.com", "notice-bob@example.com"];
    // As it is once there is a version that doesn't ask again. There is none yet.
    await context.route("**/api/users/me", async (route) => {
      const response = await route.fetch();
      const me = (await response.json()) as { consents?: { kind: string }[] };
      const consents = me.consents?.map((c) =>
        c.kind === "health_data" ? { ...c, version: "2026-01-01" } : c,
      );
      await route.fulfill({ response, json: { ...me, ...(consents && { consents }) } });
    });
    const notice = page.getByText(`We've changed "${LEGAL.health_data.title}".`);
    await signUp(page, ada);
    await expect(notice).toBeVisible();
    expect(await hardToRead(page)).toEqual([]);
    const link = page.getByRole("link", { name: /^Read the new text/ });
    await expect(link).toHaveAttribute("href", "/legal/health_data");
    await page.goto("/records/medications");
    await expect(notice).toBeVisible();
    await button(page, "Close this message").click();
    await expect(notice).toHaveCount(0);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("main").locator(":focus")).toHaveCount(1);
    for (const path of ["/home", "/records/medications"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(notice).toHaveCount(0);
    }
    // What stays in the browser says nothing about anyone.
    const { id } = JSON.parse(await control("account", ada)) as { id: string };
    const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    // Not "ada" alone, which the hash can contain by chance.
    for (const about of [id, "Ada", "notice-ada", "health"]) expect(kept).not.toContain(about);
    await signUp(page, bob, "Bob");
    await expect(notice).toBeVisible();
  });
});

test("someone who withdrew can agree again, or write to support", async ({ page, context }) => {
  const email = "withdrew@example.com";
  await signUp(page, email);
  await page.goto("/checkin");
  await tap(page, "Pain", 1);
  const other = await context.newPage();
  await other.goto("/home");
  await other.evaluate(
    async (headers) => {
      await fetch("/api/account/consents/health_data", { method: "DELETE", headers });
    },
    await fromPage(other),
  );
  await button(page, "Save check-in").click();
  await expect(heading(page, "You withdrew your agreement")).toBeFocused();
  await expect(question(page, "Pain")).toHaveCount(0);
  await expect(page.getByRole("link", { name: SUPPORT })).toBeVisible();
  await expect(button(page, "Sign out")).toBeVisible();
  expect(await hardToRead(page)).toEqual([]);

  await settled(page);
  await button(page, "Agree again").click();
  await expect(alert(page)).toHaveText("To go on, agree that we keep your health data.");
  await settled(page);
  await healthData(page).check();
  await page.route("**/api/account/consents", (route) => route.abort());
  await button(page, "Agree again").click();
  await expect(alert(page)).toContainText("We don't know if that worked.", SLOW);
  await expect(button(page, "Agree again")).toBeFocused();
  await page.unrouteAll();
  await page.route("**/api/web/auth/session", (route) => route.abort());
  await button(page, "Sign out").click();
  await expect(page.getByText(/couldn't sign you out/i)).toBeVisible(SLOW);
  await expect(button(page, "Sign out")).toBeFocused();
  await page.unrouteAll();
  await settled(page);
  await button(page, "Agree again").click();
  await expect(button(page, "Save check-in")).toBeVisible();
  expect((await account(email))?.consentRecords.map((c) => c.withdrawnAt === null)).toEqual(
    expect.arrayContaining([true, false]),
  );
});

test("a finished account does not stay on the setup page", async ({ page }) => {
  await signUp(page, "finished@example.com");
  await page.goto("/setup/account?next=/records/medications");
  await expect(page).toHaveURL(`${WEB}/records/medications`);
  await page.goto("/setup/account?next=//evil.example");
  await expect(page).toHaveURL(`${WEB}/home`);
});

test("the legal texts can be read without an account, except one", async ({ page }) => {
  for (const kind of ["terms", "health_data"] as const) {
    await page.goto(`/legal/${kind}`);
    await expect(heading(page, LEGAL[kind].title)).toBeVisible();
    for (const paragraph of LEGAL[kind].body) {
      await expect(page.getByText(paragraph, { exact: true })).toBeVisible();
    }
    await expect(page.getByText(`Version ${LEGAL[kind].version}`)).toBeVisible();
    await expect(page.getByText(OTHER_VERSION)).toHaveCount(0);
    await expect(page.getByRole("link", { name: SUPPORT })).toBeVisible();
  }
  // The link from the agreements names the version that they are for.
  await page.goto(`/legal/terms?version=${LEGAL.terms.version}`);
  await expect(heading(page, LEGAL.terms.title)).toBeVisible();
  await expect(page.getByText(OTHER_VERSION)).toHaveCount(0);
  await page.goto("/legal/terms?version=2026-01-01");
  await expect(page.getByText(OTHER_VERSION)).toBeVisible();
  await page.goto("/legal/terms?version=Prize");
  await expect(page.getByText(OTHER_VERSION)).toBeVisible();
  await expect(page.getByText("Prize")).toHaveCount(0);
  for (const kind of ["x", "toString"]) {
    const res = await page.goto(`/legal/${kind}`);
    expect(res?.status(), kind).toBe(404);
    await expect(heading(page, "Page not found")).toBeVisible();
  }
  const newest = await page.request.get("/legal/newest");
  expect(Object.keys((await newest.json()) as object)).toEqual(["terms", "health_data"]);
});
