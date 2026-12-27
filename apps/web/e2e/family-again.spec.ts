// Doing something about families once more: after a lost answer, too often, or with a name
// that would change how the page reads.

import { expect, type Locator, type Page, type Route } from "@playwright/test";

import { WEB } from "../playwright.config";

import { familyOf, idOf, send } from "./families";
import { confirmEmail, fillDetails, settled, signUp, test } from "./people";

const button = (on: Page | Locator, name: string | RegExp) =>
  on.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const alert = (page: Page) => page.locator("main").getByRole("alert");
const news = (page: Page) => page.getByRole("region", { name: "New in your families" });
const topic = (page: Page) => page.getByLabel("What is it about?");
const AGREE = "I agree that this family sees my name and age";
const HIDDEN =
  "This name has hidden characters or line breaks in it. Type it in yourself instead of pasting it.";

async function press(page: Page, name: string | RegExp) {
  await settled(page);
  await button(page, name).click();
}

/** The API does it, and its answer never arrives. */
const loseAnswer = async (route: Route) => {
  if (route.request().method() !== "POST") return route.continue();
  await route.fetch();
  await route.abort();
};
const familiesOf = (page: Page) =>
  send<{ id: string; name: string }[]>(page, "GET", "families").then((all) =>
    all.map(({ name }) => name).sort(),
  );

async function createWithoutAnswer(page: Page, name: string) {
  await page.goto("/family/new");
  await page.getByLabel("Name of the family").fill(name);
  await settled(page);
  await page.getByLabel(AGREE).check();
  await page.route("**/api/families", loseAnswer);
  await button(page, "Create the family").click();
  await expect(alert(page)).toHaveText(
    "We don't know if your family was created. You can try again: with the same name, you won't get a second one.",
  );
  await page.unroute("**/api/families");
}

test("creating a family again after a lost answer makes no second one", async ({ page }) => {
  await signUp(page, "again-family@example.com");
  await createWithoutAnswer(page, "Once");
  await press(page, "Create the family");
  await expect(heading(page, "Once")).toBeVisible();
  await expect(heading(page, "Invite people")).toBeVisible();
  expect(await familiesOf(page)).toEqual(["Once"]);

  // Another name is another family, and never the first one under its old name.
  await createWithoutAnswer(page, "Twice");
  await page.getByLabel("Name of the family").fill("Thrice");
  await press(page, "Create the family");
  await expect(heading(page, "Thrice")).toBeVisible();
  expect(await familiesOf(page)).toEqual(["Once", "Thrice", "Twice"]);
});

test("a family that was closed before the second try: says so, and the next one is new", async ({
  page,
}) => {
  await signUp(page, "again-closed@example.com");
  await createWithoutAnswer(page, "Over");
  const [made] = await send<{ id: string }[]>(page, "GET", "families");
  await send(page, "DELETE", `families/${made?.id}`);
  await press(page, "Create the family");
  await expect(alert(page)).toContainText("You've already created this family, but it's closed");
  await press(page, "Create the family");
  await expect(heading(page, "Over")).toBeVisible();
  expect(await familiesOf(page)).toEqual(["Over"]);
});

async function writeAlert(page: Page, kind: string, about: string, to = ["Grace"]) {
  await page.goto("/family");
  await button(page, "Send an alert").click();
  await page.getByLabel("What kind of alert?").selectOption(kind);
  for (const name of to) await page.getByLabel(name).check();
  await topic(page).fill(about);
}
const topicsFor = (page: Page) =>
  send<{ topic: string }[]>(page, "GET", "family/alerts/inbox").then((all) =>
    all.map((one) => one.topic).sort(),
  );

test("sending an alert again after a lost answer sends no second one", async ({
  page,
  browser,
}) => {
  const { pages } = await familyOf(page, browser, "Again alert", ["Grace"]);
  const [grace] = pages as [Page];
  const sendWithoutAnswer = async () => {
    await page.route(/\/api\/family\/alerts$/, loseAnswer);
    await button(page, "Send").click();
    await expect(alert(page)).toHaveText(
      "We don't know if your alert was sent. You can send it again: if you change nothing, nobody gets it twice.",
    );
    await page.unroute(/\/api\/family\/alerts$/);
  };
  await writeAlert(page, "Health update", "Knee");
  await sendWithoutAnswer();
  await button(page, "Send").click();
  await expect(page.getByText("Sent. It's in their inbox.")).toBeVisible();
  expect(await topicsFor(grace)).toEqual(["Knee"]);

  // What they changed must arrive, and not be taken for the first one.
  await writeAlert(page, "Health update", "Hip");
  await sendWithoutAnswer();
  await topic(page).fill("Hip, on Monday");
  await button(page, "Send").click();
  await expect(page.getByText("Sent. It's in their inbox.")).toBeVisible();
  expect(await topicsFor(grace)).toEqual(["Hip", "Hip, on Monday", "Knee"]);

  // The same words after Cancel are a new alert.
  await writeAlert(page, "Health update", "Call me");
  await sendWithoutAnswer();
  await button(page, "Cancel").click();
  await writeAlert(page, "Health update", "Call me");
  await button(page, "Send").click();
  await expect(page.getByText("Sent. It's in their inbox.")).toBeVisible();
  expect((await topicsFor(grace)).filter((one) => one === "Call me")).toHaveLength(2);
  await grace.close();
});

test("too many alerts: says when the next one can go, whom it is about, and whom to phone", async ({
  page,
  browser,
}) => {
  const { pages } = await familyOf(page, browser, "Too many alerts", ["Grace", "Ben"]);
  const grace = await idOf(pages[0] as Page);
  for (const [type, count] of [
    ["general_health_update", 5],
    ["emergency", 3],
  ] as const) {
    for (let i = 0; i < count; i++) {
      await send(page, "POST", "family/alerts", {
        type,
        topic: `Number ${i}`,
        recipientUserIds: [grace],
      });
    }
  }
  const URGENT = "phone them now";
  await writeAlert(page, "Health update", "One more", ["Grace", "Ben"]);
  await button(page, "Send").click();
  await expect(alert(page)).toContainText("in about 24 hours");
  await expect(alert(page)).toContainText("Grace");
  await expect(alert(page)).not.toContainText("Ben");
  await expect(alert(page)).not.toContainText(URGENT);
  await expect(topic(page)).toHaveValue("One more");
  await expect(page.getByLabel("Grace")).toBeChecked();

  await page.getByLabel("What kind of alert?").selectOption("Emergency");
  await button(page, "Send").click();
  await expect(alert(page)).toContainText(URGENT);
  await expect(alert(page)).toContainText("local emergency number");
  await expect(topic(page)).toHaveValue("One more");

  // Without them it goes.
  await page.getByLabel("Grace").uncheck();
  await button(page, "Send").click();
  await expect(page.getByText("Sent. It's in their inbox.")).toBeVisible();
  for (const one of pages) await one.close();
});

test("whoever manages a family sees the open offer, and hears of a no before it is seen", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Open offer", ["Grace", "Ben"]);
  const [grace, ben] = pages as [Page, Page];
  const path = `/family/${family.id}`;
  const waiting = (name: string) =>
    page.getByText(`You've asked ${name} to take over. They haven't answered yet.`);
  await page.goto(path);
  await page.getByLabel("Who should take over?").selectOption("Grace");
  await press(page, "Hand over");
  await press(page, "Ask");
  await expect(waiting("Grace")).toBeVisible();
  await page.reload();
  await expect(waiting("Grace")).toBeVisible();

  // Asking someone else is how it is taken back.
  await expect(page.getByText("If you ask someone else, Grace can't take over")).toBeVisible();
  await page.getByLabel("Who should take over?").selectOption("Ben");
  await press(page, "Hand over");
  await press(page, "Ask");
  await expect(waiting("Ben")).toBeVisible();
  await expect(waiting("Grace")).toHaveCount(0);
  await grace.goto(path);
  await expect(heading(grace, "People")).toBeVisible();
  await expect(button(grace, "Take over")).toHaveCount(0);

  await ben.goto(path);
  await press(ben, "No, thanks");
  await expect(ben.getByRole("status")).toContainText("You declined.");
  await page.reload();
  await expect(waiting("Ben")).toHaveCount(0);
  const no = "The person you asked to take over Open offer said no. You still manage it.";
  for (const at of ["/home", "/family", "/home"]) {
    await page.goto(at);
    await expect(news(page)).toContainText(no);
    await page.waitForLoadState("networkidle");
  }
  await press(page, /^Got it: /);
  await expect(news(page)).toHaveCount(0);
  for (const one of pages) await one.close();
});

// What the API refuses in a new name today, but may have stored before.
const OVERRIDE = "\u202E";
const ISOLATE_END = "\u2069";
// The mark that Persian needs inside a word, and that has to stay.
const PERSIAN = "\u0639\u0644\u06CC\u200C\u0632\u0627\u062F\u0647";

test("a name from before with hidden marks can't turn the text around it", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Marked", ["Grace", "Ben"]);
  const grace = pages[0] as Page;
  await send(grace, "POST", "family/alerts", {
    type: "general_health_update",
    topic: "Knee",
    recipientUserIds: [await idOf(page)],
  });
  // As if they had been stored like this.
  await page.route(/\/api\/(famil(y|ies)|blocks)/, async (route) => {
    const res = await route.fetch();
    const text = (await res.text())
      .replaceAll('"Grace', `"Gra${OVERRIDE}ce${ISOLATE_END}`)
      .replaceAll('"Marked"', `"Mar${OVERRIDE}ked"`)
      .replaceAll('"Ben"', `"${PERSIAN}"`);
    await route.fulfill({ response: res, body: text });
  });
  const everything = () =>
    page.evaluate(() =>
      [
        document.body.innerText,
        ...[...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")),
        ...[...document.querySelectorAll("option")].map((e) => e.textContent),
      ].join("\n"),
    );
  for (const [path, words] of [
    ["/family", "Marked"],
    [`/family/${family.id}`, "Grace"],
    ["/inbox", "Grace shared a health update"],
  ] as const) {
    await page.goto(path);
    await expect(page.locator("main")).toContainText(words);
    if (path === "/family") await button(page, "Send an alert").click();
    expect(await everything(), path).not.toMatch(/[\u202A-\u202E]/);
  }
  // One that is written from the right stays whole, and apart from the sentence around it.
  await page.goto(`/family/${family.id}`);
  await expect(heading(page, "People")).toBeVisible();
  expect(await everything()).toContain(`More about \u2068${PERSIAN}\u2069`);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  for (const one of pages) await one.close();
});

test("the forms say why a name with hidden characters can't be used", async ({ page }) => {
  await page.goto("/signup");
  await confirmEmail(page, "hidden-name@example.com");
  await page.getByLabel("First name").fill(`Ada${OVERRIDE}`);
  await button(page, "Continue").click();
  await expect(alert(page)).toHaveText(HIDDEN);
  await expect(page.getByLabel("First name")).toBeFocused();
  await fillDetails(page);
  await expect(page.getByText("Your account, step 3 of 4")).toBeVisible();

  await signUp(page, "hidden-name-me@example.com");
  await page.goto("/me/profile");
  await page.getByLabel("Last name").fill("Love\u200Blace");
  await button(page, "Save").click();
  await expect(alert(page)).toHaveText(HIDDEN);

  await page.goto("/family/new");
  await page.getByLabel("Name of the family").fill(`Our${OVERRIDE} family`);
  await press(page, "Create the family");
  await expect(alert(page)).toHaveText(HIDDEN);
  await expect(page).toHaveURL(`${WEB}/family/new`);
});
