// Made-up records, so that a page shows more than "none yet".

import { expect, type Page } from "@playwright/test";

import { fromPage } from "./people";

/** For whoever is signed in on this page. */
export async function addRecords(page: Page): Promise<void> {
  const statuses = await page.evaluate(
    async (headers) => {
      const add = async (path: string, body: object) =>
        (
          await fetch(`/api/${path}`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        ).status;
      const upload = async (kind: string, title: string) => {
        const form = new FormData();
        form.append("kind", kind);
        form.append("title", title);
        form.append("file", new Blob(["x"], { type: "application/pdf" }), "scan.pdf");
        return (await fetch("/api/vault/documents", { method: "POST", headers, body: form }))
          .status;
      };
      return [
        await add("health/medications", {
          ...{ name: "Levothyroxine", doseText: "50 mcg" },
          status: "active",
        }),
        await add("health/medications", { name: "Ibuprofen", status: "completed" }),
        await add("health/conditions", { name: "Asthma", severity: "mild", status: "active" }),
        await add("health/conditions", { name: "Anemia", status: "in_remission" }),
        await add("health/check-ins", { physical: 7 }),
        await upload("mental_health", "Letter"),
        await upload("prescription", "Scan"),
      ];
    },
    await fromPage(page),
  );
  expect(statuses).toEqual([201, 201, 201, 201, 201, 201, 201]);
}
