// The second step when an answer from the API gets lost: the change was made, but
// the page does not hear it. The page says how things are only if it knows, from an
// answer or from a status that it loaded afterwards. It never leaves someone locked
// out, or trusting codes that do not work.

import { randomUUID } from "node:crypto";

import { APP_NAME } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import {
  control,
  enterSecondStep,
  signIn,
  signUp,
  startSetup,
  test,
  turnOn,
  appCode,
} from "./people";

type Lost = "answer" | "request" | "nothing";

/** Until `page.unrouteAll()`. Repeats of a request are lost too. */
async function lose(page: Page, name: string, lost: Lost, status: "works" | "lost") {
  const [method, path] = name.split(" ");
  await page.route("**/api/auth/totp**", async (route) => {
    const request = route.request();
    const isIt = request.method() === method && request.url().endsWith(path ?? "");
    if (request.method() === "GET") {
      return status === "lost" ? route.abort() : route.fallback();
    }
    if (!isIt || lost === "nothing") return route.fallback();
    if (lost === "answer") await route.fetch();
    await route.abort();
  });
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const turnOnButton = (page: Page) => button(page, "Turn on");
const says = (page: Page) => page.getByRole("main");
const SLOW = { timeout: 15_000 }; // reading the status is tried three times

const NOW_ON = "The recovery codes you saved work now.";
const IS_ON = "The second step is on, since";
const IS_OFF = "The second step is off.";
const NO_ANSWER = "We got no answer";
const NO_ANSWER_CODES = "Keep both the old ones and the new ones.";
const UNSURE = "We can't tell right now if the second step is on.";
const UNSURE_CODES = "We can't tell right now which recovery codes work.";
const NEW_WORK = "Your new recovery codes work now.";
const OLD_WORK = "Your old recovery codes still work.";
const FAILED = "That didn't work.";

async function signsInWith(page: Page, email: string, code = ""): Promise<void> {
  await page.context().clearCookies();
  await signIn(page, email);
  await enterSecondStep(page, code);
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
}

type Case = {
  request: string;
  /** Up to and including the click that sends the request. */
  act: (page: Page, email: string) => Promise<unknown>;
  /** What the page says, by what was lost: the answer, or the request. */
  known: Record<"answer" | "request", string>;
  /** What is true in the end, if the request arrived and if it did not. */
  truth: [string, string];
  /** What it says when the status is lost too. */
  unknown: string;
  /** What it says after a success, without a status. */
  success: string;
  /** What contradicts it. */
  never?: { success: string };
  /** From not knowing to asking the API again. */
  then?: (page: Page) => Promise<void>;
};

async function openCodes(page: Page, email: string) {
  await turnOn(page, email);
  await button(page, "Get new recovery codes").click();
  await page.getByLabel("I saved these").check();
}

const checkAgain = (page: Page) => button(page, "Check again").click();

const CASES: Record<string, Case> = {
  "starting a setup": {
    request: "POST /setup",
    act: async (page) => {
      await page.goto("/me/security");
      return button(page, "Set up the second step");
    },
    known: { answer: FAILED, request: FAILED },
    truth: [IS_OFF, IS_OFF],
    unknown: UNSURE,
    success: `1. Add ${APP_NAME} to your app`,
  },
  "turning it on": {
    request: "POST /confirm",
    act: async (page, email) => {
      await startSetup(page, email);
      return turnOnButton(page);
    },
    known: { answer: NOW_ON, request: "is still off" },
    truth: [NOW_ON, IS_OFF],
    unknown: NO_ANSWER,
    success: NOW_ON,
    never: { success: IS_OFF },
    then: (page) => button(page, "Cancel").click(),
  },
  "making new codes": {
    request: "POST /recovery-codes",
    act: async (page, email) => {
      await turnOn(page, email);
      return button(page, "Get new recovery codes");
    },
    known: { answer: FAILED, request: FAILED },
    truth: [IS_ON, IS_ON],
    unknown: UNSURE,
    success: "Your new recovery codes",
  },
  "using new codes": {
    request: "POST /recovery-codes/use",
    act: async (page, email) => {
      await openCodes(page, email);
      return button(page, "Use these codes");
    },
    known: { answer: NEW_WORK, request: "Your old codes still work" },
    truth: [NEW_WORK, OLD_WORK],
    unknown: NO_ANSWER_CODES,
    success: NEW_WORK,
    then: (page) => button(page, "Keep the old codes").click(),
  },
  "turning it off": {
    request: "DELETE /totp",
    act: async (page, email) => {
      await turnOn(page, email);
      await button(page, "Turn off the second step").click();
      return button(page, "Turn off");
    },
    known: { answer: IS_OFF, request: "is still on" },
    truth: [IS_OFF, IS_ON],
    unknown: UNSURE,
    success: IS_OFF,
    never: { success: IS_ON },
  },
};

for (const [name, it] of Object.entries(CASES)) {
  test.describe(name, () => {
    async function start(page: Page, lost: Lost, status: "works" | "lost") {
      const email = `lost-${randomUUID()}@example.com`;
      await signUp(page, email);
      const send = (await it.act(page, email)) as ReturnType<typeof button>;
      await expect(send).toBeEnabled();
      await lose(page, it.request, lost, status);
      await send.click();
    }

    for (const lost of ["answer", "request"] as const) {
      test(`says how it is when the ${lost} is lost`, async ({ page }) => {
        await start(page, lost, "works");
        await expect(says(page)).toContainText(
          lost === "answer" ? it.known.answer : it.known.request,
          SLOW,
        );
      });

      test(`says that it does not know when the ${lost} and the status are lost`, async ({
        page,
      }) => {
        await start(page, lost, "lost");
        await expect(says(page)).toContainText(it.unknown, SLOW);
        for (const claim of [IS_ON, IS_OFF, "still work", "codes left", "Nothing changes"]) {
          await expect(says(page)).not.toContainText(claim);
        }
        // Leaving does not make it any surer.
        if (it.then) {
          await it.then(page);
          await expect(says(page)).toContainText("We can't tell right now", SLOW);
          for (const claim of [IS_ON, IS_OFF, "still work", "codes left"]) {
            await expect(says(page)).not.toContainText(claim);
          }
        }
        await checkAgain(page);
        await expect(says(page)).toContainText("Still no answer.", SLOW);
        await expect(button(page, "Check again")).toBeFocused();
        await page.unrouteAll();
        await checkAgain(page);
        const [arrived, not] = it.truth;
        await expect(says(page)).toContainText(lost === "answer" ? arrived : not);
        await expect(button(page, "Check again")).toHaveCount(0);
      });
    }

    test("does not contradict a success when the status is lost", async ({ page }) => {
      await start(page, "nothing", "lost");
      await expect(says(page)).toContainText(it.success);
      await page.waitForTimeout(500);
      if (it.never) await expect(says(page)).not.toContainText(it.never.success);
    });
  });
}

for (const lost of ["answer", "request"] as const) {
  test(`confirming that it is you when the ${lost} is lost`, async ({ page }) => {
    const email = `fresh-${lost}@example.com`;
    await signUp(page, email);
    await control("not-fresh", email);
    await page.goto("/me/security");
    await button(page, "Set up the second step").click();
    const dialog = page.getByRole("dialog");
    const cut = (path: string) =>
      page.route(`**/api/auth/${path}`, async (route) => {
        if (lost === "answer") await route.fetch();
        await route.abort();
      });

    await cut("fresh/start");
    await dialog.getByRole("button", { name: "Email me a code" }).click();
    await expect(dialog.getByRole("alert")).toContainText("We don't know if the email was sent.");
    await page.unrouteAll();
    await dialog.getByRole("button", { name: "Email me a code" }).click();
    await expect(dialog.getByRole("textbox")).toBeVisible();
    const code = await control("code", email);

    await cut("fresh");
    await dialog.getByRole("textbox").fill(code);
    await dialog.getByRole("button", { name: "Confirm" }).click();
    await expect(dialog.getByRole("alert")).toContainText(
      "We don't know if that code went through.",
    );
    await expect(dialog.getByRole("alert")).toContainText("use a new code");
  });
}

test("the codes that the page says work do work", async ({ page }) => {
  const email = "lost-then-in@example.com";
  await signUp(page, email);
  const { recoveryCodes } = await startSetup(page, email);
  await lose(page, "POST /confirm", "answer", "works");
  await turnOnButton(page).click();
  await expect(says(page)).toContainText(NOW_ON);
  await signsInWith(page, email, recoveryCodes[0]);
});

test("unsure which codes work: says to keep both, and then which ones do", async ({ page }) => {
  const email = "keep-both@example.com";
  await signUp(page, email);
  await openCodes(page, email);
  const [fresh] = await page.getByRole("listitem").allTextContents();
  await lose(page, "POST /recovery-codes/use", "answer", "lost");
  await button(page, "Use these codes").click();
  await expect(says(page)).toContainText(NO_ANSWER, SLOW);

  // The API is back, so leaving finds out that the new ones are in use.
  await page.unrouteAll();
  await button(page, "Keep the old codes").click();
  await expect(says(page)).toContainText(NEW_WORK);
  await signsInWith(page, email, fresh);
});

test("leaving new codes while there is no status says to keep both", async ({ page }) => {
  const email = "leave-both@example.com";
  await signUp(page, email);
  await openCodes(page, email);
  await lose(page, "GET ", "nothing", "lost");
  await button(page, "Keep the old codes").click();
  await expect(says(page)).toContainText(UNSURE_CODES, SLOW);
  await expect(says(page)).toContainText("keep both the old ones and the new ones");
});

test("two tabs: says that the codes from before do not work either", async ({ page }) => {
  const email = "two-tab-codes@example.com";
  await signUp(page, email);
  await openCodes(page, email);
  const other = await page.context().newPage();
  await other.goto("/me/security");
  await button(other, "Get new recovery codes").click();
  await other.getByLabel("I saved these").check();
  await button(other, "Use these codes").click();
  await expect(says(other)).toContainText(NEW_WORK);

  await button(page, "Use these codes").click();
  await expect(says(page)).toContainText("Your recovery codes were replaced in another tab");
  await expect(says(page)).not.toContainText("still work");

  // The same for someone who changes their mind.
  await button(page, "Get new recovery codes").click();
  await button(other, "Get new recovery codes").click();
  await other.getByLabel("I saved these").check();
  await button(other, "Use these codes").click();
  await expect(says(other)).toContainText(NEW_WORK);
  await button(page, "Keep the old codes").click();
  await expect(says(page)).toContainText("Your recovery codes were replaced in another tab");
});

test("a lost turn-off after other codes were made says both", async ({ page }) => {
  const email = "off-and-codes@example.com";
  await signUp(page, email);
  await turnOn(page, email);
  const other = await page.context().newPage();
  await other.goto("/me/security");
  await button(other, "Get new recovery codes").click();
  await other.getByLabel("I saved these").check();
  await button(other, "Use these codes").click();
  await expect(says(other)).toContainText(NEW_WORK);

  await button(page, "Turn off the second step").click();
  await lose(page, "DELETE /totp", "request", "works");
  await button(page, "Turn off").click();
  const status = page.getByRole("status").first();
  await expect(status).toContainText("the second step is still on", SLOW);
  await expect(status).toContainText("Your recovery codes were replaced in another tab");
});

test("after five wrong codes: says that the saved codes are of no use", async ({ page }) => {
  const email = "five-wrong@example.com";
  await signUp(page, email);
  const { secret } = await startSetup(page, email);
  const right = await appCode(email, secret);
  for (let i = 0; i < 5; i++) {
    await page.getByLabel("Six-digit code").fill(right === "000000" ? "111111" : "000000");
    await turnOnButton(page).click();
    if (i < 4) await expect(page.getByLabel("Six-digit code")).toHaveValue("");
  }
  await expect(says(page)).toContainText("The recovery codes from it won't work");
  await expect(says(page)).toContainText("save the new codes");
});

test("two tabs: the one that lost never tells anyone to delete an app entry", async ({ page }) => {
  const email = "two-tabs@example.com";
  await signUp(page, email);
  const other = await page.context().newPage();
  await startSetup(page, email);
  await startSetup(other, email);

  await turnOnButton(page).click();
  const status = page.getByRole("status").first();
  await expect(status).toContainText("This setup has ended, and the second step is still off.");
  await expect(status).not.toContainText(/remove|delete/i);

  await startSetup(page, email); // ends the setup in the other tab
  await turnOnButton(page).click();
  await expect(says(page)).toContainText(NOW_ON);
  await turnOnButton(other).click();
  await expect(
    other.getByText("The second step is on, but not with the recovery codes from this page."),
  ).toBeVisible();
  await expect(other.getByRole("status").first()).not.toContainText(/remove|delete/i);
});

test("leaving before the last step leaves it off", async ({ page }) => {
  const email = "left@example.com";
  await signUp(page, email);
  await startSetup(page, email);
  await page.goto("/home");
  await page.goto("/me/security");
  await expect(page.getByText("The second step is off.")).toBeVisible();
  await page.context().clearCookies();
  await signIn(page, email);
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
});
