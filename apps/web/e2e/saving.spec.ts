// Saving goes on when someone leaves the page. Nothing is saved twice, and they hear what
// became of it wherever they are.

import { expect, type Page, type Route } from "@playwright/test";

import { control, signUp, signUpOnPages, test } from "./people";

const NOTE = "Zebra-striped dizziness";
const CHECK_INS = "**/api/health/check-ins";
const PACKET = "**/api/exports/doctor-packet";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const place = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true });
const note = (page: Page) => page.getByLabel("Anything else (optional)");
const reason = (page: Page) => page.getByLabel("Reason / specialty (optional)");
const news = (page: Page) => page.getByTestId("news");
const checkInsOf = async (email: string) =>
  (JSON.parse(await control("records", email)) as { checkIns: (string | null)[] }).checkIns;

async function goHome(page: Page): Promise<void> {
  await place(page, "Home").click();
  await expect(page.getByRole("heading", { level: 1, name: /^Hello/ })).toBeVisible();
}
async function checkIn(page: Page): Promise<void> {
  await place(page, "Add").click();
  await page.getByRole("link", { name: /^Check-in/ }).click();
  await expect(note(page)).toBeVisible();
}
async function packet(page: Page): Promise<void> {
  await place(page, "Records").click();
  await page.getByRole("link", { name: /^Doctor packet/ }).click();
  await expect(reason(page)).toBeVisible();
}

/** Holds back what happens to a request until the function that it returns is called. */
async function hold(page: Page, url: string, then: (route: Route) => Promise<void>) {
  let go = () => {};
  const wait = new Promise<void>((resolve) => (go = resolve));
  await page.route(url, async (route) => {
    await wait;
    await then(route);
  });
  return () => go();
}

test("a check-in that is still being saved can't be saved again after coming back", async ({
  page,
}) => {
  const email = "saving-back@example.com";
  await signUp(page, email);
  await checkIn(page);
  await note(page).fill(NOTE);
  // The server has it at once, and its answer is late.
  let requests = 0;
  let go = () => {};
  const wait = new Promise<void>((resolve) => (go = resolve));
  await page.route(CHECK_INS, async (route) => {
    requests += 1;
    const response = await route.fetch();
    await wait;
    await route.fulfill({ response });
  });
  await button(page, "Save check-in").click();
  await expect.poll(() => checkInsOf(email)).toEqual([NOTE]);
  await goHome(page);
  await checkIn(page);
  await expect(note(page)).toHaveValue(NOTE);
  await expect(note(page)).toBeDisabled();
  await expect(button(page, "Saving…")).toBeDisabled();

  go();
  await expect(news(page)).toContainText("Your check-in is saved.");
  await expect(note(page)).toHaveValue("");
  await expect(note(page)).toBeEnabled();
  expect(requests).toBe(1);

  // The next one is another one.
  await note(page).fill("Second");
  await button(page, "Save check-in").click();
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
  // What was said about the first one is over.
  await expect(news(page)).toBeEmpty();
  expect((await checkInsOf(email)).sort()).toEqual(["Second", NOTE]);
});

test("a check-in whose answer was lost is not saved twice, also after a change", async ({
  page,
}) => {
  const email = "saving-lost@example.com";
  await signUp(page, email);
  for (const [first, then] of [
    ["One", "One"],
    ["Two", "Two, and more"],
  ] as const) {
    await checkIn(page);
    await note(page).fill(first);
    await page.route(CHECK_INS, async (route) => {
      await route.fetch();
      await route.abort();
    });
    await button(page, "Save check-in").click();
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    await page.unrouteAll();
    // Also from the page as it is after leaving.
    await goHome(page);
    await checkIn(page);
    await note(page).fill(then);
    await button(page, "Save check-in").click();
    await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
  }
  expect((await checkInsOf(email)).sort()).toEqual(["One", "Two, and more"]);
});

test("a save that fails after leaving says so on the page where they are", async ({ page }) => {
  await signUp(page, "saving-fails@example.com");
  await checkIn(page);
  await note(page).fill(NOTE);
  const failCheckIn = await hold(page, CHECK_INS, (route) => route.abort());
  await button(page, "Save check-in").click();
  await place(page, "Me").click();
  await page.getByRole("link", { name: /^Profile/ }).click();
  await page.getByLabel("Last name").fill("Quagga");
  const failProfile = await hold(page, "**/api/account", (route) => route.abort());
  await button(page, "Save").click();
  await goHome(page);
  await expect(news(page)).toBeEmpty();

  failCheckIn();
  await expect(news(page)).toContainText("We couldn't save your check-in.");
  failProfile();
  await expect(news(page)).toContainText("We couldn't save your profile.");
  // Whoever looks at the screen learns nothing about them.
  await expect(news(page)).not.toContainText(/Zebra|dizziness|Quagga/);
  await expect(news(page)).toHaveAttribute("aria-live", "polite");

  await news(page).getByRole("link", { name: "Go to your check-in" }).click();
  await expect(note(page)).toHaveValue(NOTE);
  await expect(news(page)).not.toContainText("check-in");
  await expect(news(page)).toContainText("your profile");
  await button(page, "Close this message").click();
  await expect(news(page)).toBeEmpty();
  await expect(news(page)).toBeFocused();
  await page.unrouteAll();
  await button(page, "Save check-in").click();
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
});

test("a message is seen where they are on a long page, and hides nothing", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await signUp(page, "saving-seen@example.com");
  await checkIn(page);
  await note(page).fill(NOTE);
  const fail = await hold(page, CHECK_INS, (route) => route.abort());
  await button(page, "Save check-in").click();
  await place(page, "Me").click();
  await page.getByRole("link", { name: /^Profile/ }).click();
  const end = page.getByRole("checkbox", { name: "I'd rather not say my gender" });
  await end.focus();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  fail();
  const link = news(page).getByRole("link", { name: "Go to your check-in" });
  await expect(link).toBeInViewport({ ratio: 1 });
  await expect(button(page, "Close this message")).toBeInViewport({ ratio: 1 });

  // Going back through the form with the keyboard, no field ends up behind it.
  const first = page.getByLabel("First name");
  for (let i = 0; i < 20; i++) {
    const isFree = await page.evaluate(() => {
      const box = document.activeElement?.getBoundingClientRect();
      const below = document.querySelector("[data-testid=news]")?.getBoundingClientRect().bottom;
      return box !== undefined && below !== undefined && box.top >= below;
    });
    expect(isFree).toBe(true);
    if (await first.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Shift+Tab");
  }
  await expect(first).toBeFocused();
});

test("a PDF that is made after leaving can still be saved", async ({ page, context }) => {
  await signUp(page, "saving-pdf@example.com");
  await packet(page);
  await reason(page).fill("Zebra clinic");
  const make = await hold(page, PACKET, (route) => route.continue());
  await button(page, "Generate PDF").click();
  await goHome(page);
  await packet(page);
  await expect(reason(page)).toBeDisabled();
  await expect(button(page, "Generating…")).toBeDisabled();
  await goHome(page);
  make();
  await expect(news(page)).toContainText("Your PDF is ready.");
  await expect(news(page)).not.toContainText("Zebra");
  const download = page.waitForEvent("download");
  await button(page, "Save the PDF").click();
  expect((await download).suggestedFilename()).toMatch(/^health-summary-[\d-]+\.pdf$/);

  // It is only for them.
  const other = await context.newPage();
  await signUpOnPages(other, "saving-pdf-bob@example.com", "Bob");
  await expect(
    page.getByRole("heading", { name: "Someone else is signed in on this browser now" }),
  ).toBeVisible();
  await expect(news(page)).toHaveCount(0);
});

test("a PDF that needs a code after leaving says so, and can be made again", async ({ page }) => {
  const email = "saving-pdf-code@example.com";
  await signUp(page, email);
  await control("not-fresh", email);
  await packet(page);
  await reason(page).fill("Clinic");
  const ask = await hold(page, PACKET, (route) => route.continue());
  await button(page, "Generate PDF").click();
  await goHome(page);
  ask();
  await expect(news(page)).toContainText("Your PDF isn't made yet.");
  await news(page).getByRole("link", { name: "Go to the doctor packet" }).click();
  await expect(reason(page)).toHaveValue("Clinic");
  await button(page, "Generate PDF").click();
  await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible();
  // Back closes the page with its question.
  await page.goBack();
  await expect(news(page)).toContainText("Your PDF isn't made yet.");
  await packet(page);
  await expect(reason(page)).toBeEnabled();
});
