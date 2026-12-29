// Cards for Google Wallet and Apple Wallet, with the person's code and nothing about health. Of
// the two sites here, only the one without families has the settings for them, with made-up keys.

import { readFileSync } from "node:fs";

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { NO_FAMILY_WEB } from "../playwright.config";

import { fromPage, look, settled, signUp, test } from "./people";

const PAGE = "/me/emergency";

/** An allergy, on a saved card. */
async function saveCard(page: Page): Promise<void> {
  const status = await page.evaluate(
    async (headers) => {
      const send = (method: string, path: string, body: object) =>
        fetch(`/api/${path}`, {
          method,
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      const allergy = { allergen: "Penicillin", allergyType: "drug", status: "active" };
      const { id } = (await (await send("POST", "health/allergies", allergy)).json()) as {
        id: string;
      };
      const items = [{ kind: "allergy", id, sensitive: false }];
      const about = { showName: true, showBirthDate: true, bloodType: "O-", contacts: [] };
      const choice = { ...about, items };
      return (await send("PATCH", "emergency/card", { choice, since: null })).status;
    },
    await fromPage(page),
  );
  expect(status).toBe(200);
}

const claimsOf = (href: string): string => {
  expect(href.startsWith("https://pay.google.com/gp/v/save/")).toBe(true);
  return Buffer.from(href.split("/").at(-1)?.split(".")[1] ?? "", "base64url").toString("utf8");
};

/** The page that a card opens, from its text. */
const codeIn = (text: string): string => /http[^"]+\/e#[\w-]{43}/.exec(text)?.[0] ?? "";

/** Without what is random or the time, which can have any digits and letters in it. */
const withoutRandom = (text: string): string =>
  text
    .replace(/#[\w-]{43}/g, "#code")
    .replace(/[0-9a-f]{32,}/g, "random")
    .replace(/"iat":\d+/, "");

test("a site without the settings says nothing of wallets", async ({ page }) => {
  await signUp(page, "wallet-none@example.com");
  await saveCard(page);
  const asked = page.waitForResponse("**/api/emergency/wallet");
  await page.goto(PAGE);
  expect(await (await asked).json()).toEqual({ google: false, apple: false });
  await expect(page.getByRole("heading", { name: en["emergency.device.title"] })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/wallet/i)).toHaveCount(0);
  await page.goto(`${PAGE}/code`);
  await page.getByRole("button", { name: "Turn the code on" }).click();
  await expect(page.getByLabel("The same as a link")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/wallet/i)).toHaveCount(0);
});

test.describe("with the settings", () => {
  test.use({ baseURL: NO_FAMILY_WEB });

  test("someone puts their code into both wallets, and switching it off empties them", async ({
    page,
    browser,
  }, info) => {
    await signUp(page, "wallet-both@example.com", "Zoe");
    await page.goto(PAGE);
    await expect(page.getByRole("link", { name: "Make your card" })).toBeVisible();
    await expect(page.getByText(/wallet/i)).toHaveCount(0);
    await saveCard(page);

    // What it contains, and who gets a copy, before anything is pressed.
    await page.reload();
    for (const key of ["contains", "copy.google", "copy.apple", "copy.means", "off"] as const) {
      await expect(page.getByText(en[`wallet.${key}`])).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Add to Apple Wallet" })).toBeVisible();
    await look(page, "wallet", (file) => info.outputPath(file));

    // The code is off, so the page asks first. The way out changes nothing.
    await settled(page);
    await page.getByRole("button", { name: "Add to Google Wallet" }).click();
    await expect(page.getByRole("heading", { name: "Turn your code on?" })).toBeFocused();
    await settled(page);
    await page.getByRole("button", { name: "Not now" }).click();
    await settled(page);
    await page.getByRole("button", { name: "Add to Google Wallet" }).click();
    await settled(page);
    await page.getByRole("button", { name: "Turn the code on" }).click();
    await expect(page.getByText(en["wallet.google.ready"])).toBeFocused();
    const google = page.getByRole("link", { name: "Go on to Google Wallet" });
    await expect(google).toHaveAttribute("rel", "noopener noreferrer");
    const claims = claimsOf((await google.getAttribute("href")) ?? "");
    const code = codeIn(claims);
    expect(code.startsWith(`${NO_FAMILY_WEB}/e#`)).toBe(true);
    expect(withoutRandom(claims)).not.toMatch(/Zoe|Penicillin|O-"|1985|wallet-both/);

    // The same code goes into the other one, with a name if they want it.
    await page.getByLabel("Also put my first name on it").check();
    await expect(google).toHaveCount(0);
    const saved = page.waitForEvent("download");
    await page.getByRole("button", { name: "Add to Apple Wallet" }).click();
    expect((await saved).suggestedFilename()).toBe("emergency-card.pkpass");
    const pass = readFileSync(await (await saved).path()).toString("latin1");
    expect(codeIn(pass)).toBe(code);
    expect(pass).toContain('"value":"Zoe"');
    expect(withoutRandom(pass)).not.toMatch(/Penicillin|1985|wallet-both/);
    await expect(page.getByText(en["wallet.apple.ready"])).toBeFocused();
    await look(page, "wallet-ready", (file) => info.outputPath(file));

    const elsewhere = await browser.newContext();
    const stranger = await elsewhere.newPage();
    await stranger.goto(code);
    await expect(stranger.getByTestId("emergency-card")).toContainText("Penicillin");

    // The code can't be shown again, so the next card needs a new one, and the page says so.
    await page.reload();
    await settled(page);
    await page.getByRole("button", { name: "Add to Apple Wallet" }).click();
    await expect(page.getByText(en["wallet.replace.means"])).toBeVisible();

    await page.goto(`${PAGE}/code`);
    await settled(page);
    await page.getByRole("button", { name: "Switch the code off" }).click();
    await settled(page);
    await page.getByRole("button", { name: "Switch the code off" }).click();
    await expect(page.getByText("The code is off. It opens nothing any more.")).toBeVisible();
    await stranger.reload();
    await expect(stranger.getByRole("heading", { name: "This code doesn't work" })).toBeVisible();
    await expect(stranger.getByTestId("emergency-card")).toHaveCount(0);
    await elsewhere.close();
  });

  test("a new code goes into a wallet from its own page, and stays the same", async ({ page }) => {
    await signUp(page, "wallet-code@example.com");
    await saveCard(page);
    await page.goto(`${PAGE}/code`);
    await page.getByRole("button", { name: "Turn the code on" }).click();
    const code = await page.getByLabel("The same as a link").inputValue();
    await page.getByRole("button", { name: "Add to Google Wallet" }).click();
    const google = page.getByRole("link", { name: "Go on to Google Wallet" });
    expect(codeIn(claimsOf((await google.getAttribute("href")) ?? ""))).toBe(code);

    // Replaced elsewhere meanwhile: no card with a code that opens nothing, and the page doesn't
    // offer that code for printing any more either.
    await page.evaluate(
      async (headers) => {
        await fetch("/api/emergency/link", { method: "POST", headers });
      },
      await fromPage(page),
    );
    await page.getByRole("button", { name: "Add to Apple Wallet" }).click();
    const changed = page.getByText(en["wallet.codeChanged.onItsPage"]);
    await expect(changed).toBeVisible();
    await expect(google).toHaveCount(0);
    const link = page.getByLabel("The same as a link");
    const picture = page.getByRole("img", { name: en["emergency.code.label"] });
    const save = page.getByRole("button", { name: en["emergency.code.picture"] });
    for (const old of [link, picture, save, page.getByText(en["wallet.title"])]) {
      await expect(old).toHaveCount(0);
    }

    // The page makes the new one, shows it, and offers it for the wallet.
    await settled(page);
    await page.getByRole("button", { name: en["emergency.code.replace"] }).click();
    await settled(page);
    await page.getByRole("button", { name: en["emergency.code.replace"] }).click();
    await expect(picture).toBeVisible();
    await expect(changed).toHaveCount(0);
    const next = await link.inputValue();
    expect(next).not.toBe(code);
    await page.getByRole("button", { name: "Add to Google Wallet" }).click();
    expect(codeIn(claimsOf((await google.getAttribute("href")) ?? ""))).toBe(next);

    // Switched off elsewhere: the page offers to turn it on again.
    await page.evaluate(
      async (headers) => {
        await fetch("/api/emergency/link", { method: "DELETE", headers });
      },
      await fromPage(page),
    );
    await page.getByRole("button", { name: "Add to Apple Wallet" }).click();
    await expect(changed).toBeVisible();
    await expect(link).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Turn the code on" })).toBeVisible();
  });

  test("nothing else can be pressed while a new code and its card are made", async ({ page }) => {
    await signUp(page, "wallet-busy@example.com");
    await saveCard(page);
    let made = 0;
    let goOn = () => {};
    const held = new Promise<void>((done) => (goOn = done));
    await page.route("**/api/emergency/link", async (route) => {
      if (route.request().method() === "POST") {
        made += 1;
        await held;
      }
      await route.continue();
    });
    await page.goto(PAGE);
    // Both questions are open, and one is answered.
    for (const wallet of ["Google", "Apple"]) {
      await settled(page);
      await page.getByRole("button", { name: `Add to ${wallet} Wallet` }).click();
    }
    await settled(page);
    const turnOn = page.getByRole("button", { name: "Turn the code on" });
    await expect(turnOn).toHaveCount(2);
    await turnOn.first().click();
    const name = page.getByLabel("Also put my first name on it");
    await expect(name).toBeDisabled();
    for (const one of await turnOn.all()) await expect(one).toBeDisabled();
    goOn();
    await expect(page.getByRole("link", { name: "Go on to Google Wallet" })).toBeVisible();
    await expect(page.getByText(en["wallet.google.ready"])).toBeFocused();
    await expect(name).toBeEnabled();
    await expect(page.getByRole("button", { name: "Add to Apple Wallet" })).toBeEnabled();
    expect(made).toBe(1);
  });

  test("it all fits on a narrow phone with large text", async ({ page }) => {
    await signUp(page, "wallet-narrow@example.com");
    await saveCard(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(PAGE);
    const fits = async () => {
      for (const size of ["100%", "200%"]) {
        await page.evaluate((now) => {
          document.documentElement.style.fontSize = now;
        }, size);
        const { wide, low } = await page.evaluate(() => ({
          wide: document.documentElement.scrollWidth,
          low: [...document.querySelectorAll("main button, main a[target]")].filter(
            (one) => one.getBoundingClientRect().height < 44,
          ).length,
        }));
        expect([size, wide, low]).toEqual([size, 320, 0]);
      }
    };
    const add = page.getByRole("button", { name: "Add to Google Wallet" });
    await expect(add).toBeVisible();
    await fits();
    await settled(page);
    await add.click();
    await expect(page.getByRole("button", { name: "Turn the code on" })).toBeVisible();
    await fits();
    await settled(page);
    await page.getByRole("button", { name: "Turn the code on" }).click();
    await expect(page.getByRole("link", { name: "Go on to Google Wallet" })).toBeVisible();
    await fits();
  });
});
