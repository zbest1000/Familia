// "This wasn't me" in the email that the second step is on, for an owner who is
// locked out because someone else turned it on.

import { expect } from "@playwright/test";

import { control, look, signIn, signUp, test, turnOn, undoLink } from "./people";

const BUTTON = "This wasn't me: turn it off";

test("turns the second step off, and the owner can sign in", async ({ page, browser }, info) => {
  const email = "undo@example.com";
  await signUp(page, email);
  await turnOn(page, email);
  const link = await undoLink(email);
  const token = new URL(link).hash.slice(1);

  // The owner, in a browser that is signed in nowhere.
  const context = await browser.newContext({
    extraHTTPHeaders: { "X-Forwarded-For": "10.99.0.1" },
  });
  const owner = await context.newPage();
  const requests: string[] = [];
  owner.on("request", (req) => {
    requests.push(`${req.url()} ${JSON.stringify(req.headers())}`);
  });
  // The page before this one, for the history.
  await owner.goto("/signin");
  const res = await owner.goto(link);
  expect(res?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(owner.getByRole("button", { name: BUTTON })).toBeVisible();
  await look(owner, "undo", info.outputPath.bind(info));

  // The token is out of the address and the tab's history, and nothing has changed
  // yet. What the browser itself keeps of the link that was opened (userTypedURL),
  // no page can remove.
  expect(owner.url()).toBe(new URL("/undo-second-step", link).href);
  const cdp = await context.newCDPSession(owner);
  const { entries } = await cdp.send("Page.getNavigationHistory");
  expect(entries.filter(({ url }) => url.includes(token))).toEqual([]);
  await page.reload();
  await expect(page.getByText("The second step is on, since")).toBeVisible();

  await owner.getByRole("button", { name: BUTTON }).click();
  await expect(owner.locator(":focus")).toContainText("The second step is off, and every device");
  await look(owner, "undone", info.outputPath.bind(info));
  // Only in the body of the one request that needs it.
  expect(requests.filter((req) => req.includes(token))).toEqual([]);
  await expect(
    owner.getByText("look in your activity log for anything that wasn't you"),
  ).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(/\/signin/);
  await owner.goto("/signin");
  await signIn(owner, email);
  await expect(owner.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();

  const sent = JSON.parse(await control("emails", email)) as { subject: string }[];
  expect(sent.map((s) => s.subject)).toContain("Your second step was undone");
  await context.close();
});

test("after reloading, says that nothing has changed, and the link still works", async ({
  page,
  browser,
}, info) => {
  const email = "undo-reload@example.com";
  await signUp(page, email);
  await turnOn(page, email);
  const link = await undoLink(email);
  const context = await browser.newContext({
    extraHTTPHeaders: { "X-Forwarded-For": "10.99.0.2" },
  });
  const owner = await context.newPage();
  await owner.goto(link);
  await expect(owner.getByRole("button", { name: BUTTON })).toBeVisible();
  await owner.reload();
  await expect(owner.getByText("Opening or reloading this page changes nothing.")).toBeVisible();
  await expect(owner.getByText("doesn't work any more")).toHaveCount(0);
  await look(owner, "undo-no-link", info.outputPath.bind(info));

  // Both in the same tab, where only the part after the # changes, and again later.
  await owner.goto(link);
  await owner.getByRole("button", { name: BUTTON }).click();
  await expect(owner.getByText("The second step is off, and every device")).toBeVisible();
  await owner.goto(link);
  await owner.getByRole("button", { name: BUTTON }).click();
  await expect(owner.getByText("This link doesn't work any more.")).toBeVisible();
  await expect(owner.getByText("sign in and look at where you're signed in")).toBeVisible();
  await expect(owner.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/signin?next=/me/sessions",
  );
  await context.close();
});

test("says that an unknown link does not work", async ({ page }, info) => {
  await page.goto(`/undo-second-step#${"A".repeat(43)}`);
  await page.getByRole("button", { name: BUTTON }).click();
  await expect(page.getByText("This link doesn't work any more.")).toBeVisible();
  await look(page, "undo-ended", info.outputPath.bind(info));
});

test("can be tried again when there is no connection", async ({ page }) => {
  await page.goto(`/undo-second-step#${"B".repeat(43)}`);
  await page.route("**/api/auth/totp/undo", (route) => route.abort(), { times: 1 });
  const button = page.getByRole("button", { name: BUTTON });
  await expect(page.getByText("Nothing has changed")).toBeVisible();
  await button.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Try again");
  // The answer may have been lost after the change.
  await expect(page.getByText("Nothing has changed")).toHaveCount(0);
  await expect(button).toBeFocused();
  await button.click();
  await expect(page.getByText("This link doesn't work any more.")).toBeVisible();
});
