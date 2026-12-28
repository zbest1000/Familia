import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { control, fromPage, signUp, test } from "./people";

const MB = 1024 * 1024;
const TOO_LARGE = "That file is too large. Files can be up to 25 MB.";

const pdf = (buffer: Buffer) => ({ name: "scan.pdf", mimeType: "application/pdf", buffer });

test("a document can have 25 MB, and a larger one gets one clear message", async ({ page }) => {
  await signUp(page, "vault@example.com");
  await page.goto("/records/documents");
  const input = page.locator("input[type=file]");
  const upload = page.getByRole("button", { name: "Upload" });

  await input.setInputFiles(pdf(Buffer.alloc(25 * MB)));
  await upload.click();
  await expect(page.getByText("25 MB PDF")).toBeVisible({ timeout: 15_000 });

  // The page itself refuses this one, without sending it.
  let sent = 0;
  page.on("request", (req) => (sent += req.method() === "POST" ? 1 : 0));
  await input.setInputFiles(pdf(Buffer.alloc(25 * MB + 1)));
  await upload.click();
  await expect(page.getByText(TOO_LARGE)).toBeVisible();
  expect(sent).toBe(0);
  await expect(page.getByText("25 MB PDF")).toHaveCount(1);

  // The API refuses it too, and so does the web server further up.
  const statuses = await page.evaluate(
    async ({ sizes, headers }) => {
      const all = [];
      for (const size of sizes) {
        const body = new FormData();
        body.append("file", new Blob([new Uint8Array(size)], { type: "application/pdf" }), "x.pdf");
        all.push((await fetch("/api/vault/documents", { method: "POST", headers, body })).status);
      }
      return all;
    },
    { sizes: [25 * MB + 1, 27 * MB], headers: await fromPage(page) },
  );
  expect(statuses).toEqual([413, 413]);
});

test("shows the same message when a server refuses the size", async ({ page }) => {
  await signUp(page, "vault2@example.com");
  await page.goto("/records/documents");
  // As the Ingress would.
  await page.route("**/api/vault/documents", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 413, contentType: "text/html", body: "<h1>413</h1>" })
      : route.continue(),
  );
  await page.locator("input[type=file]").setInputFiles(pdf(Buffer.from("x")));
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText(TOO_LARGE)).toBeVisible();
});

test("says when only a part of a document was read", async ({ page }) => {
  const email = "vault3@example.com";
  await signUp(page, email);
  const documents: [title: string, read: Record<string, string>, line: RegExp, isWhole: boolean][] =
    [
      ["Twenty", { pages: "20", of: "22" }, /· Text partly read · 20 of 22 pages read$/, false],
      ["One", { pages: "0", of: "1" }, /· the only page was not read completely$/, false],
      ["Long", { pages: "3", of: "3", length: "50001" }, /· too long to read completely$/, false],
      ["Whole", { pages: "22", of: "22" }, /· Text read$/, true],
      ["Older", {}, /· Text read$/, true],
    ];
  await page.goto("/records/documents");
  for (const [title, read] of documents) {
    await page.getByLabel("Title (optional)").fill(title);
    await page.locator("input[type=file]").setInputFiles(pdf(Buffer.from("x")));
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByRole("link", { name: new RegExp(`^${title}`) })).toBeVisible();
    await control("document-read", email, { title, ...read });
  }
  await page.reload();
  for (const [title, , line, isWhole] of documents) {
    const card = page
      .getByRole("main")
      .getByRole("listitem")
      .filter({ hasText: new RegExp(`^${title}`) });
    await expect(card.getByText(" · Uploaded ")).toHaveText(line);
    await expect(card.getByText("The file itself is saved whole.")).toHaveCount(isWhole ? 0 : 1);
  }
});

const uploadForm = (page: Page) => ({
  file: page.getByLabel("File (a PDF or a photo)"),
  title: page.getByLabel("Title (optional)"),
  kind: page.getByLabel("Kind of document (optional)"),
  sensitive: page.getByRole("switch", { name: "Sensitive" }),
  send: page.getByRole("button", { name: "Upload" }),
});

test("what was chosen is still there after another page, the file too", async ({ page }) => {
  await signUp(page, "vault-draft@example.com");
  await page.goto("/records/documents");
  const { file, title, kind, send } = uploadForm(page);
  await file.setInputFiles(pdf(Buffer.from("x")));
  await title.fill("Test letter");
  await kind.selectOption("Dental");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  await page.goBack();
  await expect(title).toHaveValue("Test letter");
  await expect(kind).toHaveValue("dental");
  expect(await file.evaluate((el) => (el as HTMLInputElement).files?.[0]?.name)).toBe("scan.pdf");
  await send.click();
  await expect(page.getByRole("link", { name: "Test letter" })).toBeVisible();
  await expect(title).toHaveValue("");
});

test("without a file, it says so at the field", async ({ page }) => {
  await signUp(page, "vault-nothing@example.com");
  await page.goto("/records/documents");
  const { file, send } = uploadForm(page);
  await send.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Choose a file.");
  await expect(file).toBeFocused();
});

test("a sensitive document shows its title only on its own page", async ({ page }) => {
  await signUp(page, "vault-sensitive@example.com");
  await page.goto("/records/documents");
  const { file, title, kind, sensitive, send } = uploadForm(page);
  await file.setInputFiles(pdf(Buffer.from("x")));
  await title.fill("HIV test");
  await expect(sensitive).toBeChecked();
  await expect(page.getByText(en["sensitive.suggested"])).toBeVisible();
  // It is theirs once they have used it.
  await sensitive.click();
  await title.fill("HIV test two");
  await expect(sensitive).not.toBeChecked();
  await sensitive.click();
  await send.click();
  const link = page.getByRole("main").getByRole("link", { name: "Sensitive document" });
  await expect(link).toBeVisible();
  expect(await page.content()).not.toContain("HIV");
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: "HIV test two" })).toBeFocused();
  await expect(page).toHaveTitle(/^Document · /);

  // Of this kind they always are, and the switch says so.
  await page.getByRole("link", { name: "All documents" }).click();
  await kind.selectOption("Mental health");
  await expect(sensitive).toBeChecked();
  await expect(sensitive).toBeDisabled();
  await expect(page.getByText(en["sensitive.always"])).toBeVisible();
});

test("a document can be opened again", async ({ page, context }) => {
  await signUp(page, "vault-open@example.com");
  await page.goto("/records/documents");
  const { file, title, send } = uploadForm(page);
  await file.setInputFiles(pdf(Buffer.from("x")));
  await title.fill("Test letter");
  await send.click();
  await page.getByRole("link", { name: "Test letter" }).click();
  await expect(page.getByRole("main")).toContainText("less than 1 KB PDF");
  const open = page.getByRole("button", { name: "Open the file" });
  // The storage of these tests is a folder, which gives no addresses.
  await open.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(en["vault.noStorage"]);
  await expect(open).toBeFocused();

  // As the storage service gives them.
  const url = "https://storage.example/signed";
  let lasts = 300_000;
  const soon = () => new Date(Date.now() + lasts).toISOString();
  const asked: string[] = [];
  await context.route(`${url}*`, (route) => {
    asked.push(route.request().headers().referer ?? "none");
    return route.fulfill({ body: "the file" });
  });
  await page.route("**/api/vault/documents/*/download", (route) =>
    route.fulfill({ json: { url, expiresAt: soon(), contentType: "application/pdf" } }),
  );
  const tab = context.waitForEvent("page");
  await open.click();
  await expect((await tab).locator("body")).toHaveText("the file");
  expect(asked).toEqual(["none"]);
  await expect(page.getByRole("link", { name: "Didn't it open? Open it here" })).toHaveAttribute(
    "href",
    url,
  );
  // It goes away when it would no longer work.
  lasts = 1_500;
  await open.click();
  const link = page.getByRole("link", { name: "Didn't it open? Open it here" });
  await expect(link).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: en["vault.linkOver"] })).toBeVisible();
  await expect(link).toHaveCount(0);
  await page.unrouteAll();
  await page.route("**/api/vault/documents/*/download", (route) => route.fulfill({ status: 404 }));
  await open.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(en["vault.gone"]);
});

test("a lost answer to an upload is not called a failure", async ({ page }) => {
  await signUp(page, "vault-lost@example.com");
  await page.goto("/records/documents");
  const { file, title, send } = uploadForm(page);
  await file.setInputFiles(pdf(Buffer.from("x")));
  await title.fill("Test letter");
  await page.route("**/api/vault/documents", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await send.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(en["vault.uploadUnsure"]);
  // And the list shows it.
  await expect(page.getByRole("link", { name: "Test letter" })).toBeVisible();
  await expect(title).toHaveValue("Test letter");
});

test("a document can be marked as sensitive later", async ({ page }) => {
  await signUp(page, "vault-switch@example.com");
  await page.goto("/records/documents");
  const { file, title, kind, send } = uploadForm(page);
  const main = page.getByRole("main");
  await file.setInputFiles(pdf(Buffer.from("x")));
  await title.fill("Test letter");
  await send.click();
  await page.getByRole("link", { name: "Test letter" }).click();
  await page.getByRole("button", { name: "Mark as sensitive" }).click();
  const back = page.getByRole("button", { name: "Not sensitive any more" });
  await expect(back).toBeFocused();
  await expect(main.getByRole("status")).toHaveText(en["vault.hidden"]);
  await page.getByRole("link", { name: "All documents" }).click();
  await expect(main.getByRole("link", { name: "Sensitive document" })).toBeVisible();
  await expect(main).not.toContainText("Test letter");
  await main.getByRole("link", { name: "Sensitive document" }).click();
  await back.click();
  await expect(main.getByRole("status")).toHaveText(en["vault.shown"]);
  await page.getByRole("link", { name: "All documents" }).click();
  await expect(main.getByRole("link", { name: "Test letter" })).toBeVisible();

  // One about mental health stays so.
  await file.setInputFiles(pdf(Buffer.from("y")));
  await kind.selectOption("Mental health");
  await send.click();
  await main.getByRole("link", { name: "Sensitive document" }).click();
  await expect(main).toContainText(en["sensitive.always"]);
  await expect(page.getByRole("button", { name: /sensitive/i })).toHaveCount(0);
});

test("an address without a document doesn't say that one was removed", async ({ page }) => {
  await signUp(page, "vault-none@example.com");
  await page.goto("/records/documents/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("main")).toContainText(en["vault.notFound"]);
});
