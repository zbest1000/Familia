// Family features, which are on by default: old connections, private notes and alerts.

import { LEGAL } from "@familia/copy";
import { expect, type Browser, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { connect, control, signIn, signUp, test } from "./people";

/** Anything that offers more than there is. */
const SHARING =
  /who sees what|full record|care bundle|emergency profile|no data|what you share|propos|revoke/i;

const main = (page: Page) => page.locator("main").innerText();

/** What the API was sent and answered, for one POST. */
async function posted(page: Page, path: RegExp, act: () => Promise<void>) {
  const answered = page.waitForResponse(
    (r) => r.request().method() === "POST" && path.test(new URL(r.url()).pathname),
  );
  await act();
  const res = await answered;
  return { status: res.status(), body: (await res.json()) as Record<string, unknown> };
}

type Said = "yes" | "no" | undefined;

/** Two people in one family. The second is the first one's `type`, who is their `back`. */
async function connected(
  page: Page,
  browser: Browser,
  name: string,
  { type, back, blood = [] }: { type?: string; back?: string; blood?: [Said?, Said?] } = {},
) {
  const [mine, theirs] = [`${name}@example.com`, `${name}-other@example.com`];
  await signUp(page, mine);
  const other = await browser.newPage({ baseURL: WEB });
  await signUp(other, theirs, "Grace");
  const [one, two] = blood;
  await connect(mine, theirs, {
    ...(type && { type }),
    ...(back && { back }),
    ...(one && { blood: one }),
    ...(two && { otherBlood: two }),
  });
  await page.goto("/family");
  await expect(page.getByText("Grace")).toBeVisible();
  return other;
}

/** Two people whom an old invite connected, who have not agreed to be a family yet. */
async function proposed(page: Page, browser: Browser, name: string) {
  const [mine, theirs] = [`${name}@example.com`, `${name}-other@example.com`];
  await signUp(page, mine);
  const other = await browser.newPage({ baseURL: WEB });
  await signUp(other, theirs, "Grace");
  await connect(mine, theirs, { type: "parent", back: "child", blood: "yes", proposed: "1" });
  for (const each of [page, other]) await each.goto("/family");
  return other;
}

const agreeTo = (page: Page) => page.getByRole("button", { name: /^Agree: / });
const declineFor = (page: Page) => page.getByRole("button", { name: /^Decline: / });

test("home shows family as a part of the app, and empty pages say what to do", async ({ page }) => {
  await signUp(page, "family-home@example.com");
  const links = page.getByRole("navigation").getByRole("link");
  expect(await links.allTextContents()).toEqual(["Home", "Records", "Add", "Family", "Me"]);
  await expect(page.getByRole("heading", { name: "Family" })).toBeVisible();
  expect(await main(page)).not.toMatch(SHARING);
  await page.getByRole("link", { name: "Open Family" }).click();
  await expect(page.getByRole("heading", { name: "No one here yet" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your private notes" })).toHaveCount(0);
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: "No alerts yet" })).toBeVisible();
  await page.getByRole("link", { name: "Open Family" }).click();
  await expect(page).toHaveURL(`${WEB}/family`);
});

test("two people whom an invite connected become a family once both agree", async ({
  page,
  browser,
}) => {
  const other = await proposed(page, browser, "agrees");
  await expect(page.getByText("Grace", { exact: true })).toBeVisible();
  await expect(page.getByText("Name of the family: Family")).toBeVisible();
  // What they agree to is right there.
  for (const paragraph of LEGAL.family_name_age.body) {
    await expect(page.getByText(paragraph)).toBeVisible();
  }
  const before = await main(page);
  expect(before).toContain("It shares no health records.");
  expect(before).not.toMatch(SHARING);
  // Nothing that says how old the other is, or what they said about each other.
  expect((await page.locator("main").getByRole("listitem").innerText()).split(/\n+/)).toEqual([
    "Grace",
    "Name of the family: Family",
    "Agree",
    "Decline",
  ]);
  await expect(page.getByRole("button", { name: "Send alert" })).toHaveCount(0);

  const { status, body } = await posted(page, /\/families\/proposed\/.+\/agree$/, () =>
    agreeTo(page).click(),
  );
  expect([status, body]).toEqual([200, { state: "waiting" }]);
  await expect(page.getByRole("status")).toHaveText(
    "You agreed. We're waiting for Grace's answer.",
  );
  await expect(agreeTo(page)).toHaveCount(0);
  await expect(declineFor(page)).toBeVisible();

  await other.reload();
  // Not told that Ada agreed.
  expect(await main(other)).not.toMatch(/agreed|waiting/);
  await agreeTo(other).click();
  await expect(other.getByRole("status")).toHaveText("You and Ada are now a family.");
  await expect(other.getByRole("button", { name: "Send alert" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Send alert" })).toBeVisible();
  // What they said before is there again, each one's own.
  await expect(page.getByText("You said that you are related by blood.")).toBeVisible();
  await expect(other.getByText("Child", { exact: true })).toBeVisible();
  expect(await main(other)).not.toMatch(/related by blood/);
  await expect(declineFor(page)).toHaveCount(0);

  await page.goto("/audit");
  await expect(page.getByText("You agreed to be in a family with someone")).toHaveCount(1);
  await other.close();
});

test("someone can decline, and the other finds it gone", async ({ page, browser }) => {
  const other = await proposed(page, browser, "declines");
  const asked: string[] = [];
  page.once("dialog", (dialog) => {
    asked.push(dialog.message());
    void dialog.dismiss();
  });
  await declineFor(page).click();
  await expect.poll(() => asked).toHaveLength(1);
  expect(asked[0]).toContain("We don't tell Grace");
  await expect(declineFor(page)).toBeVisible();

  page.once("dialog", (dialog) => void dialog.accept());
  await declineFor(page).click();
  await expect(page.getByRole("status")).toHaveText("Declined.");
  await expect(page.getByRole("heading", { name: "No one here yet" })).toBeVisible();
  await expect(agreeTo(page)).toHaveCount(0);

  // The other one still had the page open.
  await agreeTo(other).click();
  await expect(other.locator("main").getByRole("alert")).toHaveText(
    "This family can't be started any more.",
  );
  await expect(agreeTo(other)).toHaveCount(0);
  await other.close();
});

test("whoever declines just as the family opens is told that it opened", async ({
  page,
  browser,
}) => {
  const other = await proposed(page, browser, "opens-first");
  await agreeTo(page).click();
  await expect(page.getByRole("status")).toContainText("You agreed.");
  // This page is still open when the other one agrees.
  await agreeTo(other).click();
  await expect(other.getByRole("status")).toHaveText("You and Ada are now a family.");
  page.once("dialog", (dialog) => void dialog.accept());
  await declineFor(page).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    "You can't decline any more. Grace has just agreed too, so you're now a family. You can leave it.",
  );
  await expect(page.getByRole("button", { name: "Send alert" })).toBeVisible();
  await expect(declineFor(page)).toHaveCount(0);
  await other.close();
});

test("an answer that is not saved says why, in our own words", async ({ page, browser }) => {
  const other = await proposed(page, browser, "not-saved");
  const alert = page.locator("main").getByRole("alert");
  for (const [status, error, words] of [
    [409, "text_changed", "The text about your name and age has changed. Reload this page"],
    [409, "too_many_families", "You're in 10 families, which is the most you can be in."],
    [500, "raw", "We couldn't save your answer. Try again."],
  ] as const) {
    await page.route(/\/agree$/, (route) => route.fulfill({ status, json: { error } }));
    await agreeTo(page).click();
    await expect(alert).toContainText(words);
    await expect(alert).not.toContainText("raw");
    await page.unrouteAll();
  }
  await expect(agreeTo(page)).toBeVisible();
  await other.close();
});

test("a private note names nobody, and can be deleted", async ({ page, browser }) => {
  await signUp(page, "notes@example.com");
  const other = await browser.newPage({ baseURL: WEB });
  await signUp(other, "notes-other@example.com", "Grace");
  await control("note", "notes@example.com", {
    other: "notes-other@example.com",
    type: "aunt_uncle",
  });
  await page.goto("/family");
  await expect(page.getByRole("heading", { name: "Your private notes" })).toBeVisible();
  await expect(page.getByText("Aunt or uncle", { exact: true })).toBeVisible();
  expect(await main(page)).not.toMatch(/Grace|unknown|_/i);
  await other.goto("/family");
  await expect(other.getByRole("heading", { name: "No one here yet" })).toBeVisible();
  await expect(other.getByRole("heading", { name: "Your private notes" })).toHaveCount(0);

  // Also once the two are in a family: the other learns nothing of it, and it stays.
  await control("connect", "notes@example.com", {
    other: "notes-other@example.com",
    type: "sibling",
    back: "sibling",
  });
  for (const one of [page, other]) {
    await one.reload();
    await expect(one.getByRole("button", { name: "Send alert" })).toBeVisible();
  }
  await expect(page.getByText("Aunt or uncle", { exact: true })).toBeVisible();
  await expect(other.getByRole("heading", { name: "Your private notes" })).toHaveCount(0);
  expect(await main(other)).not.toMatch(/aunt|uncle|nephew|niece/i);

  await page.route(/\/family\/notes\/.+$/, (route) => route.fulfill({ status: 500, body: "raw" }));
  page.on("dialog", (dialog) => void dialog.accept());
  const remove = page.getByRole("button", { name: /^Delete: Aunt or uncle/ });
  await remove.click();
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    "We couldn't delete the note. Try again.",
  );
  await page.unrouteAll();
  await remove.click();
  await expect(page.getByRole("status")).toHaveText("The note is deleted.");
  await expect(page.getByRole("heading", { name: "Your private notes" })).toHaveCount(0);
  await other.close();
});

for (const signedIn of [false, true]) {
  test(`a link of an old invite says that it has ended, signed ${signedIn ? "in" : "out"}`, async ({
    page,
  }) => {
    if (signedIn) await signUp(page, "old-link@example.com");
    const token = "zebra-token-of-an-old-invite";
    const asked: { url: string; headers: string }[] = [];
    page.on("request", (req) => {
      asked.push({ url: req.url(), headers: JSON.stringify(req.headers()) });
    });
    await page.goto(`/accept/${token}`);
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByText("This kind of invite has ended. Ask for a family link."),
    ).toBeVisible();
    await expect(page.locator("main").getByRole("button")).toHaveCount(0);

    // The token is in the request for the page, and from then on nowhere. Before it, the page
    // that was open can still ask for something of its own.
    await expect(page).toHaveURL(`${WEB}/accept`);
    const first = asked.findIndex(({ url }) => url.includes(token));
    expect(asked[first]?.url).toBe(`${WEB}/accept/${token}`);
    const later = asked.slice(first + 1);
    expect(JSON.stringify(later)).not.toContain(token);
    expect(later.filter(({ url }) => /\/api\/famil/.test(url))).toEqual([]);
    expect(await page.content()).not.toContain(token);
    expect(await page.evaluate(() => document.referrer)).not.toContain(token);
    await page.getByRole("link", { name: "Go to the home page" }).click();
    await expect(page).toHaveURL(signedIn ? `${WEB}/home` : `${WEB}/signin?next=%2Fhome`);
    await page.goBack();
    await expect(page).toHaveURL(`${WEB}/accept`);
  });
}

test("an alert says before sending what they get, and is one line in the log", async ({
  page,
  browser,
}) => {
  const other = await connected(page, browser, "alerts");
  await page.getByRole("button", { name: "Send alert" }).click();
  await expect(page.getByLabel("What kind of alert?")).toHaveValue("");
  await expect(page.getByText("They will see your name, the topic")).toBeVisible();
  await expect(page.getByText("We don't send notifications yet")).toBeVisible();
  await page.getByLabel("What kind of alert?").selectOption("Something that can run in families");
  await page.getByLabel("What is it about?").fill("Test result");
  const { status } = await posted(page, /\/family\/alerts$/, () =>
    page.getByRole("button", { name: "Send", exact: true }).click(),
  );
  expect(status).toBe(201);
  await expect(page.getByText("Sent. It's in their inbox.")).toBeVisible();

  await other.goto("/inbox");
  await expect(other.getByText("Test result")).toBeVisible();
  await expect(
    other.getByText("Ada shared a health update they'd like you to know about."),
  ).toBeVisible();
  // Nothing hints at a shared risk that the two did not both speak of.
  expect(await main(other)).not.toMatch(/_|hereditary|run in families|genetic/i);

  await page.goto("/audit");
  await expect(page.getByText("A family alert was sent.")).toHaveCount(1);
  const log = await main(page);
  await page.getByRole("button", { name: "What I did with my own data" }).click();
  await expect(page.getByText("Only what you did: with your own data")).toBeVisible();
  await expect(page.getByText("A family alert was sent.")).toHaveCount(1);
  await other.goto("/audit");
  await other.getByRole("button", { name: "What I did with my own data" }).click();
  await expect(other.getByText("A family alert was sent.")).toHaveCount(0);
  expect(log).not.toMatch(/alert was (written|checked|approved)/);
  expect(log).not.toMatch(/shares|sharing/i);
  await other.close();
});

test("when an alert fails, the page says so in our own words", async ({ page, browser }) => {
  const other = await connected(page, browser, "fails");
  await page.route(/\/api\/family\/alerts$/, (route) =>
    route.fulfill({ status: 403, json: { message: "raw: no deliverable recipients" } }),
  );
  await page.getByRole("button", { name: "Send alert" }).click();
  await page.getByLabel("What kind of alert?").selectOption("Health update");
  await page.getByLabel("What is it about?").fill("Checkup");
  const alert = page.locator("main").getByRole("alert");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(alert).toHaveText("We couldn't send the alert. Try again.");
  // What was typed is still there.
  await expect(page.getByLabel("What is it about?")).toHaveValue("Checkup");
  expect(await main(page)).not.toMatch(/raw|deliverable/);

  await other.route(/\/api\/family\/alerts\/.+\/ack$/, (route) =>
    route.fulfill({ status: 500, json: { message: "raw" } }),
  );
  await page.unrouteAll();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Sent. It's in their inbox.")).toBeVisible();
  await other.goto("/inbox");
  await other.getByRole("button", { name: "Mark as read" }).click();
  await expect(other.locator("main").getByRole("alert")).toHaveText(
    "We couldn't mark it as read. Try again.",
  );
  await other.close();
});

test("a visitor who is not signed in comes back to the page after signing in", async ({ page }) => {
  await signUp(page, "comes-back@example.com");
  await page.context().clearCookies();
  await page.goto("/family");
  await expect(page).toHaveURL(`${WEB}/signin?next=%2Ffamily`);
  await signIn(page, "comes-back@example.com", "/signin?next=%2Ffamily");
  await expect(page.getByRole("heading", { name: "Family", exact: true })).toBeVisible();
});

const AFFECTED =
  "Ada shared something that can run in families: BRCA1. This may be relevant for your own screening decisions.";
const NOT_SURE = "Our message only says that it can run in families if you both said";

for (const [type, back, blood, words] of [
  ["step_parent", "step_child", ["yes", "yes"], AFFECTED],
  ["spouse", "spouse", ["yes", "yes"], AFFECTED],
  [
    "step_parent",
    "step_child",
    ["yes"],
    "Ada shared a health update they'd like you to know about.",
  ],
  [
    "adopted_child",
    "adoptive_parent",
    ["no", "no"],
    "Ada shared a health update they'd like you to know about.",
  ],
  [
    "spouse",
    "spouse",
    [],
    "Ada shared a health update that may be useful for care, planning, or follow-up.",
  ],
] as [string, string, [Said?, Said?], string][]) {
  test(`a risk that can run in families, to a ${type}, with answers ${blood.join(" and ") || "from nobody"}`, async ({
    page,
    browser,
  }) => {
    const name = `risk-${type}-${blood.join("-")}`;
    const other = await connected(page, browser, name, { type, back, blood });
    await page.getByRole("button", { name: "Send alert" }).click();
    await page.getByLabel("What kind of alert?").selectOption("Health update");
    await expect(page.getByText(NOT_SURE)).toHaveCount(0);
    await page.getByLabel("What kind of alert?").selectOption("Something that can run in families");
    // The same for everyone: it must not give away what the other person said.
    await expect(
      page.getByText(
        "Our message only says that it can run in families if you both said you're related by blood. If it matters, tell them yourself.",
      ),
    ).toBeVisible();
    await page.getByLabel("What is it about?").fill("BRCA1");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Sent. It's in their inbox.")).toBeVisible();
    await other.goto("/inbox");
    await expect(other.getByText(words)).toBeVisible();
    expect(await main(other)).not.toMatch(/not suggesting|affected/);
    await other.close();
  });
}

test("an alert needs a topic, and says when they are no longer connected", async ({
  page,
  browser,
}) => {
  const other = await connected(page, browser, "just-left");
  await page.getByRole("button", { name: "Send alert" }).click();
  await page.getByLabel("What kind of alert?").selectOption("Health update");
  await page.getByLabel("What is it about?").fill("   ");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const alert = page.locator("main").getByRole("alert");
  await expect(alert).toHaveText("Write what it's about.");
  await page.getByLabel("What is it about?").fill("Checkup");
  await expect(alert).toHaveCount(0);

  await control("part", "just-left-other@example.com");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(alert).toHaveText("You and Grace are no longer connected, so we didn't send it.");
  await expect(page.getByRole("heading", { name: "No one here yet" })).toBeVisible();
  await other.close();
});
