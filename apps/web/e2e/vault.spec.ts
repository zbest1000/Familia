import { expect } from "@playwright/test";

import { signUp, test } from "./people";

const MB = 1024 * 1024;
const TOO_LARGE = "That file is too large. Files can be up to 25 MB.";

const pdf = (buffer: Buffer) => ({ name: "scan.pdf", mimeType: "application/pdf", buffer });

test("a document can have 25 MB, and a larger one gets one clear message", async ({ page }) => {
  await signUp(page, "vault@example.com");
  await page.goto("/vault");
  const input = page.locator("input[type=file]");
  const upload = page.getByRole("button", { name: "Upload" });

  await input.setInputFiles(pdf(Buffer.alloc(25 * MB)));
  await upload.click();
  await expect(page.getByText("25600 KB · application/pdf")).toBeVisible({ timeout: 15_000 });

  // The page itself refuses this one, without sending it.
  let sent = 0;
  page.on("request", (req) => (sent += req.method() === "POST" ? 1 : 0));
  await input.setInputFiles(pdf(Buffer.alloc(25 * MB + 1)));
  await upload.click();
  await expect(page.getByText(TOO_LARGE)).toBeVisible();
  expect(sent).toBe(0);
  await expect(page.getByText("25600 KB")).toHaveCount(1);

  // The API refuses it too, and so does the web server further up.
  const statuses = await page.evaluate(
    async (sizes) => {
      const all = [];
      for (const size of sizes) {
        const body = new FormData();
        body.append("file", new Blob([new Uint8Array(size)], { type: "application/pdf" }), "x.pdf");
        const headers = { "X-Requested-With": "familia" };
        all.push((await fetch("/api/vault/documents", { method: "POST", headers, body })).status);
      }
      return all;
    },
    [25 * MB + 1, 27 * MB],
  );
  expect(statuses).toEqual([413, 413]);
});

test("shows the same message when a server refuses the size", async ({ page }) => {
  await signUp(page, "vault2@example.com");
  await page.goto("/vault");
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
