// Following a pregnancy: only the person sees it, Home says nothing until they turn it on, no
// medical list is shown outside of the test version, and ending it is quiet.

import { createServer } from "node:http";

import { en } from "@familia/copy";
import { addDays, calendarDay } from "@familia/domain";
import { expect, type Page } from "@playwright/test";

import { PORTS, WEB } from "../playwright.config";

import { hardToRead } from "./contrast";
import { startWeb, stopWeb } from "./own-web";
import { fromPage, settled, signUp, test } from "./people";

const daysAgo = (days: number) => addDays(calendarDay(new Date()), -days);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const NOTE = "Synthetic note";

async function start(page: Page, days: number): Promise<void> {
  await page.goto("/me/weeks");
  await page.getByLabel(en["pregnancy.basis.last_period"]).check();
  await page.getByLabel(en["pregnancy.date.last_period"]).fill(daysAgo(days));
  await button(page, en["pregnancy.start.button"]).click();
  await expect(heading(page, en["pregnancy.now"])).toBeVisible();
}

async function checkIn(page: Page): Promise<void> {
  await page.getByRole("link", { name: en["pregnancy.checkIn.open"] }).click();
  await button(page, "Okay").click();
  await button(page, "Back").click();
  await button(page, "3").click();
  await page.getByLabel(en["pregnancy.checkIn.note"]).fill(NOTE);
  await button(page, en["pregnancy.checkIn.save"]).click();
  await expect(heading(page, "Saved")).toBeFocused();
}

test("from Me: the week, the trimester and the due date as an estimate", async ({ page }) => {
  await signUp(page, "weeks-start@example.com");
  await page.goto("/me");
  await page.getByRole("link", { name: /^Week by week/ }).click();
  await expect(page).toHaveTitle(/^Week by week/);

  // What is missing or can't be is said at the field.
  const date = page.locator("#weeks-date");
  await button(page, "Start").click();
  await expect(date).toBeFocused();
  await expect(page.getByText(en["pregnancy.date.missing"])).toBeVisible();
  await page.getByLabel(en["pregnancy.basis.last_period"]).check();
  await date.fill(daysAgo(-3));
  await button(page, "Start").click();
  await expect(page.getByText(en["pregnancy.date.period_in_future"])).toBeVisible();
  // The last day there is.
  await date.fill("9999-12-31");
  await button(page, "Start").click();
  await expect(page.getByText(en["pregnancy.date.period_in_future"])).toBeVisible();

  await date.fill(daysAgo(87));
  await expect(page.getByText(/^Estimated due date: /)).toBeVisible();
  await button(page, "Start").click();
  await expect(page.getByText("12 weeks and 3 days", { exact: true })).toBeVisible();
  const now = page
    .locator("div")
    .filter({ has: heading(page, en["pregnancy.now"]) })
    .last();
  await expect(now).toContainText("First trimester");
  await expect(now).toContainText(/Estimated due date: .*\d{4}/);
  await expect(now).toContainText("This is an estimate, not an exact date.");

  // The date can be changed, and the other question starts empty.
  await button(page, en["pregnancy.date.change"]).click();
  await expect(date).toHaveValue(daysAgo(87));
  await page.getByLabel(en["pregnancy.basis.due_date"]).check();
  await expect(date).toHaveValue("");
  await date.fill(daysAgo(-70));
  await button(page, en["pregnancy.date.save"]).click();
  await expect(page.getByText("30 weeks", { exact: true })).toBeVisible();
  await expect(page.getByText(en["pregnancy.date.saved"])).toBeFocused();
});

test("a check-in by tapping, and its mark for the doctor", async ({ page }) => {
  await signUp(page, "weeks-check-in@example.com");
  await start(page, 60);
  // Too early for the question about movement.
  await page.goto("/me/weeks/check-in");
  await expect(button(page, "Okay")).toBeVisible();
  await expect(page.getByText(en["pregnancy.checkIn.movement"])).toHaveCount(0);
  await button(page, en["pregnancy.checkIn.save"]).click();
  await expect(page.getByText(en["checkin.nothing"])).toBeVisible();
  // A second tap takes the answer back.
  await button(page, "0").click();
  await expect(button(page, "0")).toHaveAttribute("aria-pressed", "true");
  await button(page, "0").click();
  await expect(button(page, "0")).toHaveAttribute("aria-pressed", "false");

  await page.goto("/me/weeks");
  await checkIn(page);
  await page.getByRole("link", { name: en["pregnancy.checkIn.back"] }).click();
  const list = page.getByRole("region", { name: en["pregnancy.checkIns"] });
  for (const text of ["Feeling: Okay", "Pain in: Back", "Pain: 3 out of 10", NOTE]) {
    await expect(list.getByText(text, { exact: true })).toBeVisible();
  }
  await button(page, en["pregnancy.checkIns.onlyMarked"]).click();
  await expect(list.getByText(en["pregnancy.checkIns.noneMarked"])).toBeVisible();
  await button(page, en["pregnancy.checkIns.onlyMarked"]).click();
  const mark = list.getByRole("button", { name: /^Tell my doctor: / });
  await mark.click();
  await expect(mark).toHaveAttribute("aria-pressed", "true");
  await expect(mark).toBeFocused();
  await button(page, en["pregnancy.checkIns.onlyMarked"]).click();
  await expect(list.getByText(NOTE)).toBeVisible();

  // The same day again is the same check-in, with what was saved in it.
  await page.getByRole("link", { name: en["pregnancy.checkIn.open"] }).click();
  await expect(button(page, "3")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel(en["pregnancy.checkIn.tellDoctor"])).toBeChecked();
  await button(page, "5").click();
  await button(page, en["pregnancy.checkIn.save"]).click();
  await page.getByRole("link", { name: en["pregnancy.checkIn.back"] }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByText("Pain: 5 out of 10")).toBeVisible();

  await settled(page);
  await list.getByRole("button", { name: /^Delete the check-in of / }).click();
  await settled(page);
  await button(page, "Delete").click();
  await expect(page.getByText(en["pregnancy.checkIns.deleted"])).toBeFocused();
  await expect(list.getByText(en["pregnancy.checkIns.none"])).toBeVisible();
});

test("two tabs: the second does not replace the first without a word", async ({
  page,
  context,
}) => {
  await signUp(page, "weeks-two-tabs@example.com");
  await start(page, 150);
  await page.goto("/me/weeks/check-in");
  await page.getByText(en["pregnancy.checkIn.movement"]).waitFor();
  await button(page, en["pregnancy.movement.usual"]).click();
  const other = await context.newPage();
  await other.goto("/me/weeks/check-in");
  await button(other, "Good").click();
  await button(other, en["pregnancy.checkIn.save"]).click();
  await expect(heading(other, "Saved")).toBeVisible();
  await button(page, en["pregnancy.checkIn.save"]).click();
  await expect(page.getByText(en["pregnancy.checkIn.changedSince"])).toBeVisible();
  await button(page, en["pregnancy.checkIn.save"]).click();
  await expect(heading(page, "Saved")).toBeVisible();
  await other.goto("/me/weeks");
  await expect(other.getByText("Baby's movement: Yes, as usual")).toBeVisible();
  await expect(other.getByText("Feeling: Good")).toHaveCount(0);
});

test("Home says nothing about it until it is turned on, and not once it ended", async ({
  page,
}) => {
  await signUp(page, "weeks-home@example.com");
  await start(page, 150);
  const main = page.getByRole("main");
  const asked = () => page.waitForResponse("**/api/weeks/home");
  const openHome = async () => {
    const answer = asked();
    await page.goto("/home");
    return (await answer).json();
  };
  // Not even the browser gets it.
  expect(await openHome()).toEqual({ shown: null });
  await expect(main.getByText("My health").first()).toBeVisible();
  await expect(main).not.toContainText(/week|pregnan|due date/i);

  await page.goto("/me/weeks");
  const onHome = page.getByRole("switch", { name: en["pregnancy.home.switch"] });
  await expect(onHome).not.toBeChecked();
  await onHome.click();
  await expect(onHome).toBeChecked();
  await expect(onHome).toBeEnabled();
  await openHome();
  await expect(main.getByText("21 weeks and 3 days")).toBeVisible();
  expect(await hardToRead(page)).toEqual([]);

  await main.getByRole("link", { name: "Open", exact: true }).click();
  await settled(page);
  await button(page, en["pregnancy.end.open"]).click();
  await settled(page);
  await button(page, en["pregnancy.end.yes"]).click();
  await expect(page.getByText(en["pregnancy.end.done"])).toBeFocused();
  expect(await openHome()).toEqual({ shown: null });
  await expect(main).not.toContainText(/week|pregnan|due date/i);
});

test("ending it is quiet, can be taken back, and all of it can be deleted", async ({ page }) => {
  await signUp(page, "weeks-end@example.com");
  await start(page, 150);
  await checkIn(page);
  await page.goto("/me/weeks");
  await settled(page);
  await button(page, en["pregnancy.end.open"]).click();
  await settled(page);
  await page.getByLabel(en["pregnancy.end.loss"]).check();
  await button(page, en["pregnancy.end.yes"]).click();
  await expect(page.getByText(en["pregnancy.end.done"])).toBeFocused();

  // No week, no due date, no reason, and no word about it. Only the day.
  const main = page.getByRole("main");
  await expect(heading(page, en["pregnancy.now"])).toHaveCount(0);
  await expect(main.getByRole("heading", { name: /^Ended on / })).toBeVisible();
  const words = await main.innerText();
  expect(words).not.toMatch(/\d+ weeks|Estimated|You chose|sorry|congrat|baby is|lost|!/i);
  expect(words).not.toContain(NOTE);
  // The signs that still matter are there for whoever opens them, without those of the baby.
  await page.getByText(en["pregnancy.signs.title"]).click();
  await expect(main.getByText(en["pregnancy.sign.bleedingAfter"])).toBeVisible();
  await expect(main.getByText(en["pregnancy.sign.movement"])).toHaveCount(0);

  await main.getByText(en["pregnancy.ended.open"]).click();
  await expect(main.getByText(NOTE)).toBeVisible();
  await expect(main.getByText(`You chose: ${en["pregnancy.end.loss"]}`)).toBeVisible();
  await button(page, en["pregnancy.ended.goOn"]).click();
  await expect(heading(page, en["pregnancy.now"])).toBeVisible();

  await settled(page);
  await button(page, en["pregnancy.delete.open"]).click();
  await settled(page);
  await button(page, en["pregnancy.delete.yes"]).click();
  await expect(page.getByText(en["pregnancy.delete.done"])).toBeFocused();
  await expect(heading(page, en["pregnancy.start.title"])).toBeVisible();
  await page.reload();
  await expect(heading(page, en["pregnancy.start.title"])).toBeVisible();
  await expect(main).not.toContainText(NOTE);
  await expect(main).not.toContainText("Ended on");
});

test("who stops, or doesn't say why, still finds every warning sign", async ({ page }) => {
  await signUp(page, "weeks-stopped@example.com");
  await start(page, 150);
  const main = page.getByRole("main");
  for (const reason of ["pregnancy.end.stopped", "pregnancy.end.none"] as const) {
    await settled(page);
    await button(page, en["pregnancy.end.open"]).click();
    await settled(page);
    await page.getByLabel(en[reason]).check();
    await button(page, en["pregnancy.end.yes"]).click();
    await expect(page.getByText(en["pregnancy.end.done"])).toBeFocused();
    // Closed, and it can be seen that it opens.
    const movement = main.getByText(en["pregnancy.sign.movement"]);
    await expect(movement).toBeHidden();
    const closed = main.locator("summary");
    await expect(closed).toHaveCount(2);
    for (const summary of await closed.all()) {
      await expect(summary).toHaveCSS("display", "list-item");
      await expect(summary).toHaveCSS("text-decoration-line", "underline");
    }
    await page.getByText(en["pregnancy.signs.title"]).click();
    await expect(movement).toBeVisible();
    await expect(main.getByText(en["pregnancy.sign.bleeding"], { exact: true })).toBeVisible();
    await main.getByText(en["pregnancy.ended.open"]).click();
    await button(page, en["pregnancy.ended.goOn"]).click();
    await expect(heading(page, en["pregnancy.now"])).toBeVisible();
  }
});

test("ending or deleting it forgets what was typed and not saved", async ({ page }) => {
  await signUp(page, "weeks-unsaved@example.com");
  await start(page, 150);
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });
  const note = page.getByLabel(en["pregnancy.checkIn.note"]);
  const toCheckIn = () => page.getByRole("link", { name: en["pregnancy.checkIn.open"] }).click();
  const typeAndLeave = async () => {
    await toCheckIn();
    await expect(note).toHaveValue("");
    await note.fill(NOTE);
    await page.goBack();
    await expect(heading(page, en["pregnancy.now"])).toBeVisible();
    // The other form about it.
    await button(page, en["pregnancy.date.change"]).click();
    await page.locator("#weeks-date").fill(daysAgo(140));
    await settled(page);
  };

  await typeAndLeave();
  await button(page, en["pregnancy.end.open"]).click();
  await settled(page);
  await button(page, en["pregnancy.end.yes"]).click();
  await expect(page.getByText(en["pregnancy.end.done"])).toBeFocused();
  await page.reload();
  await page.getByText(en["pregnancy.ended.open"]).click();
  await button(page, en["pregnancy.ended.goOn"]).click();
  await expect(heading(page, en["pregnancy.now"])).toBeVisible();

  await typeAndLeave();
  await button(page, en["pregnancy.delete.open"]).click();
  await settled(page);
  await button(page, en["pregnancy.delete.yes"]).click();
  await expect(page.getByText(en["pregnancy.delete.done"])).toBeFocused();
  await page.reload();
  await expect(heading(page, en["pregnancy.start.title"])).toBeVisible();
  expect(asked).toEqual([]);
});

for (const [week, name] of [
  [27, "Tdap"],
  [28, "Glucose test"],
] as const) {
  test(`in week ${week}, what is around now in another trimester is in sight`, async ({ page }) => {
    await signUp(page, `weeks-now-${week}@example.com`);
    await start(page, week * 7);
    const item = page.getByRole("main").getByRole("listitem").filter({ hasText: name });
    await expect(item.getByText("Around now")).toBeVisible();
    await expect(page.getByText(en["pregnancy.offered.bloodTests"])).toBeHidden();
  });
}

test("the medical lists have their sources, and are only in the test version", async ({ page }) => {
  await signUp(page, "weeks-testers@example.com");
  await start(page, 26 * 7);
  const main = page.getByRole("main");
  const lists = [en["pregnancy.signs.title"], en["pregnancy.offered.title"]];
  for (const title of lists) {
    const card = main
      .locator("div")
      .filter({ has: heading(page, title) })
      .last();
    await expect(card.getByText("Not yet reviewed by a doctor.")).toBeVisible();
    await expect(card.getByText(/^Source: (ACOG|CDC), /).first()).toBeVisible();
    await expect(card.getByText(/^This is general information/)).toBeVisible();
  }
  // The part they are in is open, and what is around now is marked.
  const glucose = main.getByRole("listitem").filter({ hasText: "Glucose test" });
  await expect(glucose).toContainText("Weeks 24 to 28");
  await expect(glucose).toContainText("Around now");
  await expect(main.getByText("Group B strep test")).toBeHidden();

  const api = createServer((_, res) => res.writeHead(401).end("{}"));
  const web = await startWeb(api, 60, {
    after: `
      import { subscribe } from "node:diagnostics_channel";
      subscribe("http.server.request.start", ({ request }) => {
        if (request.headers["x-testers"] === "off") process.env.TESTERS_ONLY = "";
      });`,
  });
  try {
    // The same person on a site that is open to everyone. The data comes from the usual one.
    await page.setExtraHTTPHeaders({ "x-testers": "off" });
    await page.route(`http://localhost:${PORTS.ownWeb}/api/**`, async (route) => {
      const { pathname } = new URL(route.request().url());
      await route.fulfill({ response: await route.fetch({ url: WEB + pathname }) });
    });
    for (const path of ["/me/weeks", "/me/weeks/check-in"]) {
      await page.goto(`http://localhost:${PORTS.ownWeb}${path}`);
      await expect(main.getByText(en["pregnancy.worry"])).toBeVisible();
      await expect(main).not.toContainText(/reviewed|Source:|ACOG, |CDC|Glucose|fever/);
    }
    await expect(main.getByText(en["pregnancy.checkIn.movement"])).toBeVisible();
  } finally {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await stopWeb(api, web);
  }
});

test("another person at the same site gets nothing of it", async ({ page, browser }) => {
  await signUp(page, "weeks-mine@example.com");
  await start(page, 150);
  const [{ id } = { id: "" }] = await page.evaluate(
    async (headers) => (await (await fetch("/api/weeks", { headers })).json()) as { id: string }[],
    await fromPage(page),
  );
  const other = await browser.newPage({ baseURL: WEB });
  await signUp(other, "weeks-theirs@example.com");
  await other.goto("/me/weeks");
  await expect(heading(other, en["pregnancy.start.title"])).toBeVisible();
  const status = await other.evaluate(
    async ([headers, path]) => (await fetch(path, { headers })).status,
    [await fromPage(other), `/api/weeks/${id}/check-ins`] as const,
  );
  expect(status).toBe(404);
  await other.close();
});

for (const [width, textSize] of [
  [320, "100%"],
  [320, "200%"],
  [1280, "100%"],
] as const) {
  test(`fits and can be read at ${width} px with text at ${textSize}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 800 });
    await signUp(page, `weeks-fits-${width}-${textSize.slice(0, 3)}@example.com`);
    const check = async (name: string) => {
      await expect(page.getByText("Loading…")).toHaveCount(0);
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), textSize);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide, name).toBeLessThanOrEqual(width);
      expect(await hardToRead(page), name).toEqual([]);
      // Links inside a sentence are none here, so each one has to be big enough for a finger.
      const small = await page.evaluate(() =>
        [...document.querySelectorAll("main button, main a, main summary, main label")]
          .filter((el) => el.checkVisibility())
          .filter((el) => el.tagName !== "LABEL" || el.querySelector("input"))
          .map((el) => [el.textContent, el.getBoundingClientRect()] as const)
          .filter(([, { width: w, height: h }]) => w < 43.5 || h < 43.5)
          .map(([text]) => text),
      );
      expect(small, name).toEqual([]);
      await page.screenshot({
        path: test.info().outputPath(`${name}.png`),
        fullPage: true,
      });
    };
    await page.goto("/me/weeks");
    await button(page, "Start").click();
    await check("start");
    await start(page, 200);
    await checkIn(page);
    await check("saved");
    await page.goto("/me/weeks/check-in");
    await expect(button(page, "Okay")).toBeVisible();
    await page.getByLabel(en["pregnancy.checkIn.note"]).fill("x".repeat(2001));
    await button(page, en["pregnancy.checkIn.save"]).click();
    await check("check-in");
    // Not to be asked about what was typed.
    await page.getByLabel(en["pregnancy.checkIn.note"]).fill(NOTE);
    await page.goto("/me/weeks");
    await expect(page.getByText(NOTE)).toBeVisible();
    await page.evaluate(() =>
      document.querySelectorAll("main details").forEach((part) => part.setAttribute("open", "")),
    );
    await button(page, en["pregnancy.date.change"]).click();
    await settled(page);
    await button(page, en["pregnancy.end.open"]).click();
    await settled(page);
    await button(page, en["pregnancy.delete.open"]).click();
    await settled(page);
    await page.getByRole("button", { name: /^Delete the check-in of / }).click();
    await expect(button(page, en["pregnancy.checkIns.keep"])).toHaveCount(2);
    await check("all open");
  });
}
