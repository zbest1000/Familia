// Teen accounts: someone of 15 signs up, a parent confirms them through their link, sees no
// more than the emergency card, and ends it again.

import { en, LEGAL } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { hardToRead } from "./contrast";
import { idOf, join, makeFamily, send } from "./families";
import {
  agree,
  confirmEmail,
  control,
  fillDetails,
  finishLater,
  fromPage,
  look,
  settled,
  signUp,
  skipFamily,
  test,
} from "./people";
import { confirm, fill, makeLink, press, signUpAsTeen } from "./teens";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const main = (page: Page) => page.getByRole("main");
const status = async (page: Page, path: string) =>
  page.evaluate(async ([url, headers]) => (await fetch(`/api/${url}`, { headers })).status, [
    path,
    await fromPage(page),
  ] as const);

test("a teen waits, a parent confirms and later ends it", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  await signUpAsTeen(page, "teen-main@example.com", "Mira");
  await expect(page).toHaveURL(/\/setup\/guardian\?/);
  await expect(page.getByText(en["teen.notReviewed"])).toBeVisible();

  // Nothing about health, by any way.
  for (const path of ["health/conditions", "health-profile", "emergency-card", "guardians/x"]) {
    expect(await status(page, path), path).toBeGreaterThanOrEqual(400);
  }
  for (const path of [
    ...["/me/reminders", "/me/doctor", "/me/doctor/new", "/me/doctor/notes", "/me/emergency/code"],
    ...["/family/sharing", "/family/shared"],
    ...["/records", "/home", "/me", "/checkin", "/setup/account", "/setup/family"],
  ]) {
    await page.goto(path);
    await expect(heading(page, en["teen.wait.title"])).toBeVisible();
  }
  await button(page, en["teen.wait.check"]).click();
  await expect(page.getByText(en["teen.wait.notYet"])).toBeVisible();
  const link = await makeLink(page);
  expect(link).toMatch(new RegExp(`^${WEB}/guardian#[A-Za-z0-9_-]{43}$`));
  await expect(page.getByRole("img", { name: en["teen.link.code"] })).toBeVisible();
  expect(await hardToRead(page)).toEqual([]);
  await look(page, "teen-waits", (file) => info.outputPath(file));

  // The parent has no account yet. The page says nothing about who asks.
  const parent = await browser.newPage({ baseURL: WEB });
  await parent.goto(link);
  await expect(parent.getByText(en["teen.confirm.signedOut"])).toBeVisible();
  await expect(parent).toHaveURL(`${WEB}/guardian`);
  await expect(main(parent)).not.toContainText("Mira");
  await main(parent).getByRole("link", { name: en["landing.signUp"] }).click();
  await confirmEmail(parent, "teen-parent@example.com");
  await fillDetails(parent, { firstName: "Paula" });
  await agree(parent);

  // Back at the link by themselves.
  await expect(parent.getByText("Mira, 15 years old")).toBeVisible();
  await press(parent, en["teen.confirm.yes"]);
  await expect(parent.getByText(en["teen.confirm.relationship.missing"])).toBeVisible();
  await parent.getByLabel(en["teen.confirm.relationship"]).selectOption({ label: "Parent" });
  await press(parent, en["teen.confirm.yes"]);
  await expect(parent.getByText(en["teen.confirm.statement.missing"])).toBeVisible();
  await expect(parent.getByRole("checkbox")).toBeFocused();
  expect(await hardToRead(parent)).toEqual([]);
  await look(parent, "guardian-confirms", (file) => info.outputPath(file));
  await confirm(parent, "Mira");

  // The teen goes on where new accounts do.
  await button(page, en["teen.wait.check"]).click();
  await skipFamily(page);
  await finishLater(page);
  await expect(heading(page, "Hello, Mira")).toBeVisible();
  await expect(page.getByText(en["teen.home.intro"])).toBeVisible();
  await expect(page.getByText(en["teen.notice.open"])).toBeVisible();
  await page.getByRole("link", { name: en["teen.mine.title"] }).click();
  await expect(page.getByText(fill(en["teen.notice.confirmed"], { name: "Paula" }))).toBeVisible();
  await expect(page.getByText(en["teen.mine.guardian.cardNever"])).toBeVisible();
  await button(page, en["teen.notice.seen"]).click();
  await expect(page.getByText(en["teen.notice.title"], { exact: true })).toHaveCount(0);
  await look(page, "teen-has-guardian", (file) => info.outputPath(file));

  // Off for teens, and said so before they try.
  await page.goto("/records/connect");
  await expect(page.getByText(en["teen.connect.off"])).toBeVisible();
  await page.goto("/me/profile");
  await expect(page.getByText(en["profile.birthDateLocked"])).toBeVisible();

  // An emergency card, which is all that the parent can open.
  await page.goto("/me/emergency");
  await expect(page.getByText(en["teen.emergency.guardianSees"])).toBeVisible();
  await page.getByRole("link", { name: en["emergency.make"] }).click();
  await page.getByRole("button", { name: "See the card" }).click();
  await page.getByRole("button", { name: "Save the card" }).click();
  await expect(page.getByText("Your card is saved.")).toBeVisible();

  await parent.getByRole("link", { name: en["teen.confirm.done.go"] }).click();
  await button(parent, fill(en["teen.mine.card.of"], { name: "Mira" })).click();
  await expect(parent.getByTestId("emergency-card")).toContainText("Mira");
  await look(parent, "guardian-sees", (file) => info.outputPath(file));
  await page.goto("/me/guardian");
  await expect(page.getByText(/^They last opened your emergency card on/)).toBeVisible();

  // Only after a question, and the teen is told.
  await press(parent, fill(en["teen.mine.end.of"], { name: "Mira" }));
  await expect(
    parent.getByRole("heading", { name: fill(en["teen.mine.end.title"], { name: "Mira" }) }),
  ).toBeVisible();
  await press(parent, en["teen.mine.end"]);
  await expect(parent.getByText(fill(en["teen.mine.end.done"], { name: "Mira" }))).toBeVisible();
  await expect(parent.getByText(en["teen.mine.none"])).toBeVisible();
  await page.goto("/records");
  await expect(heading(page, en["teen.wait.title"])).toBeVisible();
  await expect(page.getByText(fill(en["teen.notice.ended"], { name: "Paula" }))).toBeVisible();
  expect(await status(page, "health/conditions")).toBe(403);
  const sent = JSON.parse(await control("emails", "teen-main@example.com")) as {
    subject: string;
  }[];
  expect(sent.map(({ subject }) => subject)).toContain(en["email.guardianEnded.subject"]);
  await parent.close();
});

test("a paused teen leaves their families, looks after signing in, and withdraws", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await signUpAsTeen(page, "teen-paused@example.com", "Mona");
  // Nobody has seen them yet, so nothing is said about it.
  await expect(page.getByText(en["teen.wait.families"])).toHaveCount(0);
  const parent = await browser.newPage({ baseURL: WEB });
  await signUp(parent, "teen-paused-parent@example.com", "Pia");
  await parent.goto(await makeLink(page));
  await confirm(parent, "Mona");
  await page.goto("/home");
  const family = await makeFamily(parent, "Paused");
  await join(parent, page, family);
  await parent.goto("/me/guardian");
  await press(parent, fill(en["teen.mine.end.of"], { name: "Mona" }));
  await press(parent, en["teen.mine.end"]);

  await page.goto("/home");
  await expect(heading(page, en["teen.wait.title"])).toBeVisible();
  await expect(page.getByText(en["teen.wait.families"])).toBeVisible();
  expect(await hardToRead(page)).toEqual([]);
  await main(page).getByRole("link", { name: en["secondStep.title"] }).click();
  await expect(heading(page, en["secondStep.title"])).toBeVisible();
  await page.goto("/me/sessions");
  await expect(heading(page, en["sessions.title"])).toBeVisible();
  // The way back, and nothing else, is open.
  await page.getByRole("link", { name: en["action.back"] }).click();
  await expect(heading(page, en["teen.wait.title"])).toBeVisible();

  await main(page).getByRole("link", { name: en["privacy.title"] }).click();
  await expect(heading(page, en["privacy.title"])).toBeVisible();
  const names = page.getByRole("region", { name: LEGAL.family_name_age.title });
  await settled(page);
  await names.getByRole("button", { name: en["privacy.withdraw"] }).click();
  await press(page, en["privacy.withdraw.yes"]);
  await expect(page.getByText(en["privacy.leftFamilies"])).toBeVisible();
  await expect(names).toHaveCount(0);

  await settled(page);
  await page
    .getByRole("region", { name: LEGAL.health_data.title })
    .getByRole("button", { name: en["privacy.withdraw"] })
    .click();
  await press(page, en["privacy.withdraw.yes"]);
  await expect(heading(page, en["closed.withdrawn.title"])).toBeVisible();
  await parent.close();
});

test("a guardian sees which kinds a teen chose to share, and a link to them", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120_000);
  await signUpAsTeen(page, "teen-shares@example.com", "Nia");
  const link = await makeLink(page);
  const parent = await browser.newPage({ baseURL: WEB });
  await signUp(parent, "teen-shares-parent@example.com", "Paula");
  await parent.goto(link);
  await expect(parent.getByText(en["teen.confirm.youSee.not"])).toBeVisible();
  await confirm(parent, "Nia");
  await parent.goto("/me/guardian");
  await expect(parent.getByText(en["teen.mine.teen.sees"])).toBeVisible();
  await expect(parent.getByText("Nia shares no records with you.")).toBeVisible();
  const toShared = parent.getByRole("link", { name: "What Nia shares with you" });
  await expect(toShared).toHaveCount(0);

  await join(parent, page, await makeFamily(parent, "Reeds"));
  const setting = { kinds: ["conditions", "visits"], notes: false, items: [] };
  await send(page, "PUT", "sharing/person", { userId: await idOf(parent), setting });
  await parent.reload();
  await expect(
    parent.getByText("They chose to share with you: Conditions and Visits."),
  ).toBeVisible();
  expect(await hardToRead(parent)).toEqual([]);
  await look(parent, "guardian-shares", (file) => info.outputPath(file));
  await toShared.click();
  await expect(parent).toHaveURL(/\/family\/shared$/);
  await expect(parent.getByRole("heading", { name: "What Nia shares with you" })).toBeVisible();
  await parent.close();
});

test("a link that was replaced, used or cut off shows nobody", async ({ page, browser }) => {
  await signUpAsTeen(page, "teen-links@example.com", "Milo");
  const first = await makeLink(page);
  await press(page, en["teen.link.replace"]);
  await expect(page.getByText(en["teen.link.stops"])).toBeVisible();
  await press(page, en["teen.link.replace"]);
  await expect(page.getByText(en["teen.link.replaced"])).toBeVisible();
  const second = await page.getByLabel(en["teen.link.label"], { exact: true }).inputValue();
  expect(second).not.toBe(first);

  const parent = await browser.newPage({ baseURL: WEB });
  await signUp(parent, "teen-links-parent@example.com", "Paul");
  await parent.goto(first);
  await expect(parent.getByText(en["teen.confirm.over"])).toBeVisible();
  await expect(main(parent)).not.toContainText("Milo");
  await parent.goto("/home");
  await parent.goto(second.slice(0, -5));
  await expect(parent.getByText(en["teen.confirm.noLink"])).toBeVisible();
  await parent.goto("/home");
  await parent.goto(second);
  await confirm(parent, "Milo");
  await parent.goto("/home");
  await parent.goto(second);
  await expect(parent.getByText(en["teen.confirm.over"])).toBeVisible();

  // The next person at this browser doesn't get a link that waits here.
  await parent.goto("/home");
  await parent.goto(`/guardian#${"A".repeat(43)}`);
  await expect(parent.getByText(en["teen.confirm.over"])).toBeVisible();
  expect(await parent.evaluate(() => sessionStorage.getItem("familia.guardian"))).toBeNull();
  await parent.close();
});
