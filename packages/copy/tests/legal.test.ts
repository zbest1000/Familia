import { afterEach, describe, expect, it } from "vitest";

import {
  BLOCK_LIMITS,
  type ConsentKind,
  countingVersions,
  currentConsents,
  hasDrafts,
  LEGAL,
  refuseDrafts,
  t,
  WAS_MEMBER_NOTE,
} from "../src/index.js";
import { VERSIONS } from "../src/legal.js";

type Versions = NonNullable<Parameters<typeof currentConsents>[1]>;

/** The versions of `terms`, oldest first, each with whether it asks again. */
const terms = (...versions: [string, boolean][]): Versions => ({
  terms: versions.map(([version, asksAgain]) => ({ version, asksAgain })),
  health_data: [{ version: "h1", asksAgain: true }],
  family_name_age: [{ version: "f1", asksAgain: true }],
});

describe("currentConsents", () => {
  const accepted = [{ kind: "terms" as const, version: "1" }];

  it("knows the versions in LEGAL", () => {
    const all = Object.entries(LEGAL).map(([kind, { version }]) => ({
      kind: kind as ConsentKind,
      version,
    }));
    expect(currentConsents(all)).toEqual({
      terms: "current",
      health_data: "current",
      family_name_age: "current",
    });
    expect(currentConsents([])).toEqual({
      terms: "missing",
      health_data: "missing",
      family_name_age: "missing",
    });
  });

  it("keeps an older version until a later one asks again", () => {
    const state = (versions: Versions) => currentConsents(accepted, versions).terms;
    expect(state(terms(["1", true], ["2", false]))).toBe("current");
    expect(state(terms(["1", true], ["2", true]))).toBe("missing");
    // Also when the one that asks again is not the newest.
    expect(state(terms(["1", true], ["2", true], ["3", false]))).toBe("missing");
  });

  it("lists the versions that count", () => {
    const counting = (...versions: [string, boolean][]) =>
      countingVersions(terms(...versions)).terms;
    expect(counting(["1", true])).toEqual(["1"]);
    expect(counting(["1", true], ["2", false])).toEqual(["1", "2"]);
    expect(counting(["1", true], ["2", true], ["3", false])).toEqual(["2", "3"]);
  });

  it("counts any accepted version that is still current", () => {
    const both = [{ kind: "terms" as const, version: "2" }, ...accepted];
    expect(currentConsents(both, terms(["1", true], ["2", true], ["3", false])).terms).toBe(
      "current",
    );
  });

  it("does not take a version of another kind, or one that never was", () => {
    const wrong = [
      { kind: "health_data" as const, version: "1" },
      { kind: "terms" as const, version: "h1" },
    ];
    expect(currentConsents(wrong, terms(["1", true]))).toEqual({
      terms: "missing",
      health_data: "missing",
      family_name_age: "missing",
    });
  });
});

describe("drafts", () => {
  // Not the texts' own flags: these tests hold before and after a text is approved.
  const real = Object.values(LEGAL).map((text) => ({ text, draft: text.draft }));
  afterEach(() => {
    for (const { text, draft } of real) text.draft = draft;
  });
  const setAll = (draft: boolean) => {
    for (const { text } of real) text.draft = draft;
  };

  it("are for testers and nobody else", () => {
    setAll(true);
    expect(hasDrafts()).toBe(true);
    expect(() => refuseDrafts({ testersOnly: true })).not.toThrow();
    expect(() => refuseDrafts({ testersOnly: false })).toThrow(
      "Refusing to start: these legal texts are drafts: terms, health_data, family_name_age.",
    );
  });

  it("stop nobody once every text is approved", () => {
    setAll(false);
    expect(hasDrafts()).toBe(false);
    expect(() => refuseDrafts({ testersOnly: false })).not.toThrow();
    LEGAL.health_data.draft = true;
    expect(hasDrafts()).toBe(true);
    expect(() => refuseDrafts({ testersOnly: false })).toThrow("drafts: health_data.");
  });
});

describe("the texts", () => {
  const text = (kind: ConsentKind) => LEGAL[kind].body.join(" ");

  it("never use a version twice for the same kind", () => {
    for (const versions of Object.values(VERSIONS)) {
      const names = versions.map(({ version }) => version);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("have versions that the database takes", () => {
    // The check on ConsentRecord, in the migration account_writes.
    for (const { version } of Object.values(VERSIONS).flat()) {
      expect(version).toMatch(/^\d{4}-\d{2}-\d{2}(-[1-9]\d?)?$/);
    }
  });

  it("have a title and short paragraphs", () => {
    for (const { title, body } of Object.values(LEGAL)) {
      expect(title).not.toBe("");
      expect(body.length).toBeGreaterThan(1);
      for (const paragraph of body) expect(paragraph.split(" ").length).toBeLessThan(60);
    }
  });

  it("say what a guardian sees of a teen, and what happens when it ends", () => {
    expect(text("terms")).toMatch(/13 to 17.*only after a parent or legal guardian has confirmed/);
    expect(text("terms")).toMatch(
      /guardian of someone from 13 to 17 can open their emergency card/,
    );
    expect(text("health_data")).toMatch(
      /sees your name and age and can open your emergency card\./,
    );
    expect(text("health_data")).toMatch(/They see nothing else that you save\./);
    expect(text("health_data")).toMatch(
      /18th birthday of a teen, their guardian's part ends by itself/,
    );
    expect(text("health_data")).toMatch(/paused, people in their families still see their name/);
  });

  it("ask nobody again because of teen accounts", () => {
    const old = [{ kind: "terms" as const, version: "2026-12-28" }];
    expect(currentConsents(old)).toMatchObject({ terms: "current" });
    // The text about health data came out together with reminders. Those alone ask again: see below.
    const since = VERSIONS.health_data.findIndex(({ version }) => version === "2026-12-27-4") + 1;
    expect(since).toBeGreaterThan(0);
    const asking = VERSIONS.health_data.slice(since).filter(({ asksAgain }) => asksAgain);
    expect(asking.map(({ version }) => version)).toEqual(["2026-12-29"]);
  });

  it("say what is kept but can't be seen or deleted yet", () => {
    expect(text("health_data")).toMatch(/can't see in the app yet: the text from your documents/);
    expect(text("health_data")).toMatch(/can't delete a document yet/);
  });

  it("say what deleting a record does, and what is kept of a changed one", () => {
    const health = text("health_data");
    expect(health).toMatch(
      /can delete a condition, medication, allergy, vaccine, visit or check-in/,
    );
    expect(health).toMatch(/can't be undone.*log still says that.*not what it said/);
    expect(health).toMatch(/came from somewhere else, we also keep what it said before/);
    expect(health).not.toMatch(/marked as ended/);
  });

  it("ask everyone again, because reminders are a new use of their health data", () => {
    // Later texts need not ask, if they take nothing from people and do nothing new.
    const asked = VERSIONS.health_data.findIndex(({ version }) => version === "2026-12-29");
    VERSIONS.health_data.forEach(({ version }, i) => {
      const agreed = [{ kind: "health_data" as const, version }];
      const expected = i < asked ? "missing" : "current";
      expect(currentConsents(agreed).health_data, version).toBe(expected);
    });
  });

  it("name everything that the health questions ask", () => {
    const health = text("health_data");
    expect(health).toMatch(/what you tell us in the health questions/);
    expect(health).toMatch(/health questions.*all optional/);
    expect(health).toMatch(/sex at birth, which organs you have, your height and weight/);
    expect(health).toMatch(/whether you smoke or used to, how much, for how long/);
    expect(health).toMatch(/had cancer, and which.*gene.*raises the risk.*genetic data/);
    expect(health).toMatch(/don't want us to keep genetic data, leave that question out/);
  });

  it("say what comes from a phone's health app, and how to stop it and delete it", () => {
    // Health Connect opens this text when someone asks why the app reads their data.
    const health = text("health_data");
    expect(health).toMatch(/Apple Health on an iPhone, or from Health Connect on an Android phone/);
    expect(health).toMatch(
      /six kinds: steps, sleep, heart rate, blood oxygen, weight and blood pressure/,
    );
    expect(health).toMatch(/only after you turn it on.*never write anything back/);
    expect(health).toMatch(/keep these numbers with your account.*only to show them to you/);
    expect(health).toContain(`under ${t("en", "healthApps.title")}. We then stop reading it`);
    expect(health).toMatch(/delete everything that was brought in\. This can't be undone/);
  });

  it("say that answers about relatives are about other people, and to leave out their names", () => {
    const health = text("health_data");
    expect(health).toMatch(/parent, sibling or child had breast, ovarian or colorectal cancer/);
    expect(health).toMatch(/how old they were/);
    expect(health).toMatch(/about other people.*don't write their names/);
    expect(health).toMatch(/don't tell them.*nobody in your families can see/);
  });

  it("say that not wanting to say is kept too, and what a change leaves", () => {
    const health = text("health_data");
    expect(health).toMatch(/none, that you don't know, or that you'd rather not say, we keep that/);
    expect(health).toMatch(/skip a question, we keep no answer/);
    expect(health).toMatch(/change an answer or take it back in the app/);
    // As the pages do: see lib/health in the website.
    expect(health).toMatch(/sex at birth only to suggest which organs/);
    // And as the PDF does: see describe.ts in the API.
    expect(health).toMatch(/organs to tick .*, and in the summary for your doctor/);
    expect(health).toMatch(/don't use your gender for anything/);
  });

  it("say what can go into the summary for a doctor, and what never does", () => {
    const health = text("health_data");
    expect(health).toMatch(/your records and your answers .* summary for your doctor when you ask/);
    expect(health).toMatch(/You choose what goes into it/);
    expect(health).toMatch(/check-ins and documents are never in it/);
  });

  it("say what a doctor can be shown, and that we don't know who it is", () => {
    expect(text("terms")).toMatch(/show some to a doctor for a short time, with a link and a code/);
    const health = text("health_data");
    expect(health).toMatch(/show a doctor what you choose.*at most 7 days.*link and a code/);
    expect(health).toMatch(/link and the code can see this and keep a copy.*can't check who opens/);
    expect(health).toMatch(/end it at any time, but you can't take back what someone has already/);
    expect(health).toMatch(/doctor can write notes for you.*We can't check who they are/);
    expect(health).toMatch(/goes into your records unless you add it.*isn't verified/);
    expect(health).toMatch(/keep what you chose to show, when it was opened.*also after it has/);
  });

  it("say who keeps a copy of a card in a wallet, and what is on it", () => {
    const health = text("health_data");
    expect(health).toMatch(/Google Wallet or Apple Wallet\. Google or Apple then keeps a copy/);
    expect(health).toContain(
      `the words “${t("en", "wallet.card.title")}”, your code with its link`,
    );
    expect(health).toMatch(/Nothing about your health is on it/);
    expect(health).toMatch(/Anyone who has that code or its link can open your emergency card/);
    expect(health).toMatch(/switch the code off, the card in the wallet opens nothing/);
  });

  it("say what we keep of reminders, and what an email of one tells", () => {
    const health = text("health_data");
    expect(health).toMatch(/keep each one with its times and what you wrote.*delete it in the app/);
    expect(health).toMatch(/which checkups we remind you of, and on which day/);
    expect(health).toMatch(/email you a reminder only if you turned on email for it/);
    expect(health).toMatch(/dose times and the doses you marked.*checkups and visits, decide when/);
    expect(health).toMatch(/never names the medication, the checkup or the visit/);
    expect(health).toMatch(/doesn't show what you wrote.*anyone who can read your email, can tell/);
  });

  it("say who learns the name and where the birth date is printed", () => {
    expect(text("health_data")).toMatch(/in your families see your first and last name/);
    expect(text("health_data")).toMatch(/invite connected you with, until one of you declines/);
    expect(text("health_data")).toMatch(/an alert that you send, as it always has your name/);
    expect(text("health_data")).toMatch(/printed on the summary.*birth date/);
  });

  it("say who can use the app, and what we know from signing up", () => {
    // Not the age: someone who is asked for their birth date shouldn't learn it here.
    expect(text("terms")).toMatch(/for adults/);
    expect(text("terms")).not.toMatch(/18|eighteen/i);
    expect(text("health_data")).toMatch(/birth date, country, units and time zone/);
    expect(text("health_data")).toMatch(/which texts you agreed to, and when/);
    expect(text("health_data")).not.toMatch(/if you gave it/);
  });

  it("say what is not used yet, and how long an address without an account stays", () => {
    expect(text("health_data")).toMatch(/don't use your gender for anything yet/);
    expect(text("health_data")).toMatch(/internet address for about a day.*don't get an account/);
  });

  it("say what withdrawing does, and how to have data deleted", () => {
    expect(text("terms")).toMatch(/can't yet delete.*write to support/);
    expect(text("health_data")).toMatch(/withdraw.*close.*keep what is already there.*agree again/);
    expect(text("health_data")).toMatch(/support and ask us to delete/);
  });

  it("say what the design asks for", () => {
    expect(text("terms")).toMatch(/medical advice/);
    expect(text("terms")).toMatch(/don't sell.*no ads/);
    expect(text("health_data")).toMatch(/HIPAA.*generally doesn't cover/);
    expect(text("health_data")).toMatch(/court can order/);
    expect(text("family_name_age")).toMatch(/name.*age in years.*join later/);
  });

  it("say who else sees a name, and what ending the agreement does", () => {
    expect(text("family_name_age")).toMatch(
      /has its link can see your first name.*without signing/,
    );
    expect(text("family_name_age")).toMatch(/withdraw this agreement.*leave all your families/);
    expect(text("family_name_age")).toMatch(/same happens if you withdraw.*health data/);
  });

  it("say what we keep and email about families, and what withdrawing ends", () => {
    const health = text("health_data");
    expect(health).toMatch(/keep the family's name, who is or was in it.*requests.*notices/);
    expect(health).toMatch(/email you when someone asks to join/);
    expect(health).toMatch(/Withdrawing.*leave all your families.*requests to join end/);
    expect(health).toMatch(/passes to the member.*Agreeing again doesn't bring/);
    expect(text("family_name_age")).toMatch(/withdraw.*others see your current name for 30 days/);
    expect(text("family_name_age")).toMatch(/name you had when you left, and not a later one/);
  });

  it("say what becomes of someone whom an invite connected them with", () => {
    const health = text("health_data");
    expect(health).toMatch(/sees your name and can agree, as you can, to become a family of two/);
    expect(health).toMatch(/declines, blocks the other or withdraws, we delete what you said/);
    expect(health).toMatch(/also delete it when you leave the last family that you share/);
    expect(health).toMatch(/couldn't become a family, it stays as a private note.*can delete/);
    expect(health).toMatch(/keep which account it was about, but don't show that to anyone/);
    // Nobody can make or use one any more.
    expect(health).not.toMatch(/if you invite|accept an invite|has its link/i);
  });

  it("say what a block does, and what it can't hide", () => {
    expect(text("family_name_age")).toMatch(/can block a person.*We don't tell them/);
    // Those two were never in a family together.
    expect(text("family_name_age")).toMatch(/also block a person if we asked the two of you/);
    // The same sentences as before the confirmation.
    expect(text("family_name_age")).toContain(`can't hide everything: ${BLOCK_LIMITS.join(" ")}`);
    const limits = BLOCK_LIMITS.join("\n");
    expect(limits).toMatch(/gone from their list at once.*leaves.*30 days/);
    expect(limits).toMatch(/manages a family.*asks to join.*name.*no age.*there is a block/);
    expect(limits).toMatch(/mention.*number of people/);
    expect(limits).toMatch(/both blocked each other.*only warn the one who was the first/);
    expect(limits).toMatch(/missing warning can show.*blocked you first/);
    expect(limits).toMatch(/were in a family before, we can't tell you.*unless they manage it/);
    expect(WAS_MEMBER_NOTE).toBe(
      "You were in this family before. We can't tell you if someone you blocked is in it.",
    );
    expect(limits).toMatch(/is in one that you want to join and were never in\./);
    expect(limits).toMatch(/blocked you first can keep you from being warned.*block stands/);
    expect(limits).toMatch(/still warned about you.*undid that first block and have blocked/);
    expect(limits).toMatch(/warning that comes or goes can show.*undid.*or blocked you again/);
    expect(limits).toMatch(/keep which of you blocked the other first, even after.*undone/);
    expect(limits).toMatch(/Someone who blocked you can learn from a family's link whether you/);
    expect(text("family_name_age")).toMatch(/or other families\. There's one exception/);
    expect(limits).toMatch(/undo a block.*as before.*said about each other/);
    expect(limits).toMatch(/other person can notice that there was a block/);
    expect(limits).toMatch(/still don't see them.*may have blocked you too/);
    expect(limits).toMatch(
      /never let anyone see records.*block ends it for good, also if you undo/,
    );
    expect(limits).toMatch(/other person can see that it ended, and when/);
    expect(limits).toMatch(/If you have none, nothing ends/);
    expect(t("en", "blocked.undo.does")).toMatch(/old choice about sharing.*stays ended/);
  });

  it("say who sees how two people are related, and until when", () => {
    expect(text("family_name_age")).toMatch(/related to each member\. Only that person can see it/);
    expect(text("family_name_age")).toMatch(/related by blood\. We don't show/);
    expect(text("family_name_age")).toMatch(/both say yes, an alert.*can then tell what you/);
    expect(text("family_name_age")).toMatch(/says yes only to find out/);
    // After all three, so that it is about all of them.
    expect(text("family_name_age")).toMatch(
      /turn off alerts.*related by blood\..*no longer share a family, we delete all of this: how you're related, your answer about blood.*alerts/,
    );
  });
});
