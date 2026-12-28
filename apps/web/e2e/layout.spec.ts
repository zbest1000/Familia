// One layout for every page behind sign-in: five places, at the bottom on a phone and at
// the side on a wide screen. Going from one to the other doesn't load a new page.

import { expect, type Page } from "@playwright/test";

import { NO_FAMILY_WEB, WEB } from "../playwright.config";

import { hardToRead } from "./contrast";
import { SIGNED_IN, SIGNED_IN_FAMILY } from "./pages";
import { control, fromPage, signIn, signUp, test } from "./people";
import { addRecords } from "./records";

const PHONE = { width: 375, height: 800 };

const bar = (page: Page) => page.getByRole("navigation", { name: "Main" });
const place = (page: Page, name: string) => bar(page).getByRole("link", { name, exact: true });
const title = (page: Page, name: string | RegExp) => page.getByRole("heading", { level: 1, name });

/** Goes there with the bar, and waits for the page. */
async function goTo(page: Page, name: string, heading: string | RegExp = name): Promise<void> {
  await place(page, name).click();
  await expect(title(page, heading)).toBeVisible();
}

for (const [family, site, names] of [
  ["on", WEB, ["Home", "Records", "Add", "Family", "Me"]],
  ["off", NO_FAMILY_WEB, ["Home", "Records", "Add", "Me"]],
] as const) {
  test.describe(`with family features ${family}`, () => {
    test.use({ baseURL: site });

    test("the bar on a phone and the sidebar have the same places", async ({ page }) => {
      await page.setViewportSize(PHONE);
      await signUp(page, "places@example.com");
      await expect(page.getByRole("navigation")).toHaveCount(1);
      await expect(bar(page).getByRole("link")).toHaveText([...names]);
      const below = await bar(page).boundingBox();
      expect(below).toMatchObject({ x: 0, width: 375 });
      expect((below?.y ?? 0) + (below?.height ?? 0)).toBe(800);

      await page.setViewportSize({ width: 767, height: 800 });
      expect((await bar(page).boundingBox())?.width).toBe(767);
      for (const width of [768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await expect(bar(page).getByRole("link")).toHaveText([...names]);
        const side = await bar(page).boundingBox();
        expect(side?.x).toBe(0);
        expect(side?.width).toBeLessThan(250);
        const main = await page.getByRole("main").boundingBox();
        expect(main?.x).toBeGreaterThanOrEqual(side?.width ?? Infinity);
      }
    });
  });
}

test("every place opens, and says which one it is", async ({ page }) => {
  await signUp(page, "opens@example.com");
  await page.evaluate(() => Object.assign(window, { samePage: true }));
  for (const [name, path, heading] of [
    ["Records", "/records", "Records"],
    ["Add", "/add", "Add"],
    ["Family", "/family", "Family"],
    ["Me", "/me", "Me"],
    ["Home", "/home", "Hello, Ada"],
  ] as const) {
    await goTo(page, name, heading);
    await expect(page).toHaveURL(`${WEB}${path}`);
    await expect(page).toHaveTitle(new RegExp(`^${name} · `));
    await expect(bar(page).locator("[aria-current]")).toHaveText([name]);
    await expect(place(page, name)).toHaveAttribute("aria-current", "page");
  }
  // Nothing of it loaded a new page, or what someone typed would be gone.
  expect(await page.evaluate(() => "samePage" in window)).toBe(true);

  // A page inside a place belongs to it, but is not the page that the link leads to.
  for (const [path, name] of [
    ["/records/visits", "Records"],
    ["/records/visits/new", "Records"],
    ["/records/results", "Records"],
    ["/records/documents", "Records"],
    ["/records/check-ins", "Records"],
    ["/packet", "Records"],
    ["/checkin", "Add"],
    ["/inbox", "Family"],
    ["/me/profile", "Me"],
    ["/me/security", "Me"],
    ["/audit", "Me"],
  ] as const) {
    await page.goto(path);
    await expect(bar(page).locator("[aria-current]"), path).toHaveText([name]);
    await expect(place(page, name), path).toHaveAttribute("aria-current", "true");
  }
});

test("by keyboard, the focus goes to the heading of the new page", async ({ page }) => {
  await signUp(page, "by-keyboard@example.com");
  await addRecords(page);
  for (const [name, heading] of [
    ["Records", "Records"],
    ["Family", "Family"],
    ["Me", "Me"],
    ["Home", "Hello, Ada"],
  ] as const) {
    await place(page, name).focus();
    await page.keyboard.press("Enter");
    await expect(title(page, heading)).toBeFocused();
  }
  // Still there after the page has loaded its records.
  await expect(page.getByRole("link", { name: "Medications 1 now" })).toBeVisible();
  await expect(title(page, "Hello, Ada")).toBeFocused();

  // The same for a link in the page, and for the Back button.
  await page.getByRole("link", { name: "Medications 1 now" }).focus();
  await page.keyboard.press("Enter");
  await expect(title(page, "Medications")).toBeFocused();
  await expect(page.getByText("Levothyroxine")).toBeVisible();
  await expect(title(page, "Medications")).toBeFocused();
  await page.goBack();
  await expect(title(page, "Hello, Ada")).toBeFocused();
});

test("Records, Add and Home lead to what there is today", async ({ page }) => {
  await signUp(page, "leads-to@example.com");
  await addRecords(page);
  const main = page.getByRole("main");
  await goTo(page, "Records");
  for (const [name, path] of [
    [/^Conditions/, "/records/conditions"],
    [/^Medications/, "/records/medications"],
    [/^Allergies/, "/records/allergies"],
    [/^Vaccines/, "/records/vaccines"],
    [/^Visits/, "/records/visits"],
    [/^Lab results/, "/records/results"],
    [/^Measurements/, "/records/measurements"],
    [/^Past check-ins/, "/records/check-ins"],
    [/^Documents/, "/records/documents"],
    [/^Care team/, "/records/care-team"],
    [/^Insurance/, "/records/insurance"],
    [/^Timeline/, "/records/timeline"],
    [/^Today's medications/, "/records/doses"],
    [/^Connect a health system/, "/records/connect"],
    [/^Doctor packet/, "/packet"],
  ] as const) {
    await expect(main.getByRole("link", { name })).toHaveAttribute("href", path);
  }
  await expect(main.getByRole("link")).toHaveCount(15);

  await goTo(page, "Add");
  await expect(main.getByRole("link")).toHaveCount(11);
  await expect(main.getByRole("link", { name: /^Period calendar/ })).toHaveAttribute(
    "href",
    "/cycle",
  );
  await expect(main.getByRole("link", { name: /^Check-in/ })).toHaveAttribute("href", "/checkin");
  await expect(main.getByRole("link", { name: /^Document/ })).toHaveAttribute(
    "href",
    "/records/documents",
  );
  for (const [name, heading] of [
    [/^Condition/, "Add a condition"],
    [/^Medication/, "Add a medication"],
    [/^Allergy/, "Add an allergy"],
    [/^Vaccine/, "Add a vaccine"],
    [/^Visit/, "Add a visit"],
    [/^Measurement/, "Add a measurement"],
    [/^Insurance/, "Add an insurance plan"],
    [/^Lab result/, "Add a lab result"],
  ] as const) {
    await main.getByRole("link", { name }).click();
    await expect(title(page, heading)).toBeFocused();
    await goTo(page, "Add");
  }

  // Counts of what is current, also a condition in remission, and no names.
  await goTo(page, "Home", "Hello, Ada");
  await expect(main.getByRole("heading", { name: "My health" })).toBeVisible();
  for (const [name, path] of [
    ["Conditions 2 now", "/records/conditions"],
    ["Medications 1 now", "/records/medications"],
    ["Allergies Nothing yet", "/records/allergies"],
    ["Vaccines Nothing yet", "/records/vaccines"],
    ["Visits Nothing yet", "/records/visits"],
    ["Lab results Nothing yet", "/records/results"],
  ] as const) {
    await expect(main.getByRole("link", { name })).toHaveAttribute("href", path);
  }
  await expect(main).not.toContainText(/Levothyroxine|Ibuprofen|Asthma|Anemia/);
  await expect(main.getByRole("link", { name: "Start a check-in" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Open Family" })).toBeVisible();
});

const PAGES = [...SIGNED_IN, ...SIGNED_IN_FAMILY];

for (const [text, width] of [
  ["100%", 375],
  ["200%", 375],
  ["200%", 320],
  ["100%", 1280],
  ["200%", 1280],
] as const) {
  test(`at ${width} px with text at ${text}, the bar covers nothing`, async ({ page }, {
    testId,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 800 });
    await signUp(page, `covers-${testId}@example.com`);
    await addRecords(page);
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByText("Loading…")).toHaveCount(0);
      const wrong = await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
        const found: string[] = [];
        const nav = document.querySelector("nav");
        const links = [...(nav?.querySelectorAll("a") ?? [])];
        const boxes = links.map((link) => link.getBoundingClientRect());
        for (const [i, a] of boxes.entries()) {
          const link = links[i];
          if (link && link.scrollWidth > link.clientWidth) found.push(`${link.textContent} is cut`);
          if (a.height < 44 || a.width < 44) found.push(`${link?.textContent} is small`);
          for (const b of boxes.slice(i + 1)) {
            if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
              found.push("two links overlap");
            }
          }
        }
        if (document.documentElement.scrollWidth > window.innerWidth) found.push("too wide");
        // At the end of the page, its last words are above the bar or beside it.
        window.scrollTo(0, document.documentElement.scrollHeight);
        const main = document.querySelector("main")?.getBoundingClientRect();
        const at = nav?.getBoundingClientRect();
        if (!main || !at) return [...found, "no page or no bar"];
        if (main.bottom > at.top + 1 && main.left < at.right - 1) found.push("covers the page");
        return found;
      }, text);
      expect(wrong, path).toEqual([]);
    }
  });
}

test("what has the keyboard's focus is never behind the bar", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await signUp(page, "behind@example.com");
  await page.goto("/checkin");
  for (const size of ["100%", "200%"]) {
    await page.evaluate((fontSize) => {
      document.documentElement.style.fontSize = fontSize;
      window.scrollTo(0, 0);
    }, size);
    await title(page, "Today's check-in").evaluate((el) => {
      el.tabIndex = -1;
      el.focus();
    });
    for (let i = 0; i < 16; i++) {
      await page.keyboard.press("Tab");
      const hidden = await page.evaluate(() => {
        const el = document.activeElement;
        const nav = document.querySelector("nav");
        if (!el || !nav || nav.contains(el) || el === document.body) return null;
        const box = el.getBoundingClientRect();
        return box.bottom > nav.getBoundingClientRect().top ? el.textContent : null;
      });
      expect(hidden, `${size}, Tab ${i + 1}`).toBeNull();
    }
  }
});

test("on a low screen, the bar scrolls away with the page", async ({ page }) => {
  await signUp(page, "low@example.com");
  await page.setViewportSize({ width: 640, height: 320 });
  await page.goto("/checkin");
  await expect(title(page, "Today's check-in")).toBeVisible();
  expect((await bar(page).boundingBox())?.y).toBeGreaterThan(320);
});

test("everything to press is large enough for a finger", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PHONE);
  await signUp(page, "fingers@example.com");
  await addRecords(page);
  const small: Record<string, string[]> = {};
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByText("Loading…")).toHaveCount(0);
    const found = await page.evaluate(() =>
      [...document.querySelectorAll("a, button, select, input, textarea")]
        // A link inside a sentence is as high as its line.
        .filter((el) => !el.matches("p a"))
        // Pressing the words beside one of these works as well.
        .map((el) =>
          el.matches("[type=checkbox], [type=radio]") ? (el.closest("label") ?? el) : el,
        )
        .filter((el) => el.getBoundingClientRect().height < 44)
        .map((el) => el.textContent || el.id),
    );
    if (found.length > 0) small[path] = found;
  }
  expect(small).toEqual({});
});

test("the first link of each page skips the places", async ({ page }) => {
  await signUp(page, "skips@example.com");
  for (const size of [PHONE, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size);
    for (const path of ["/home", "/me/profile"]) {
      await page.goto(path);
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      const skip = page.getByRole("link", { name: "Skip to content" });
      await expect(skip).not.toBeInViewport();
      await page.keyboard.press("Tab");
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport({ ratio: 1 });
      const address = page.url();
      await page.keyboard.press("Enter");
      await expect(heading).toBeFocused();
      await expect(skip).not.toBeInViewport();
      expect(page.url()).toBe(address);
      // The next one is in the page, not in the bar.
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement?.closest("main") !== null)).toBe(
        true,
      );
    }
  }
});

test("no page skips a level of headings", async ({ page }) => {
  test.setTimeout(120_000);
  await signUp(page, "headings@example.com");
  await addRecords(page);
  const skipped: Record<string, string[]> = {};
  const look = async (name: string) => {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Loading…")).toHaveCount(0);
    const found = await page.evaluate(() => {
      const all = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")];
      const level = (el?: Element) => Number(el?.tagName.slice(1) ?? 0);
      return all.filter((el, i) => level(el) > level(all[i - 1]) + 1).map((el) => el.textContent);
    });
    if (found.length > 0) skipped[name] = found;
  };
  for (const path of PAGES) {
    await page.goto(path);
    await look(path);
  }
  await page.goto("/me/security");
  await page.getByRole("button", { name: "Set up the second step" }).click();
  await expect(page.getByTestId("setup-key")).toBeVisible();
  await look("/me/security, setting up");
  expect(skipped).toEqual({});
});

test("Family leads to the alerts that relatives sent", async ({ page }) => {
  await signUp(page, "finds-inbox@example.com");
  await place(page, "Family").click();
  await page.getByRole("link", { name: "Alerts that people sent you" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeFocused();
  await expect(place(page, "Family")).toHaveAttribute("aria-current", "true");
});

test("the new pages can be read", async ({ page }) => {
  await signUp(page, "contrast@example.com");
  for (const path of ["/home", "/records", "/add", "/me", "/me/profile", "/me/privacy"]) {
    await page.goto(path);
    await expect(page.getByText("Loading…")).toHaveCount(0);
    expect(await hardToRead(page), path).toEqual([]);
  }
});

test.describe("an account that is closed", () => {
  test("has no bar, and gets from page to page all the same", async ({ page }) => {
    const email = "closed-layout@example.com";
    await signUp(page, email);
    await page.evaluate(
      async (headers) => {
        await fetch("/api/account/consents/health_data", { method: "DELETE", headers });
      },
      await fromPage(page),
    );
    await page.goto("/records");
    const closed = page.getByRole("heading", { name: "You withdrew your agreement" });
    await expect(closed).toBeVisible();
    await page.getByRole("link", { name: "Second sign-in step" }).click();
    await expect(page.getByText("The second step is off.")).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    // Out of the page that stays open for them, and not into a page of health data.
    await page.getByRole("link", { name: "Back" }).click();
    await expect(closed).toBeFocused();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    await page.goBack();
    await expect(page.getByText("The second step is off.")).toBeVisible();
  });

  test("closes at the next page, also one that asks the API for nothing", async ({ page }) => {
    const email = "closes-later@example.com";
    await signUp(page, email);
    await expect(page.getByRole("link", { name: /^Medications/ })).toBeVisible();
    // On another device, so that this browser hears nothing.
    const headers = await fromPage(page);
    const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    const res = await fetch(`${WEB}/api/account/consents/health_data`, {
      method: "DELETE",
      headers: { ...headers, cookie, origin: WEB },
    });
    expect(res.status).toBe(204);
    await place(page, "Records").click();
    await expect(page.getByRole("heading", { name: "You withdrew your agreement" })).toBeVisible();
    expect(await control("account", email)).toContain("withdrawnAt");
  });
});

test("a page asks who is signed in each time, not only the first", async ({ page, context }) => {
  // No tab hears of another one, as when the browser put it to sleep.
  await page.addInitScript(() => Reflect.deleteProperty(window, "BroadcastChannel"));
  const [ada, bob] = ["asks-ada@example.com", "asks-bob@example.com"];
  await signUp(page, ada);
  await expect(page.getByRole("link", { name: /^Medications/ })).toBeVisible();
  const other = await context.newPage();
  await signUp(other, bob, "Bob");
  await signIn(other, bob);
  await place(page, "Me").click();
  await expect(
    page.getByRole("heading", { name: "Someone else is signed in on this browser now" }),
  ).toBeVisible();
  // To a new page, for the other person.
  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(title(page, "Hello, Bob")).toBeVisible();
});
