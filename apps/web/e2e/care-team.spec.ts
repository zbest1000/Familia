// The care team: adding, calling, changing and removing someone, and their name in visits.

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { hardToRead } from "./contrast";
import { fromPage, settled, signUp, test } from "./people";

const PATH = "/records/care-team";
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const alert = (page: Page) => page.getByRole("main").getByRole("alert");

/** A request from the page itself, and what the API answered. */
const send = async (page: Page, method: string, path: string, body?: object) =>
  page.evaluate(
    async ([headers, how, to, json]) => {
      const init = { method: how, headers: { ...headers, "Content-Type": "application/json" } };
      const res = await fetch(`/api/health/${to}`, { ...init, ...(json && { body: json }) });
      if (!res.ok) throw new Error(`${to} answered ${res.status}`);
      return (await res.json()) as { id: string };
    },
    [await fromPage(page), method, path, body && JSON.stringify(body)] as const,
  );

test("from Records: add, call, change and remove someone", async ({ page }) => {
  await signUp(page, "care-team@example.com");
  await page.goto("/records");
  await page.getByRole("link", { name: /^Care team/ }).click();
  await expect(title(page, "Care team")).toBeVisible();
  await expect(page).toHaveTitle(/^Care team/);
  await expect(page.getByText(en["careTeam.none"])).toBeVisible();

  await page.getByRole("link", { name: "Add a person or place" }).click();
  await button(page, "Save").click();
  await expect(alert(page)).toHaveText("Write a name.");
  await expect(page.getByLabel("Name of the person or place")).toBeFocused();
  await page.getByLabel("Name of the person or place").fill("Dr. Mia Chen");
  await page.getByLabel("What they do").fill("Family doctor");
  await page.getByLabel("Phone").fill("(555) 010-0199 ext. 12");
  await page.getByLabel("Address", { exact: true }).fill("1 Main Street");
  await page.getByLabel("Website where you sign in").fill("javascript:alert(1)");
  await button(page, "Save").click();
  await expect(alert(page)).toHaveText(en["careTeam.portalUrl.wrong"]);
  await page.getByLabel("Website where you sign in").fill("portal.example.org");
  await page.getByLabel("This is my primary care").check();
  await page.getByLabel("Notes").fill("Closed on Fridays");
  expect(await hardToRead(page)).toEqual([]);

  // What was typed is still there after a look at another page.
  await page.getByRole("link", { name: "All of your care team" }).click();
  await expect(title(page, "Care team")).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("Notes")).toHaveValue("Closed on Fridays");
  await button(page, "Save").click();

  await expect(title(page, "Dr. Mia Chen")).toBeVisible();
  // Neither the address nor the title of the page says who it is.
  await expect(page).toHaveURL(/\/records\/care-team\/[0-9a-f-]{36}$/);
  await expect(page).not.toHaveTitle(/Chen/);
  const call = page.getByRole("link", { name: "Call (555) 010-0199 ext. 12" });
  await expect(call).toHaveAttribute("href", "tel:5550100199");
  expect((await call.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  const portal = page.getByRole("link", { name: "Open portal.example.org in a new tab" });
  await expect(portal).toHaveAttribute("href", "https://portal.example.org/");
  await expect(portal).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.getByText(en["careTeam.records.none"])).toBeVisible();
  // The same line without any sensitive record.
  await expect(page.getByText(en["careTeam.records.sensitive"])).toBeVisible();
  expect(await hardToRead(page)).toEqual([]);

  // Another one takes its place as the first.
  await page.goto(`${PATH}/new`);
  await page.getByLabel("Name of the person or place").fill("Corner Clinic");
  await page.getByLabel("Phone").fill("ask at the desk");
  await page.getByLabel("This is my primary care").check();
  await button(page, "Save").click();
  await expect(title(page, "Corner Clinic")).toBeVisible();
  await page.getByRole("link", { name: "All of your care team" }).click();
  const team = page.getByRole("main").getByRole("listitem");
  await expect(team).toHaveCount(2);
  await expect(team.first()).toContainText("Primary care");
  await expect(team.first()).toContainText("Corner Clinic");
  await expect(page.getByText("ask at the desk")).toBeVisible();
  await expect(team.last()).not.toContainText("Primary care");
  await expect(page.getByRole("link", { name: /^Call/ })).toHaveCount(1);
  expect(await hardToRead(page)).toEqual([]);

  await page.getByRole("link", { name: /^Corner Clinic/ }).click();
  await page.getByRole("link", { name: "Change", exact: true }).click();
  await page.getByLabel("Phone").fill("112");
  await button(page, "Save").click();
  await expect(page.getByRole("link", { name: "Call 112" })).toBeVisible();

  await settled(page);
  await button(page, "Remove").click();
  await settled(page);
  await button(page, "Remove it for good").click();
  await expect(title(page, "Care team")).toBeVisible();
  await expect(team).toHaveCount(1);
});

test("a visit and a medication take a name from the care team, and lead to it", async ({
  page,
}) => {
  await signUp(page, "care-team-visit@example.com");
  await page.goto("/records/visits/new");
  await page.getByLabel("Kind of visit").selectOption({ index: 1 });
  await button(page, /^Choose from your care team/).click();
  await expect(page.getByText(en["careTeam.none"])).toBeVisible();

  await send(page, "POST", "care-team", {
    ...{ name: "Dr. Mia Chen", practice: "Main Street Clinic", address: "1 Main Street" },
    phone: "555 010 0199",
  });
  await button(page, /^Choose from your care team/).click();
  await button(page, /^Choose from your care team/).click();
  await button(page, "Dr. Mia Chen").click();
  await expect(page.getByLabel("Who you saw").and(page.getByRole("textbox"))).toBeFocused();
  await expect(page.locator("#providerName")).toHaveValue("Dr. Mia Chen");
  await expect(page.locator("#facilityName")).toHaveValue("Main Street Clinic");
  await expect(page.locator("#location")).toHaveValue("1 Main Street");
  await expect(page.getByText(en["careTeam.pick.filled"])).toBeVisible();

  // Another one, and back: the clinic goes with whom they saw.
  await send(page, "POST", "care-team", { name: "Dr. Sam Lee", practice: "Hill Clinic" });
  await button(page, /^Choose from your care team/).click();
  await button(page, "Dr. Sam Lee").click();
  await expect(page.locator("#facilityName")).toHaveValue("Hill Clinic");
  await expect(page.locator("#location")).toHaveValue("");
  await button(page, /^Choose from your care team/).click();
  await button(page, "Dr. Mia Chen").click();
  await expect(page.locator("#facilityName")).toHaveValue("Main Street Clinic");
  await expect(page.locator("#location")).toHaveValue("1 Main Street");
  await button(page, "Save").click();

  // From the visit to the phone number.
  await expect(page.getByRole("heading", { name: "On your care team" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Call 555 010 0199" })).toBeVisible();

  await send(page, "POST", "medications", {
    ...{ name: "Hidden-Zebra", status: "active", sensitivity: "sensitive" },
    prescriber: "dr. mia  chen",
  });
  await send(page, "POST", "medications", {
    ...{ name: "Metformin", status: "active", prescriber: "Dr. Other" },
  });
  await page.getByRole("link", { name: "Dr. Mia Chen" }).click();
  const found = page.getByRole("region", { name: "Records with this name" });
  // Only the visit: a sensitive one here would say who prescribed it.
  await expect(found.getByRole("listitem")).toHaveCount(1);
  await expect(found.getByRole("link")).toHaveAttribute("href", /^\/records\/visits\//);
  await expect(found).not.toContainText("Sensitive medication");
  await expect(found).not.toContainText("Zebra");
  await expect(found).toContainText(en["careTeam.records.sensitive"]);
});

test("a change that was made somewhere else is shown, and not lost", async ({ page }) => {
  await signUp(page, "care-team-late@example.com");
  const { id } = await send(page, "POST", "care-team", { name: "Dr. Mia Chen", phone: "111" });
  await page.goto(`${PATH}/${id}/edit`);
  await page.getByLabel("Phone").fill("112");
  await send(page, "PATCH", `care-team/${id}`, { phone: "113", role: "Dentist" });
  await button(page, "Save").click();
  await expect(alert(page)).toHaveText(en["form.changedElsewhere"]);
  await expect(page.getByLabel("Phone")).toHaveValue("112");
  await expect(page.getByText("Saved somewhere else: 113")).toBeVisible();
  await expect(page.getByLabel("What they do")).toHaveValue("Dentist");
  await button(page, "Save").click();
  await expect(page.getByRole("link", { name: "Call 112" })).toBeVisible();

  // Removed somewhere else: it can be added again.
  await page.getByRole("link", { name: "Change", exact: true }).click();
  await page.getByLabel("Phone").fill("114");
  await send(page, "DELETE", `care-team/${id}?permanent=true`);
  await button(page, "Save").click();
  await expect(alert(page)).toHaveText(en["form.gone"]);
  await button(page, "Add it as a new record").click();
  await expect(page.getByRole("link", { name: "Call 114" })).toBeVisible();
});

test("a lost answer doesn't add someone twice", async ({ page }) => {
  await signUp(page, "care-team-lost@example.com");
  await page.goto(`${PATH}/new`);
  await page.route("**/api/health/care-team", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.getByLabel("Name of the person or place").fill("Dr. Mia Chen");
  await button(page, "Save").click();
  await expect(alert(page)).toHaveText(en["form.unsure"]);
  await page.unroute("**/api/health/care-team");
  // They correct it meanwhile, so only they know if it is the same one.
  await page.getByLabel("Phone").fill("112");
  await button(page, "Save").click();
  await expect(page.getByText(en["form.savedAlready.title"])).toBeVisible();
  await settled(page);
  await button(page, "Change that one").click();
  await expect(page.getByRole("link", { name: "Call 112" })).toBeVisible();
  await page.getByRole("link", { name: "All of your care team" }).click();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(1);
});

test("nobody else sees it, and what can't be loaded isn't shown as empty", async ({
  page,
  browser,
}) => {
  await signUp(page, "care-team-mine@example.com");
  const { id } = await send(page, "POST", "care-team", { name: "Dr. Mia Chen" });
  const other = await browser.newPage();
  await signUp(other, "care-team-other@example.com");
  await other.goto(`${PATH}/${id}`);
  await expect(other.getByText(en["careTeam.notFound"])).toBeVisible();
  await expect(other.getByText("Chen")).toHaveCount(0);
  await other.close();

  await page.route("**/api/health/care-team", (r) => r.fulfill({ status: 500, body: "{}" }));
  await page.goto(PATH);
  await expect(page.getByText(en["careTeam.loadFailed"])).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(en["careTeam.none"])).toHaveCount(0);
  await page.unroute("**/api/health/care-team");
  await button(page, "Try again").click();
  await expect(page.getByRole("link", { name: "Dr. Mia Chen" })).toBeVisible();
});

test("at 320 px and in large text, nothing is cut off", async ({ page }) => {
  await signUp(page, "care-team-narrow@example.com");
  await page.setViewportSize({ width: 320, height: 800 });
  const long = "Wolfeschlegelsteinhausenbergerdorff";
  const { id } = await send(page, "POST", "care-team", {
    ...{ name: long.repeat(3), role: long, phone: "+1 555 010 0199 extension 12345678" },
    ...{ address: long.repeat(2), portalUrl: `${"a".repeat(60)}.example.org`, notes: long },
  });
  for (const path of [PATH, `${PATH}/new`, `${PATH}/${id}`, `${PATH}/${id}/edit`]) {
    await page.goto(path);
    await expect(page.getByText("Loading…")).toHaveCount(0);
    for (const size of ["100%", "200%"]) {
      await page.evaluate(
        (to) => document.documentElement.style.setProperty("font-size", to),
        size,
      );
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, `${path} at ${size}`).toBeLessThanOrEqual(320);
    }
  }
});
