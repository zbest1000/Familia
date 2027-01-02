// Sharing health records with family: what someone chooses, what the other one then sees, and
// how it ends.

import { recordsInWords } from "@familia/records";
import { expect, type Locator, type Page } from "@playwright/test";

import { hardToRead } from "./contrast";
import { familyOf, idOf, join, makeFamily, send } from "./families";
import { settled, test } from "./people";

const button = (on: Page | Locator, name: string) => on.getByRole("button", { name, exact: true });
const box = (on: Page | Locator, name: string) => on.getByRole("checkbox", { name });
const saysSaved = (page: Page) =>
  expect(
    page.getByRole("status").filter({ hasText: "Saved. This counts from now on." }),
  ).toBeVisible();

async function addRecords(page: Page) {
  const add = (path: string, record: object) =>
    send(page, "POST", `health/${path}`, { status: "active", ...record });
  await add("allergies", { allergen: "Latex", allergyType: "other", notes: "Since I was six" });
  await add("conditions", { name: "Asthma" });
  await add("conditions", { name: "Depression", sensitivity: "sensitive" });
}

/** What is wrong with the page as it is, on this screen and with this size of text. */
const problemsAt = (page: Page, size: string) =>
  page.evaluate((fontSize) => {
    document.documentElement.style.fontSize = fontSize;
    const found = document.documentElement.scrollWidth > window.innerWidth ? ["too wide"] : [];
    for (const el of document.querySelectorAll("main *")) {
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
        found.push(`cut: ${el.textContent}`);
      }
      const { width, height } = el.getBoundingClientRect();
      if (el.matches("a, button, label") && (height < 44 || width < 44)) {
        found.push(`small: ${el.textContent}`);
      }
    }
    return found;
  }, size);

test("someone chooses what to share, the other one reads it, and it ends at once", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const { family, pages } = await familyOf(page, browser, "Sharing", ["Grace", "Ben"]);
  const [grace, ben] = pages as [Page, Page];
  await addRecords(page);

  // From Me. By default it is nothing, and no box is ticked.
  await page.goto("/me");
  await page.getByRole("link", { name: "What I share" }).click();
  await expect(page).toHaveTitle(/^What I share/);
  await expect(page.getByText("You share nothing with this family.")).toBeVisible();
  await expect(page.getByText("Nobody has looked at anything you share.")).toBeVisible();
  await expect(button(page, "Stop sharing everything")).toHaveCount(0);
  await button(page, "Choose for Sharing").click();
  await expect(page.getByRole("checkbox")).toHaveCount(10);
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(page.locator("form")).not.toContainText("Depression");
  await box(page, "Allergies").check();
  await settled(page);
  await button(page, "Save").click();
  await saysSaved(page);
  await expect(page.getByText("You share with this family: Allergies. Without")).toBeVisible();
  await expect(page.getByText("Ben sees: Allergies. Without your notes.")).toBeVisible();

  // For Grace also conditions, with the sensitive one, which needs a yes of its own.
  await button(page, "Choose for Grace").click();
  const form = page.getByRole("form", { name: "Choose for Grace" });
  await expect(form.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await box(form, "Conditions").check();
  await expect(form).not.toContainText("Depression");
  await button(form, "Show my sensitive records").click();
  await box(form, "Conditions: Depression").check();
  await settled(page);
  await button(form, "Save").click();
  await expect(form.getByRole("alert")).toHaveText("Check this box if you want Grace to see them.");
  await settled(page);
  await box(form, "I looked at each sensitive record").check();
  await button(form, "Save").click();
  await saysSaved(page);
  await expect(page.getByText("Grace sees: Conditions and Allergies.")).toBeVisible();

  // What Grace sees, before she does. It isn't in the list of who looked.
  await button(page, "See what Grace sees").click();
  await button(page, "Show Conditions").click();
  await expect(page.getByText("Depression")).toBeVisible();
  await expect(page.getByText("Asthma")).toBeVisible();

  // Ben gets the family's.
  await ben.goto(`/family/${family.id}`);
  await button(ben, "More about Ada").click();
  await expect(ben.getByRole("heading", { name: "What Ada shares with you" })).toBeVisible();
  await expect(button(ben, "Show Conditions")).toHaveCount(0);
  await button(ben, "Show Allergies").click();
  await expect(ben.getByText("Latex")).toBeVisible();
  await expect(ben.locator("main")).not.toContainText("Since I was six");
  // And someone who shares nothing says so.
  await button(ben, "More about Grace").click();
  await expect(ben.getByText("Grace shares no records with you.")).toBeVisible();

  // Grace gets hers, and can only read it.
  await grace.goto("/family");
  await grace.getByRole("link", { name: "What others share with you" }).click();
  await expect(grace.getByText("Ada can find out what you look at, and when.")).toBeVisible();
  await button(grace, "Show Conditions").click();
  await expect(grace.getByText("Depression")).toBeVisible();
  await expect(grace.locator("main").getByRole("textbox")).toHaveCount(0);
  expect(grace.url()).toMatch(/\/family\/shared$/);

  // Ada sees who looked, and so does her activity log, without a name.
  await page.reload();
  const looked = page.getByRole("region", { name: "Who looked" });
  await expect(looked.getByRole("listitem")).toHaveCount(2);
  await expect(looked.getByRole("listitem").first()).toContainText("Grace looked at: Conditions");
  await expect(looked.getByRole("listitem").last()).toContainText("Ben looked at: Allergies");
  await page.goto("/audit");
  await expect(page.getByText("Someone in your family looked at your conditions.")).toBeVisible();

  // Over at once, also on a page that is open.
  await page.goto("/family/sharing");
  await expect(button(page, "Stop sharing everything")).toBeVisible();
  await settled(page);
  await button(page, "Stop sharing everything").click();
  await settled(page);
  await button(page, "Stop sharing").click();
  await expect(page.getByText("You share nothing now.")).toBeVisible();
  await expect(page.getByText("Grace sees none of your records.")).toBeVisible();
  await button(grace, "Show Allergies").click();
  await expect(grace.getByText("Ada doesn't share this with you, or not any more.")).toBeVisible();
  await grace.reload();
  await expect(grace.getByText("Nobody shares any records with you.")).toBeVisible();
});

test("the pages fit a small screen with large text, and a block ends it", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const { family, pages } = await familyOf(page, browser, "Fits", ["Grace"]);
  const [grace] = pages as [Page];
  await addRecords(page);
  const [ada, other] = [await idOf(page), await idOf(grace)];
  const setting = { kinds: ["conditions", "allergies"], notes: true, items: [] };
  await send(page, "PUT", "sharing/family", {
    ...{ familyId: family.id, kinds: ["allergies"], notes: false, people: [other] },
  });
  await send(page, "PUT", "sharing/person", { userId: other, setting });
  await send(grace, "POST", "sharing/read", { userId: ada, kind: "allergies" });

  for (const [width, size] of [
    [320, "100%"],
    [320, "200%"],
    [1280, "100%"],
  ] as const) {
    for (const one of [page, grace]) await one.setViewportSize({ width, height: 800 });
    const where = `${width} px, ${size}`;
    await page.goto("/family/sharing");
    await button(page, "See what Grace sees").click();
    await button(page, "Show Allergies").click();
    await expect(page.getByText("Note: Since I was six")).toBeVisible();
    expect(await problemsAt(page, size), where).toEqual([]);
    await button(page, "Choose for Grace").click();
    await button(page, "Show my sensitive records").click();
    await box(page, "Conditions: Depression").check();
    expect(await problemsAt(page, size), where).toEqual([]);
    expect(await hardToRead(page)).toEqual([]);
    await grace.goto("/family/shared");
    await button(grace, "Show Allergies").click();
    await expect(grace.getByText("Latex")).toBeVisible();
    expect(await problemsAt(grace, size), where).toEqual([]);
    expect(await hardToRead(grace)).toEqual([]);
  }

  await send(page, "POST", "blocks", { userId: other });
  await button(grace, "Hide Allergies").click();
  await button(grace, "Show Allergies").click();
  await expect(grace.getByText("Ada doesn't share this with you, or not any more.")).toBeVisible();
  await grace.reload();
  await expect(grace.getByText("Nobody shares any records with you.")).toBeVisible();
  // Undoing the block doesn't bring it back.
  await send(page, "DELETE", `blocks/${other}`);
  await page.goto("/family/sharing");
  await expect(page.getByText("Grace sees none of your records.")).toBeVisible();
});

test("an uncertain record says so in the words for a reader", () => {
  const dates = { locale: "en-US", moment: (time: string) => time };
  const about = { severity: null, since: null, notes: null, status: "active" };
  const one = (mark: string) => ({ ...about, name: mark, marks: [mark] });
  const marks = [
    ...["differential", "provisional", "unconfirmed", "confirmationNotStated"],
    ...["statusNotStated", "reportedByPatient", "fromClinician"],
  ];
  const records = [...marks.map(one), { ...about, name: "Confirmed", marks: [] }];
  const contents = { kind: "conditions", records, more: false };
  expect(recordsInWords(contents as Parameters<typeof recordsInWords>[0], dates)).toEqual([
    { name: "differential", details: [], marks: ["one of several possible diagnoses"] },
    { name: "provisional", details: [], marks: ["provisional diagnosis"] },
    { name: "unconfirmed", details: [], marks: ["unconfirmed"] },
    { name: "confirmationNotStated", details: [], marks: ["confirmation not stated"] },
    { name: "statusNotStated", details: [], marks: ["status not stated"] },
    { name: "reportedByPatient", details: [], marks: ["added by them"] },
    { name: "fromClinician", details: [], marks: ["written by a clinician, not verified"] },
    { name: "Confirmed", details: [], marks: [] },
  ]);
  const weight = {
    ...{ kind: "weight", value: 70, secondValue: null, unit: "kg", date: "2026-03-04" },
    ...{ notes: null, marks: ["fromClinician"] },
  };
  const measured = { kind: "measurements", records: [weight], more: false };
  expect(
    recordsInWords(measured as Parameters<typeof recordsInWords>[0], dates)[0]?.marks,
  ).toContain("written by a clinician, not verified");
});

/** The API gets the request, and the page never hears what came of it. */
const loseAnswers = (page: Page, path: string, arrives: boolean) =>
  page.route(`**/api/${path}`, async (route) => {
    if (arrives) await route.fetch();
    await route.abort();
  });

test("when an answer is lost, the page says that it doesn't know, and looks again", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  await familyOf(page, browser, "Lost", ["Grace"]);
  await addRecords(page);
  await page.goto("/family/sharing");
  const stillCounts = page.getByText("What you shared before still counts");
  const fromFamily = page.getByText("You share with this family: Allergies.");
  const sees = page.getByText("Grace sees: Allergies.");
  const says = (text: string) => expect(page.getByRole("alert").filter({ hasText: text }));

  // A form keeps the ticks, and the rest of the page already shows how it is.
  await loseAnswers(page, "sharing/family", true);
  await button(page, "Choose for Lost").click();
  await box(page, "Allergies").check();
  await settled(page);
  await button(page, "Save").click();
  await says("We don't know if this was saved. Save it again to be sure").toBeVisible();
  await expect(box(page, "Allergies")).toBeChecked();
  await expect(sees).toBeVisible();
  await button(page, "Cancel").click();
  await says("We don't know if this was saved. Look at what you share now.").toBeFocused();
  await expect(button(page, "Look again")).toBeVisible();
  await expect(fromFamily).toBeVisible();
  await expect(stillCounts).toHaveCount(0);

  // For one person, and then as for the family. The first never arrives.
  await loseAnswers(page, "sharing/person", false);
  await button(page, "Choose for Grace").click();
  await box(page, "Visits").check();
  await settled(page);
  await button(page, "Save").click();
  await says("Save it again to be sure").toBeVisible();
  await page.unroute("**/api/sharing/person");
  await button(page, "Save").click();
  await saysSaved(page);
  await expect(page.getByText("Grace sees: Allergies and Visits.")).toBeVisible();
  await loseAnswers(page, "sharing/person", true);
  await settled(page);
  await button(page, "Share the same as with the family: Grace").click();
  await settled(page);
  await button(page, "Yes, the same").click();
  await says("We don't know if this was saved. Look at what you share now.").toBeVisible();
  await expect(sees).toBeVisible();

  // Stopping: once it didn't arrive, and once it did.
  for (const arrives of [false, true]) {
    await page.unroute("**/api/sharing/stop");
    await loseAnswers(page, "sharing/stop", arrives);
    await settled(page);
    await button(page, "Stop sharing everything").click();
    await settled(page);
    await button(page, "Stop sharing").click();
    await says("We don't know if the sharing stopped.").toBeVisible();
    await expect(page.getByText("You still share what you did before")).toHaveCount(0);
    await button(page, "Look again").click();
    await expect(fromFamily).toHaveCount(arrives ? 0 : 1);
  }
  await expect(page.getByText("You share nothing with this family.")).toBeVisible();

  // Without a connection it was never sent, and the page can say so.
  await button(page, "Choose for Lost").click();
  await page.context().setOffline(true);
  await settled(page);
  await button(page, "Save").click();
  await expect(page.locator("form").getByRole("alert")).not.toContainText("We don't know");
  await page.context().setOffline(false);
});

test("including someone shares nothing again that was taken back on another device", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Include", ["Grace", "Ben"]);
  const [grace, ben] = (await Promise.all(pages.map(idOf))) as [string, string];
  const share = (kinds: string[], people: string[]) =>
    send(page, "PUT", "sharing/family", { familyId: family.id, kinds, notes: false, people });
  await share(["conditions", "allergies"], [grace]);
  await page.goto("/family/sharing");
  await expect(button(page, "Include Ben")).toBeVisible();

  // On their phone, they take conditions back.
  await share(["allergies"], [grace]);
  await settled(page);
  await button(page, "Include Ben").click();
  await expect(page.getByText("so we included nobody")).toBeVisible();
  await expect(page.getByText("You share with this family: Allergies.")).toBeVisible();
  const { families } = await send<{ families: object[] }>(page, "GET", "sharing");
  expect(families).toMatchObject([{ kinds: ["allergies"] }]);
  expect(JSON.stringify(families)).not.toContain(ben);

  // It is as the page says now, so this time it works.
  await settled(page);
  await button(page, "Include Ben").click();
  await expect(page.getByText("Saved. Ben is included now.")).toBeVisible();
  for (const one of pages) await one.close();
});

test("a form never shares more than was chosen, and an old choice never blocks it", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const { family, pages } = await familyOf(page, browser, "First", ["Grace"]);
  const [grace] = pages as [Page];
  const second = await makeFamily(page, "Second");
  await join(page, grace, second);
  await addRecords(page);
  const people = [await idOf(grace)];
  const share = (familyId: string, kinds: string[], notes: boolean) =>
    send(page, "PUT", "sharing/family", { familyId, kinds, notes, people });
  await share(family.id, ["conditions"], true);
  await share(second.id, ["medications", "allergies"], false);

  await page.goto("/family/sharing");
  await expect(
    page.getByText(
      "Grace sees: Conditions, Medications and Allergies. Your notes only with: Conditions.",
    ),
  ).toBeVisible();
  await button(page, "Choose for Grace").click();
  const form = page.getByRole("form", { name: "Choose for Grace" });
  await expect(form).toContainText("Now Grace sees your notes with only some of these.");
  await expect(form.getByRole("checkbox", { checked: true })).toHaveCount(3);
  await expect(box(form, "Also share my notes")).not.toBeChecked();

  // A sensitive record goes with it.
  await button(form, "Show my sensitive records").click();
  await box(form, "Conditions: Depression").check();
  await settled(page);
  await box(form, "I looked at each sensitive record").check();
  await button(form, "Save").click();
  await saysSaved(page);

  // It is over while the form is open. The first save says so, and the next one works.
  await button(page, "Choose for Grace").click();
  await expect(form).toContainText("Sensitive records chosen: 1");
  type One = { id: string; name: string };
  const all = await send<One[] | { items: One[] }>(page, "GET", "health/conditions");
  const found = (Array.isArray(all) ? all : all.items).find(({ name }) => name === "Depression");
  await send(page, "PATCH", `health/conditions/${found?.id}`, { status: "resolved" });
  await box(form, "Allergies").uncheck();
  await settled(page);
  await button(form, "Save").click();
  await expect(form.getByRole("alert")).toContainText("It isn't chosen any more.");
  await expect(form).not.toContainText("Sensitive records chosen");
  await settled(page);
  await button(form, "Save").click();
  await saysSaved(page);
  await expect(page.getByText("Grace sees: Conditions and Medications. Without")).toBeVisible();
  await grace.goto("/family/shared");
  await button(grace, "Show Conditions").click();
  await expect(grace.getByText("Asthma")).toBeVisible();
  await expect(grace.getByText("added by them")).toBeVisible();
  await expect(grace.getByText("Depression")).toHaveCount(0);
  await expect(button(grace, "Show Allergies")).toHaveCount(0);

  // And with a form that is opened later, it is simply not there.
  await page.reload();
  await button(page, "Choose for Grace").click();
  await box(form, "Medications").uncheck();
  await settled(page);
  await button(form, "Save").click();
  await saysSaved(page);
  await expect(page.getByText("Grace sees: Conditions. Without your notes.")).toBeVisible();
});
