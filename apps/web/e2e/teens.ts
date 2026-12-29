// A teen and their guardian, for the tests of teen accounts and of how their pages look.

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { agree, confirmEmail, fillDetails, settled } from "./people";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
export const fill = (text: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((all, [key, value]) => all.replace(`{${key}}`, `${value}`), text);

/** Where only a deliberate press counts (lib/settled.tsx). */
export async function press(page: Page, name: string): Promise<void> {
  await settled(page);
  await button(page, name).click();
}

/** Born on the first of a month, so many years ago last month. */
function bornYearsAgo(years: number): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 10);
}

/** Signs up as someone of 15, up to the page where they wait. */
export async function signUpAsTeen(page: Page, email: string, firstName: string): Promise<void> {
  await page.goto("/signup");
  await confirmEmail(page, email);
  await fillDetails(page, { firstName, dateOfBirth: bornYearsAgo(15) });
  await agree(page);
  await expect(heading(page, en["teen.wait.title"])).toBeFocused();
}

export async function makeLink(page: Page): Promise<string> {
  await button(page, en["teen.link.make"]).click();
  await expect(page.getByText(en["teen.link.made"])).toBeVisible();
  return page.getByLabel(en["teen.link.label"], { exact: true }).inputValue();
}

export async function confirm(page: Page, name: string): Promise<void> {
  await settled(page);
  await page.getByLabel(en["teen.confirm.relationship"]).selectOption({ label: "Parent" });
  await page.getByRole("checkbox").check();
  await press(page, en["teen.confirm.yes"]);
  await expect(page.getByText(fill(en["teen.confirm.done"], { name }))).toBeFocused();
}
