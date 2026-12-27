// A page belongs to the person it was opened for, for as long as anything of it is there.
// The answers to "who is signed in?" may come late and in any order.

import { expect, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { withoutBanner } from "./pages";
import { control, signIn, signUp, signUpOnPages, test } from "./people";

const notice = (page: Page) =>
  page.getByRole("heading", { name: "Someone else is signed in on this browser now" });
const note = (page: Page) => page.locator("textarea");
const save = (page: Page) => page.getByRole("button", { name: "Save check-in" });
const notes = async (email: string) =>
  (JSON.parse(await control("records", email)) as { checkIns: string[] }).checkIns;
const look = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

const allText = async (page: Page) => withoutBanner(await page.locator("body").innerText());

/** The API answers who is signed in right away, but the page hears it when we say so. */
async function holdAnswers(page: Page): Promise<(() => Promise<void>)[]> {
  const held: (() => Promise<void>)[] = [];
  await page.route("**/api/users/me", async (route) => {
    const response = await route.fetch();
    held.push(() => route.fulfill({ response }));
  });
  return held;
}
const isHeld = (held: unknown[], count: number) =>
  expect.poll(() => held.length, { timeout: 15_000 }).toBe(count);

/** All orders in which `count` answers can arrive. */
function orders(count: number): number[][] {
  if (count === 0) return [[]];
  return orders(count - 1).flatMap((order) =>
    [...order, 0].map((_, at) => [...order.slice(0, at), count - 1, ...order.slice(at)]),
  );
}

test("no order of late answers gives Ada's page to Bob", async ({ page, context, browser }) => {
  test.setTimeout(120_000);
  const [ada, bob] = ["ada-orders@example.com", "bob-orders@example.com"];
  // No tab hears of another one, so only the answers tell.
  await page.addInitScript(() => Reflect.deleteProperty(window, "BroadcastChannel"));
  await signUp(page, ada);
  const elsewhere = await browser.newPage();
  await signUp(elsewhere, bob, "Bob");
  const cookies = {
    Ada: await context.cookies(),
    Bob: await elsewhere.context().cookies(),
  };
  await elsewhere.close();

  for (const asked of [
    ["Ada", "Bob"],
    ["Bob", "Ada"],
    ["Ada", "Bob", "Ada"],
    ["Bob", "Ada", "Bob"],
  ] as const) {
    for (const order of orders(asked.length)) {
      const name = `asked for ${asked.join(", ")}; answers ${order.join(", ")}`;
      const held = await holdAnswers(page);
      for (const [i, who] of asked.entries()) {
        await context.addCookies(cookies[who]);
        if (i === 0) await page.goto("/checkin");
        else await look(page);
        await isHeld(held, i + 1);
      }
      const owner = asked[order[0] ?? 0];
      for (const [n, i] of order.entries()) {
        await held[i]?.();
        if (n === 0) await note(page).fill(`${owner}'s private note`);
        // Nothing to wait for if the answer must change nothing.
        else await page.waitForTimeout(100);
      }
      await page.unroute("**/api/users/me");

      // The newest question has the answer that counts.
      const now = asked[asked.length - 1];
      if (now === owner) await expect(note(page), name).toBeVisible();
      else await expect(notice(page), name).toBeVisible();
      if (now === owner) {
        // And if that changes without a word, what was typed still goes to nobody else.
        await context.addCookies(cookies[owner === "Ada" ? "Bob" : "Ada"]);
        await note(page).fill(`${owner}'s private note`);
        await save(page).click();
        await expect(notice(page), name).toBeVisible();
      }
      expect(await notes(ada), name).toEqual([]);
      expect(await notes(bob), name).toEqual([]);
    }
  }
});

test.describe("when someone signs in in another tab", () => {
  test("Ada again: her page is hidden, and then as it was", async ({ page, context }) => {
    const ada = "ada-hidden@example.com";
    await page.setViewportSize({ width: 800, height: 300 });
    await signUp(page, ada);
    await page.goto("/checkin");
    await page.getByLabel("Pain").selectOption("7");
    await note(page).fill("Ada's private note");
    await note(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(3, 3));
    const scrolled = await page.evaluate(() => window.scrollY);
    expect(scrolled).toBeGreaterThan(0);
    const sent: string[] = [];
    page.on("request", (req) => sent.push(`${req.method()} ${new URL(req.url()).pathname}`));

    const held = await holdAnswers(page);
    const other = await context.newPage();
    await signIn(other, ada);
    await isHeld(held, 1);
    await page.bringToFront();

    expect(await allText(page)).toBe("Loading…");
    await expect(note(page)).toBeHidden();
    await expect(save(page)).toHaveCount(0); // for a screen reader
    expect(await page.locator("body").ariaSnapshot()).not.toMatch(/Save|note|Pain/);
    for (const key of ["x", "Enter", "Tab", "Enter", "Tab", " ", "Escape", "Escape", "Tab"]) {
      await page.keyboard.press(key);
      expect(
        await page.evaluate(() => document.activeElement?.closest("form, a, button") ?? null),
      ).toBeNull();
    }
    await expect(note(page)).toBeHidden();
    expect(sent.filter((request) => !request.startsWith("GET"))).toEqual([]);

    await Promise.all(held.map((answer) => answer()));
    await expect(note(page)).toBeVisible();
    await expect(note(page)).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
    await page.keyboard.type("!");
    await expect(note(page)).toHaveValue("Ada!'s private note");
    await expect(page.getByLabel("Pain")).toHaveValue("7");
    await save(page).click();
    await expect.poll(() => notes(ada)).toEqual(["Ada!'s private note"]);
  });

  test("Ada again: an open dialog is there again too", async ({ page, context }) => {
    const ada = "ada-dialog@example.com";
    await signUp(page, ada);
    await page.goto("/me/security");
    await control("not-fresh", ada);
    await page.getByRole("button", { name: "Set up the second step" }).click();
    await page.getByRole("button", { name: "Email me a code" }).click();
    const code = page.getByLabel(`Code sent to ${ada}`);
    await code.fill("2345");

    const held = await holdAnswers(page);
    const other = await context.newPage();
    await signIn(other, ada);
    await isHeld(held, 1);
    await page.bringToFront();
    expect(await allText(page)).toBe("Loading…");
    // Not for a moment either: the next Escape would reach the dialog of the page.
    await page.evaluate(() => {
      const count = () => (document.body.dataset.closed = "yes");
      document.addEventListener("close", count, true);
    });
    for (const key of ["Escape", "Escape", "Escape", "Tab", "Enter", "Escape", "Escape"]) {
      await page.keyboard.press(key);
    }
    await expect(page.locator("body")).not.toHaveAttribute("data-closed");
    expect(await allText(page)).toBe("Loading…");

    await Promise.all(held.map((answer) => answer()));
    await expect(code).toBeFocused();
    await expect(code).toHaveValue("2345");
    // Still a dialog: Tab stays inside, and Escape cancels.
    await page.keyboard.press("Escape");
    await expect(code).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Set up the second step" })).toBeVisible();
  });

  test("no answer: stays hidden, and can try again", async ({ page, context }) => {
    const ada = "ada-no-answer@example.com";
    await signUp(page, ada);
    await page.goto("/checkin");
    await note(page).fill("Ada's private note");
    await page.route("**/api/users/me", (route) => route.abort());
    const other = await context.newPage();
    await signIn(other, ada);
    await page.bringToFront();
    const again = page.getByRole("button", { name: "Try again" });
    await expect(again).toBeVisible({ timeout: 15_000 });
    await expect(note(page)).toBeHidden();
    await page.unroute("**/api/users/me");
    await again.click();
    await expect(note(page)).toBeVisible();
    await expect(note(page)).toHaveValue("Ada's private note");
  });

  test("a PDF that arrives while the page is hidden waits", async ({ page, context }) => {
    const ada = "ada-pdf@example.com";
    await signUp(page, ada);
    await page.goto("/packet");
    let give = () => {};
    const wait = new Promise<void>((resolve) => (give = resolve));
    await page.route("**/api/exports/doctor-packet", async (route) => {
      const response = await route.fetch();
      await wait;
      await route.fulfill({ response });
    });
    const downloads: string[] = [];
    page.on("download", (d) => downloads.push(d.suggestedFilename()));
    await page.getByRole("button", { name: "Generate PDF" }).click();
    const held = await holdAnswers(page);
    const other = await context.newPage();
    await signIn(other, ada);
    await isHeld(held, 1);
    give();
    await page.waitForTimeout(500);
    expect(downloads).toEqual([]);
    await Promise.all(held.map((answer) => answer()));
    await expect.poll(() => downloads.length).toBe(1);
  });

  test("Bob: nothing of the page is left, and it says so", async ({ page, context }) => {
    await signUp(page, "ada-gone@example.com");
    await page.goto("/checkin");
    await note(page).fill("Ada's private note");
    const other = await context.newPage();
    await signUpOnPages(other, "bob-gone@example.com", "Bob");
    await expect(notice(page)).toBeVisible();
    await expect(page.getByText("If something was typed here and not saved yet")).toBeVisible();
    await expect(note(page)).toHaveCount(0);
  });

  test("a sign-in form that was emptied says so", async ({ page, context }) => {
    for (const path of ["/signup", "/signin"]) {
      await page.goto(path);
      const emptied = page.getByText("so we emptied this form");
      const other = await context.newPage();
      const email = `other-form${path.replace("/", "-")}@example.com`;
      await page.getByLabel("Email").fill("half@example.com");
      await signUpOnPages(other, email, "Bob");
      await expect(page.getByLabel("Email")).toHaveValue("");
      await expect(emptied).toBeVisible();
      // Nothing was typed since, so nothing is lost now.
      await page.reload();
      await signIn(other, email);
      await expect(other.getByRole("heading", { name: "Hello, Bob" })).toBeVisible();
      await expect(emptied).toHaveCount(0);
      await other.close();
      await context.clearCookies();
    }
  });
});

test("signed out in another tab: the sign-in page says that what was typed is gone", async ({
  page,
  context,
}) => {
  await signUp(page, "ada-out@example.com");
  await page.goto("/checkin");
  await note(page).fill("Ada's private note");
  const other = await context.newPage();
  await other.goto("/home");
  await other.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin/);
  await expect(page.getByText("You've been signed out.")).toContainText(
    "If you typed something and didn't save it, it's gone.",
  );
});

test("signed out in another tab: an open invite says so, and starts afresh", async ({
  page,
  context,
  browser,
}) => {
  const sender = await browser.newPage({ baseURL: WEB });
  await signUp(sender, "carol-open@example.com", "Carol");
  await sender.goto("/family");
  await sender.getByRole("button", { name: "Make an invite" }).click();
  await sender.getByLabel("They are my…").selectOption({ index: 1 });
  await sender.getByRole("button", { name: "Make a link" }).click();
  const link = (await sender.getByText(/\/accept\//).textContent()) ?? "";
  await sender.close();

  await page.goto(link);
  await expect(page.getByRole("button", { name: "Accept and connect" })).toBeVisible();
  await expect(page.getByText("You've been signed out.")).toHaveCount(0);
  await signUp(page, "ada-open@example.com");
  await page.goto(link);
  await expect(page.getByRole("button", { name: "Decline" })).toBeVisible();
  const other = await context.newPage();
  await other.goto("/home");
  await other.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("You've been signed out.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Decline" })).toHaveCount(0);
});
