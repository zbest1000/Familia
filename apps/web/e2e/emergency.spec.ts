// The emergency card: made by its person, read by a stranger with its code, and opened on the
// device without a network.

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { control, fromPage, look, settled, signIn, signUp, test } from "./people";

const PAGE = "/me/emergency";

/** An allergy, a medicine and a sensitive condition. */
async function addHealth(page: Page, email: string): Promise<void> {
  const statuses = await page.evaluate(
    async (headers) => {
      const add = async (path: string, body: object) =>
        (
          await fetch(`/api/health/${path}`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        ).status;
      return [
        await add("allergies", {
          allergen: "Penicillin",
          allergyType: "drug",
          status: "active",
          reaction: "Hives",
          severity: "severe",
        }),
        await add("medications", { name: "Metformin", doseText: "500 mg", status: "active" }),
        await add("conditions", { name: "Asthma", status: "active" }),
        await add("conditions", { name: "Epilepsy", status: "active", sensitivity: "sensitive" }),
      ];
    },
    await fromPage(page),
  );
  expect(statuses, email).toEqual([201, 201, 201, 201]);
}

const card = (page: Page) => page.getByTestId("emergency-card");

/** With what is suggested, and a person to call. */
async function makeCard(page: Page): Promise<void> {
  await page.goto(`${PAGE}/edit`);
  await page.getByRole("button", { name: "Add a person" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await page.getByLabel("Name", { exact: true }).fill("Cem Kaya");
  await page.getByLabel("Phone number").fill("+1 555 0100");
  await page.getByRole("button", { name: "See the card" }).click();
  await expect(page.getByRole("heading", { name: "This is what a stranger sees" })).toBeFocused();
}

async function saveCard(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Save the card" }).click();
  await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
  await expect(page.getByText("Your card is saved.")).toBeVisible();
}

async function turnCodeOn(page: Page): Promise<string> {
  await page.goto(`${PAGE}/code`);
  await page.getByRole("button", { name: "Turn the code on" }).click();
  await expect(
    page.getByRole("img", { name: "Code that opens your emergency card" }),
  ).toBeVisible();
  return page.getByLabel("The same as a link").inputValue();
}

test("someone makes a card, and sees first what a stranger will see", async ({ page }, info) => {
  const email = "emergency-make@example.com";
  await signUp(page, email);
  await addHealth(page, email);
  await page.getByRole("link", { name: /^Emergency card/ }).click();
  await page.getByRole("link", { name: "Make your card" }).click();
  await expect(page.getByText("The page also shows the country you live in")).toBeVisible();
  await expect(page.getByLabel(/^Penicillin/)).toBeChecked();
  // They say yes to each condition themselves.
  await expect(page.getByLabel(/^Asthma/)).not.toBeChecked();
  await page.getByLabel(/^Asthma/).check();
  // Only that there are some. Its name comes after a press.
  await expect(page.getByRole("heading", { name: "Sensitive records" })).toBeVisible();
  await expect(page.getByText("Epilepsy")).toHaveCount(0);

  await page.getByLabel("Blood type").selectOption("O-");
  await page.getByRole("button", { name: "Add a person" }).click();
  await page.getByRole("button", { name: "See the card" }).click();
  await expect(page.getByText("Write their name.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Cem Kaya");
  await page.getByLabel("Phone number").fill("+1 555 0100");
  await look(page, "emergency-edit", (file) => info.outputPath(file));
  await page.getByRole("button", { name: "See the card" }).click();
  await expect(page.getByRole("heading", { name: "This is what a stranger sees" })).toBeFocused();
  for (const text of ["Ada", "O-", "Penicillin", "Hives", "Metformin", "500 mg", "Asthma"]) {
    await expect(card(page)).toContainText(text);
  }
  await expect(card(page)).toContainText("Entered by the patient, not verified.");
  // The country is on the page too, whatever they chose, and the preview says so.
  await expect(page.getByText("This is the number in United States.")).toBeVisible();
  await expect(card(page)).not.toContainText("Epilepsy");
  await expect(card(page).getByRole("link", { name: "Call Cem Kaya" })).toHaveAttribute(
    "href",
    "tel:+15550100",
  );

  // A sensitive one, by itself and after a question.
  await page.getByRole("button", { name: "Change something" }).click();
  await page.getByRole("button", { name: "Show the list" }).click();
  await settled(page);
  await page.getByRole("button", { name: "Add Epilepsy to the card" }).click();
  await expect(page.getByText("Everyone who opens your card will read it.")).toBeVisible();
  await settled(page);
  await page.getByRole("button", { name: "Add to the card", exact: true }).click();
  await expect(page.getByRole("button", { name: "Take Epilepsy off the card" })).toBeVisible();
  await page.getByRole("button", { name: "See the card" }).click();
  await expect(card(page)).toContainText("Epilepsy");
  await saveCard(page);
  await expect(card(page)).toContainText("Epilepsy");
  await expect(page.getByRole("link", { name: "Call 911" })).toHaveAttribute("href", "tel:911");
  await page.getByLabel("Country you are in").selectOption("Germany");
  await expect(page.getByRole("link", { name: "Call 112" })).toBeVisible();
  await look(page, "emergency", (file) => info.outputPath(file));
});

test("a choice for an older card is not saved over a newer one", async ({ page, context }) => {
  const email = "emergency-older@example.com";
  await signUp(page, email);
  await addHealth(page, email);
  await makeCard(page);
  await saveCard(page);
  // Something is chosen and not saved, and then the card is changed in another tab.
  await page.getByRole("link", { name: "Change the card" }).click();
  await page.getByLabel("Blood type").selectOption("O-");
  await page.getByRole("link", { name: "Me", exact: true }).first().click();
  await expect(page).toHaveURL(/\/me$/);
  const other = await context.newPage();
  await other.goto(`${PAGE}/edit`);
  await other.getByLabel(/^Penicillin/).uncheck();
  await other.getByRole("button", { name: "See the card" }).click();
  await saveCard(other);

  await page.getByRole("link", { name: /^Emergency card/ }).click();
  await page.getByRole("link", { name: "Change the card" }).click();
  await expect(page.getByText(en["phone.changedElsewhere"])).toBeVisible();
  await expect(page.getByLabel(/^Penicillin/)).not.toBeChecked();
  await expect(page.getByLabel("Blood type")).toHaveValue("");
  await page.getByRole("button", { name: "See the card" }).click();
  await expect(card(page)).not.toContainText("Penicillin");
  await saveCard(page);
});

test("what is not checked yet is not on the card, and both pages say so", async ({ page }) => {
  const email = "emergency-check@example.com";
  await signUp(page, email);
  await page.goto(PAGE);
  await expect(page.getByRole("link", { name: "Make your card" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Check th/ })).toHaveCount(0);
  await addHealth(page, email);
  await makeCard(page);
  await saveCard(page);
  await expect(card(page)).toContainText("Penicillin");

  // The severe allergy on the card is now one that changed at the system it came from.
  const id = await page.evaluate(
    async (headers) => {
      const res = await fetch("/api/health/allergies", { headers });
      const [one] = (await res.json()) as { id: string }[];
      await fetch(`/api/health/allergies/${one?.id}?permanent=true`, { method: "DELETE", headers });
      return one?.id;
    },
    await fromPage(page),
  );
  const pending = { source: "fhir_import_pending", severity: "severe" };
  await control("import", email, {
    kind: "allergy",
    fields: JSON.stringify({ ...pending, id, allergen: "Penicillin" }),
  });
  await page.goto(PAGE);
  await expect(card(page)).toBeVisible();
  await expect(card(page)).not.toContainText("Penicillin");
  await expect(page.getByText(en["emergency.toCheck.one"])).toBeVisible();
  await expect(page.getByText(en["emergency.toCheck.chosen"])).toBeVisible();
  await page.getByRole("link", { name: "Change the card" }).click();
  await expect(page.getByLabel(/^Metformin/)).toBeVisible();
  await expect(page.getByText(en["emergency.toCheck.chosen"])).toBeVisible();
  await expect(page.getByLabel(/^Penicillin/)).toHaveCount(0);

  // Another one, which was never on it. They count together.
  await control("import", email, {
    kind: "medication",
    fields: JSON.stringify({ source: "fhir_import_pending", name: "Zebramycin" }),
  });
  await page.goto(PAGE);
  await expect(page.getByText(en["emergency.toCheck.many"].replace("{count}", "2"))).toBeVisible();
  await page.getByRole("link", { name: "Check them" }).click();
  await page.getByRole("link", { name: "Penicillin" }).click();
  await settled(page);
  await page.getByRole("button", { name: "This is right" }).click();
  await expect(page.getByTestId("news")).toContainText("Saved. Here is the next one.");

  // Checked, so it is on the card again, without doing anything there.
  await page.goto(PAGE);
  await expect(card(page)).toContainText("Penicillin");
  await expect(page.getByText(en["emergency.toCheck.one"])).toBeVisible();
  await expect(page.getByText(en["emergency.toCheck.chosen"])).toHaveCount(0);
});

test("a stranger opens it with the code, until it is switched off", async ({
  page,
  browser,
}, info) => {
  const email = "emergency-code@example.com";
  await signUp(page, email);
  await addHealth(page, email);
  await makeCard(page);
  await saveCard(page);
  const url = await turnCodeOn(page);
  expect(url).toMatch(/\/e#[\w-]{43}$/);
  await look(page, "emergency-code", (file) => info.outputPath(file));

  await page.getByLabel("Write my name, allergies and contacts under the code").check();
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save as a picture" }).click();
  expect((await saved).suggestedFilename()).toBe("emergency-card.png");
  await (await saved).saveAs(info.outputPath("picture.png"));

  // It is shown only this once.
  await page.reload();
  await expect(page.getByText("We can't show the code again.")).toBeVisible();
  await expect(page.getByText("Nobody has opened your card with a code yet.")).toBeVisible();

  const elsewhere = await browser.newContext();
  const stranger = await elsewhere.newPage();
  const token = url.split("#")[1] ?? "";
  const asked: string[] = [];
  stranger.on("request", (request) => asked.push(request.url()));
  const answer = stranger.waitForResponse("**/api/emergency/open");
  const opened = await stranger.goto(url);
  expect(opened?.headers()).toMatchObject({
    "x-robots-tag": expect.stringContaining("noindex") as unknown,
    "cache-control": expect.stringContaining("no-store") as unknown,
    "referrer-policy": "no-referrer",
  });
  expect((await answer).headers()).toMatchObject({
    "x-robots-tag": expect.stringContaining("noindex") as unknown,
    "cache-control": expect.stringContaining("no-store") as unknown,
  });
  await expect(card(stranger)).toContainText("Penicillin");
  await expect(card(stranger)).not.toContainText("Epilepsy");
  await expect(stranger.getByText(email)).toHaveCount(0);
  await expect(stranger.getByRole("link", { name: "Call 911" })).toBeVisible();
  await expect(stranger.getByText("Not yet reviewed by a doctor.")).toBeVisible();
  // As text: no page points at another site.
  await expect(stranger.locator("body")).toContainText(
    /Source: UK Foreign Office\s*www\.gov\.uk\/foreign-travel-advice\/usa\/getting-help/,
  );
  await expect(stranger.getByRole("link", { name: /Source/ })).toHaveCount(0);
  expect(asked.filter((address) => address.includes(token))).toEqual([]);
  expect(await elsewhere.cookies()).toEqual([]);
  await look(stranger, "emergency-open", (file) => info.outputPath(file));

  // Its person sees that it was opened, here and in an email.
  await page.reload();
  await expect(
    page.getByRole("region", { name: "When it was opened" }).getByRole("listitem"),
  ).toHaveCount(1);
  await expect.poll(() => control("emails", email)).toContain("Your emergency card was opened");

  await settled(page);
  await page.getByRole("button", { name: "Switch the code off" }).click();
  await settled(page);
  await page.getByRole("button", { name: "Switch the code off" }).click();
  await expect(page.getByText("The code is off. It opens nothing any more.")).toBeVisible();
  await stranger.reload();
  await expect(stranger.getByRole("heading", { name: "This code doesn't work" })).toBeVisible();
  await expect(card(stranger)).toHaveCount(0);
  await elsewhere.close();
});

test("a copy on the device opens without a network, and signing out asks about it", async ({
  page,
  context,
}, info) => {
  const email = "emergency-device@example.com";
  await signUp(page, email);
  await addHealth(page, email);
  await makeCard(page);
  await saveCard(page);
  await page.getByRole("button", { name: "Keep it on this device" }).click();
  await expect(page.getByText("A copy of your card is on this device.")).toBeVisible();

  await context.setOffline(true);
  const offline = await context.newPage();
  await offline.goto("/sos");
  await expect(card(offline)).toContainText("Penicillin");
  await expect(offline.getByRole("link", { name: "Call 911" })).toBeVisible();
  await offline.reload();
  await expect(card(offline)).toContainText("Cem Kaya");
  await look(offline, "sos", (file) => info.outputPath(file));
  await context.setOffline(false);

  // It keeps up with the card.
  await page.goto(`${PAGE}/edit`);
  await page.getByLabel(/^Penicillin/).uncheck();
  await page.getByRole("button", { name: "See the card" }).click();
  await saveCard(page);
  await offline.reload();
  await expect(card(offline)).toContainText("Metformin");
  await expect(card(offline)).not.toContainText("Penicillin");

  await page.goto("/home");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Your emergency card is on this device" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Remove it and sign out" }).click();
  await expect(page).toHaveURL(/\/(signin)?(\?.*)?$/);
  await offline.reload();
  await expect(
    offline.getByRole("heading", { name: "There is no emergency card on this device" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)),
  ).toBe(0);
});

async function keepCopy(page: Page, email: string): Promise<void> {
  await signUp(page, email);
  await makeCard(page);
  await saveCard(page);
  await page.getByRole("button", { name: "Keep it on this device" }).click();
  await expect(page.getByText("A copy of your card is on this device.")).toBeVisible();
}

test("signing this device out on the page of devices asks about the copy too", async ({ page }) => {
  await keepCopy(page, "emergency-devices@example.com");
  await page.goto("/me/sessions");
  await page.getByRole("button", { name: /^Sign out/ }).click();
  await expect(
    page.getByRole("heading", { name: "Your emergency card is on this device" }),
  ).toBeFocused();
  await expect(page).toHaveURL(/\/me\/sessions$/);
  await page.getByRole("button", { name: "Remove it and sign out" }).click();
  await expect(page).toHaveURL(/\/(signin)?(\?.*)?$/);
  await page.goto("/sos");
  await expect(
    page.getByRole("heading", { name: "There is no emergency card on this device" }),
  ).toBeVisible();
});

test("a copy that was left goes for someone whose account is not finished", async ({
  page,
  browser,
}) => {
  await keepCopy(page, "emergency-left-2@example.com");
  await page.goto("/home");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Leave it and sign out" }).click();
  await expect(page).toHaveURL(/\/(signin)?(\?.*)?$/);
  const other = "emergency-unfinished@example.com";
  const elsewhere = await browser.newContext();
  await signUp(await elsewhere.newPage(), other);
  await elsewhere.close();
  await control("from-before", other);
  await signIn(page, other);
  await expect(page).toHaveURL(/\/setup\/account/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/sos");
  await expect(
    page.getByRole("heading", { name: "There is no emergency card on this device" }),
  ).toBeVisible();
});

test("the browser is asked to keep the copy, and nothing is promised", async ({ browser }) => {
  for (const [name, isApple] of [
    ["iphone", true],
    ["other", false],
  ] as const) {
    const iPhone =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
    const context = await browser.newContext(isApple ? { userAgent: iPhone } : {});
    const page = await context.newPage();
    await page.addInitScript(() => {
      navigator.storage.persist = () => {
        document.documentElement.dataset.askedToKeep = "yes";
        return Promise.resolve(false);
      };
    });
    await keepCopy(page, `emergency-storage-${name}@example.com`);
    await expect(page.locator("html")).toHaveAttribute("data-asked-to-keep", "yes");
    await expect(page.getByText(/may remove the copy without telling you/)).toBeVisible();
    await expect(page.getByText(/^Add that page to your home screen/)).toHaveCount(isApple ? 0 : 1);
    await expect(page.getByText(/^On an iPhone or iPad, open that page/)).toHaveCount(
      isApple ? 1 : 0,
    );
    await context.close();
  }
});

test("a copy that was left goes when someone else signs in", async ({ page }) => {
  await keepCopy(page, "emergency-left@example.com");
  await page.goto("/home");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Leave it and sign out" }).click();
  await expect(page).toHaveURL(/\/(signin)?(\?.*)?$/);
  await page.goto("/sos");
  await expect(card(page)).toContainText("Cem Kaya");

  await signUp(page, "emergency-next@example.com", "Dia");
  await page.goto("/sos");
  await expect(card(page)).toHaveCount(0);
});
