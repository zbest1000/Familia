// Family features, which are on by default: connecting two people, and alerts.

import { expect, type Browser, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { askForCode, enterCode, signIn, signUp, test } from "./people";

const NOTHING_SHARED = "Connecting shares no health records.";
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

/** On the Family page: makes an invite and returns its link. */
async function invite(page: Page, relationship: string, blood?: string): Promise<string> {
  await page.goto("/family");
  await page.getByRole("button", { name: "Make an invite" }).click();
  await page.getByLabel("They are my…").selectOption(relationship);
  if (blood) await page.getByLabel("Are you related by blood? (optional)").selectOption(blood);
  await page.getByRole("button", { name: "Make a link" }).click();
  const link = page.getByText(/\/accept\//);
  await expect(link).toBeVisible();
  return (await link.innerText()).trim();
}

/** Two people, connected. The second is the first one's `relationship`. */
async function connect(
  page: Page,
  browser: Browser,
  name: string,
  relationship = "Sibling",
  blood: [string?, string?] = [],
) {
  await signUp(page, `${name}@example.com`);
  const link = await invite(page, relationship, blood[0]);
  const other = await browser.newPage({ baseURL: WEB });
  await signUp(other, `${name}-other@example.com`, "Grace");
  await other.goto(link);
  if (blood[1]) {
    await other.getByLabel("Are you related by blood? (optional)").selectOption(blood[1]);
  }
  await other.getByRole("button", { name: "Accept and connect" }).click();
  await expect(other.getByRole("heading", { name: "Connected" })).toBeVisible();
  await page.goto("/family");
  await expect(page.getByText("Grace")).toBeVisible();
  return other;
}

test("home shows family as a part of the app, and empty pages say what to do", async ({ page }) => {
  await signUp(page, "family-home@example.com");
  const links = page.getByRole("navigation").getByRole("link");
  expect(await links.allTextContents()).toEqual([
    "Health",
    "Documents",
    "Family",
    "Inbox",
    "Doctor packet",
    "Activity log",
    "Signed-in devices",
    "Second sign-in step",
  ]);
  await expect(page.getByRole("heading", { name: "Family" })).toBeVisible();
  expect(await main(page)).not.toMatch(SHARING);
  await page.getByRole("link", { name: "Open Family" }).click();
  await expect(page.getByRole("heading", { name: "No one here yet" })).toBeVisible();
  await expect(page.getByText("Make an invite below and send the link")).toBeVisible();
  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: "No alerts yet" })).toBeVisible();
  await page.getByRole("link", { name: "Open Family" }).click();
  await expect(page).toHaveURL(`${WEB}/family`);
});

test("the invite form starts empty, and saves only what the person said", async ({ page }) => {
  await signUp(page, "empty-form@example.com");
  await page.goto("/family");
  await page.getByRole("button", { name: "Make an invite" }).click();
  const relationship = page.getByLabel("They are my…");
  const blood = page.getByLabel("Are you related by blood? (optional)");
  await expect(relationship).toHaveValue("");
  await expect(blood).toHaveValue("");
  await expect(page.locator("main select")).toHaveCount(2);
  await expect(page.locator("main input")).toHaveCount(0);
  await expect(relationship.getByRole("option", { name: "Rather not say" })).toHaveCount(1);
  await expect(blood.getByRole("option", { name: "Not sure, or rather not say" })).toHaveCount(1);
  const words = await main(page);
  expect(words).toContain(NOTHING_SHARED);
  expect(words).toContain("Only you see this answer");
  expect(words).not.toMatch(SHARING);
  expect(words).not.toMatch(/biological/i);

  // Without a relationship nothing is sent.
  const sent: unknown[] = [];
  await page.route(/\/api\/family\/invites$/, (route) => {
    sent.push(route.request().postDataBuffer()?.toString());
    return route.continue();
  });
  await page.getByRole("button", { name: "Make a link" }).click();
  await expect(relationship).toBeFocused();
  expect(sent).toEqual([]);
});

test("the invite says what connecting does, and nothing about blood", async ({ page, browser }) => {
  await signUp(page, "says-blood@example.com");
  const link = await invite(page, "Parent", "Yes");
  const other = await browser.newPage({ baseURL: WEB });
  await other.goto(link);
  await expect(other.getByText("They say that you are their parent.")).toBeVisible();
  await expect(other.getByText("Ada wants to connect with you")).toBeVisible();
  let words = await main(other);
  expect(words).toContain(NOTHING_SHARED);
  expect(words).not.toMatch(SHARING);
  expect(words).not.toMatch(/blood|biological/i);

  // They need an account first, and come back here.
  await other.getByRole("button", { name: "Accept and connect" }).click();
  await expect(other).toHaveURL(/\/signin\?next=/);
  await other.getByRole("link", { name: "Create an account" }).click();
  await signUpHere(other, "says-blood-other@example.com");
  await expect(other.getByText("They say that you are their parent.")).toBeVisible();
  // They are asked too, and not told what the other person answered.
  await expect(other.getByLabel("Are you related by blood? (optional)")).toHaveValue("");
  await other.getByRole("button", { name: "Accept and connect" }).click();
  await expect(other.getByRole("heading", { name: "Connected" })).toBeVisible();
  words = await main(other);
  expect(words).toContain("No health records are shared");
  expect(words).not.toMatch(SHARING);
  await other.goto("/family");
  await expect(other.getByText("Child", { exact: true })).toBeVisible();
  expect(await main(other)).not.toMatch(/You said that you are related by blood/);
  await page.goto("/family");
  await expect(page.getByText("You said that you are related by blood.")).toBeVisible();
  // How to correct it, also for someone who gave no answer.
  for (const each of [page, other]) {
    await expect(
      each.getByText("To change what you said about being related by blood"),
    ).toBeVisible();
  }
  await other.close();
});

async function signUpHere(page: Page, email: string) {
  await page.getByLabel("First name").fill("Grace");
  await enterCode(page, await askForCode(page, email), "Verify and create account");
}

test("someone who would rather not say how they are related need not", async ({
  page,
  browser,
}) => {
  await signUp(page, "rather-not@example.com");
  const link = await invite(page, "Rather not say", "Not sure, or rather not say");
  await page.goto(link);
  await expect(page.getByText("This is your own invite.")).toBeVisible();
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  const other = await browser.newPage({ baseURL: WEB });
  await signUp(other, "rather-not-other@example.com", "Grace");
  await other.goto(link);
  await expect(other.getByText("They didn't say how you are related.")).toBeVisible();
  await other.getByRole("button", { name: "Decline" }).click();
  await expect(other.getByRole("heading", { name: "Declined" })).toBeVisible();
  expect(await main(other)).not.toMatch(/let them know/);
  await other.close();
});

test("a link that is still open ends when one removes the other", async ({ page, browser }) => {
  const other = await connect(page, browser, "removes");
  const link = await invite(page, "Sibling");
  await other.goto("/family");
  let asked = "";
  other.once("dialog", (dialog) => {
    asked = dialog.message();
    void dialog.accept();
  });
  await other.getByRole("button", { name: "Remove" }).click();
  await expect(other.getByRole("heading", { name: "No one here yet" })).toBeVisible();
  expect(asked).toContain("Remove Ada?");
  expect(asked).not.toMatch(SHARING);
  await other.goto(link);
  await other.getByRole("button", { name: "Accept and connect" }).click();
  await expect(other.getByText("This invite is no longer open.")).toBeVisible();
  await other.close();
});

test("an alert says before sending what they get, and is one line in the log", async ({
  page,
  browser,
}) => {
  const other = await connect(page, browser, "alerts");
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
  await expect(page.getByText("An invite was made.")).toHaveCount(1);
  const log = await main(page);
  await page.getByRole("button", { name: "What I did with my own data" }).click();
  await expect(page.getByText("Only what you did: with your own data")).toBeVisible();
  await expect(page.getByText("A family alert was sent.")).toHaveCount(1);
  await expect(page.getByText("An invite was accepted.")).toHaveCount(0);
  await other.goto("/audit");
  await other.getByRole("button", { name: "What I did with my own data" }).click();
  await expect(other.getByText("An invite was accepted.")).toHaveCount(1);
  expect(log).not.toMatch(/alert was (written|checked|approved)|invite was sent/);
  expect(log).not.toMatch(/shares|sharing/i);
  await other.close();
});

test("when an alert or a removal fails, the page says so in our own words", async ({
  page,
  browser,
}) => {
  const other = await connect(page, browser, "fails");
  await page.route(/\/api\/family\/(alerts|relationships\/.+|invites)$/, (route) =>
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
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(alert.first()).toHaveText("We couldn't remove this person. Try again.");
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

test("a relative whose name we can't show has a label that says why", async ({ page }) => {
  await signUp(page, "one-sided@example.com");
  await page.route(/\/api\/family\/relationships$/, (route) =>
    route.fulfill({
      json: [
        {
          id: "0b9f3f0e-6d0c-4b52-9a39-0f6f3c6a2f11",
          type: "aunt_uncle",
          biologicalLink: null,
          visibility: "private",
          doNotAlert: false,
          deceased: false,
          createdAt: "2026-01-01T00:00:00.000Z",
          relatedUser: null,
        },
      ],
    }),
  );
  await page.goto("/family");
  await expect(page.getByText("Someone who isn't connected to you")).toBeVisible();
  await expect(page.getByText("Aunt or uncle", { exact: true })).toBeVisible();
  await expect(page.getByText("You can remove this entry.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send alert" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove" })).toBeVisible();
  expect(await main(page)).not.toMatch(/unknown|_/i);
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

for (const [relationship, blood, words] of [
  ["Step-parent", ["Yes", "Yes"], AFFECTED],
  ["Spouse", ["Yes", "Yes"], AFFECTED],
  ["Step-parent", ["Yes"], "Ada shared a health update they'd like you to know about."],
  ["Adopted child", ["No", "No"], "Ada shared a health update they'd like you to know about."],
  ["Spouse", [], "Ada shared a health update that may be useful for care, planning, or follow-up."],
] as [string, [string?, string?], string][]) {
  test(`a risk that can run in families, to a ${relationship.toLowerCase()}, with answers ${blood.join(" and ") || "from nobody"}`, async ({
    page,
    browser,
  }) => {
    const name = `risk-${relationship.replace(" ", "-")}-${blood.join("-")}`.toLowerCase();
    const other = await connect(page, browser, name, relationship, blood);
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
  const other = await connect(page, browser, "just-removed");
  await page.getByRole("button", { name: "Send alert" }).click();
  await page.getByLabel("What kind of alert?").selectOption("Health update");
  await page.getByLabel("What is it about?").fill("   ");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const alert = page.locator("main").getByRole("alert");
  await expect(alert).toHaveText("Write what it's about.");
  await page.getByLabel("What is it about?").fill("Checkup");
  await expect(alert).toHaveCount(0);

  await other.goto("/family");
  other.once("dialog", (dialog) => void dialog.accept());
  await other.getByRole("button", { name: "Remove" }).click();
  await expect(other.getByRole("heading", { name: "No one here yet" })).toBeVisible();
  // They did it themselves, so it is in their own log.
  await other.goto("/audit");
  await other.getByRole("button", { name: "What I did with my own data" }).click();
  await expect(other.getByText("A family connection was removed.")).toHaveCount(1);

  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(alert).toHaveText("You and Grace are no longer connected, so we didn't send it.");
  await expect(page.getByRole("heading", { name: "No one here yet" })).toBeVisible();
  await other.close();
});

test("removing one of two connections says that the other stays", async ({ page }) => {
  await signUp(page, "two-ways@example.com");
  const one = {
    biologicalLink: null,
    visibility: "private",
    doNotAlert: false,
    deceased: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    relatedUser: { id: "7b9f3f0e-6d0c-4b52-9a39-0f6f3c6a2f11", firstName: "Grace", lastName: null },
  };
  await page.route(/\/api\/family\/relationships$/, (route) =>
    route.fulfill({
      json: [
        { ...one, id: "0b9f3f0e-6d0c-4b52-9a39-0f6f3c6a2f11", type: "cousin" },
        { ...one, id: "1b9f3f0e-6d0c-4b52-9a39-0f6f3c6a2f11", type: "caregiver" },
      ],
    }),
  );
  await page.goto("/family");
  let asked = "";
  page.once("dialog", (dialog) => {
    asked = dialog.message();
    void dialog.dismiss();
  });
  await page.getByRole("button", { name: "Remove" }).first().click();
  await expect.poll(() => asked).toContain("You are connected in another way too");
  expect(asked).toContain("you will still see each other");
  expect(asked).not.toMatch(/no longer see/);
});

test("someone without an account can decline by closing the page", async ({ page, browser }) => {
  await signUp(page, "closes@example.com");
  const link = await invite(page, "Person I care for");
  const other = await browser.newPage({ baseURL: WEB });
  await other.goto(link);
  await expect(other.getByText("They say that they are your caregiver.")).toBeVisible();
  await expect(
    other.getByText(
      "Don't want to connect? Just close this page. Nothing happens unless you accept.",
    ),
  ).toBeVisible();
  await expect(other.getByRole("button", { name: "Decline" })).toHaveCount(0);
  await expect(other.getByRole("button", { name: "Accept and connect" })).toBeVisible();
  await other.close();
});

test("an invite with a relation that is not in the list says so", async ({ page, browser }) => {
  await signUp(page, "says-other@example.com");
  const link = await invite(page, "Other");
  const other = await browser.newPage({ baseURL: WEB });
  await other.goto(link);
  await expect(other.getByText('For how you are related, they chose "Other".')).toBeVisible();
  await other.close();
});

test("only a link that is not valid says that it isn't", async ({ page, browser }) => {
  await signUp(page, "fails-first@example.com");
  const link = await invite(page, "Sibling");
  const other = await browser.newPage({ baseURL: WEB });
  await other.route(/\/api\/family\/invites\/by-token\//, (route) =>
    route.fulfill({ status: 500, json: { message: "raw" } }),
  );
  await other.goto(link);
  await expect(
    other.getByText("We couldn't open this invite. Try again in a moment."),
  ).toBeVisible();
  await expect(other.getByText("isn't valid")).toHaveCount(0);
  await other.unrouteAll();
  await other.getByRole("button", { name: "Try again" }).click();
  await expect(other.getByText("Ada wants to connect with you")).toBeVisible();
  await other.goto("/accept/no-such-link");
  await expect(other.getByText("This link isn't valid anymore.")).toBeVisible();
  await expect(other.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await other.close();
});
