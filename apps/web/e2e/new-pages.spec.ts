// The pages of the second sign-in step follow the rules of the others, at every
// step and not only when they open: the policy, one light look that can be read,
// the app's name, and a sentence in the activity log for what happened.

import { readFile } from "node:fs/promises";

import { APP_NAME, APP_NAME_IN_FILES } from "@familia/copy";
import { expect, type Page, type Request } from "@playwright/test";
import { encode } from "uqr";

import { WEB } from "../playwright.config";

import { hardToRead } from "./contrast";
import { control, enterSecondStep, signIn, signUp, test, undoLink } from "./people";
import { strangers, watch } from "./watch";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** On this page as it is now: all of it can be read, and nothing in it has a style of its own. */
async function follows(page: Page, step: string): Promise<void> {
  expect(await hardToRead(page), step).toEqual([]);
  expect(await page.locator("main [style]").count(), step).toBe(0);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a device that prefers ${colorScheme}`, () => {
    test.use({ colorScheme });

    test("the second step, from turning it on to undoing it", async ({
      page,
      context,
      browser,
    }) => {
      test.setTimeout(90_000);
      const { urls, refused } = await watch(context);
      const email = `rules-${colorScheme}@example.com`;
      await signUp(page, email);
      await page.goto("/me/security");
      await expect(page.getByText("The second step is off.")).toBeVisible();
      await follows(page, "off");

      // The dialog
      await control("not-fresh", email);
      await button(page, "Set up the second step").click();
      const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
      await expect(dialog).toBeVisible();
      await follows(page, "dialog");
      await button(page, "Email me a code").click();
      await expect(dialog.getByRole("textbox")).toBeVisible();
      await dialog.getByRole("textbox").fill("2222-2222");
      await button(page, "Confirm").click();
      await expect(dialog.getByRole("alert")).toBeVisible();
      await follows(page, "dialog with an error");
      await dialog.getByRole("textbox").fill(await control("code", email));
      await button(page, "Confirm").click();

      // The QR code says what the link does, with the app's name.
      await expect(page.getByText(`Add ${APP_NAME} to your app`)).toBeVisible();
      await follows(page, "setup");
      const link = page.getByRole("link", { name: "Open in your authenticator app" });
      const uri = (await link.getAttribute("href")) ?? "";
      expect(uri).toMatch(/^otpauth:\/\/totp\//);
      expect(new URL(uri).searchParams.get("issuer")).toBe(APP_NAME);
      expect(decodeURIComponent(new URL(uri).pathname)).toContain(`${APP_NAME}:${email}`);
      const drawn = page.getByRole("img", { name: "QR code for your authenticator app" });
      const { data } = encode(uri, { ecc: "M", border: 4 });
      const dark = data.flatMap((row, y) =>
        row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : [])),
      );
      expect(await drawn.locator("path").getAttribute("d")).toBe(dark.join(""));
      await expect(drawn).toHaveCSS("background-color", "rgb(255, 255, 255)");
      await expect(drawn.locator("path")).toHaveCSS("fill", "rgb(0, 0, 0)");
      // No app takes it here, and the page stays as it is.
      await link.click();
      await expect(drawn).toBeVisible();

      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await button(page, "Copy the key").click();
      await expect(page.getByText("Key copied.")).toBeVisible();
      const downloading = page.waitForEvent("download");
      await button(page, "Download the codes").click();
      const file = await downloading;
      expect(file.suggestedFilename().startsWith(`${APP_NAME_IN_FILES}-recovery-codes-`)).toBe(
        true,
      );
      expect(await readFile(await file.path(), "utf8")).toContain(`${APP_NAME} recovery codes`);

      const recoveryCodes = await page.getByRole("listitem").allTextContents();
      const secret = new URL(uri).searchParams.get("secret") ?? "";
      const code = () => control("app-code", email, { secret, steps: "0" });
      await page.getByLabel("I saved these").check();
      await page
        .getByLabel("Six-digit code")
        .fill((await code()) === "000000" ? "1".repeat(6) : "000000");
      await button(page, "Turn on").click();
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
      await follows(page, "setup with an error");
      await page.getByLabel("Six-digit code").fill(await code());
      await button(page, "Turn on").click();
      await expect(page.getByText("The recovery codes you saved work now.")).toBeVisible();
      await follows(page, "on");

      await button(page, "Get new recovery codes").click();
      await page.getByLabel("I saved these").check();
      await follows(page, "new codes");
      await button(page, "Keep the old codes").click();
      await button(page, "Turn off the second step").click();
      await expect(button(page, "Keep it on")).toBeVisible();
      await follows(page, "turning off");

      // When nothing is known
      await page.route("**/api/auth/totp", (route) => route.abort());
      await page.goto("/me/security");
      await expect(button(page, "Check again")).toBeVisible({ timeout: 15_000 });
      await follows(page, "unsure");
      await page.unroute("**/api/auth/totp");

      // Signing in with it, and what the log says.
      await context.clearCookies();
      await signIn(page, email);
      await expect(page.getByLabel("Code from your authenticator app")).toBeVisible();
      await follows(page, "signing in");
      await enterSecondStep(page, recoveryCodes[0] ?? "");
      await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
      await page.goto("/audit");
      for (const sentence of [
        "A code was used to confirm that it's you.",
        "The second sign-in step was turned on.",
        "A recovery code was used.",
        "There was a sign-in from a new device.",
      ]) {
        await expect(page.getByText(sentence).first(), sentence).toBeVisible();
      }
      await expect(page.getByText("Something else happened")).toHaveCount(0);

      // The link in the email, for someone who is signed in nowhere.
      const link2 = await undoLink(email);
      const token = new URL(link2).hash.slice(1);
      const other = await browser.newContext({
        baseURL: WEB,
        colorScheme,
        extraHTTPHeaders: { "X-Forwarded-For": "10.99.0.3" },
      });
      const seen = await watch(other);
      const requests: Request[] = [];
      other.on("request", (request) => requests.push(request));
      const owner = await other.newPage();
      const page1 = await owner.goto(link2);
      expect(page1?.headers()).toMatchObject({
        "referrer-policy": "no-referrer",
        "content-security-policy": expect.stringMatching(
          /^default-src 'self'; script-src 'self' 'nonce-/,
        ),
      });
      await expect(button(owner, "This wasn't me: turn it off")).toBeVisible();
      await follows(owner, "undo");
      await button(owner, "This wasn't me: turn it off").click();
      await expect(owner.getByText("The second step is off, and every device")).toBeVisible();
      await follows(owner, "undone");
      await owner.getByRole("link", { name: "Sign in" }).click();
      await expect(owner.getByRole("heading", { name: "Welcome back" })).toBeVisible();
      const sent = await Promise.all(
        requests.map(async (req) => `${req.url()} ${JSON.stringify(await req.allHeaders())}`),
      );
      expect(sent.length).toBeGreaterThan(5);
      expect(sent.filter((request) => request.includes(token))).toEqual([]);
      expect(sent.filter((request) => request.includes('undo-second-step"'))).toEqual([]);
      await owner.goto(link2);
      await button(owner, "This wasn't me: turn it off").click();
      await expect(owner.getByText("This link doesn't work any more.")).toBeVisible();
      await follows(owner, "undo, ended");

      for (const { directive, blocked } of [...refused, ...seen.refused]) {
        expect(`${directive} ${blocked}`).toBe("nothing");
      }
      // Only the link to the authenticator app, once, because it was clicked above.
      expect(strangers([...urls, ...seen.urls], WEB)).toEqual([uri]);
      await signIn(owner, email);
      await expect(owner.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
      await owner.goto("/audit");
      await expect(
        owner.getByText("The second sign-in step was turned off with the link from our email."),
      ).toBeVisible();
      await other.close();
    });
  });
}
