// What the health questions and the families have to do with each other, which neither side
// could test alone.

import { expect } from "@playwright/test";

import { WEB } from "../playwright.config";

import { familyOf, send } from "./families";
import { at, button, inDatabase, open, press, rows } from "./health";
import { settled, signUp, test } from "./people";

const CLOSED = "You withdrew your agreement";

test("withdrawing closes every page about health and ends families, and the answers stay", async ({
  page,
  browser,
  context,
}) => {
  test.setTimeout(90_000);
  const { family, pages } = await familyOf(page, browser, "Withdraws", ["Grace"]);
  const email = "withdraws-ada@example.com";
  await open(page, 7);
  await press(page, "Add someone");
  await page.getByLabel("Who had it?").selectOption("A sibling");
  await page.getByLabel("Which cancer?").selectOption("Colorectal cancer");
  await press(page, "Save");
  await expect(page.getByText("Colorectal cancer").first()).toBeVisible();
  await send(page, "POST", "health/conditions", { name: "Asthma", status: "active" });
  const before = await inDatabase(email);
  expect(before.relatives).toHaveLength(1);
  const [condition] = (await rows(email, "condition")) as { id: string }[];

  // Another tab, in the middle of an answer.
  const typing = await context.newPage();
  await open(typing, 1);
  await typing.getByLabel("Female").check();

  await page.goto("/me/privacy");
  await settled(page);
  await button(page, "Withdraw this agreement").first().click();
  await press(page, "Yes, withdraw it");
  await expect(page.getByRole("heading", { name: CLOSED })).toBeVisible();
  await expect(typing.getByRole("heading", { name: CLOSED })).toBeVisible();
  for (const path of [
    ...["/setup/health/7", "/setup/done", "/setup/family", "/me/health", "/packet"],
    ...["/records/conditions", `/records/conditions/${condition?.id}`, `/family/${family.id}`],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: CLOSED }), path).toBeVisible();
    expect(await page.locator("body").innerText(), path).not.toMatch(/Asthma|Colorectal|Withdraws/);
  }
  expect(await inDatabase(email)).toEqual(before);

  await settled(page);
  await page.getByLabel(/^I agree that .* keeps my health data/).check();
  await button(page, "Agree again").click();
  await expect(page.getByRole("heading", { name: CLOSED })).toHaveCount(0);
  await page.goto("/me/health");
  await button(page, "Show: Parents, siblings and children").click();
  await expect(page.getByText("Colorectal cancer").first()).toBeVisible();
  await page.goto("/family");
  await expect(page.getByRole("heading", { name: "You're not in a family yet" })).toBeVisible();
  for (const one of [...pages, typing]) await one.close();
});

test("leaving a family changes no answer about relatives, and members see none", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Leaves", ["Grace"]);
  const [grace] = pages;
  if (!grace) throw new Error("nobody there");
  const email = "leaves-grace@example.com";
  await open(grace, 7);
  await press(grace, "Add someone");
  await grace.getByLabel("Who had it?").selectOption("A sibling");
  await grace.getByLabel("Which cancer?").selectOption("Ovarian cancer");
  await press(grace, "Save");
  await expect(grace.getByText("Ovarian cancer").first()).toBeVisible();
  const before = await inDatabase(email);

  await page.goto(`/family/${family.id}`);
  await expect(page.getByRole("strong").filter({ hasText: "Grace" })).toBeVisible();
  expect(await page.locator("body").innerText()).not.toMatch(/ovarian|cancer/i);

  await send(grace, "DELETE", `families/${family.id}/me`);
  expect(await inDatabase(email)).toEqual(before);
  await grace.goto("/me/health");
  await button(grace, "Show: Parents, siblings and children").click();
  await expect(grace.getByText("Ovarian cancer").first()).toBeVisible();
  await grace.close();
});

test("on the way of a new account, nothing is saved for the person who signed in meanwhile", async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(90_000);
  const [ada, bob] = ["way-ada@example.com", "way-bob@example.com"];
  // Tabs that don't hear of each other, so that the API has to stop it.
  await page.addInitScript(() => Reflect.deleteProperty(window, "BroadcastChannel"));
  await signUp(page, ada);
  await send(page, "POST", "health/conditions", { name: "Asthma", status: "active" });
  const [condition] = (await rows(ada, "condition")) as { id: string }[];
  const adas = await context.cookies();
  const other = await browser.newPage({ baseURL: WEB });
  await signUp(other, bob, "Bob");
  const bobs = await other.context().cookies();
  const before = await inDatabase(bob);

  const acts: Record<string, () => Promise<() => Promise<void>>> = {
    "/setup/health/1": async () => {
      await at(page, 1);
      await page.getByLabel("Female").check();
      return () => press(page, "Continue");
    },
    "/setup/health/7": async () => {
      await at(page, 7);
      await press(page, "Add someone");
      await page.getByLabel("Who had it?").selectOption("A sibling");
      await page.getByLabel("Which cancer?").selectOption("Colorectal cancer");
      return () => press(page, "Save");
    },
    "/setup/family": async () => {
      await button(page, "Create a family").click();
      await page.getByLabel("Name of the family").fill("Zebras");
      await settled(page);
      await page.getByLabel("I agree that this family sees my name and age").check();
      return () => press(page, "Create the family");
    },
    [`/records/conditions/${condition?.id}/edit`]: async () => {
      await page.getByLabel("Name", { exact: true }).fill("Zebrafever");
      return () => button(page, "Save").click();
    },
  };
  for (const [path, prepare] of Object.entries(acts)) {
    await context.clearCookies();
    await context.addCookies(adas);
    await page.goto(path);
    await expect(page.getByText("Loading…")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    const act = await prepare();
    await context.addCookies(bobs);
    await act();
    await expect(
      page.getByRole("heading", { name: "Someone else is signed in on this browser now" }),
      path,
    ).toBeVisible();
    expect(await page.locator("body").innerText(), path).not.toMatch(/Zebra|Asthma|Colorectal/);
  }
  expect(await inDatabase(bob)).toEqual(before);
  expect(await rows(bob, "condition")).toEqual([]);
  expect(await rows(ada, "condition")).toMatchObject([{ name: "Asthma" }]);
  expect((await inDatabase(ada)).relatives).toEqual([]);
  expect(await send<unknown[]>(other, "GET", "families")).toEqual([]);
  await other.close();
});
