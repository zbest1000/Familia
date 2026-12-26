// The forms behind sign-in: what is too long, what a screen reader hears, and where the
// keyboard goes on afterwards.

import { TEXT_LIMITS } from "@familia/domain";
import { expect, type Locator, type Page } from "@playwright/test";

import { control, signUp, test } from "./people";
import { addRecords } from "./records";

const button = (page: Page | Locator, name: string) =>
  page.getByRole("button", { name, exact: true });
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const focused = (page: Page) => page.locator(":focus");
const pdf = (name = "scan.pdf") => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-1.4"),
});

/** Presses it with the keyboard, as someone does who then needs the focus. */
async function press(target: Locator): Promise<void> {
  await target.focus();
  await target.press("Enter");
}

/** One more than fits is refused with the name of the field. What fits is saved. */
async function limit(
  page: Page,
  { label, most, send, path }: { label: string; most: number; send: string; path: string },
): Promise<void> {
  const field = page.getByLabel(label);
  let sent = 0;
  const count = (req: { method(): string }) => (sent += req.method() === "POST" ? 1 : 0);
  page.on("request", count);
  await field.fill("x".repeat(most + 1));
  await button(page, send).click();
  await expect(alert(page)).toHaveText(
    `"${label.replace(" (optional)", "")}" is too long. It can have up to ${most} characters, and yours has ${most + 1}.`,
  );
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveValue("x".repeat(most + 1));
  expect(sent).toBe(0);
  page.off("request", count);

  // Spaces around it do not count.
  await field.fill(` ${"x".repeat(most)} `);
  const answer = page.waitForResponse(
    (res) => res.url().endsWith(path) && res.request().method() === "POST",
  );
  await button(page, send).click();
  expect((await answer).ok()).toBe(true);
}

test.describe("text that is too long is named, and nothing is lost", () => {
  for (const [label, most] of [
    ["Name", TEXT_LIMITS.medicationName],
    ["Dose (optional)", TEXT_LIMITS.dose],
    ["How often (optional)", TEXT_LIMITS.frequency],
    ["Why you take it (optional)", TEXT_LIMITS.medicationReason],
  ] as const) {
    test(`a medication: ${label}`, async ({ page }) => {
      await signUp(page, `limit-${most}-${label.length}@example.com`);
      await page.goto("/health");
      await button(page, "Add").first().click();
      if (label !== "Name") await page.getByLabel("Name").fill("Levothyroxine");
      await limit(page, { label, most, send: "Save", path: "/health/medications" });
    });
  }

  test("a condition", async ({ page }) => {
    await signUp(page, "limit-condition@example.com");
    await page.goto("/health");
    await button(page, "Add").last().click();
    const most = TEXT_LIMITS.conditionName;
    await limit(page, { label: "Name", most, send: "Save", path: "/health/conditions" });
  });

  test("a check-in, a document, a packet and an alert", async ({ page }) => {
    await signUp(page, "limit-others@example.com");
    await page.goto("/checkin");
    await limit(page, {
      label: "Anything else (optional)",
      most: TEXT_LIMITS.checkInNote,
      send: "Save check-in",
      path: "/health/check-ins",
    });
    await page.goto("/vault");
    await page.getByLabel("File (a PDF or a photo)").setInputFiles(pdf());
    await limit(page, {
      label: "Title (optional)",
      most: TEXT_LIMITS.documentTitle,
      send: "Upload",
      path: "/vault/documents",
    });
    await page.goto("/packet");
    await limit(page, {
      label: "Reason / specialty (optional)",
      most: TEXT_LIMITS.packetReason,
      send: "Generate PDF",
      path: "/exports/doctor-packet",
    });
  });
});

test("each change on the health page is said, and the keyboard goes on from there", async ({
  page,
}) => {
  await signUp(page, "said-health@example.com");
  await page.goto("/health");
  await press(button(page, "Add").first());
  await page.getByLabel("Name").fill("Levothyroxine");
  await press(button(page, "Save"));
  await expect(focused(page)).toHaveText("Levothyroxine is added.");
  await expect(focused(page)).toHaveRole("status");
  await press(button(page, "Add").last());
  await page.getByLabel("Name").fill("Asthma");
  await press(button(page, "Save"));
  await expect(focused(page)).toHaveText("Asthma is added.");
  page.on("dialog", (dialog) => void dialog.accept());
  await press(button(page, "Mark as completed"));
  await expect(focused(page)).toHaveText("Levothyroxine is marked as completed.");
});

test("a check-in says that it is saved, and its note has a name", async ({ page }) => {
  await signUp(page, "said-checkin@example.com");
  await page.goto("/checkin");
  await page.getByLabel("Anything else (optional)").fill("Slept well");
  await page.route("**/api/health/check-ins", (route) => route.fulfill({ status: 500 }));
  await press(button(page, "Save check-in"));
  await expect(alert(page)).toBeVisible({ timeout: 15_000 });
  await expect(button(page, "Save check-in")).toBeFocused();
  await page.unrouteAll();
  await press(button(page, "Save check-in"));
  await expect(focused(page)).toHaveText("Saved");
  await expect(page.getByRole("status")).toContainText("Your check-in is saved.");
});

test("an upload is said, empties the form, and keeps the accents of the file", async ({ page }) => {
  await signUp(page, "said-upload@example.com");
  await page.goto("/vault");
  const file = page.getByLabel("File (a PDF or a photo)");
  // The second is as macOS writes it: "e" and an accent.
  for (const name of ["Röntgen – Befund.pdf", "Re\u0301sultat.pdf", "検査.pdf"]) {
    await file.setInputFiles(pdf(name));
    await press(button(page, "Upload"));
    await expect(focused(page)).toHaveText(`Uploaded: ${name.normalize("NFC")}`);
    await expect(focused(page)).toHaveRole("status");
    expect(await file.evaluate((el) => (el as HTMLInputElement).files?.length)).toBe(0);
    await expect(button(page, "Upload")).toBeDisabled();
  }
  await expect(page.locator("strong")).toHaveText([
    "検査.pdf",
    "Résultat.pdf",
    "Röntgen – Befund.pdf",
  ]);

  await file.setInputFiles(pdf());
  await page.route("**/api/vault/documents", (route) => route.fulfill({ status: 500 }));
  await press(button(page, "Upload"));
  await expect(alert(page)).toHaveText("We couldn't upload that file. Try again.");
  await expect(button(page, "Upload")).toBeFocused();
});

test("the packet page uses the words of the packet, and says why there is none", async ({
  page,
}) => {
  await signUp(page, "said-packet@example.com");
  await page.goto("/packet");
  await expect(page.getByLabel("Current medications")).toBeChecked();
  await expect(page.getByLabel("Current conditions")).toBeChecked();
  const reason = page.getByLabel("Reason / specialty (optional)");
  await reason.fill("心臓");
  const message = `The packet can't show these characters: 心 臓. They are in the reason for this packet.`;
  await page.route("**/api/exports/doctor-packet", (route) =>
    route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({
        error: "packet_unprintable_text",
        field: "reason",
        characters: "心 臓",
        message,
      }),
    }),
  );
  await page.getByLabel("Current conditions").uncheck();
  await press(button(page, "Generate PDF"));
  await expect(alert(page)).toHaveText(message);
  await expect(reason).toHaveValue("心臓");
  await expect(page.getByLabel("Current conditions")).not.toBeChecked();
  await expect(button(page, "Generate PDF")).toBeFocused();
});

/** Two people who are connected, with a page for each. */
async function connected(page: Page, name: string): Promise<{ ada: Page; bob: Page }> {
  const link = await makeLink(page, `${name}-ada@example.com`);
  const context = await page.context().browser()?.newContext();
  if (!context) throw new Error("no browser");
  const bob = await context.newPage();
  await signUp(bob, `${name}-bob@example.com`, "Bob");
  await bob.goto(link);
  await press(button(bob, "Accept and connect"));
  await expect(focused(bob)).toHaveText("Connected");
  await expect(bob.getByRole("status")).toContainText("You can now see each other's name");
  await page.goto("/family");
  return { ada: page, bob };
}

async function makeLink(page: Page, email: string): Promise<string> {
  await signUp(page, email);
  await page.goto("/family");
  await press(button(page, "Make an invite"));
  await page.getByLabel("They are my…").selectOption({ index: 1 });
  await press(button(page, "Make a link"));
  await expect(focused(page)).toContainText("Send this link to one person.");
  return (await page.getByText(/\/accept\//).textContent()) ?? "";
}

test.describe("cancelling an invite", () => {
  const stateOf = async (page: Page, link: string) => {
    const tab = await page.context().newPage();
    await tab.goto(link);
    const main = tab.getByRole("main");
    await expect(main.getByRole("link", { name: "Go to the home page" })).toBeVisible();
    const text = await main.innerText();
    await tab.close();
    return text;
  };

  test("ends the link", async ({ page }) => {
    const link = await makeLink(page, "cancel-1@example.com");
    expect(await stateOf(page, link)).toContain("This is your own invite.");
    await expect(button(page, "Cancel")).toHaveCount(0);
    await press(button(page, "Cancel this invite"));
    await expect(focused(page)).toHaveText(
      "The invite is cancelled. The link doesn't work any more.",
    );
    await expect(page.getByText(/\/accept\//)).toHaveCount(0);
    expect(await stateOf(page, link)).not.toContain("This is your own invite.");
    await expect(button(page, "Make an invite")).toBeVisible();
  });

  test("says so when that fails, and closing keeps the link", async ({ page }) => {
    const link = await makeLink(page, "cancel-2@example.com");
    await page.route("**/api/family/invites/*", (route) => route.abort());
    await press(button(page, "Cancel this invite"));
    await expect(alert(page)).toHaveText(
      "We couldn't cancel the invite, so the link may still work. Try again.",
      { timeout: 15_000 },
    );
    await expect(button(page, "Cancel this invite")).toBeFocused();
    await expect(page.getByText(link)).toBeVisible();
    await page.unrouteAll();
    await press(button(page, "Done"));
    await expect(page.getByText(link)).toHaveCount(0);
    expect(await stateOf(page, link)).toContain("This is your own invite.");
  });

  test("says so when someone was faster", async ({ page, browser }) => {
    const link = await makeLink(page, "cancel-3@example.com");
    const bob = await browser.newPage();
    await signUp(bob, "cancel-3-bob@example.com", "Bob");
    await bob.goto(link);
    await button(bob, "Accept and connect").click();
    await expect(bob.getByRole("heading", { name: "Connected" })).toBeVisible();
    await press(button(page, "Cancel this invite"));
    await expect(focused(page)).toContainText("This invite was already answered, or it has ended.");
    await expect(page.getByText("Bob", { exact: true })).toBeVisible();
    await bob.close();
  });
});

test("alerts and relatives: each change is said, and the keyboard goes on", async ({ page }) => {
  const { ada, bob } = await connected(page, "said-family");
  await press(button(bob, "Send alert").or(bob.getByRole("link", { name: "Open Family" })));
  await expect(bob).toHaveURL(/\/family/);

  await press(button(ada, "Send alert"));
  await ada.getByLabel("What kind of alert?").selectOption("general_health_update");
  const topic = ada.getByLabel("What is it about?");
  await topic.fill("x".repeat(TEXT_LIMITS.alertTopic + 1));
  await press(button(ada, "Send"));
  await expect(alert(ada)).toContainText('"What is it about?" is too long.');
  await expect(topic).toBeFocused();
  await topic.fill("New glasses");
  await press(button(ada, "Send"));
  await expect(focused(ada)).toHaveText("Sent. It's in their inbox.");
  // Nothing is left to cancel.
  await expect(button(ada, "Cancel")).toHaveCount(0);
  await press(button(ada, "Close"));
  await expect(button(ada, "Send alert")).toBeFocused();

  await bob.goto("/inbox");
  await press(button(bob, "Mark as read"));
  await expect(focused(bob)).toHaveText("Marked as read.");

  ada.on("dialog", (dialog) => void dialog.accept());
  await press(button(ada, "Remove"));
  await expect(focused(ada)).toHaveText("Bob is removed.");
  await bob.context().close();
});

test("two devices of the same kind have buttons with different names", async ({
  page,
  browser,
}) => {
  const email = "same-kind@example.com";
  await signUp(page, email);
  for (let i = 0; i < 2; i++) {
    const other = await browser.newPage();
    await other.goto("/signin");
    await other.getByLabel("Email").fill(email);
    await button(other, "Send code").click();
    await expect(other.getByLabel(`Code sent to ${email}`)).toBeVisible();
    await other.getByRole("textbox").fill(await control("code", email));
    await button(other, "Verify and sign in").click();
    await expect(other.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
    // The names have the time to the second.
    await other.waitForTimeout(1_100);
    await other.close();
  }
  await page.goto("/me/sessions");
  const buttons = page.getByRole("listitem").getByRole("button");
  await expect(buttons).toHaveCount(3);
  const names = await buttons.evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")));
  expect(new Set(names).size).toBe(3);
  await expect(page.getByRole("button", { name: /, this device$/ })).toHaveCount(1);
  await press(page.getByRole("button", { name: /Last used/ }).first());
  await expect(focused(page)).toContainText("is signed out.");
});

test("the activity log shows the view that was chosen last", async ({ page }) => {
  await signUp(page, "late-view@example.com");
  await addRecords(page);
  await page.goto("/audit");
  const [all, mine] = [
    button(page, "Everything about my data"),
    button(page, "What I did with my own data"),
  ];
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("table")).toBeVisible();

  // "What I did" is answered late, after they went back.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/api\/audit\?.*by_me/, async (route) => {
    const response = await route.fetch();
    const log = (await response.json()) as { items: { eventType: string }[] };
    await held;
    const items = log.items.map((item) => ({ ...item, eventType: "auth.recovery_requested" }));
    await route.fulfill({ response, json: { ...log, items } });
  });
  await mine.click();
  await expect(mine).toHaveAttribute("aria-pressed", "true");
  await expect(all).toHaveAttribute("aria-pressed", "false");
  await all.click();
  await expect(page.getByRole("table")).toBeVisible();
  const before = await page.getByRole("table").innerText();
  const late = page.waitForResponse(/by_me/);
  release();
  await late;
  await page.waitForTimeout(300);
  expect(await page.getByRole("table").innerText()).toBe(before);
});

test("after too many requests, pages say when to try again", async ({ page }) => {
  await signUp(page, "too-many@example.com");
  for (const [path, api] of [
    ["/home", "/health/medications"],
    ["/health", "/health/conditions"],
    ["/vault", "/vault/documents"],
    ["/audit", "/audit"],
    ["/me/sessions", "/auth/sessions"],
    ["/me/security", "/auth/totp"],
    ["/family", "/family/relationships"],
    ["/inbox", "/family/alerts/inbox"],
    ["/home", "/users/me"],
  ] as const) {
    const those = (url: URL) => url.pathname === `/api${api}`;
    await page.route(those, (route) =>
      route.fulfill({ status: 429, headers: { "Retry-After": "57" }, body: "{}" }),
    );
    await page.goto(path);
    await expect(page.getByText(/too many tries.*Try again in 5\d seconds\./), path).toBeVisible();
    await expect(page.getByText("Loading…")).toHaveCount(0);
    await page.unroute(those);
  }
  await page.goto("/checkin");
  await page.route("**/api/health/check-ins", (route) =>
    route.fulfill({ status: 429, headers: { "Retry-After": "57" }, body: "{}" }),
  );
  await page.getByLabel("Anything else (optional)").fill("Slept well");
  await button(page, "Save check-in").click();
  await expect(alert(page)).toContainText("Try again in 57 seconds.");
});
