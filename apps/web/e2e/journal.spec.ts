// The daily check-in with tap buttons, the ones that are saved, and what they say about a period.

import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { answer, clear, isNotAnswered, question, tap } from "./check-in";
import { hardToRead } from "./contrast";
import { fromPage, settled, signUp, test } from "./people";

import type { CheckIn } from "@familia/domain";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const summary = (page: Page) => page.locator("main [aria-live=polite] li");
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });

/** A request of whoever is signed in on this page, past the form. */
async function send<T>(page: Page, method: string, path: string, body?: object): Promise<T> {
  const headers = { ...(await fromPage(page)), "Content-Type": "application/json" };
  const found = await page.evaluate(
    async ([to, init]) => {
      const res = await fetch(to, init);
      return { ok: res.ok, json: (await res.json()) as unknown };
    },
    [`/api/${path}`, { method, headers, ...(body && { body: JSON.stringify(body) }) }] as const,
  );
  expect(found.ok).toBe(true);
  return found.json as T;
}

test("a check-in is made, seen, corrected and deleted", async ({ page }) => {
  await signUp(page, "journal@example.com");
  await page.goto("/checkin");
  await tap(page, "Pain", 7);
  // The arrow keys go through one question, as in any set of radio buttons.
  await page.keyboard.press("ArrowRight");
  await expect(answer(page, "Pain", 8)).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await expect(answer(page, "Pain", 7)).toBeChecked();
  await tap(page, "Mood", 10);
  await button(page, "Low mood").click();
  await page.getByLabel("Anything else (optional)").fill("Zebra in the garden");
  expect(await hardToRead(page)).toEqual([]);
  await button(page, "Save check-in").click();
  await expect(heading(page, "Saved")).toBeFocused();

  // The list says that there is a note, and not what is in it.
  await link(page, "See your past check-ins").click();
  await expect(page).toHaveTitle(/^Past check-ins · /);
  await expect(summary(page)).toHaveText([
    "You did a check-in on 1 of 14 days.",
    "Pain recorded on 1 of 14 days, highest 7 of 10.",
    "Mood recorded on 1 of 14 days, lowest 10 of 10, highest 10 of 10.",
    "Low mood recorded on 1 of 14 days.",
    "A note on 1 of 14 days.",
  ]);
  const row = page.getByRole("link", { name: /Pain 7 of 10 · Mood 10 of 10/ });
  await expect(row).toContainText("With a note");
  await expect(page.getByRole("main")).not.toContainText("Zebra");
  expect(await hardToRead(page)).toEqual([]);

  await row.click();
  await expect(heading(page, "Check-in")).toBeVisible();
  // Nothing about health in the address or the title.
  expect(page.url()).toMatch(new RegExp(`^${WEB}/records/check-ins/[0-9a-f-]{36}$`));
  await expect(page).toHaveTitle(/^Check-in · /);
  const said = (name: string) =>
    page.locator("dt", { hasText: new RegExp(`^${name}$`) }).locator("xpath=following-sibling::dd");
  await expect(said("Pain")).toHaveText("7 of 10");
  await expect(said("Mood")).toHaveText("10 of 10 (Very good)");
  await expect(said("Energy")).toHaveText("Not answered");
  await expect(said("Symptoms")).toHaveText("Low mood");
  await expect(said("Note")).toHaveText("Zebra in the garden");

  await link(page, "Correct").click();
  await expect(answer(page, "Pain", 7)).toBeChecked();
  await expect(button(page, "Low mood")).toHaveAttribute("aria-pressed", "true");
  await tap(page, "Pain", 0);
  await clear(page, "Mood");
  await button(page, "Save").click();
  await expect(page.getByText("Your check-in is saved.")).toBeVisible();
  await expect(said("Pain")).toHaveText("0 of 10 (No pain)");
  await expect(said("Mood")).toHaveText("Not answered");
  await expect(said("Note")).toHaveText("Zebra in the garden");

  await button(page, "Delete").click();
  await expect(heading(page, "Delete this check-in?")).toBeFocused();
  await settled(page);
  await button(page, "Keep it").click();
  await expect(button(page, "Delete")).toBeFocused();
  await button(page, "Delete").click();
  await settled(page);
  expect(await hardToRead(page)).toEqual([]);
  await button(page, "Delete it for good").click();
  await expect(page).toHaveURL(`${WEB}/records/check-ins`);
  await expect(page.getByText("The check-in is deleted.")).toBeVisible();
  await expect(page.getByText("You have no check-ins yet.")).toBeVisible();
});

test("a summary of a period, over more check-ins than come at once", async ({ page }) => {
  await signUp(page, "journal-period@example.com");
  // One a day at noon, for 60 days. Pain on every other day: 1 today, 3 the day before
  // yesterday, and never more than 9.
  const noon = new Date();
  noon.setUTCHours(0, 1, 0, 0);
  const all = Array.from({ length: 60 }, (_, ago): CheckIn => {
    const at = new Date(noon.getTime() - ago * 24 * 60 * 60 * 1000).toISOString();
    return {
      ...{ id: randomUUID(), userId: randomUUID(), profileId: randomUUID(), cadence: null },
      ...{ scoredAt: at, createdAt: at, updatedAt: at },
      ...{ physical: null, mental: null, energy: 5, pain: ago % 2 ? null : (ago % 10) + 1 },
      ...{ symptoms: ago === 3 ? ["from elsewhere"] : [], freeText: null },
    };
  });
  await page.route("**/api/health/check-ins?*", (route) => {
    const asked = new URL(route.request().url()).searchParams;
    const [from, until] = [asked.get("from") ?? "", asked.get("until") ?? "9"];
    const found = all.filter(({ scoredAt }) => scoredAt >= from && scoredAt <= until);
    return route.fulfill({ json: found.slice(0, Number(asked.get("limit"))) });
  });
  await page.goto("/records/check-ins");
  await expect(summary(page)).toHaveText([
    "You did a check-in on 14 of 14 days.",
    "Pain recorded on 7 of 14 days, highest 9 of 10.",
    "Energy recorded on 14 of 14 days, lowest 5 of 10, highest 5 of 10.",
    "from elsewhere recorded on 1 of 14 days.",
  ]);
  await page.getByRole("radio", { name: "Last 90 days" }).check();
  await expect(summary(page).nth(1)).toHaveText("Pain recorded on 30 of 90 days, highest 9 of 10.");

  // Days of their own, and first with mistakes.
  const day = (ago: number) => all[ago]?.scoredAt.slice(0, 10) ?? "";
  await page.getByRole("radio", { name: "Choose dates" }).check();
  await expect(summary(page)).toHaveCount(0);
  const [first, last] = [page.getByLabel("First day"), page.getByLabel("Last day")];
  await button(page, "Show summary").click();
  await expect(page.getByText("Choose a day.")).toBeVisible();
  await expect(first).toBeFocused();
  await first.fill(day(0));
  await last.fill(day(2));
  await button(page, "Show summary").click();
  await expect(page.getByText(/^The last day is before the first day/)).toBeVisible();
  await expect(last).toBeFocused();
  await first.fill(day(3));
  await last.fill(day(1));
  await button(page, "Show summary").click();
  await expect(summary(page).first()).toHaveText("You did a check-in on 3 of 3 days.");
  await expect(summary(page).nth(1)).toHaveText("Pain recorded on 1 of 3 days, highest 3 of 10.");

  const rows = page.locator("section li");
  await expect(rows).toHaveCount(50);
  await button(page, "Show older check-ins").click();
  await expect(rows).toHaveCount(60);
  await expect(button(page, "Show older check-ins")).toHaveCount(0);
});

test("a check-in that was changed or deleted elsewhere", async ({ page }) => {
  await signUp(page, "journal-elsewhere@example.com");
  // From before, with a question that is asked no more.
  const old = { physical: 4, pain: 6, symptoms: ["from elsewhere"] };
  const { id } = await send<CheckIn>(page, "POST", "health/check-ins", old);
  const path = `health/check-ins/${id}`;
  await page.goto(`/records/check-ins/${id}/edit`);
  await expect(answer(page, "Physical", 4)).toBeChecked();
  await tap(page, "Pain", 2);
  await button(page, "from elsewhere").click();
  await send(page, "PATCH", path, { pain: 9 });
  await button(page, "Save").click();

  await expect(page.getByText(/^This check-in was changed somewhere else/)).toBeFocused();
  await expect(page.getByText("Pain 9 of 10 · Physical 4 of 10")).toBeVisible();
  await expect(answer(page, "Pain", 2)).toBeChecked();
  expect(await send<CheckIn>(page, "GET", path)).toMatchObject({ pain: 9 });
  await settled(page);
  await button(page, "Save what I entered").click();
  await expect(page.getByText("Your check-in is saved.")).toBeVisible();
  const saved = await send<CheckIn>(page, "GET", path);
  expect(saved).toMatchObject({ pain: 2, physical: 4, symptoms: [] });

  // It can't be emptied, and what they entered stays if it is gone.
  await link(page, "Correct").click();
  await clear(page, "Pain");
  await clear(page, "Physical");
  await button(page, "Save").click();
  await expect(page.getByText(/^Leave at least one answer or a note/)).toBeVisible();
  await page.getByLabel("Anything else (optional)").fill("Kept");
  await send(page, "DELETE", `${path}?permanent=true`);
  await button(page, "Save").click();
  await expect(page.getByText(/^This check-in was deleted somewhere else/)).toBeFocused();
  await expect(page.getByLabel("Anything else (optional)")).toHaveValue("Kept");
});

test("the tap buttons are big enough, and fit a narrow phone", async ({ page }) => {
  await signUp(page, "journal-narrow@example.com");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/checkin");
  await isNotAnswered(page, "Pain");
  await expect(question(page, "Pain").getByRole("radio")).toHaveCount(11);
  for (const target of await page.locator("main label:has(input), main form button").all()) {
    const box = await target.boundingBox();
    expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
