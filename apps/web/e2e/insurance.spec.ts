// Insurance: adding a plan with photos of its card, showing the card at a counter, changing it,
// also after it was changed somewhere else, and removing it.

import { expect, type Page } from "@playwright/test";

import {
  formOf,
  type PlanForm,
  problemOf,
  rebase,
  saysTheSame,
  toSend,
} from "../src/lib/insurance/form";

import { CARD_PHOTO } from "./card";
import { hardToRead } from "./contrast";
import { button, heading } from "./health";
import { fromPage, settled, signUp, test } from "./people";

const LIST = "/records/insurance";
const MEMBER_ID = "XYZ-987654321";
const main = (page: Page) => page.getByRole("main");

const typed = (texts: Partial<PlanForm["texts"]>): PlanForm => {
  const none = formOf(null);
  return { ...none, texts: { ...none.texts, type: "medical", insurer: "Blue", ...texts } };
};

test("what was changed here and somewhere else comes together", () => {
  const base = typed({ planName: "Silver", groupNumber: "1" });
  const there = typed({ planName: "Gold", groupNumber: "1", copays: "$20" });
  const mine = typed({ planName: "Bronze", groupNumber: "2" });
  const { form, clashes } = rebase(mine, base, there);
  expect(form.texts).toMatchObject({ planName: "Bronze", groupNumber: "2", copays: "$20" });
  expect(clashes).toEqual(["planName"]);
  // The same change in both places is none.
  const same = rebase(there, base, there);
  expect(same.clashes).toEqual([]);
  expect(saysTheSame(same.form, there)).toBe(true);
});

test("the form finds what can't be right", () => {
  const ids = (form: PlanForm) => problemOf(form)?.id ?? null;
  expect(ids(typed({}))).toBeNull();
  expect(ids(typed({ type: "" }))).toBe("type");
  expect(ids(typed({ insurer: "  " }))).toBe("insurer");
  expect(ids(typed({ memberId: "1".repeat(61) }))).toBe("memberId");
  expect(ids(typed({ startsOn: "0026-01-01" }))).toBe("startsOn");
  expect(ids(typed({ startsOn: "2026-02-01", endsOn: "2026-01-31" }))).toBe("endsOn");
  const pdf = new File(["x"], "card.pdf", { type: "application/pdf" });
  const none = { id: null, file: null };
  expect(ids({ ...typed({}), photos: { front: none, back: { id: null, file: pdf } } })).toBe(
    "back",
  );
});

test("a member ID that nobody can read is not deleted by accident", () => {
  const none = { front: null, back: null };
  const lost = { memberIdUnreadable: true };
  expect(toSend(typed({}), none, lost)).not.toHaveProperty("memberId");
  expect(toSend(typed({ memberId: "NEW 1" }), none, lost).memberId).toBe("NEW 1");
  // One that they emptied themselves is.
  expect(toSend(typed({}), none, { memberIdUnreadable: false }).memberId).toBeNull();
});

test("a card is added with its photos, shown, changed and removed", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 640 });
  await signUp(page, "insured@example.com");
  await page.goto(LIST);
  await expect(main(page).getByText("No insurance plans yet.")).toBeVisible();
  await main(page).getByRole("link", { name: "Add an insurance plan" }).click();
  await expect(heading(page, "Add an insurance plan")).toBeFocused();

  await button(page, "Save").click();
  await expect(page.getByText("Choose the kind of plan.")).toBeVisible();
  await expect(page.getByLabel("Kind of plan")).toBeFocused();
  await page.getByLabel("Kind of plan").selectOption("Medical");
  await page.getByLabel("Insurer").fill("Blue Sample");
  await page.getByLabel("Member ID").fill(MEMBER_ID);
  await page.getByLabel("Group number").fill("G-77");
  await page.getByLabel("Who holds the plan?").selectOption("My parent");
  await page.getByLabel("Name of the plan holder").fill("Sam Sample");
  await page.getByLabel("Phone number for doctors' offices").fill("1-800-555-0101");
  await page.getByLabel("Ends on").fill("2020-12-31");
  await page.getByLabel("Photo of the front").setInputFiles(CARD_PHOTO);
  // What was chosen is still there after a look at another page.
  await page.getByRole("link", { name: "All insurance plans" }).click();
  await main(page).getByRole("link", { name: "Add an insurance plan" }).click();
  await expect(page.getByLabel("Insurer")).toHaveValue("Blue Sample");
  expect(
    await page
      .getByLabel("Photo of the front")
      .evaluate((el: HTMLInputElement) => el.files?.length),
  ).toBe(1);
  await button(page, "Save").click();

  // The card, with nothing of it in the title or the address.
  await expect(heading(page, "Blue Sample")).toBeVisible();
  await expect(page).toHaveTitle(/^Insurance card/);
  await expect(page).toHaveURL(/\/records\/insurance\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").at(-1) ?? "";
  for (const text of [MEMBER_ID, "G-77", "Sam Sample", "This plan ended on December 31, 2020."]) {
    await expect(main(page).getByText(text, { exact: true })).toBeVisible();
  }
  const size = await main(page)
    .getByText(MEMBER_ID, { exact: true })
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(28);
  await expect(page.getByRole("link", { name: "1-800-555-0101" })).toHaveAttribute(
    "href",
    "tel:18005550101",
  );
  await button(page, "Front of the card").click();
  const photo = page.getByRole("dialog").getByRole("img", { name: "Front of the card" });
  await expect(photo).toBeVisible();
  expect(await photo.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(160);
  await button(page.getByRole("dialog"), "Close").click();
  await expect(button(page, "Front of the card")).toBeFocused();
  expect(await hardToRead(page)).toEqual([]);

  // The photo is with the documents, and nothing reads it.
  await page.goto("/records/documents");
  await main(page)
    .getByRole("link", { name: /^Sensitive document/ })
    .click();
  await expect(heading(page, "Insurance card, front")).toBeVisible();
  await expect(main(page).getByText("We don't read its text")).toBeVisible();

  // The list says only the end of the member ID, until they ask.
  await page.goto(LIST);
  await expect(main(page).getByText("Member ID ending in 4321")).toBeVisible();
  expect(await page.content()).not.toContain(MEMBER_ID);
  await button(page, "Show the member ID: Blue Sample, Medical").click();
  await expect(main(page).getByText(MEMBER_ID)).toBeVisible();
  await button(page, "Hide the member ID: Blue Sample, Medical").click();
  await expect(main(page).getByText(MEMBER_ID)).toHaveCount(0);
  expect(await hardToRead(page)).toEqual([]);

  // Someone changes it in another tab meanwhile.
  await page.getByRole("link", { name: "Change: Blue Sample, Medical" }).click();
  await expect(page.getByText("This is your main plan of this kind.")).toBeVisible();
  await page.getByLabel("Name of the plan", { exact: true }).fill("Silver");
  await page.getByLabel("Ends on").fill("");
  const status = await page.evaluate(
    async ([path, headers]) =>
      (
        await fetch(path, {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ planName: "Gold", groupNumber: "G-88" }),
        })
      ).status,
    [`/api/health/insurance-plans/${id}`, await fromPage(page)] as const,
  );
  expect(status).toBe(200);
  await button(page, "Save").click();
  await expect(page.getByText("This plan was changed somewhere else.")).toBeVisible();
  await expect(page.getByText("Name of the plan: Gold")).toBeVisible();
  await expect(page.getByLabel("Name of the plan", { exact: true })).toHaveValue("Silver");
  await expect(page.getByLabel("Group number")).toHaveValue("G-88");
  await button(page, "Save").click();
  await expect(main(page).getByText("Medical · Silver · Main plan")).toBeVisible();
  await expect(main(page).getByText("This plan ended")).toHaveCount(0);

  await settled(page);
  await button(page, "Remove").click();
  await expect(main(page).getByText("The photos of the card stay")).toBeVisible();
  await settled(page);
  await button(page, "Remove it for good").click();
  await expect(main(page).getByText("No insurance plans yet.")).toBeVisible();
  await page.goto("/audit");
  await expect(main(page).getByText("An insurance plan was deleted.")).toBeVisible();
  expect(await main(page).innerText()).not.toMatch(/Blue Sample|9876/);
});

test("two plans of a kind have one main plan", async ({ page }) => {
  await signUp(page, "insured-twice@example.com");
  for (const insurer of ["First", "Second"]) {
    await page.goto(`${LIST}/new`);
    await page.getByLabel("Kind of plan").selectOption("Dental");
    await page.getByLabel("Insurer").fill(insurer);
    if (insurer === "Second") {
      await page.getByLabel("This is my main plan of this kind").check();
    }
    await button(page, "Save").click();
    await expect(main(page).getByText("Dental · Main plan")).toBeVisible();
  }
  await page.goto(LIST);
  await expect(main(page).getByRole("listitem")).toHaveCount(2);
  await expect(main(page).getByText("Main plan")).toHaveCount(1);
  await expect(main(page).getByRole("heading", { level: 2 }).first()).toHaveText("Second");
});

test("a member ID that can't be read is typed again", async ({ page }) => {
  await signUp(page, "insured-lost@example.com");
  await page.goto(`${LIST}/new`);
  await page.getByLabel("Kind of plan").selectOption("Eye care");
  await page.getByLabel("Insurer").fill("Blue Sample");
  await page.getByLabel("Member ID").fill(MEMBER_ID);
  await button(page, "Save").click();
  await expect(main(page).getByText(MEMBER_ID, { exact: true })).toBeVisible();

  // What the API answers after its key was lost, until a new number is sent.
  const sent: Record<string, unknown>[] = [];
  const isLost = () => !sent.some((body) => body.memberId);
  await page.route(/\/api\/health\/insurance-plans(\/[0-9a-f-]+)?$/, async (route) => {
    if (route.request().method() === "PATCH") {
      sent.push(route.request().postDataJSON() as Record<string, unknown>);
    }
    const response = await route.fetch();
    if (!isLost()) return route.fulfill({ response });
    const json = (await response.json()) as object | object[];
    const lose = (plan: object) => ({
      ...{ ...plan, memberIdUnreadable: true },
      ...("memberId" in plan ? { memberId: null } : { memberIdEnd: null }),
    });
    return route.fulfill({ response, json: Array.isArray(json) ? json.map(lose) : lose(json) });
  });
  const lost = "We couldn't read the member ID that you saved.";
  await page.goto(LIST);
  await expect(main(page).getByText(lost)).toBeVisible();
  await expect(button(page, /Show the member ID/)).toHaveCount(0);
  expect(await hardToRead(page)).toEqual([]);
  await page.getByRole("link", { name: /^Show my card/ }).click();
  await expect(main(page).getByText(lost)).toBeVisible();
  await expect(button(page, "Remove")).toBeVisible();

  // Saving something else says nothing about the number.
  await page.getByRole("link", { name: "Change" }).click();
  await expect(main(page).getByText(lost)).toBeVisible();
  await page.getByLabel("Group number").fill("G-77");
  await button(page, "Save").click();
  await expect(main(page).getByText("G-77")).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]).not.toHaveProperty("memberId");

  await page.getByRole("link", { name: "Change" }).click();
  await page.getByLabel("Member ID").fill("NEW-11223344");
  await button(page, "Save").click();
  await expect(main(page).getByText("NEW-11223344", { exact: true })).toBeVisible();
  await expect(main(page).getByText(lost)).toHaveCount(0);
});
