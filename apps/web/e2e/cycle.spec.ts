// The period calendar: turning it on, writing days down, the estimates, and that nothing of it
// shows where the person did not ask for it.

import { createServer, request } from "node:http";

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { PORTS, WEB } from "../playwright.config";

import { hardToRead } from "./contrast";
import { startWeb, stopWeb } from "./own-web";
import { fromPage, settled, signUp, test } from "./people";

const NOW = "2026-12-20T12:00:00";
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string | RegExp) =>
  main(page).getByRole("button", { name, exact: true });
const day = (page: Page, name: string) =>
  main(page).getByRole("button", { name: new RegExp(`^${name}`) });
const isOn = (page: Page, name: string) =>
  expect(button(page, name)).toHaveAttribute("aria-pressed", "true");

const THREE_PERIODS = [
  ...["2026-10-17", "2026-10-21", "2026-11-14", "2026-11-18", "2026-12-12", "2026-12-16"],
];

/** Turns it on and enters days: the first and the last of three periods, 28 days apart. */
async function withThreePeriods(page: Page, email: string, dates = THREE_PERIODS) {
  await signUp(page, email);
  const headers = { ...(await fromPage(page)), Origin: WEB };
  const send = async (method: "patch" | "post", path: string, data: object) => {
    const res = await page.request[method](`/api/cycle/${path}`, { headers, data });
    expect(res.status()).toBe(200);
  };
  await send("patch", "settings", { on: true });
  const nothing = { body: [], mood: [], pain: null, ifUpdatedAt: null };
  for (const date of dates) {
    await send("post", "days", { ...nothing, date, bleeding: "medium" });
  }
  await page.clock.setFixedTime(new Date(NOW));
  return headers;
}

test("someone turns it on, writes a day down, changes it and deletes it", async ({ page }) => {
  await signUp(page, "cycle-main@example.com");
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto("/add");
  await main(page)
    .getByRole("link", { name: /^Period calendar/ })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Period calendar" })).toBeVisible();
  // It is in histories and tabs, so it says little.
  expect(await page.title()).not.toMatch(/period|cycle/i);
  await expect(main(page)).toContainText(en["cycle.private"]);
  await expect(main(page).getByRole("table")).toHaveCount(0);
  await button(page, "Turn it on").click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
  await expect(main(page)).toContainText(en["cycle.estimates.none"]);
  await expect(main(page)).toContainText(
    "Estimates can be wrong. Don't use them as birth control.",
  );

  // Nothing is chosen, so nothing is saved.
  await button(page, "Save this day").click();
  await expect(main(page).getByRole("alert")).toHaveText(en["cycle.day.nothing"]);

  await day(page, "December 12, 2026").click();
  await expect(page.getByRole("heading", { name: "December 12, 2026" })).toBeVisible();
  for (const name of ["Medium", "Cramps", "Tired", "Sad", "4"]) await button(page, name).click();
  // One answer about bleeding, and a second tap takes one back.
  await button(page, "Heavy").click();
  await expect(button(page, "Medium")).toHaveAttribute("aria-pressed", "false");
  await button(page, "Tired").click();
  await expect(button(page, /^0\s*No pain$/)).toBeVisible();
  await expect(button(page, /^10\s*Worst pain imaginable$/)).toBeVisible();

  // Another day does not lose it.
  await day(page, "December 10, 2026").click();
  await expect(button(page, "Heavy")).toHaveAttribute("aria-pressed", "false");
  await expect(main(page).getByText("Not saved yet", { exact: true })).toBeVisible();
  await button(page, "December 12, 2026").click();
  await button(page, "Save this day").click();
  await expect(main(page).getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(button(page, "Save this day")).toBeFocused();
  await expect(day(page, "December 12, 2026, period")).toBeVisible();

  await page.reload();
  // Neither the day nor the month is in the address.
  expect(page.url()).toBe(`${WEB}/cycle`);
  await day(page, "December 12, 2026").click();
  for (const name of ["Heavy", "Cramps", "Sad", "4"]) await isOn(page, name);
  await expect(button(page, "Tired")).toHaveAttribute("aria-pressed", "false");

  await button(page, "Spotting").click();
  await button(page, "Save this day").click();
  // Spotting is not a period.
  await expect(day(page, "December 12, 2026, you wrote something")).toBeVisible();

  await settled(page);
  await button(page, "Delete this day").click();
  await settled(page);
  await button(page, "Delete this day").click();
  await expect(main(page).getByRole("status").filter({ hasText: "is deleted" })).toBeFocused();
  await page.reload();
  await expect(day(page, "December 12, 2026")).toHaveText(/^December 12, 2026\s*12$/);

  // Days to come can't be chosen.
  await expect(main(page).getByText("December 21, 2026")).toBeAttached();
  await expect(day(page, "December 21, 2026")).toHaveCount(0);
});

test("two full cycles give estimates, and the page about past cycles", async ({ page }) => {
  await withThreePeriods(page, "cycle-estimates@example.com");
  await page.goto("/cycle");
  await expect(main(page)).toContainText(
    "Your next period may be from January 9, 2027 to January 13, 2027.",
  );
  await expect(main(page)).toContainText(en["cycle.estimates.warning"]);
  // What no doctor has reviewed says so, and where it is from.
  await expect(main(page)).toContainText(
    "You may be able to get pregnant from December 21, 2026 to December 28, 2026.",
  );
  await expect(main(page)).toContainText("Not yet reviewed by a doctor.");
  await expect(main(page)).toContainText("World Health Organization");
  const said = (text: string) => main(page).getByText(text, { exact: true });
  await expect(
    said("December 21, 2026, estimated day you may be able to get pregnant"),
  ).toBeAttached();
  await button(page, "Month after").click();
  await expect(page.getByRole("heading", { name: "January 2027" })).toBeVisible();
  await expect(said("January 9, 2027, estimated period")).toBeAttached();
  await expect(said("January 13, 2027, estimated period")).toBeAttached();
  await expect(said("January 14, 2027")).toBeAttached();
  await button(page, "Go to today").click();
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();

  await main(page)
    .getByRole("link", { name: /^Your cycles/ })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Your cycles" })).toBeVisible();
  const facts = main(page).locator("dl > div");
  await expect(facts.nth(0)).toHaveText("Usual cycle length28 days");
  await expect(facts.nth(1)).toHaveText("Usual period length5 days");
  await expect(facts.nth(2)).toHaveText("Last period startedDecember 12, 2026");
  await expect(main(page).getByRole("listitem")).toHaveText([
    "November 14, 2026 to December 11, 2026Cycle: 28 days. Period: 5 days.",
    "October 17, 2026 to November 13, 2026Cycle: 28 days. Period: 5 days.",
  ]);
});

test("Home shows nothing of it until they ask, and all of it can be deleted", async ({ page }) => {
  await withThreePeriods(page, "cycle-home@example.com");
  const home = async () => {
    const asked = page.waitForResponse("**/api/cycle/settings");
    await page.goto("/home");
    await asked;
    await expect(page.getByText("Loading…")).toHaveCount(0);
  };
  await home();
  await expect(main(page)).not.toContainText(/period|cycle/i);

  await page.goto("/cycle");
  const onHome = page.getByRole("switch", { name: "Show it on Home" });
  await expect(onHome).not.toBeChecked();
  await onHome.click();
  await expect(onHome).toBeChecked();
  await home();
  await expect(main(page)).toContainText("Your next period may be from January 9, 2027");
  await expect(main(page)).toContainText(en["cycle.estimates.warning"]);
  await main(page).getByRole("link", { name: "Open the calendar" }).click();

  await button(page, "Turn it off").click();
  await expect(main(page)).toContainText(en["cycle.off.kept"]);
  await home();
  await expect(main(page)).not.toContainText(/period|cycle/i);

  await page.goto("/cycle");
  await settled(page);
  await button(page, "Delete all entries").click();
  await settled(page);
  await button(page, "Delete all entries").click();
  await expect(main(page)).toContainText(en["cycle.deleteAll.done"]);
  await expect(main(page)).not.toContainText(en["cycle.off.kept"]);
  await button(page, "Turn it on").click();
  await expect(main(page)).toContainText(en["cycle.estimates.none"]);
});

test("a day that was changed in another tab is not lost", async ({ page }) => {
  const headers = await withThreePeriods(page, "cycle-tabs@example.com");
  await page.goto("/cycle");
  await day(page, "December 16, 2026").click();
  await button(page, "7").click();
  const { days } = (await (await page.request.get("/api/cycle", { headers })).json()) as {
    days: { date: string; updatedAt: string }[];
  };
  const { updatedAt } = days.find(({ date }) => date === "2026-12-16") ?? {};
  const data = { date: "2026-12-16", bleeding: "light", body: [], mood: [], pain: 2 };
  const res = await page.request.post("/api/cycle/days", {
    headers,
    data: { ...data, ifUpdatedAt: updatedAt },
  });
  expect(res.status()).toBe(200);

  await button(page, "Save this day").click();
  await expect(main(page).getByRole("alert")).toHaveText(en["cycle.day.changed"]);
  await expect(main(page)).toContainText("Saved somewhere else: Light, Pain 2");
  await isOn(page, "7");
  await button(page, "Use what was saved").click();
  await isOn(page, "Light");
  await isOn(page, "2");
});

test("a calendar that was turned off in another tab says so, and loses nothing", async ({
  page,
}) => {
  const headers = await withThreePeriods(page, "cycle-off-elsewhere@example.com");
  const turnOffElsewhere = async () => {
    const data = { on: false };
    const res = await page.request.patch("/api/cycle/settings", { headers, data });
    expect(res.status()).toBe(200);
  };
  await page.goto("/cycle");
  await day(page, "December 16, 2026").click();
  await button(page, "7").click();
  await turnOffElsewhere();
  await button(page, "Save this day").click();
  await expect(main(page).getByRole("alert")).toHaveText(en["cycle.day.turnedOff"]);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await button(page, "Turn it on").click();
  await expect(main(page).getByRole("alert")).toHaveCount(0);
  await button(page, "December 16, 2026").click();
  await isOn(page, "7");
  await button(page, "Save this day").click();
  await expect(main(page).getByRole("status").filter({ hasText: "Saved." })).toBeVisible();

  // The switch for Home can't work then either.
  await turnOffElsewhere();
  await page.getByRole("switch", { name: "Show it on Home" }).click();
  await expect(button(page, "Turn it on")).toBeVisible();
});

test("a long period with only its first and last day gives no wrong estimate", async ({ page }) => {
  // Nine days each: the last day looks like another period.
  await withThreePeriods(page, "cycle-long-period@example.com", [
    ...["2026-10-01", "2026-10-09", "2026-10-29", "2026-11-06", "2026-11-26", "2026-12-04"],
  ]);
  await page.goto("/cycle/past");
  await expect(main(page)).toContainText(en["cycle.estimates.none"]);
  await expect(main(page).locator("dl > div").nth(0)).toHaveText(
    "Usual cycle lengthShown after two full cycles",
  );
  const all = main(page).getByRole("listitem");
  await expect(all).toHaveCount(5);
  await expect(all.nth(0)).toContainText("This one is shorter than 15 days");
  await expect(all.nth(1)).toContainText(en["cycle.past.afterShort"]);
});

test("estimated days have a border, dashed where a period may be", async ({ page }) => {
  // Cycles of 28, 28 and 60 days, so that the two estimates share days.
  await withThreePeriods(page, "cycle-borders@example.com", [
    ...["2026-08-14", "2026-08-18", "2026-09-11", "2026-09-15", "2026-10-09", "2026-10-13"],
    ...["2026-12-08", "2026-12-12"],
  ]);
  await page.goto("/cycle");
  const [green, soft] = ["rgb(31, 107, 75)", "rgb(223, 242, 232)"];
  const legend = main(page).getByRole("list", { name: en["cycle.legend"] });
  const sign = legend.getByRole("listitem").nth(2).locator("span").first();
  const fertile = main(page).locator("td div", { hasText: /^December 28, 2026/ });
  for (const one of [sign, fertile]) {
    await expect(one).toHaveCSS("border-top-style", "solid");
    await expect(one).toHaveCSS("border-top-color", green);
    await expect(one).toHaveCSS("background-color", soft);
  }
  await button(page, "Month after").click();
  const both = main(page).locator("td div", { hasText: /^January 5, 2027/ });
  await expect(both).toContainText(/estimated period, estimated day you may/);
  await expect(both).toHaveCSS("border-top-style", "dashed");
  await expect(both).not.toHaveCSS("border-top-color", green);
  await expect(both).toHaveCSS("background-color", soft);
});

for (const width of [320, 1280]) {
  test(`with estimates it fits and can be read at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await withThreePeriods(page, `cycle-look-${width}@example.com`);
    for (const path of ["/cycle", "/cycle/past"]) {
      await page.goto(path);
      await expect(main(page)).toContainText(en["cycle.estimates.warning"]);
      if (path === "/cycle") {
        await day(page, "December 12, 2026").click();
        await isOn(page, "Medium");
      }
      expect(await hardToRead(page)).toEqual([]);
      const small = await main(page)
        .locator("button, label, ul a")
        .evaluateAll((all) =>
          all
            .map((one) => ({ box: one.getBoundingClientRect(), text: one.textContent }))
            .filter(({ box }) => box.height < 44 || box.width < 44)
            .map(({ box, text }) => `${box.width} x ${box.height} ${text}`),
        );
      expect(small).toEqual([]);
      await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
      const tooWide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(tooWide, path).toBe(0);
    }
  });
}

test("without TESTERS_ONLY, the rule that no doctor has reviewed is not shown", async ({
  page,
}) => {
  await withThreePeriods(page, "cycle-reviewed@example.com");
  // The real API, for a website with another setting.
  const api = createServer((req, res) => {
    const { headers, method, url: path } = req;
    const passed = request({ port: PORTS.api, method, path, headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 500, answer.headers);
      answer.pipe(res);
    });
    req.pipe(passed);
  });
  // Only for requests that say so: a server that starts without it would refuse the drafts of
  // the legal texts.
  const byHeader = `
    import { subscribe } from "node:diagnostics_channel";
    subscribe("http.server.request.start", ({ request }) => {
      if (request.headers["x-testers"]) process.env.TESTERS_ONLY = "";
    });`;
  const web = await startWeb(api, 60, { after: byHeader });
  try {
    await page.setExtraHTTPHeaders({ "x-testers": "off" });
    for (const path of ["/cycle", "/cycle/past"]) {
      // The browser sends its cookie to every port of this computer.
      await page.goto(`http://localhost:${PORTS.ownWeb}${path}`);
      await expect(main(page)).toContainText("Your next period may be from January 9, 2027");
      await expect(main(page)).toContainText(en["cycle.estimates.warning"]);
      await expect(main(page)).not.toContainText(/pregnant|reviewed by a doctor/);
    }
  } finally {
    await stopWeb(api, web);
  }
});
