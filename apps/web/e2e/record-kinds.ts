// The kinds of health record as the browser tests see them, and what those do with each.

import { expect, type Page } from "@playwright/test";

import { control } from "./people";

export type Row = Record<string, unknown> & { id: string };

export type Kind = {
  path: "conditions" | "medications" | "allergies" | "vaccines" | "visits" | "results";
  /** Its table. */
  table: string;
  one: string;
  /** The field with its name, and what is written there. A visit has none. */
  name: { label: string; column: string; value: string } | null;
  /** What the form needs besides the name. */
  choose?: { label: string; option: string; column: string; value: string };
  /** As it is called in a list and on its page. */
  shown: string;
  status: string;
  /** An answer to the question about the status that puts it among the others. */
  over: { option: string; value: string; heading: string };
  now: { option: string; value: string; heading: string };
  /** Where it is in the list if nobody said how it is. */
  unsaid: string;
  mark: string;
  apiPath: string;
};

export const KINDS: Kind[] = [
  {
    path: "conditions",
    table: "condition",
    one: "Condition",
    name: { label: "Name", column: "name", value: "Testitis" },
    shown: "Testitis",
    status: "Do you have this now?",
    now: { option: "Yes", value: "active", heading: "Now" },
    unsaid: "Now",
    over: { option: "No, it's over", value: "resolved", heading: "Past" },
    mark: "not known if you have it now",
    apiPath: "health/conditions",
  },
  {
    path: "medications",
    table: "medication",
    one: "Medication",
    name: { label: "Name", column: "name", value: "Testamol" },
    shown: "Testamol",
    status: "Do you take this now?",
    now: { option: "Yes", value: "active", heading: "Now" },
    unsaid: "Now",
    over: { option: "No, I finished it", value: "completed", heading: "Past" },
    mark: "not known if you take it now",
    apiPath: "health/medications",
  },
  {
    path: "allergies",
    table: "allergy",
    one: "Allergy",
    name: { label: "What you're allergic to", column: "allergen", value: "Testnuts" },
    choose: { label: "Type", option: "Food", column: "allergyType", value: "food" },
    shown: "Testnuts",
    status: "Do you have this now?",
    now: { option: "Yes", value: "active", heading: "Now" },
    unsaid: "Now",
    over: { option: "No, it's over", value: "resolved", heading: "Past" },
    mark: "not known if you have it now",
    apiPath: "health/allergies",
  },
  {
    path: "vaccines",
    table: "immunization",
    one: "Vaccine",
    name: { label: "Name", column: "name", value: "Testvax" },
    shown: "Testvax",
    status: "Did you have it?",
    now: { option: "Yes", value: "completed", heading: "Vaccines you had" },
    unsaid: "Not sure",
    over: { option: "No", value: "not_done", heading: "Vaccines you didn't have" },
    mark: "not known if you had it",
    apiPath: "health/immunizations",
  },
  {
    path: "visits",
    table: "encounter",
    one: "Visit",
    name: null,
    choose: { label: "Kind of visit", option: "Dentist", column: "type", value: "dental" },
    shown: "Dentist",
    status: "Has this visit taken place?",
    now: { option: "Not yet, it's planned", value: "planned", heading: "Coming up" },
    unsaid: "Not sure",
    over: { option: "Yes", value: "finished", heading: "Past" },
    mark: "not known if it took place",
    apiPath: "health/visits",
  },
  {
    path: "results",
    table: "labResult",
    one: "Lab result",
    name: { label: "Name of the test", column: "name", value: "Testosol" },
    shown: "Testosol",
    status: "Is this result final?",
    now: { option: "Yes", value: "final", heading: "Your results" },
    unsaid: "Your results",
    over: {
      option: "The test was cancelled",
      value: "cancelled",
      heading: "Cancelled, or entered by mistake",
    },
    mark: "not known if it's final",
    apiPath: "health/lab-results",
  },
];

export const rows = async (email: string, { table }: { table: string }) =>
  JSON.parse(await control("rows", email, { kind: table })) as Row[];
export const imported = (email: string, { table }: { table: string }, fields: object) =>
  control("import", email, { kind: table, fields: JSON.stringify(fields) });

export const main = (page: Page) => page.getByRole("main");
export const save = (page: Page) => page.getByRole("button", { name: "Save", exact: true }).click();
export const news = (page: Page) => page.getByTestId("news");
export const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });
/** The part of a list below one heading. */
export const group = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
export const sensitive = (page: Page) => page.getByRole("switch", { name: "Sensitive" });

/** On the page for a new one, fills in the least that it needs. */
export async function fillLeast(page: Page, { name, choose }: Kind): Promise<void> {
  if (name) await page.getByLabel(name.label, { exact: true }).fill(name.value);
  if (choose) await page.getByLabel(choose.label, { exact: true }).selectOption(choose.option);
}

export async function open(page: Page, kind: Kind): Promise<void> {
  await page.goto(`/records/${kind.path}`);
  await main(page).getByRole("link", { name: kind.shown }).click();
  await expect(heading(page, kind.shown)).toBeVisible();
}

/** The request arrives, and its answer doesn't. Until `page.unrouteAll()`. */
export async function loseAnswer(page: Page, method: string, path: string): Promise<void> {
  await page.route(`**/api/${path}**`, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await route.fetch();
    await route.abort();
  });
}

export const [CONDITIONS, MEDICATIONS, ALLERGIES, VACCINES, VISITS, RESULTS] = KINDS as [
  Kind,
  Kind,
  Kind,
  Kind,
  Kind,
  Kind,
];
