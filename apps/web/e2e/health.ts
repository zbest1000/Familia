// What the browser tests of the health questions have in common.

import { expect, type Locator, type Page } from "@playwright/test";

import { control, settled } from "./people";

type InDatabase = {
  sexAtBirth: string | null;
  answers: Record<string, { state: string; value?: unknown; typed?: unknown }>;
  seenScreens: number[];
  relatives: {
    relative: string;
    condition: string;
    ageAtDiagnosis: number | null;
    ageNotGiven: string | null;
  }[];
};
export const inDatabase = async (email: string, port?: number) =>
  JSON.parse(await control("health", email, {}, port)) as InDatabase;
export const rows = async (email: string, kind: string) =>
  JSON.parse(await control("rows", email, { kind })) as Record<string, unknown>[];

const TITLES = [
  "The basics",
  "Allergies",
  "Medications",
  "Conditions",
  "Smoking",
  "Cancer and genes",
  "Parents, siblings and children",
];
export const button = (on: Page | Locator, name: string | RegExp) =>
  on.getByRole("button", { name, exact: true });
export const group = (page: Page, name: string | RegExp) => page.getByRole("group", { name });
export const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

/** Waits until this screen is there, and presses on it count. */
export async function at(page: Page, screen: number): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`/setup/health/${screen}(\\?|$)`));
  await expect(heading(page, TITLES[screen - 1] ?? "")).toBeVisible();
  await expect(page.getByRole("main").getByText(`Your health, step ${screen} of 7`)).toBeVisible();
  await settled(page);
}
export async function press(page: Page, name: string): Promise<void> {
  await settled(page);
  await button(page, name).click();
}
export const open = async (page: Page, screen: number) => {
  await page.goto(`/setup/health/${screen}`);
  await at(page, screen);
};
