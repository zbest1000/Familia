// What someone types stays while they look at other pages. It is only in the memory of the
// tab: never in browser storage, and never there for anyone else.

import { en } from "@familia/copy";
import { expect, type Page, type Route } from "@playwright/test";

import { WEB } from "../playwright.config";

import { answer, isNotAnswered, tap } from "./check-in";
import { at } from "./health";
import { control, signIn, signUp, signUpOnPages, test } from "./people";

// For the last test: see back-button.spec.ts.
test.use({
  channel: "chromium",
  launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"] },
});

const NOTE = "Zebra-striped dizziness";
const REASON = "Zebra clinic";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const place = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true });
const note = (page: Page) => page.getByLabel("Anything else (optional)");
const reason = (page: Page) => page.getByLabel("Reason / specialty (optional)");
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const homeOf = (page: Page, name: string) =>
  page.getByRole("heading", { name: `Hello, ${name}`, exact: true });

const checkIn = async (page: Page) => {
  await place(page, "Add").click();
  await page.getByRole("link", { name: /^Check-in/ }).click();
  await expect(note(page)).toBeVisible();
};
const packet = async (page: Page) => {
  await place(page, "Records").click();
  await page.getByRole("link", { name: /^Doctor packet/ }).click();
  await expect(reason(page)).toBeVisible();
};

/** Types into both forms, going from one to the other. */
async function typeBoth(page: Page): Promise<void> {
  await checkIn(page);
  await tap(page, "Pain", 7);
  await button(page, "Headache").click();
  await note(page).fill(NOTE);
  await packet(page);
  await reason(page).fill(REASON);
  await page.getByLabel("Medications", { exact: true }).uncheck();
}

/** Everything that the browser keeps for this site, as text. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const all: unknown[] = [{ ...localStorage }, { ...sessionStorage }, history.state];
    for (const { name = "" } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      all.push(name);
      for (const store of db.objectStoreNames) {
        all.push(
          await new Promise((resolve) => {
            const get = db.transaction(store).objectStore(store).getAll();
            get.onsuccess = () => resolve(get.result);
          }),
        );
      }
    }
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        all.push(request.url, await (await cache.match(request))?.text());
      }
    }
    return JSON.stringify(all) + document.cookie + location.href;
  });

/** Answers the browser's question before a page is closed, and says whether it came. */
function answerWith(page: Page, leave: boolean): { asked: number } {
  const seen = { asked: 0 };
  page.on("dialog", (dialog) => {
    expect(dialog.type()).toBe("beforeunload");
    seen.asked += 1;
    void (leave ? dialog.accept() : dialog.dismiss());
  });
  return seen;
}

test("typed text is still there after Home and back, and stored nowhere", async ({ page }) => {
  await signUp(page, "drafts-stay@example.com");
  await typeBoth(page);
  await place(page, "Home").click();
  await expect(homeOf(page, "Ada")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Zebra");
  // Also over Family, which has a layout of its own.
  await place(page, "Family").click();
  await expect(page.getByText("You're not in a family yet")).toBeVisible();

  await checkIn(page);
  await expect(note(page)).toHaveValue(NOTE);
  await expect(answer(page, "Pain", 7)).toBeChecked();
  await expect(button(page, "Headache")).toHaveAttribute("aria-pressed", "true");
  await packet(page);
  await expect(reason(page)).toHaveValue(REASON);
  await expect(page.getByLabel("Medications", { exact: true })).not.toBeChecked();
  expect(await stored(page)).not.toContain("Zebra");

  // The same with the browser's own Back button.
  await page.goBack();
  await page.goBack();
  await expect(note(page)).toHaveValue(NOTE);
});

test("what was saved is not there again", async ({ page }) => {
  await signUp(page, "drafts-saved@example.com");
  await typeBoth(page);
  const download = page.waitForEvent("download");
  await button(page, "Generate PDF").click();
  await download;
  await expect(reason(page)).toHaveValue("");
  // They left a part out.
  await expect(page.getByRole("status")).toHaveText(en["packet.madeIncomplete"]);
  await expect(page.getByRole("status")).toBeFocused();

  await checkIn(page);
  await button(page, "Save check-in").click();
  await expect(page.getByRole("heading", { name: "Saved" })).toBeFocused();
  await checkIn(page);
  await expect(note(page)).toHaveValue("");
  await isNotAnswered(page, "Pain");
  await expect(button(page, "Headache")).toHaveAttribute("aria-pressed", "false");
  // Nothing is left to lose, so the browser doesn't ask.
  const { asked } = answerWith(page, true);
  await page.reload();
  expect(asked).toBe(0);
});

test("a check-in that is saved while they are on another page is not there again", async ({
  page,
}) => {
  const email = "drafts-late@example.com";
  await signUp(page, email);
  await checkIn(page);
  await note(page).fill(NOTE);
  let answer = () => {};
  const wait = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/health/check-ins", async (route) => {
    await wait;
    await route.continue();
  });
  await button(page, "Save check-in").click();
  await place(page, "Home").click();
  await expect(homeOf(page, "Ada")).toBeVisible();
  const saved = page.waitForResponse("**/api/health/check-ins");
  answer();
  await saved;
  await expect(async () => {
    await checkIn(page);
    await expect(note(page)).toHaveValue("", { timeout: 500 });
  }).toPass();
  expect(JSON.parse(await control("records", email))).toMatchObject({ checkIns: [NOTE] });
});

test("closing or reloading the tab asks first, while something is typed", async ({ page }) => {
  await signUp(page, "drafts-ask@example.com");
  await checkIn(page);
  const seen = answerWith(page, false);
  await page.reload();
  expect(seen.asked).toBe(0);

  await note(page).fill(NOTE);
  await place(page, "Home").click();
  await expect(homeOf(page, "Ada")).toBeVisible();
  // They stay, and so does the text. Playwright takes it for a failed reload.
  await page.reload({ timeout: 2_000 }).catch(() => {});
  expect(seen.asked).toBe(1);
  await checkIn(page);
  await expect(note(page)).toHaveValue(NOTE);

  // Taken out again, there is nothing to ask about.
  await note(page).fill("");
  await page.reload();
  expect(seen.asked).toBe(1);
});

test("after signing out, nothing is there for the next person", async ({ page, browser }) => {
  const elsewhere = await browser.newPage({ baseURL: WEB });
  await signUp(elsewhere, "drafts-bob@example.com", "Bob");
  await elsewhere.close();
  await signUp(page, "drafts-ada@example.com");
  const seen = answerWith(page, false);
  await typeBoth(page);
  await place(page, "Me").click();
  await button(page, "Sign out").click();
  // Without a question: it would keep the page there for whoever comes next.
  await expect(page).toHaveURL(`${WEB}/signin`);
  expect(seen.asked).toBe(0);

  await signIn(page, "drafts-bob@example.com");
  await expect(homeOf(page, "Bob")).toBeVisible();
  await checkIn(page);
  await expect(note(page)).toHaveValue("");
  await packet(page);
  await expect(reason(page)).toHaveValue("");
  await expect(page.getByLabel("Medications", { exact: true })).toBeChecked();
  // Nor with the Back button, through everything that this tab has shown.
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => history.back()).catch(() => {});
    await page.waitForTimeout(150);
    expect(await page.content()).not.toContain("Zebra");
    const typed = await page
      .locator("input, textarea")
      .evaluateAll((fields) => fields.map((el) => (el as HTMLInputElement).value).join());
    expect(typed).not.toContain("Zebra");
  }
});

test("a session that ended takes the text along, wherever the person is", async ({ page }) => {
  const email = "drafts-ended@example.com";
  await signUp(page, email);
  const seen = answerWith(page, false);
  await typeBoth(page);
  // The last request of that page. Later, it would be the one to find out.
  const news = page.waitForResponse("**/api/families");
  await place(page, "Me").click();
  await news;
  await expect(button(page, "Sign out")).toBeVisible();
  // Or a request of this page finds out first, and it leaves before the press below.
  await page.waitForLoadState("networkidle");
  await page.context().clearCookies();
  await place(page, "Home").click();
  await expect(page).toHaveURL(/\/signin\?/);
  expect(seen.asked).toBe(0);
  await signIn(page, email);
  await checkIn(page);
  await expect(note(page)).toHaveValue("");
});

test("someone else in another tab: the text is gone from every page", async ({ page, context }) => {
  await signUp(page, "drafts-tab-ada@example.com");
  await typeBoth(page);
  await place(page, "Home").click();
  await expect(homeOf(page, "Ada")).toBeVisible();
  const other = await context.newPage();
  await signUpOnPages(other, "drafts-tab-bob@example.com", "Bob");
  await expect(
    page.getByRole("heading", { name: "Someone else is signed in on this browser now" }),
  ).toBeVisible();
  const seen = answerWith(page, false);
  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(homeOf(page, "Bob")).toBeVisible();
  expect(seen.asked).toBe(0);
  await checkIn(page);
  await expect(note(page)).toHaveValue("");
});

test("the same person again in another tab finds the text on every page", async ({
  page,
  context,
}) => {
  const email = "drafts-same@example.com";
  await signUp(page, email);
  await typeBoth(page);
  const other = await context.newPage();
  await signIn(other, email);
  await page.bringToFront();
  await expect(reason(page)).toHaveValue(REASON);
  await checkIn(page);
  await expect(note(page)).toHaveValue(NOTE);
});

test.describe("the health questions after signing up", () => {
  const female = (page: Page) => page.getByLabel("Female");
  const start = async (page: Page) => {
    await page.getByRole("link", { name: "Go on", exact: true }).click();
    await at(page, 1);
  };
  /** Answers one, without saving it, and goes Back to Home with the browser. */
  async function answerAndGoBack(page: Page, email: string): Promise<void> {
    await signUp(page, email);
    await start(page);
    await female(page).check();
    await page.goBack();
    await expect(homeOf(page, "Ada")).toBeVisible();
  }

  test("Back to Home keeps an answer, and closing the tab asks", async ({ page }) => {
    await answerAndGoBack(page, "drafts-questions@example.com");
    const seen = answerWith(page, false);
    await page.reload({ timeout: 2_000 }).catch(() => {});
    expect(seen.asked).toBe(1);
    await page.goForward();
    await at(page, 1);
    await expect(female(page)).toBeChecked();
    // Nor is it lost on the way over other pages.
    await page.goBack();
    await place(page, "Records").click();
    await place(page, "Home").click();
    await start(page);
    await expect(female(page)).toBeChecked();
  });

  test("the bar isn't there, and is again on Home", async ({ page }) => {
    await signUp(page, "drafts-no-bar@example.com");
    const bar = page.getByRole("navigation", { name: "Main" });
    await expect(bar).toBeVisible();
    await start(page);
    await expect(bar).toHaveCount(0);
    await page.goBack();
    await expect(bar).toBeVisible();
  });

  test("signing out takes an answer along", async ({ page }) => {
    const email = "drafts-questions-out@example.com";
    await answerAndGoBack(page, email);
    const seen = answerWith(page, false);
    await button(page, "Sign out").click();
    await expect(page).toHaveURL(`${WEB}/signin`);
    expect(seen.asked).toBe(0);
    // Not even for the same person: it was over.
    await signIn(page, email);
    await start(page);
    await expect(female(page)).not.toBeChecked();
  });

  test("a session that ended takes an answer along", async ({ page }) => {
    const email = "drafts-questions-ended@example.com";
    await answerAndGoBack(page, email);
    const seen = answerWith(page, false);
    await page.waitForLoadState("networkidle");
    await page.context().clearCookies();
    await page.goForward();
    await expect(page).toHaveURL(/\/signin\?/);
    expect(seen.asked).toBe(0);
    await signIn(page, email);
    await start(page);
    await expect(female(page)).not.toBeChecked();
  });

  test("someone else in another tab gets no answer of theirs", async ({ page, context }) => {
    await answerAndGoBack(page, "drafts-questions-ada@example.com");
    const other = await context.newPage();
    await signUpOnPages(other, "drafts-questions-bob@example.com", "Bob");
    await page.getByRole("link", { name: "Go to the home page" }).click();
    await expect(homeOf(page, "Bob")).toBeVisible();
    // Bob has seen the first screen on the way.
    await page.getByRole("link", { name: "Go on", exact: true }).click();
    await at(page, 2);
    await page.getByRole("link", { name: "Back", exact: true }).click();
    await at(page, 1);
    await expect(female(page)).not.toBeChecked();
  });
});

test("without a connection, Save says so and the text stays", async ({ page, context }) => {
  await signUp(page, "drafts-offline@example.com");
  await checkIn(page);
  await note(page).fill(NOTE);
  await context.setOffline(true);
  await button(page, "Save check-in").click();
  await expect(alert(page)).toHaveText(
    "You're offline, and this needs a connection. What you typed is still here. Try again when you're back online.",
  );
  await expect(note(page)).toHaveValue(NOTE);
  await context.setOffline(false);

  await packet(page);
  await reason(page).fill(REASON);
  await context.setOffline(true);
  await button(page, "Generate PDF").click();
  await expect(alert(page)).toContainText("You're offline");
  await expect(reason(page)).toHaveValue(REASON);
  await context.setOffline(false);
  await checkIn(page);
  await button(page, "Save check-in").click();
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
});

test("another page without a connection: the browser asks before the text is lost", async ({
  page,
  context,
}) => {
  await signUp(page, "drafts-offline-link@example.com");
  await checkIn(page);
  await note(page).fill(NOTE);
  const seen = answerWith(page, false);
  await context.setOffline(true);
  await page.getByRole("navigation").getByRole("link", { name: "Me", exact: true }).click();
  await expect.poll(() => seen.asked).toBe(1);
  // They stay. The text is there, and can be saved once there is a connection.
  await expect(note(page)).toHaveValue(NOTE);
  await context.setOffline(false);
  await button(page, "Save check-in").click();
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
  await page.getByRole("link", { name: "Go home" }).click();
  await expect(homeOf(page, "Ada")).toBeVisible();
  expect(seen.asked).toBe(1);
});

test.describe("a page that the browser keeps for the Back button", () => {
  test("comes back without the text", async ({ page }) => {
    await page.route("**/*", async (route) => {
      if (route.request().resourceType() !== "document") return route.fallback();
      const response = await route.fetch({ maxRedirects: 0 });
      const { "cache-control": _, ...headers } = response.headers();
      await route.fulfill({ response, headers });
    });
    await signUp(page, "drafts-cache@example.com");
    await typeBoth(page);
    await page.evaluate(() => {
      window.addEventListener("pageshow", (e) => {
        const fields = [...document.querySelectorAll("input, textarea")];
        const typed = fields.map((el) => (el as HTMLInputElement).value).join();
        console.info(`seen: ${e.persisted} ${document.body.innerText} ${typed}`);
      });
    });
    answerWith(page, true);
    await page.goto("/signin?away");
    const said = page.waitForEvent("console", (message) => message.text().startsWith("seen: "));
    await page.evaluate(() => setTimeout(() => history.back()));
    const seen = (await said).text();
    expect(seen).toContain("seen: true");
    expect(seen).not.toContain("Zebra");
    // The same person finds the page, and nothing in it.
    await expect(reason(page)).toHaveValue("");
    await checkIn(page);
    await expect(note(page)).toHaveValue("");
  });
});

test("offline, whoever chooses to stay keeps the page, however often they try to leave", async ({
  page,
  context,
}) => {
  await signUp(page, "drafts-stay-often@example.com");
  let asked = 0;
  page.on("dialog", (dialog) => {
    asked++;
    void dialog.dismiss();
  });
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Add", exact: true }).click();
  // Whether Next.js drew an empty page depended on the moment, so on a slow phone and often.
  const phone = await context.newCDPSession(page);
  await phone.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await page.getByRole("link", { name: /^Check-in/ }).click();
  const note = page.getByLabel("Anything else (optional)");
  await note.fill("Zebra");
  await context.setOffline(true);
  for (let i = 1; i <= 16; i++) {
    const name = ["Me", "Records", "Family", "Add"][i % 4] ?? "";
    await nav.getByRole("link", { name, exact: true }).click();
    await expect.poll(() => asked, { message: `${i}: ${name}` }).toBe(i);
    await expect(note, `${i}: ${name}`).toHaveValue("Zebra");
    await expect(page).toHaveURL(`${WEB}/checkin`);
  }
  // With the connection back, the same links work, and what was typed is still there.
  await context.setOffline(false);
  await nav.getByRole("link", { name: "Me", exact: true }).click();
  await expect(page).toHaveURL(`${WEB}/me`);
  await nav.getByRole("link", { name: "Add", exact: true }).click();
  await page.getByRole("link", { name: /^Check-in/ }).click();
  await expect(note).toHaveValue("Zebra");
});

for (const [what, fail] of [
  ["the connection breaks", (route: Route) => route.abort()],
  ["the server is being restarted", (route: Route) => route.fulfill({ status: 502, body: "" })],
] as const) {
  test(`staying when ${what}: the links work again afterwards, without another question`, async ({
    page,
  }) => {
    await signUp(page, `drafts-${what.replaceAll(" ", "-")}@example.com`);
    await page.reload();
    await checkIn(page);
    await note(page).fill(NOTE);
    const seen = answerWith(page, false);
    // The browser still says that it is online. Also what a page is fetched for in advance fails.
    await page.route(/_rsc=/, fail);
    for (const name of ["Me", "Me", "Home"]) {
      const before = seen.asked;
      await place(page, name).click();
      await expect.poll(() => seen.asked).toBe(before + 1);
      await expect(note(page)).toHaveValue(NOTE);
    }
    await page.unroute(/_rsc=/);
    // Home is the page that was loaded as a whole.
    for (const [name, path] of [
      ["Home", "/home"],
      ["Me", "/me"],
    ] as const) {
      await place(page, name).click();
      await expect(page).toHaveURL(`${WEB}${path}`);
      await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
    }
    expect(seen.asked).toBe(3);
    await checkIn(page);
    await expect(note(page)).toHaveValue(NOTE);
  });
}

test("a page that fails after they went on to another one does not pull them back", async ({
  page,
}) => {
  await signUp(page, "drafts-late-failure@example.com");
  await checkIn(page);
  await note(page).fill(NOTE);
  const seen = answerWith(page, false);
  const held: Route[] = [];
  await page.route(/\/me\?_rsc=/, (route) =>
    route.request().headers()["next-router-prefetch"] ? route.continue() : void held.push(route),
  );
  await place(page, "Me").click();
  await expect.poll(() => held.length).toBe(1);
  await place(page, "Home").click();
  await expect(homeOf(page, "Ada")).toBeVisible();
  await held[0]?.abort();
  // One more round trip, by when it would have asked.
  await checkIn(page);
  await expect(note(page)).toHaveValue(NOTE);
  expect(seen.asked).toBe(0);
});

test("Back to a page that has to be fetched again, offline: the text stays", async ({
  page,
  context,
}) => {
  await signUp(page, "drafts-back-offline@example.com");
  await checkIn(page);
  await page.reload();
  await note(page).fill(NOTE);
  const seen = answerWith(page, false);
  await context.setOffline(true);
  await page.evaluate(() => history.back());
  await expect.poll(() => seen.asked).toBe(1);
  await expect(note(page)).toHaveValue(NOTE);
  await expect(page).toHaveURL(`${WEB}/checkin`);
  await context.setOffline(false);
  await button(page, "Save check-in").click();
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
});
