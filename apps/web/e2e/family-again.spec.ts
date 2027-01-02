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
const MINUTE = 60_000;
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

async function createWithoutAnswer(page: Page, name: string, open = true) {
  if (open) await page.goto("/family/new");
  await page.getByLabel("Name of the family").fill(name);
  await settled(page);
  await page.getByLabel(AGREE).check();
  await page.route("**/api/families", loseAnswer);
  await button(page, "Create the family").click();
  await expect(alert(page)).toHaveText(
    "We don't know if your family was created. Look under Family first, before you try again.",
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

  // Another one that worked in between doesn't make the first one new.
  await page.goto("/family");
  await page.getByRole("link", { name: "Create a family" }).click();
  await createWithoutAnswer(page, "Alpha", false);
  await page.getByLabel("Name of the family").fill("Beta");
  await press(page, "Create the family");
  await expect(heading(page, "Beta")).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "Family", exact: true }).click();
  await page.getByRole("link", { name: "Create a family" }).click();
  await page.getByLabel("Name of the family").fill("Alpha");
  await settled(page);
  await page.getByLabel(AGREE).check();
  await press(page, "Create the family");
  await expect(heading(page, "Alpha")).toBeVisible();
  expect((await familiesOf(page)).filter((name) => name === "Alpha")).toHaveLength(1);
});

test("the same family name more than an hour later is another family", async ({ page }) => {
  await signUp(page, "again-later@example.com");
  const now = Date.now();
  await page.clock.setFixedTime(now);
  await createWithoutAnswer(page, "Later");
  await page.clock.setFixedTime(now + 61 * MINUTE);
  await press(page, "Create the family");
  await expect(heading(page, "Later")).toBeVisible();
  expect(await familiesOf(page)).toEqual(["Later", "Later"]);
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
  await fillAlert(page, kind, about, to);
}
async function fillAlert(page: Page, kind: string, about: string, to = ["Grace"]) {
  await page.getByLabel("What kind of alert?").selectOption(kind);
  for (const name of to) await page.getByLabel(name).check();
  await topic(page).fill(about);
}
const topicsFor = (page: Page) =>
  send<{ topic: string }[]>(page, "GET", "family/alerts/inbox").then((all) =>
    all.map((one) => one.topic).sort(),
  );

const SENT = "Sent. They find it under Alerts for you.";
const ALREADY = /^This alert was already sent at \d{1,2}:\d{2}/;
const ANEW = "Send it again as a new one";

const PHONE =
  "If it's urgent, phone them now. If someone is in danger, call your local emergency number.";

/** `andThen` is what the same message says after that. */
async function sendWithoutAnswer(page: Page, andThen = "") {
  await page.route(/\/api\/family\/alerts$/, loseAnswer);
  await button(page, "Send").click();
  await expect(alert(page)).toHaveText(
    "We don't know if your alert was sent. If you send it again now and change nothing, we'll say if it was already sent." +
      andThen,
  );
  await page.unroute(/\/api\/family\/alerts$/);
}

test("an alert again after a lost answer: says when it was sent, and can send a new one", async ({
  page,
  browser,
}) => {
  const { pages } = await familyOf(page, browser, "Again alert", ["Grace"]);
  const [grace] = pages as [Page];
  await writeAlert(page, "Health update", "Knee");
  await sendWithoutAnswer(page);
  await button(page, "Send").click();
  await expect(page.getByText(ALREADY)).toBeFocused();
  await expect(page.getByText(SENT)).toHaveCount(0);
  expect(await topicsFor(grace)).toEqual(["Knee"]);
  await press(page, ANEW);
  await expect(page.getByText(SENT)).toBeVisible();
  await expect(button(page, ANEW)).toHaveCount(0);
  expect(await topicsFor(grace)).toEqual(["Knee", "Knee"]);

  // What they changed must arrive, and not be taken for the first one.
  await writeAlert(page, "Health update", "Hip");
  await sendWithoutAnswer(page);
  await topic(page).fill("Hip, on Monday");
  await button(page, "Send").click();
  await expect(page.getByText(SENT)).toBeVisible();
  expect(await topicsFor(grace)).toEqual(["Hip", "Hip, on Monday", "Knee", "Knee"]);

  // Written anew after Cancel, they still hear of the first one.
  await writeAlert(page, "Health update", "Call me");
  await sendWithoutAnswer(page);
  await button(page, "Cancel").click();
  await button(page, "Send an alert").click();
  await fillAlert(page, "Health update", "Call me");
  await button(page, "Send").click();
  await expect(page.getByText(ALREADY)).toBeVisible();
  expect((await topicsFor(grace)).filter((one) => one === "Call me")).toHaveLength(1);

  // If the new one can't go, what they wrote is there again.
  await page.route(/\/api\/family\/alerts$/, (route) => route.fulfill({ status: 500 }));
  await press(page, ANEW);
  await expect(alert(page)).toBeVisible();
  await expect(topic(page)).toHaveValue("Call me");
  await grace.close();
});

test("the same emergency ten minutes later is a new alert", async ({ page, browser }) => {
  const { pages } = await familyOf(page, browser, "Again emergency", ["Grace"]);
  const [grace] = pages as [Page];
  const now = Date.now();
  await page.clock.setFixedTime(now);
  await writeAlert(page, "Emergency", "Come now");
  await sendWithoutAnswer(page, ` ${PHONE}`);
  await page.clock.setFixedTime(now + 11 * MINUTE);
  await button(page, "Send").click();
  await expect(page.getByText(SENT)).toBeVisible();
  expect(await topicsFor(grace)).toEqual(["Come now", "Come now"]);
  await grace.close();
});

test("an emergency that surely wasn't sent says to phone, and other alerts don't", async ({
  page,
  browser,
}) => {
  const { pages } = await familyOf(page, browser, "Failed emergency", ["Grace"]);
  await writeAlert(page, "Emergency", "Come now");
  await page.context().setOffline(true);
  await button(page, "Send").click();
  await expect(alert(page)).toContainText(PHONE);
  await page.getByLabel("What kind of alert?").selectOption("Health update");
  await button(page, "Send").click();
  await expect(alert(page)).toHaveText(/^(?!.*phone them)./);
  await page.context().setOffline(false);
  for (const one of pages) await one.close();
});

test("too many alerts: says when the next one can go, whom it is about, and whom to phone", async ({
  page,
  browser,
}) => {
  const { pages } = await familyOf(page, browser, "Too many alerts", ["Grace", "Ben"]);
  const [grace, ben] = [await idOf(pages[0] as Page), await idOf(pages[1] as Page)];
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
  await expect(page.getByText(SENT)).toBeVisible();

  // If it is everyone they chose, leaving them out would leave nobody.
  for (let i = 0; i < 2; i++) {
    await send(page, "POST", "family/alerts", {
      type: "emergency",
      topic: `Ben ${i}`,
      recipientUserIds: [ben],
    });
  }
  await writeAlert(page, "Emergency", "Both", ["Grace", "Ben"]);
  await button(page, "Send").click();
  await expect(alert(page)).toContainText("Everyone you chose has had as many alerts");
  await expect(alert(page)).toContainText(URGENT);
  await expect(alert(page)).not.toContainText(/leave/);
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

  // Asking someone else takes it back too.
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

test("an offer to take over can be taken back, and if it was accepted first, the page says so", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Taken back", ["Grace"]);
  const [grace] = pages as [Page];
  const path = `/family/${family.id}`;
  const offer = { userId: await idOf(grace) };
  const waiting = page.getByText("You've asked Grace to take over. They haven't answered yet.");
  await send(page, "POST", `families/${family.id}/handover`, offer);
  await grace.goto(path);
  await expect(button(grace, "Take over")).toBeVisible();
  await page.goto(path);
  await expect(waiting).toBeVisible();
  await press(page, "Take it back");
  await expect(page.getByText("Grace can't take over then. We don't tell them")).toBeVisible();
  await press(page, "Cancel");
  await expect(waiting).toBeVisible();
  await press(page, "Take it back");
  await press(page, "Take it back");
  await expect(page.getByText("You took it back. Grace can't take over")).toBeFocused();
  await expect(waiting).toHaveCount(0);

  // Grace still has it on the screen, and finds out by trying.
  await press(grace, "Take over");
  await expect(alert(grace)).toHaveText("You can't take over any more.");
  await expect(button(grace, "Take over")).toHaveCount(0);

  // The other way round, Grace was first.
  await send(page, "POST", `families/${family.id}/handover`, offer);
  await page.reload();
  await press(page, "Take it back");
  const mine = await send<{ id: string; offerId: string }[]>(grace, "GET", "families");
  await send(grace, "POST", `families/handovers/${mine[0]?.offerId}`, { accept: true });
  await press(page, "Take it back");
  await expect(alert(page)).toHaveText("You don't manage this family any more.");
  await expect(button(page, "Take it back")).toHaveCount(0);
  await grace.close();
});

test("an offer that is taken back before it was read is not news", async ({ page, browser }) => {
  const { family, pages } = await familyOf(page, browser, "Not news", ["Grace"]);
  const [grace] = pages as [Page];
  await grace.goto("/home");
  await grace.waitForLoadState("networkidle");
  await send(page, "POST", `families/${family.id}/handover`, { userId: await idOf(grace) });
  await grace.goto("/family");
  await expect(news(grace)).toContainText("take over");
  await send(page, "DELETE", `families/${family.id}/handover`);
  await grace.reload();
  await expect(heading(grace, "Your families")).toBeVisible();
  await grace.waitForLoadState("networkidle");
  await expect(news(grace).getByText("take over")).toHaveCount(0);
  await grace.close();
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
