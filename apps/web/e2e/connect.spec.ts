// Connecting to another health system, bringing in records and checking them. The system is a
// stand-in on this computer (apps/api/tests/support/fake-health-system.ts), whose sign-in page
// says yes at once.

import { expect, type Page } from "@playwright/test";

import { NO_FAMILY_WEB } from "../playwright.config";

import { hardToRead } from "./contrast";
import { control, settled, signUp, test } from "./people";

const LAB = "Zebra Test Lab";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const title = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });

async function connect(page: Page): Promise<void> {
  await page.goto("/records/connect");
  await button(page, `Connect ${LAB}`).click();
  await expect(page).toHaveURL(/\/records\/connect$/);
  await expect(page.getByText("Test Zebra-Person")).toBeVisible();
}

/** Fits, can be read, and has no style of its own. */
async function followsTheLook(page: Page): Promise<void> {
  expect(await hardToRead(page)).toEqual([]);
  expect(await page.locator("main [style]").count()).toBe(0);
  const size = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 700 });
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await wide()).toBeLessThanOrEqual(320);
  await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%"));
  expect(await wide()).toBeLessThanOrEqual(320);
  await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  if (size) await page.setViewportSize(size);
}

test("someone connects a laboratory, brings in records and checks them", async ({ page }) => {
  test.setTimeout(120_000);
  const addresses: string[] = [];
  page.on("request", (request) => addresses.push(request.url()));
  await signUp(page, "connect-main@example.com");
  await page.goto("/records");
  await page.getByRole("link", { name: /^Connect a health system/ }).click();
  await expect(title(page, "Connect a health system")).toBeVisible();
  await followsTheLook(page);
  await connect(page);
  await followsTheLook(page);

  await settled(page);
  await button(page, "Yes, this is me").click();
  await expect(button(page, "Bring in my records")).toBeFocused();
  await button(page, "Bring in my records").click();
  await expect(page.getByText("5 records came in.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What came in" })).toBeFocused();
  await expect(page.getByText("5 records wait for you to check them.")).toBeVisible();
  await followsTheLook(page);

  // Nothing of it is in a doctor packet yet, and the record itself says why.
  await page.getByRole("link", { name: "Check them" }).click();
  await expect(title(page, "Records to check")).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(5);
  await followsTheLook(page);
  await page.goto("/records/allergies");
  await expect(page.getByText("from another health system, not checked")).toBeVisible();
  await page.getByRole("link", { name: "Zebra nuts" }).click();
  await page.getByRole("link", { name: "Check this record" }).click();

  // One that is right
  await expect(title(page, "Zebra nuts")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What they sent" })).toBeVisible();
  await expect(page.getByText(`From ${LAB}`)).toBeVisible();
  await followsTheLook(page);
  await settled(page);
  await button(page, "This is right").click();
  await expect(page.getByTestId("news")).toContainText("Saved. Here is the next one.");
  await expect(title(page, "Zebra nuts")).toBeHidden();

  // One that goes
  await expect(button(page, "Remove this record")).toBeVisible();
  await settled(page);
  await button(page, "Remove this record").click();
  await settled(page);
  await button(page, "Remove it for good").click();
  await expect(page.getByTestId("news")).toContainText("Removed. Here is the next one.");

  await page.goto("/records/allergies");
  await expect(page.getByRole("link", { name: "Zebra nuts" })).toBeVisible();
  await expect(page.getByText("from another health system, not checked")).toBeHidden();

  // The one that was removed doesn't come back.
  await page.goto("/records/connect");
  await expect(page.getByText("3 records wait for you to check them.")).toBeVisible();
  await button(page, "Look for new records").click();
  await expect(page.getByText("Nothing new came in.")).toBeVisible();
  await expect(
    page.getByText("1 record was left out, because you removed it before."),
  ).toBeVisible();

  // Ending it keeps the records.
  await settled(page);
  await button(page, `Disconnect ${LAB}`).click();
  await settled(page);
  await button(page, "Disconnect").click();
  await expect(page.getByText("It's disconnected.")).toBeFocused();
  await expect(button(page, `Connect ${LAB}`)).toBeVisible();
  await expect(page.getByText("3 records wait for you to check them.")).toBeVisible();

  // The code of the other system went into one address, and no other of ours has it.
  const code = addresses.map((one) => new URL(one).searchParams.get("code")).find(Boolean) ?? "?";
  expect(addresses.filter((one) => one.includes(code))).toEqual([
    expect.stringContaining("/records/connect/return?"),
  ]);
});

test("a lab result that came in can be checked", async ({ page }) => {
  const email = "connect-results@example.com";
  await signUp(page, email);
  const fields = {
    ...{ name: "Zebra potassium", value: "4.2", unit: "mmol/L", referenceRange: "3.5 to 5.1" },
    source: "fhir_import_pending",
  };
  await control("import", email, { kind: "labResult", fields: JSON.stringify(fields) });
  await page.goto("/records/connect/check");
  await page.getByRole("link", { name: "Zebra potassium" }).click();
  await expect(title(page, "Zebra potassium")).toBeVisible();
  await expect(page).toHaveURL(/\/records\/connect\/check\/results\//);
  await expect(page.getByRole("main")).toContainText("4.2 mmol/L");
  await followsTheLook(page);
  await settled(page);
  await button(page, "This is right").click();
  await expect(page).toHaveURL(/\/records\/connect\/check$/);
  await expect(page.getByText("You have nothing to check.")).toBeVisible();

  await page.goto("/records/results");
  await expect(page.getByRole("link", { name: "Zebra potassium" })).toBeVisible();
  await expect(page.getByText("from another health system, not checked")).toHaveCount(0);
});

test("what could not come in stays on the card, by kind, and allergies come first", async ({
  page,
}) => {
  await signUp(page, "connect-missing@example.com");
  await connect(page);
  const missing = {
    unreadable: [{ kind: "vaccines", count: 2 }],
    notRead: ["allergies", "medications"],
    cutOff: [],
  };
  await page.route("**/api/connections", async (route) => {
    const response = await route.fetch();
    const all = (await response.json()) as { connections: object[] };
    const connections = all.connections.map((one) => ({ ...one, missing }));
    await route.fulfill({ response, json: { ...all, connections } });
  });
  for (let visit = 0; visit < 2; visit += 1) {
    await page.reload();
    await expect(page.getByRole("heading", { name: "Some records are missing" })).toBeVisible();
    const lines = page.getByRole("listitem").filter({ hasText: /^We couldn't/ });
    await expect(lines).toHaveText([
      /^We couldn't get all of these: Allergies, Medications\./,
      /^We couldn't read some of your records: Vaccines \(2\)\./,
    ]);
  }
  await followsTheLook(page);
});

test("a return that nobody started connects nothing", async ({ page }) => {
  await signUp(page, "connect-return@example.com");
  await page.goto("/records/connect/return?code=made-up&state=made-up");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "This took too long, or was done before. Please start again.",
  );
  await expect(page).toHaveURL(/\/return$/);
  await page.goto("/records/connect/return?error=access_denied&state=made-up");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "The connection was not made. Nothing was saved.",
  );
  await page.getByRole("link", { name: "Back to connections" }).click();
  await expect(button(page, `Connect ${LAB}`)).toBeVisible();
});

test("the code is in no other address if they have to sign in first", async ({ page }) => {
  await page.goto("/records/connect/return?code=secret-code&state=secret-state");
  await expect(page).toHaveURL(/\/signin\?/);
  expect(page.url()).not.toContain("secret");
});

test.describe("with no system in the settings", () => {
  test.use({ baseURL: NO_FAMILY_WEB });

  test("the page says so, and names nobody", async ({ page }) => {
    await signUp(page, "connect-none@example.com");
    await page.goto("/records/connect");
    await expect(page.getByText("No system can be connected yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Connect/ })).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText(/Labcorp|Quest|Epic/);
  });
});
