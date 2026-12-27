// Saving goes on when someone leaves the page. The same draft is not saved twice, and they hear
// what became of it wherever they are.

import { expect, type Page, type Route } from "@playwright/test";

import { control, fromPage, signUp, signUpOnPages, test } from "./people";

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

test("a first try that arrives late does not undo the correction", async ({ page }) => {
  const email = "saving-late@example.com";
  await signUp(page, email);
  await checkIn(page);
  await note(page).fill("One");
  let first: unknown;
  await page.route(CHECK_INS, async (route) => {
    first = route.request().postDataJSON();
    await route.abort();
  });
  await button(page, "Save check-in").click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await page.unroute(CHECK_INS);
  await note(page).fill("Two");
  await button(page, "Save check-in").click();
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();

  const late = await page.evaluate(
    async ([body, headers]) => {
      const more = { "Content-Type": "application/json", ...headers };
      const init = { method: "POST", headers: more, body };
      return (await fetch("/api/health/check-ins", init)).status;
    },
    [JSON.stringify(first), await fromPage(page)] as const,
  );
  expect(late).toBe(201);
  expect(await checkInsOf(email)).toEqual(["Two"]);
});

type Stored = { freeText: string | null; pain: number | null; scoredAt: string };

/** What the person has, with the oldest first. */
async function stored(page: Page): Promise<Stored[]> {
  const res = await page.request.get("/api/health/check-ins", { headers: await fromPage(page) });
  const all = (await res.json()) as Stored[];
  return all.sort((a, b) => a.scoredAt.localeCompare(b.scoredAt));
}
const notes = async (page: Page) => (await stored(page)).map(({ freeText }) => freeText);

const UNSURE = "We don't know if your check-in was saved. You can save it again.";

/** Presses Save, and the answer is lost. `arrives` is whether the API got it. */
async function saveInVain(page: Page, arrives = true): Promise<void> {
  await page.route(CHECK_INS, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    if (arrives) await route.fetch();
    await route.abort();
  });
  await button(page, "Save check-in").click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(UNSURE);
  await page.unroute(CHECK_INS);
}
async function save(page: Page): Promise<void> {
  await button(page, "Save check-in").click();
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
}

test("another check-in never replaces one whose answer was lost", async ({ page }) => {
  await signUp(page, "saving-another@example.com");
  await checkIn(page);
  await page.getByLabel("Pain").selectOption("7");
  await note(page).fill("Monday");
  await saveInVain(page);
  const [monday] = await stored(page);
  expect(monday).toMatchObject({ freeText: "Monday", pain: 7 });

  // Empty again, also if a space is left in it.
  for (const [left, next] of [
    ["", "Thursday"],
    [" ", "Friday"],
  ] as const) {
    await page.getByLabel("Pain").selectOption("Not answered");
    await note(page).fill(left);
    await goHome(page);
    await checkIn(page);
    await note(page).fill(next);
    await saveInVain(page);
  }
  const all = await stored(page);
  expect(all[0]).toEqual(monday);
  expect(all.map(({ freeText, pain }) => [freeText, pain])).toEqual([
    ["Monday", 7],
    ["Thursday", null],
    ["Friday", null],
  ]);
});

const at = (day: number, time: string) => new Date(`2027-01-${day}T${time}`);

for (const [name, first, then, next, expected] of [
  ["the same, days later", at(11, "10:00:00"), at(14, "18:00:00"), "One", ["One"]],
  ["the same, after midnight", at(11, "23:50:00"), at(12, "00:10:00"), "One", ["One"]],
  ["edited, an hour later", at(11, "10:00:00"), at(11, "11:00:00"), "Two", ["Two"]],
  [
    "edited, just over an hour later",
    at(11, "10:00:00"),
    at(11, "11:00:00.001"),
    "Two",
    ["One", "Two"],
  ],
  ["edited, after midnight", at(11, "23:50:00"), at(12, "00:10:00"), "Two", ["One", "Two"]],
] as const) {
  test(`after a lost answer, sent again: ${name}`, async ({ page }) => {
    await signUp(page, `saving-${name.replaceAll(/\W+/g, "-")}@example.com`);
    await checkIn(page);
    await page.clock.setFixedTime(first);
    await note(page).fill("One");
    await saveInVain(page);
    const [before] = await stored(page);
    await page.clock.setFixedTime(then);
    await note(page).fill(next);
    await save(page);
    expect(await notes(page)).toEqual(expected);
    // When they answered does not change, also if what they answered does.
    expect((await stored(page))[0]?.scoredAt).toBe(before?.scoredAt);
  });
}

test("the hour begins with the first try, not with the last", async ({ page }) => {
  await signUp(page, "saving-first-try@example.com");
  await checkIn(page);
  await page.clock.setFixedTime(at(11, "10:00:00"));
  await note(page).fill("One");
  await saveInVain(page);
  await page.clock.setFixedTime(at(11, "10:50:00"));
  await note(page).fill("Two");
  await saveInVain(page);
  expect(await notes(page)).toEqual(["Two"]);
  await page.clock.setFixedTime(at(11, "11:10:00"));
  await note(page).fill("Three");
  await saveInVain(page);
  // The new one has an hour of its own.
  await page.clock.setFixedTime(at(11, "12:00:00"));
  await note(page).fill("Four");
  await save(page);
  expect(await notes(page)).toEqual(["Two", "Four"]);
});

test("answers that go back to what was sent before are not stored twice", async ({ page }) => {
  await signUp(page, "saving-back-again@example.com");
  await checkIn(page);
  await page.clock.setFixedTime(at(11, "10:00:00"));
  for (const symptom of ["headache", "fatigue"]) await button(page, symptom).click();
  await note(page).fill("One");
  await saveInVain(page);
  await note(page).fill("Two");
  await saveInVain(page, false);
  await page.clock.setFixedTime(at(12, "10:00:00"));
  await note(page).fill("One");
  // The same symptoms, chosen in another order.
  for (let i = 0; i < 2; i++) await button(page, "headache").click();
  await save(page);
  expect(await notes(page)).toEqual(["One"]);
});

test("it says that it wasn't saved only when that is known", async ({ page }) => {
  await signUp(page, "saving-known@example.com");
  await checkIn(page);
  await note(page).fill(NOTE);
  for (const [status, says] of [
    [400, "We couldn't save it. Try again in a moment."],
    [502, UNSURE],
  ] as const) {
    await page.route(CHECK_INS, (route) => route.fulfill({ status, body: "" }));
    await button(page, "Save check-in").click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(says);
    await page.unroute(CHECK_INS);
  }
  // The connection went away after it was sent.
  await page.route(CHECK_INS, async (route) => {
    await route.fetch();
    await page.context().setOffline(true);
    await route.abort();
  });
  await button(page, "Save check-in").click();
  await expect(button(page, "Save check-in")).toBeEnabled();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(UNSURE);
  await page.context().setOffline(false);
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
  await expect(news(page)).toContainText(
    "We don't know if your check-in was saved. What you typed is still there. You can save it again.",
  );
  failProfile();
  await expect(news(page)).toContainText(
    "We don't know if your profile was saved. What you typed is still there. Save it again to be sure.",
  );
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
