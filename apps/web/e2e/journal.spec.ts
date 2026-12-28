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

const checkInAt = (moment: Date | string, said: Partial<CheckIn>): CheckIn => {
  const at = new Date(moment).toISOString();
  return {
    ...{ id: randomUUID(), userId: randomUUID(), profileId: randomUUID(), cadence: null },
    ...{ scoredAt: at, createdAt: at, updatedAt: at },
    ...{ physical: null, mental: null, energy: null, pain: null, symptoms: [], freeText: null },
    ...said,
  };
};

/** Answers the list as the API does, from `all` with the newest first. Gives the periods asked for. */
async function answerWith(page: Page, all: CheckIn[]) {
  const periods: string[][] = [];
  await page.route("**/api/health/check-ins?*", (route) => {
    const asked = new URL(route.request().url()).searchParams;
    const [from, until] = [asked.get("from") ?? "", asked.get("until") ?? "9"];
    if (from) periods.push([from, until]);
    const found = all.filter(({ scoredAt }) => scoredAt >= from && scoredAt <= until);
    return route.fulfill({ json: found.slice(0, Number(asked.get("limit"))) });
  });
  return periods;
}

test.describe("in UTC", () => {
  test.use({ timezoneId: "UTC" });

  test("a summary of a period, over more check-ins than come at once", async ({ page }) => {
    await signUp(page, "journal-period@example.com");
    // One a day at noon, for 60 days. Pain on every other day: 1 today, 3 the day before
    // yesterday, and never more than 9.
    const noon = new Date();
    noon.setUTCHours(12, 0, 0, 0);
    const all = Array.from({ length: 60 }, (_, ago) =>
      checkInAt(new Date(noon.getTime() - ago * 24 * 60 * 60 * 1000), {
        ...{ energy: 5, pain: ago % 2 ? null : (ago % 10) + 1 },
        symptoms: ago === 3 ? ["from elsewhere"] : [],
      }),
    );
    await answerWith(page, all);
    await page.goto("/records/check-ins");
    await expect(summary(page)).toHaveText([
      "You did a check-in on 14 of 14 days.",
      "Pain recorded on 7 of 14 days, highest 9 of 10.",
      "Energy recorded on 14 of 14 days, lowest 5 of 10, highest 5 of 10.",
      "from elsewhere recorded on 1 of 14 days.",
    ]);
    await page.getByRole("radio", { name: "Last 90 days" }).check();
    await expect(summary(page).nth(1)).toHaveText(
      "Pain recorded on 30 of 90 days, highest 9 of 10.",
    );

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
});

test.describe("in Los Angeles", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("a day is the one there, also when the clocks change", async ({ page }) => {
    await signUp(page, "journal-zone@example.com");
    // Late on November 8 there, and November 9 in UTC. Their clocks went back on November 1.
    await page.clock.setFixedTime(new Date("2026-11-09T07:59:30Z"));
    const periods = await answerWith(page, [
      checkInAt("2026-11-09T07:59:00Z", { pain: 1 }), // November 8, 11:59 PM
      checkInAt("2026-11-02T08:00:00Z", { pain: 2 }), // November 2, 12:00 AM
      checkInAt("2026-11-02T07:59:59.999Z", { pain: 3 }), // November 1, 11:59 PM, winter time
      checkInAt("2026-11-01T07:00:00Z", { pain: 4 }), // November 1, 12:00 AM, summer time
      checkInAt("2026-11-01T06:59:59.999Z", { pain: 5 }), // October 31, 11:59 PM
      checkInAt("2026-10-26T06:59:59.999Z", { pain: 9 }), // October 25, a day too early
      checkInAt("2026-03-09T06:59:59.999Z", { pain: 6 }), // March 8, 11:59 PM, summer time
      checkInAt("2026-03-08T08:00:00Z", { pain: 7 }), // March 8, 12:00 AM, winter time
      checkInAt("2026-03-08T07:59:59.999Z", { pain: 8 }), // March 7, 11:59 PM
    ]);
    await page.goto("/records/check-ins");
    await expect(summary(page)).toHaveText([
      "You did a check-in on 4 of 14 days.",
      "Pain recorded on 4 of 14 days, highest 5 of 10.",
    ]);
    await expect(page.getByText("October 26, 2026 to November 8, 2026")).toBeVisible();
    // The day that has 25 hours has two of them, and so has the one with 23.
    const days = page.locator("section");
    await expect(days.getByRole("heading")).toHaveText([
      ...["November 8, 2026", "November 2, 2026", "November 1, 2026", "October 31, 2026"],
      ...["October 25, 2026", "March 8, 2026", "March 7, 2026"],
    ]);
    const counts = [1, 1, 2, 1, 1, 2, 1];
    for (const [i, count] of counts.entries()) {
      await expect(days.nth(i).getByRole("listitem")).toHaveCount(count);
    }

    await page.getByRole("radio", { name: "Choose dates" }).check();
    const show = async (first: string, last: string) => {
      await page.getByLabel("First day").fill(first);
      await page.getByLabel("Last day").fill(last);
      await button(page, "Show summary").click();
    };
    for (const [day, highest] of [
      ["2026-11-01", 4],
      ["2026-03-08", 7],
    ] as const) {
      await show(day, day);
      await expect(summary(page).nth(1)).toHaveText(
        `Pain recorded on 1 of 1 day, highest ${highest} of 10.`,
      );
    }
    // One day more than the most, and then the most.
    await show("2025-11-07", "2026-11-08");
    await expect(page.getByText("Choose 366 days or fewer.")).toBeVisible();
    await expect(page.getByLabel("First day")).toBeFocused();
    await expect(summary(page)).toHaveCount(0);
    await show("2025-11-08", "2026-11-08");
    await expect(summary(page).first()).toHaveText("You did a check-in on 7 of 366 days.");
    // From the first moment of a day to the last one, there.
    expect(periods).toEqual([
      ["2026-10-26T07:00:00.000Z", "2026-11-09T07:59:59.999Z"],
      ["2026-11-01T07:00:00.000Z", "2026-11-02T07:59:59.999Z"],
      ["2026-03-08T08:00:00.000Z", "2026-03-09T06:59:59.999Z"],
      ["2025-11-08T08:00:00.000Z", "2026-11-09T07:59:59.999Z"],
    ]);
  });
});

test("a check-in whose answer was lost never undoes its correction", async ({ page }) => {
  await signUp(page, "journal-lost@example.com");
  const paths = "**/api/health/check-ins";
  const saveInVain = async () => {
    await page.route(paths, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await route.fetch();
      await route.abort();
    });
    await button(page, "Save check-in").click();
    await expect(page.getByText(/^We don't know if your check-in was saved/)).toBeVisible();
    await page.unroute(paths);
  };
  /** On its own page, and back to the form, which still has what they entered first. */
  const correct = async (from: number, to: number) => {
    await link(page, "See your past check-ins").click();
    await page
      .getByRole("link", { name: new RegExp(`Pain ${from} of 10`) })
      .first()
      .click();
    await link(page, "Correct").click();
    await tap(page, "Pain", to);
    await button(page, "Save").click();
    await expect(page.getByText("Your check-in is saved.")).toBeVisible();
    await link(page, "All past check-ins").click();
    await link(page, "Start a check-in").click();
    await expect(answer(page, "Pain", from)).toBeChecked();
  };
  const pains = async () =>
    (await send<CheckIn[]>(page, "GET", "health/check-ins")).map(({ pain }) => pain);
  const asked = page.getByText(/^This check-in was already saved, and you corrected it/);

  await page.goto("/checkin");
  await tap(page, "Pain", 7);
  await saveInVain();
  await correct(7, 5);
  await button(page, "Save check-in").click();
  await expect(asked).toBeFocused();
  await expect(page.getByText("Pain 5 of 10")).toBeVisible();
  await expect(answer(page, "Pain", 7)).toBeChecked();
  expect(await pains()).toEqual([5]);
  await settled(page);
  expect(await hardToRead(page)).toEqual([]);
  await button(page, "Use what was saved").click();
  await expect(heading(page, "Saved")).toBeFocused();
  expect(await pains()).toEqual([5]);

  // The next one is another one, and there they keep what they entered.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Add" }).click();
  await page.getByRole("link", { name: /^Check-in/ }).click();
  await isNotAnswered(page, "Pain");
  await tap(page, "Pain", 8);
  await saveInVain();
  await correct(8, 2);
  await button(page, "Save check-in").click();
  await expect(asked).toBeFocused();
  await settled(page);
  await button(page, "Save what I entered").click();
  await expect(heading(page, "Saved")).toBeFocused();
  expect(await pains()).toEqual([8, 5]);
});

test("a corrected check-in that is deleted while the form asks", async ({ page }) => {
  await signUp(page, "journal-lost-gone@example.com");
  await page.goto("/checkin");
  await tap(page, "Pain", 7);
  let id = "";
  await page.route("**/api/health/check-ins", async (route) => {
    const response = await route.fetch();
    ({ id } = (await response.json()) as CheckIn);
    await route.abort();
  });
  await button(page, "Save check-in").click();
  await expect(page.getByText(/^We don't know if your check-in was saved/)).toBeVisible();
  await page.unrouteAll();
  await send(page, "PATCH", `health/check-ins/${id}`, { pain: 5 });
  await button(page, "Save check-in").click();
  await expect(page.getByText("Pain 5 of 10")).toBeVisible();
  await send(page, "DELETE", `health/check-ins/${id}?permanent=true`);
  await settled(page);
  await button(page, "Save what I entered").click();
  await expect(page.getByText(/^The saved check-in was deleted somewhere else/)).toBeFocused();
  await expect(answer(page, "Pain", 7)).toBeChecked();
  await button(page, "Save check-in").click();
  await expect(heading(page, "Saved")).toBeFocused();
  const all = await send<CheckIn[]>(page, "GET", "health/check-ins");
  expect(all.map(({ pain }) => pain)).toEqual([7]);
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
