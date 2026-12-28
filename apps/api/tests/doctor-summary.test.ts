// What a doctor reads in the PDF summary, and what the person is told about it. The text is
// taken from the finished file. A doctor may decide by it: nothing may read as "no" that the
// patient did not say, and nothing sensitive may be there, or be hinted at, unless they chose it.

import { randomUUID } from "node:crypto";

import { en } from "@familia/copy";
import { PACKET_SECTION_OF, PacketSection } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { factsOfPdf, linesOfPdf, pagesOfPdf, textOfPdf } from "./support/pdf";
import { importRecord, type Kind, KINDS, sender, type TestUser } from "./support/records";

import type { PacketChoices, PacketInput } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let people = 0;

const PATH = "/exports/doctor-packet";
const INCOMPLETE = "This summary may not be complete.";

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const send = sender(() => app);
const person = () => createUser(db, `patient-${++people}@example.com`);
const kindOf = (name: Kind["kind"]) => {
  const kind = KINDS.find((one) => one.kind === name);
  if (!kind) throw new Error("no such kind");
  return kind;
};

async function add(user: TestUser, name: Kind["kind"], fields: object): Promise<string> {
  const { path, least } = kindOf(name);
  const res = await send(user, "post", path, { ...least, ...fields }).expect(201);
  return (res.body as { id: string }).id;
}
const imported = (user: TestUser, name: Kind["kind"], fields: object) =>
  importRecord(owner, user, kindOf(name), fields);
const answer = (user: TestUser, answers: object) =>
  send(user, "patch", "/health-profile", { answers }).expect(200);

/** As a client that shows the person exactly what will be left out, right before. */
async function make(user: TestUser, body: PacketInput = {}, status = 201) {
  return send(user, "post", PATH, { ...(await told(user, body)), ...body }).expect(status);
}
async function told(user: TestUser, { sections, includeSensitive = [] }: PacketInput = {}) {
  const { items, unchecked, nameByHand } = await choices(user);
  const isChosen = (id: string) => includeSensitive.some((one) => one.id === id);
  const isWanted = (section: PacketSection | null) =>
    !section || !sections || sections.includes(section);
  const leftOut = [
    ...items.filter(({ id, section }) => !isChosen(id) && isWanted(section)),
    ...unchecked.filter(({ kind }) => kind !== "answer" && isWanted(PACKET_SECTION_OF[kind])),
  ].map(({ kind, id }) => ({ kind, id }));
  return { leftOut, nameByHand };
}
const file = async (user: TestUser, body: PacketInput = {}) =>
  (await make(user, body)).body as Buffer;
const read = async (user: TestUser, body: PacketInput = {}) => textOfPdf(await file(user, body));
const without = (...left: PacketSection[]) =>
  PacketSection.options.filter((section) => !left.includes(section));

const choices = async (user: TestUser) =>
  (await send(user, "get", `${PATH}/sensitive`).expect(200)).body as PacketChoices;
const chosen = async (user: TestUser, pick: (name: string) => boolean = () => true) =>
  (await choices(user)).items
    .filter(({ name }) => pick(name))
    .map(({ kind, id }) => ({ kind, id }));

/** "December 27, 2026", in UTC like the test people, who have no time zone. */
const today = () =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date());

const YES = { state: "answered", value: true };

describe("allergies", () => {
  it("are said not to be recorded, and not that there are none", async () => {
    const text = await read(await person());
    expect(text).toContain("Allergies: not recorded This doesn't mean that there are none.");
    expect(text).not.toMatch(/no known|no allerg/i);
    expect(text).not.toContain(INCOMPLETE);
  });

  it("are three other things if the patient said so", async () => {
    const user = await person();
    await answer(user, { noAllergies: YES });
    expect(await read(user)).toContain(
      `Allergies No known allergies, said by the patient on ${today()}`,
    );
    await answer(user, { noAllergies: { state: "unknown" } });
    let text = await read(user);
    expect(text).toContain(`Allergies: the patient doesn't know (answered on ${today()})`);
    expect(text).not.toMatch(/No known|Allergies: not recorded/);
    await answer(user, { noAllergies: { state: "declined" } });
    text = await read(user);
    expect(text).toContain("Allergies: the patient prefers not to say");
    expect(text).not.toMatch(/No known|Allergies: not recorded|Allergies: the patient doesn't/);
  });

  it("come first, the most dangerous at the top, with all that is known", async () => {
    const user = await person();
    await add(user, "allergy", { allergen: "Birch", allergyType: "environment" });
    await add(user, "allergy", {
      ...{ allergen: "Penicillin", allergyType: "drug", severity: "anaphylaxis" },
      ...{ reaction: "Swollen throat", notes: "In hospital then" },
      firstObserved: { value: "2011-03", precision: "month" },
    });
    await add(user, "medication", { name: "Testol", doseText: "5 mg" });
    const text = await read(user);
    expect(text).toContain(
      "Penicillin Type: medicine · Severity: life-threatening (anaphylaxis) · " +
        "Reaction: Swollen throat · First noticed: March 2011 said by the patient " +
        "Notes: In hospital then " +
        "Birch Type: environment · Severity: not recorded · Reaction: not recorded",
    );
    const places = ["Penicillin", "Testol", "Conditions", "Vaccines"].map((w) => text.indexOf(w));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(places).not.toContain(-1);
  });

  it("end the statement that there are none, also one that is hidden or not checked", async () => {
    for (const fields of [
      {},
      { sensitivity: "sensitive" },
      { source: "ocr_extracted_pending" },
      { status: "unknown" },
    ]) {
      const user = await person();
      await answer(user, { noAllergies: YES });
      await imported(user, "allergy", { allergen: "Latex", ...fields });
      expect(await read(user)).not.toContain("No known allergies");
    }
  });

  it("never stand beside the statement, whatever happens meanwhile", async () => {
    const user = await person();
    for (let i = 0; i < 6; i++) {
      await owner.allergy.deleteMany({ where: { userId: user.userId } });
      await answer(user, { noAllergies: YES });
      const [text] = await Promise.all([
        send(user, "post", PATH).then(({ body }) => textOfPdf(body as Buffer)),
        add(user, "allergy", { allergen: "Latex", allergyType: "other" }),
      ]);
      const says = [/No known allergies/.test(text), /Latex/.test(text)];
      expect(says.filter(Boolean), text).toHaveLength(1);
    }
  });

  it("that are over or ruled out are apart, and don't look like none", async () => {
    const user = await person();
    await add(user, "allergy", { allergen: "Milk", allergyType: "food", status: "resolved" });
    await imported(user, "allergy", { allergen: "Iodine", verificationStatus: "refuted" });
    await imported(user, "allergy", {
      allergen: "Mistake",
      verificationStatus: "entered_in_error",
    });
    const text = await read(user);
    expect(text).toContain("Allergies: nothing recorded as current This doesn't mean");
    const past = text.slice(text.indexOf("Past allergies"));
    expect(past).toMatch(/Iodine .*from another health system · ruled out/);
    expect(past).toMatch(/Milk .*said by the patient · resolved/);
    expect(text).not.toContain("Mistake");
  });

  it("that are over are pointed at from the statement that there are none", async () => {
    const user = await person();
    await answer(user, { noAllergies: YES, noMedications: YES, noConditions: YES });
    const none = `No known allergies, said by the patient on ${today()}`;
    const plain = await read(user);
    expect(plain).toContain(`${none} Medications`);
    expect(plain).not.toMatch(/listed below|past/i);

    await add(user, "allergy", { allergen: "Milk", allergyType: "food", status: "resolved" });
    await add(user, "medication", { name: "Oldol", status: "stopped" });
    await add(user, "condition", { name: "Oldosis", status: "resolved" });
    const text = await read(user);
    expect(text).toContain(`${none} Past allergies are listed below.`);
    expect(text).toMatch(/Takes no medications, said [^.]* Past medications are listed below\./);
    expect(text).toMatch(/No known conditions, said [^.]* Past conditions are listed below\./);
    expect(text).toMatch(/Past allergies Milk/);
    expect(text).not.toContain(INCOMPLETE);
  });

  it("that are over and sensitive are only pointed at if they were chosen", async () => {
    const user = await person();
    await answer(user, { noAllergies: YES });
    const over = { allergyType: "food", status: "resolved" };
    await add(user, "allergy", { ...over, allergen: "Zebra", sensitivity: "sensitive" });
    let text = await read(user);
    expect(text).toContain("No known allergies");
    expect(text).toContain(INCOMPLETE);
    expect(text).not.toMatch(/listed below|past|zebra/i);
    text = await read(user, { includeSensitive: await chosen(user) });
    expect(text).toContain("Past allergies are listed below.");
    expect(text).toMatch(/Past allergies Zebra/);
    expect(text).not.toContain(INCOMPLETE);
    // With one that can be shown, it is the same as without the hidden one.
    await add(user, "allergy", { ...over, allergen: "Milk" });
    text = await read(user);
    expect(text).toContain("Past allergies are listed below.");
    expect(text).toMatch(/Past allergies Milk/);
    expect(text).toContain(INCOMPLETE);
    expect(text).not.toMatch(/zebra/i);
  });
});

describe("the other sections", () => {
  it("have medications, conditions, vaccines and visits, the current ones first", async () => {
    const user = await person();
    await add(user, "medication", {
      ...{ name: "Testol", doseText: "50 mcg", route: "by mouth", frequencyText: "daily" },
      ...{ reason: "Thyroid", startDate: { value: "2019", precision: "year" } },
    });
    await add(user, "medication", { name: "Oldol", status: "stopped" });
    await add(user, "medication", { name: "Pausol", status: "paused" });
    await add(user, "medication", { name: "Maybol", status: "unknown" });
    await add(user, "condition", {
      ...{ name: "Testitis", severity: "mild" },
      onset: { value: "2020-05-14", precision: "day" },
    });
    await add(user, "condition", { name: "Oldosis", status: "resolved" });
    await add(user, "immunization", {
      ...{ name: "Flu shot", lotNumber: "AB12" },
      administeredAt: { value: "2025-10", precision: "month" },
    });
    await add(user, "immunization", { name: "Refused shot", status: "not_done" });
    await add(user, "encounter", {
      ...{ type: "specialist", facilityName: "Hill Clinic", reason: "Knee" },
      startTime: "2025-03-04T23:30:00.000-05:00",
    });
    await add(user, "encounter", {
      ...{ type: "dental", status: "planned", startTime: "2100-02-01T00:00:00.000Z" },
      startTimePrecision: "month",
    });
    const text = await read(user);
    for (const part of [
      "Testol Dose: 50 mcg · Taken: by mouth · How often: daily · For: Thyroid · Started: 2019 said by the patient",
      "Pausol Dose: not recorded said by the patient · paused",
      "Maybol Dose: not recorded said by the patient · not known if the patient takes it now",
      "Testitis Severity: mild · Began: May 14, 2020",
      "Flu shot Date: October 2025 · Lot number: AB12",
      "Specialist Date: March 4, 2025 at 11:30 PM (UTC−05:00) · Clinic or hospital: Hill Clinic · Reason: Knee",
      "Visits now or coming up Dentist Date: February 2100 said by the patient · planned",
      "Past medications Oldol",
      "Past conditions Oldosis",
      "Vaccines not given Refused shot",
    ]) {
      expect(text).toContain(part);
    }
    const order = [
      ...["Testol", "Testitis", "Flu shot", "Dentist", "Past medications", "Past conditions"],
      ...["Vaccines not given", "Past visits"],
    ].map((word) => text.indexOf(word));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(text).not.toContain(INCOMPLETE);
  });

  it("have apart what nobody knows to have been given, or when it was", async () => {
    const user = await person();
    await add(user, "immunization", { name: "Maybe shot", status: "unknown" });
    await add(user, "encounter", { reason: "Maybe knee", status: "unknown" });
    let text = await read(user);
    // It may not look as if it had been given, or as if there were a visit to come.
    expect(text).toContain("Vaccines: none recorded as given This doesn't mean");
    expect(text).toMatch(
      /Vaccines: not known if given Maybe shot Date: not recorded said by the patient · not known if the patient had it/,
    );
    expect(text).toMatch(
      /Visits: not known if or when Specialist Date: not recorded · Reason: Maybe knee said by the patient · not known if it took place/,
    );
    expect(text).not.toMatch(/coming up|Past visits|Visits: not recorded|Vaccines not given/);
    expect(text).not.toContain(INCOMPLETE);

    await add(user, "immunization", { name: "Flu shot" });
    await add(user, "immunization", { name: "Refused shot", status: "not_done" });
    // A visit without a known state goes by its date, if it has one.
    const day = (startTime: string) => ({ startTime, startTimePrecision: "day" });
    const unsure = { status: "unknown" };
    await add(user, "encounter", { reason: "Old", ...unsure, ...day("2020-02-01T00:00:00.000Z") });
    await add(user, "encounter", { reason: "New", ...unsure, ...day("2100-02-01T00:00:00.000Z") });
    text = await read(user);
    const order = [
      ...["Flu shot", "Vaccines: not known", "Maybe shot", "coming up", "Reason: New"],
      ...["Visits: not known", "Maybe knee", "Vaccines not given", "Refused shot"],
      ...["Past visits", "Reason: Old"],
    ].map((word) => text.indexOf(word));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("don't hint at a hidden one that nobody is sure about", async () => {
    const user = await person();
    const hidden = { status: "unknown", sensitivity: "sensitive" };
    const id = await imported(user, "immunization", { name: "Zebra shot", ...hidden });
    await add(user, "encounter", { reason: "Zebra", ...hidden });
    const text = await read(user);
    expect(text).not.toMatch(/zebra|not known/i);
    expect(text).toContain("Vaccines: not recorded");
    expect(text).toContain("Visits: not recorded");

    // Chosen, it says the same as in the list: also that it was changed.
    await send(user, "patch", `/health/immunizations/${id}`, { name: "Zebra two" }).expect(200);
    const { items } = await choices(user);
    const marks =
      "from another health system · changed by the patient · not known if the patient had it";
    expect(items[0]).toMatchObject({ kind: "immunization", name: "Zebra two" });
    expect(items[0]?.details.join(" · ")).toContain(marks);
    expect(items[1]?.details).toContain("not known if it took place");
    const chosenOnes = await read(user, { includeSensitive: await chosen(user) });
    expect(chosenOnes).toContain(
      `Vaccines: not known if given Zebra two Date: not recorded ${marks}`,
    );
    expect(chosenOnes).toContain("Visits: not known if or when Specialist");
  });

  it("have who prescribed something and who saw the patient", async () => {
    const user = await person();
    await add(user, "medication", { name: "Testol", doseText: "5 mg", prescriber: "Dr Ortega" });
    await add(user, "encounter", { providerName: "Dr Weiß", facilityName: "Hill Clinic" });
    const text = await read(user);
    expect(text).toContain("Testol Dose: 5 mg · Prescribed by: Dr Ortega said by the patient");
    expect(text).toContain("Clinician: Dr Weiß · Clinic or hospital: Hill Clinic");
    expect(text).not.toMatch(/names? of other/i);
  });

  it("have a visit of today where today is the patient's day", async () => {
    const user = await person();
    const now = new Date();
    // At any hour, one of these places has another day than UTC.
    const isLate = now.getUTCHours() >= 12;
    const timezone = isLate ? "Pacific/Kiritimati" : "Etc/GMT+12";
    const day = (add: number) =>
      new Date(now.getTime() + add * 86_400_000).toISOString().slice(0, 10);
    const [today, before] = isLate ? [day(1), day(0)] : [day(-1), day(-2)];
    await owner.user.update({ where: { id: user.userId }, data: { timezone } });
    const visit = async (date: string, reason: string) =>
      add(user, "encounter", {
        ...{ status: "planned", startTime: `${date}T00:00:00.000Z` },
        ...{ startTimePrecision: "day", reason },
      });
    await visit(today, "Knee");
    await visit(before, "Hip");
    const text = await read(user);
    const past = text.indexOf("Past visits");
    expect(text.indexOf("Knee")).toBeLessThan(past);
    expect(text.indexOf("Hip")).toBeGreaterThan(past);
  });

  it("say what the patient said instead of a list", async () => {
    const user = await person();
    let text = await read(user);
    for (const what of ["Medications", "Conditions", "Vaccines", "Visits", "Smoking"]) {
      expect(text).toContain(`${what}: not recorded`);
    }
    await answer(user, { noMedications: YES, noConditions: YES });
    text = await read(user);
    expect(text).toContain(`Medications Takes no medications, said by the patient on ${today()}`);
    expect(text).toContain(`Conditions No known conditions, said by the patient on ${today()}`);
    await answer(user, {
      noMedications: { state: "unknown" },
      noConditions: { state: "declined" },
    });
    text = await read(user);
    expect(text).toContain("Medications: the patient doesn't know");
    expect(text).toContain("Conditions: the patient prefers not to say");
  });

  it("have no statement about conditions from someone who has or had cancer", async () => {
    const user = await person();
    const cancer = (had: boolean) => ({ state: "answered", value: { had } });
    await answer(user, { noConditions: YES, hadCancer: cancer(false) });
    expect(await read(user)).toContain("No known conditions");

    await answer(user, { hadCancer: cancer(true) });
    const notChosen = await read(user);
    expect(notChosen).not.toContain("No known conditions");
    expect(notChosen).toContain("Conditions: not recorded This doesn't mean that there are none.");
    const text = await read(user, { includeSensitive: await chosen(user) });
    expect(text).not.toContain("No known conditions");
    expect(text).toContain("Has or had cancer");

    // It looks the same as beside a hidden condition, so it doesn't say which of them it is.
    const other = await person();
    await answer(other, { noConditions: YES });
    await add(other, "condition", { name: "Zebra", sensitivity: "sensitive" });
    const withoutTime = (one: string) => one.replace(/Made on .*?(AM|PM)/g, "");
    expect(withoutTime(await read(other))).toBe(withoutTime(notChosen));
  });

  it("have smoking in every state", async () => {
    const user = await person();
    const smoking = async (value: object) => {
      await answer(user, { smoking: value });
      const text = await read(user);
      return text.slice(text.indexOf("Smoking"), text.indexOf("Cancer in close relatives"));
    };
    const on = `said by the patient on ${today()} `;
    expect(await smoking({ state: "answered", value: { status: "never" } })).toBe(
      `Smoking Never smoked, ${on}`,
    );
    const stopped = { value: "2019", precision: "year" };
    expect(
      await smoking({
        state: "answered",
        value: { status: "former", perDay: 10, years: "unknown", stopped },
      }),
    ).toBe(
      `Smoking Used to smoke, ${on}Cigarettes a day: 10 · ` +
        "Years of smoking: the patient doesn't know · Stopped: 2019 ",
    );
    expect(
      await smoking({ state: "answered", value: { status: "current", perDay: "declined" } }),
    ).toBe(
      `Smoking Smokes now, ${on}Cigarettes a day: the patient prefers not to say · ` +
        "Years of smoking: not recorded ",
    );
    expect(await smoking({ state: "unknown" })).toBe(
      `Smoking: the patient doesn't know (answered on ${today()}) `,
    );
    expect(await smoking({ state: "declined" })).toBe(
      `Smoking: the patient prefers not to say (answered on ${today()}) `,
    );
  });

  it("have family history, with who and how old, and never a name", async () => {
    const user = await person();
    const relative = (entry: object) => send(user, "post", "/family-history", entry).expect(201);
    expect(await read(user)).toContain("Cancer in close relatives: not recorded");
    await answer(user, { familyHistoryNone: YES });
    expect(await read(user)).toContain(
      `None of them had one of these, as far as the patient knows, said by the patient on ${today()}`,
    );
    await relative({ relative: "mother", condition: "breast", ageAtDiagnosis: 45 });
    await relative({ relative: "sibling", condition: "ovarian", ageAtDiagnosis: "unknown" });
    await relative({ relative: "son", condition: "colorectal" });
    await answer(user, { familyHistoryNone: { state: "unknown" } });
    const text = await read(user);
    expect(text).toContain("Mother: breast cancer Age when it was found: 45 said by the patient");
    expect(text).toContain(
      "Sibling: ovarian cancer Age when it was found: the patient doesn't know",
    );
    expect(text).toContain("Son: colorectal cancer Age when it was found: not recorded");
    expect(text).toContain("Relatives who are not listed: the patient doesn't know");
    // Two sisters are another risk than one with two cancers, and nobody asked which it is.
    expect(text).toContain(
      "Each line is one cancer. Several lines can be about the same relative. Mother",
    );
    expect(text).not.toContain("None of them");
  });

  it("have height and weight with their units, and organs with what was asked", async () => {
    const user = await person();
    const about = async () => {
      const text = await read(user);
      return text.slice(text.indexOf("About the patient"), text.indexOf("Vaccines"));
    };
    expect(await about()).toBe(
      "About the patient Sex at birth: not recorded Organs: not recorded Height: not recorded " +
        "Weight: not recorded ",
    );
    await answer(user, {
      sexAtBirth: { state: "answered", value: "female" },
      organs: { state: "answered", value: ["cervix", "ovaries"] },
      heightCm: { state: "answered", typed: { value: 70.5, unit: "in" } },
      weightKg: { state: "answered", typed: { value: 81.5, unit: "kg" } },
    });
    const on = `, said by the patient on ${today()}`;
    expect(await about()).toBe(
      `About the patient Sex at birth: female, said by the patient Organs: has cervix, ovaries${on} ` +
        "The patient was asked about cervix, uterus, ovaries, breasts and prostate only. " +
        `Height: 5 ft 10.5 in (179.07 cm)${on} Weight: 81.5 kg (179.68 lb)${on} ` +
        "BMI, worked out from this height and weight: 25.4 ",
    );
    await answer(user, {
      sexAtBirth: { state: "declined" },
      organs: { state: "answered", value: [] },
      heightCm: { state: "unknown" },
      weightKg: { state: "declined" },
    });
    const text = await about();
    expect(text).toContain("Sex at birth: the patient prefers not to say");
    expect(text).toContain("Organs: has none of those asked about");
    expect(text).toContain("Height: the patient doesn't know");
    expect(text).toContain("Weight: the patient prefers not to say");
    expect(text).not.toContain("BMI");
  });
});

describe("where a record comes from", () => {
  it("is said for each, with what nobody confirmed and what the patient changed", async () => {
    const user = await person();
    const id = await imported(user, "condition", {
      ...{ name: "First name", verificationStatus: "confirmed", sourceSystem: "x" },
    });
    expect(await read(user)).toContain(
      "First name from another health system · confirmed by a clinician",
    );
    await send(user, "patch", `/health/conditions/${id}`, { name: "Second name" }).expect(200);
    await imported(user, "condition", {
      ...{ name: "Third", source: "ocr_extracted_reviewed", verificationStatus: "provisional" },
    });
    await imported(user, "condition", { name: "Fourth", source: "family_shared" });
    const text = await read(user);
    // The clinician confirmed something else.
    expect(text).toContain("Second name from another health system · changed by the patient ");
    expect(text).not.toContain("First name");
    expect(text).toContain(
      "Third read from a document, checked by the patient · provisional diagnosis",
    );
    expect(text).toContain("Fourth from another source");
  });

  it("has a name for the system of a code, and never an address or a wrong name", async () => {
    const user = await person();
    const add = (name: string, codeSystem: string | null, more = {}) =>
      imported(user, "condition", { name, code: "91936005", codeSystem, ...more });
    await add("Aaa", "http://snomed.info/sct");
    await add("Bbb", "https://codes.example/snomed.info/sct-local");
    await add("Ccc", null);
    await add("Ddd", "urn:oid:1.2.3.4", { sensitivity: "sensitive" });
    const includeSensitive = await chosen(user);
    const text = await read(user, { includeSensitive });
    expect(text).toContain("Aaa Code: 91936005 (SNOMED CT) from");
    for (const name of ["Bbb", "Ccc", "Ddd"]) {
      expect(text).toContain(`${name} Code: 91936005 (of a system that isn't known) from`);
    }
    expect(text).not.toMatch(/http|example|urn:|1\.2\.3/);
    // The list to choose from has the same words.
    expect((await choices(user)).items[0]?.details).toContain(
      "Code: 91936005 (of a system that isn't known)",
    );
  });

  it("is a document that nobody checked: it is left out, and both are told", async () => {
    const user = await person();
    expect((await choices(user)).unchecked).toEqual([]);
    const pending = { source: "ocr_extracted_pending" };
    await imported(user, "medication", { name: "Unchecked", ...pending });
    await imported(user, "allergy", {
      ...{ allergen: "Unchecked too", sensitivity: "sensitive", ...pending },
    });
    const text = await read(user);
    expect(text).not.toContain("Unchecked");
    expect(text).toContain(INCOMPLETE);
    expect(text).toContain("Allergies: not recorded");
    const { items, unchecked } = await choices(user);
    expect(items).toEqual([]);
    // Only of which kind they are. Nobody has checked what they say.
    expect(unchecked.map((one) => [one.kind, Object.keys(one)])).toEqual([
      ["allergy", ["kind", "id"]],
      ["medication", ["kind", "id"]],
    ]);
  });
});

describe("sensitive items", () => {
  /** One of each kind, and three answers. */
  async function secretive(): Promise<TestUser> {
    const user = await person();
    for (const { kind, name } of KINDS) {
      await add(user, kind, { [name]: `Secret ${kind}`, sensitivity: "sensitive" });
    }
    await imported(user, "condition", { name: "Secret high", sensitivity: "highly_sensitive" });
    await answer(user, {
      hadCancer: { state: "answered", value: { had: true, which: ["Secret melanoma"] } },
      riskGene: { state: "answered", value: { has: true, which: { name: "SECRET1" } } },
      familyHistoryNone: { state: "declined" },
    });
    return user;
  }
  /** The text without what differs in any two files. */
  const same = (text: string) => text.replace(/Made on [^.]*?\)/, "");

  it("are left out unless they are chosen, without a hint at what they are", async () => {
    const user = await secretive();
    const bytes = await file(user);
    const text = await textOfPdf(bytes);
    expect(text).not.toMatch(/secret|sensitive|gene|prefers not/i);
    // Only where everybody's says "Cancer in close relatives: not recorded".
    expect(text.match(/cancer/gi)).toEqual(["Cancer"]);
    // Exactly like that of someone who has nothing, and whom a document makes incomplete.
    const other = await person();
    await imported(other, "encounter", { source: "ocr_extracted_pending" });
    const another = await file(other);
    expect(same(text)).toBe(same(await textOfPdf(another)));
    expect(Math.abs(bytes.length - another.length)).toBeLessThan(100);
    const facts = await factsOfPdf(bytes);
    expect(facts.info).toMatchObject({ Title: en["packet.documentTitle"] });
    const { info, xmp, outline } = facts;
    const hidden = /secret|sensitive|complete|patient-/i;
    expect(JSON.stringify({ info, xmp, outline })).not.toMatch(hidden);
  });

  it("leave no trace of who prescribed something or saw the patient either", async () => {
    // Also with letters that the file can't show: that would name the record in an error.
    for (const name of ["Dr Zebra", "Dr Zebra 王"]) {
      const user = await person();
      const [medication, encounter] = [
        await add(user, "medication", {
          name: "Secret",
          prescriber: name,
          sensitivity: "sensitive",
        }),
        await add(user, "encounter", { providerName: name, sensitivity: "sensitive" }),
      ];
      const bytes = await file(user);
      expect(JSON.stringify([await textOfPdf(bytes), await factsOfPdf(bytes)])).not.toMatch(
        /zebra|prescribed|clinician|王/i,
      );
      const other = await person();
      await imported(other, "encounter", { source: "ocr_extracted_pending" });
      expect(same(await textOfPdf(bytes))).toBe(same(await read(other)));

      const includeSensitive = await chosen(user);
      if (name === "Dr Zebra") {
        const text = await read(user, { includeSensitive });
        expect(text).toContain("Prescribed by: Dr Zebra");
        expect(text).toContain("Clinician: Dr Zebra");
      } else {
        const { body, text } = await make(user, { includeSensitive }, 422);
        expect(body.places).toEqual([
          { kind: "medication", id: medication, field: "prescriber", sensitive: true },
          { kind: "encounter", id: encounter, field: "providerName", sensitive: true },
        ]);
        expect(text).not.toMatch(/zebra|王/i);
      }
    }
  });

  it("don't leave a gap in a list that has others", async () => {
    const lists = async (hidden: boolean) => {
      const user = await person();
      for (const name of ["Aaa", "Ccc"]) await add(user, "condition", { name });
      if (hidden) await add(user, "condition", { name: "Bbb", sensitivity: "sensitive" });
      return same(await read(user, { sections: without("visits") }));
    };
    expect(await lists(true)).toBe(await lists(false));
  });

  it("are offered with what would be printed, by the day they were added", async () => {
    const user = await secretive();
    const { items } = await choices(user);
    expect(items.map(({ kind, name }) => [kind, name])).toEqual([
      ["allergy", "Secret allergy"],
      ["medication", "Secret medication"],
      ["condition", "Secret condition"],
      ["condition", "Secret high"],
      ["immunization", "Secret immunization"],
      ["encounter", "Specialist"],
      ["answer", "Cancer"],
      ["answer", "Gene changes that raise the risk of cancer"],
      ["answer", "Cancer in close relatives"],
    ]);
    expect(items[5]?.details.join()).toContain("Reason: Secret encounter");
    expect(items[6]?.details.join()).toContain("Which: Secret melanoma");
    // Nobody else's, and nothing that is not sensitive.
    const other = await person();
    await add(other, "condition", { name: "Plain" });
    expect((await choices(other)).items).toEqual([]);
  });

  it("say in the list what only a heading of the summary would say", async () => {
    const user = await person();
    const states = [
      ["allergy", ["active", "inactive", "resolved", "unknown"]],
      ["medication", ["active", "paused", "completed", "stopped", "unknown"]],
      ["condition", ["active", "inactive", "resolved", "in_remission", "unknown"]],
      ["immunization", ["completed", "not_done", "unknown"]],
      [
        "encounter",
        [
          ...["planned", "arrived", "triaged", "in_progress", "on_leave", "finished"],
          ...["cancelled", "unknown"],
        ],
      ],
    ] as const;
    for (const [kind, all] of states) {
      for (const status of all) await imported(user, kind, { status, sensitivity: "sensitive" });
    }
    const { items } = await choices(user);
    for (const [kind, all] of states) {
      const texts = items.filter((one) => one.kind === kind).map((one) => one.details.join(" · "));
      expect([kind, new Set(texts).size]).toEqual([kind, all.length]);
    }
    const notGiven = "Date: not recorded · from another health system · not given";
    expect(items.map(({ details }) => details.join(" · "))).toContain(notGiven);
    expect(await read(user, { includeSensitive: await chosen(user) })).toMatch(
      /Vaccines not given Original Date: not recorded from another health system · not given/,
    );
  });

  it("are printed one by one", async () => {
    const user = await secretive();
    let text = await read(user, { includeSensitive: await chosen(user, (n) => /allergy/.test(n)) });
    expect(text).toMatch(/Secret allergy/);
    expect(text).not.toMatch(/Secret (?!allergy)|SECRET1/);
    expect(text).toContain(INCOMPLETE);
    text = await read(user, { includeSensitive: await chosen(user, (n) => n === "Cancer") });
    expect(text).toContain(`Cancer Has or had cancer, said by the patient on ${today()}`);
    expect(text).toContain("Which: Secret melanoma");
    expect(text).not.toMatch(/SECRET1|Genes/);

    text = await read(user, { includeSensitive: await chosen(user) });
    // Lab results are not in it yet, and it says so.
    for (const { kind } of KINDS) {
      if (kind !== "labResult") expect(text).toContain(`Secret ${kind}`);
    }
    expect(text).not.toContain("Secret labResult");
    expect(text).toContain("It never has uploaded documents or lab results.");
    for (const word of ["Secret high", "Secret melanoma", "SECRET1", "prefers not to say"]) {
      expect(text).toContain(word);
    }
    expect(text).not.toContain(INCOMPLETE);
    expect(text).not.toMatch(/sensitive/i);
  });

  it("are the answers about cancer in every state, and never by themselves", async () => {
    for (const [state, words] of [
      [{ state: "unknown" }, "the patient doesn't know"],
      [{ state: "declined" }, "the patient prefers not to say"],
    ] as const) {
      const user = await person();
      await answer(user, { hadCancer: state, riskGene: state });
      expect(await read(user)).not.toContain(words);
      const text = await read(user, { includeSensitive: await chosen(user) });
      expect(text).toContain(`Cancer: ${words}`);
      expect(text).toContain(`Gene changes that raise the risk of cancer: ${words}`);
    }
    const user = await person();
    await answer(user, {
      hadCancer: { state: "answered", value: { had: false } },
      riskGene: { state: "answered", value: { has: false } },
    });
    expect(await read(user)).toContain(INCOMPLETE);
    const text = await read(user, { includeSensitive: await chosen(user) });
    expect(text).toContain("Has not had cancer");
    expect(text).toContain(`A test found no such gene change, said by the patient on ${today()}`);
  });

  it("stay out of a section that was left out", async () => {
    const user = await secretive();
    const body = { sections: without("allergies"), includeSensitive: await chosen(user) };
    const text = await read(user, body);
    expect(text).not.toContain("Secret allergy");
    expect(text).toContain("Allergies: left out of this summary Please ask the patient.");
  });

  it("give the same error for each ID that can't be used, and no PDF", async () => {
    const user = await secretive();
    const other = await person();
    const foreign = await add(other, "condition", { name: "Zebra", sensitivity: "sensitive" });
    const deleted = await add(user, "condition", { name: "Zebra", sensitivity: "sensitive" });
    await send(user, "delete", `/health/conditions/${deleted}?permanent=true`).expect(200);
    const own = await chosen(user, (name) => name === "Secret condition");
    const [cancer] = await chosen(user, (name) => name === "Cancer");
    await answer(user, { hadCancer: { state: "answered", value: { had: true } } });
    const wrong = [
      { kind: "condition", id: foreign },
      { kind: "condition", id: deleted },
      { kind: "condition", id: randomUUID() },
      { kind: "condition", id: "nonsense" },
      { kind: "allergy", id: own[0]?.id ?? "" },
      { kind: "answer", id: "smoking" },
      // They have answered again since, perhaps something else.
      cancer ?? { kind: "answer", id: "" },
    ] as const;
    const before = await owner.auditEntry.count({ where: { eventType: "export.generated" } });
    for (const one of wrong) {
      const res = await make(user, { includeSensitive: [...own, one] }, 409);
      expect(res.body).toEqual({ error: "packet_choice_changed" });
    }
    expect(await owner.auditEntry.count({ where: { eventType: "export.generated" } })).toBe(before);
  });

  it("have to be chosen again after a change, and an ordinary one needs no choice", async () => {
    const user = await person();
    const fields = { name: "Laterol", notes: "First note", sensitivity: "sensitive" };
    const id = await add(user, "medication", fields);
    const path = `/health/medications/${id}`;
    const seen = await chosen(user);
    expect(await read(user, { includeSensitive: seen })).toContain("Notes: First note");
    await send(user, "patch", path, { notes: "Another note" }).expect(200);
    const res = await make(user, { includeSensitive: seen }, 409);
    expect(res.body).toEqual({ error: "packet_choice_changed" });
    const again = await chosen(user);
    expect(again).not.toEqual(seen);
    expect(await read(user, { includeSensitive: again })).toContain("Notes: Another note");
    await send(user, "patch", path, { sensitivity: "standard" }).expect(200);
    expect(await read(user)).toContain("Laterol");
  });

  it("have the version that a change is checked against, and another after each change", async () => {
    const user = await person();
    const { path } = kindOf("medication");
    const draft = {
      ...{ name: "Laterol", status: "active", sensitivity: "sensitive", draftId: randomUUID() },
    };
    const { body: saved } = await send(user, "post", path, draft).expect(201);
    const seen = await chosen(user);
    expect(seen).toEqual([{ kind: "medication", id: `${saved.id}@${saved.updatedAt}` }]);

    // The same form again, or with something else in it, changes nothing.
    await send(user, "post", path, draft).expect(201);
    await send(user, "post", path, { ...draft, name: "Zebrol" }).expect(409);
    const at = `${path}/${saved.id}`;
    const old = { ifUpdatedAt: "2020-01-01T00:00:00.000Z", name: "Zebrol" };
    await send(user, "patch", at, old).expect(409);
    expect(await read(user, { includeSensitive: seen })).toContain("Laterol");

    // Also where the clock was set back since: what was chosen is not what is there now.
    const ahead = new Date(Date.now() + 86_400_000);
    await owner.medication.update({ where: { id: saved.id }, data: { updatedAt: ahead } });
    const before = await chosen(user);
    const change = { ifUpdatedAt: ahead.toISOString(), name: "Zebrol" };
    await send(user, "patch", at, change).expect(200);
    await make(user, { includeSensitive: before }, 409);
    expect(await read(user, { includeSensitive: await chosen(user) })).toContain("Zebrol");
  });

  it("are offered with their notes, line by line, because those are printed too", async () => {
    const user = await person();
    const notes = "Penicillin was fine.\nIbuprofen was not.";
    await add(user, "condition", { name: "Testitis", notes, sensitivity: "sensitive" });
    expect((await choices(user)).items).toMatchObject([{ name: "Testitis", notes }]);
  });
});

describe("documents", () => {
  it("are in neither the summary nor the choices, sensitive or not", async () => {
    const user = await person();
    await add(user, "condition", { name: "Plain" });
    const made = async () => (await read(user)).replace(/Made on [^.]*?\)/, "");
    const [text, offered] = [await made(), await choices(user)];
    const { userId, profileId } = user;
    const { id } = await owner.vaultDocument.create({
      data: {
        ...{ userId, profileId, kind: "lab_report", source: "manual", title: "Zebra result" },
        ...{ storageKey: "users/x/documents/z", sizeBytes: 1, contentHash: "0" },
        contentType: "application/pdf",
      },
    });
    for (const sensitivity of ["standard", "sensitive"]) {
      await send(user, "patch", `/vault/documents/${id}`, { sensitivity }).expect(200);
      expect(await made()).toBe(text);
      expect(await choices(user)).toEqual(offered);
    }
  });
});

describe("what the person was told", () => {
  const changed = { error: "packet_choice_changed" };
  const sensitive = { sensitivity: "sensitive" };
  const unchecked = { source: "ocr_extracted_pending" };
  type Ids = { milk: string; known: string; read: string };
  const markMilk = (user: TestUser, { milk }: Ids) =>
    send(user, "patch", `/health/allergies/${milk}`, sensitive).expect(200);
  const unmark = (user: TestUser, { known }: Ids) =>
    send(user, "patch", `/health/conditions/${known}`, { sensitivity: "standard" }).expect(200);

  it.each<[string, (user: TestUser, ids: Ids) => Promise<unknown>]>([
    ["one is marked as sensitive", markMilk],
    [
      "a sensitive one is added",
      (user) => add(user, "allergy", { allergen: "Zebra", allergyType: "food", ...sensitive }),
    ],
    ["an unchecked one arrives", (user) => imported(user, "allergy", unchecked)],
    ["a question is answered", (user) => answer(user, { hadCancer: { state: "declined" } })],
    ["one isn't sensitive any more", unmark],
    [
      "an unchecked one was checked",
      (_user, { read }) =>
        owner.medication.update({
          where: { id: read },
          data: { source: "ocr_extracted_reviewed" },
        }),
    ],
    [
      "one was deleted",
      (user, { known }) =>
        send(user, "delete", `/health/conditions/${known}?permanent=true`).expect(200),
    ],
    [
      "one takes the place of another",
      async (user, ids) => {
        await markMilk(user, ids);
        await unmark(user, ids);
      },
    ],
    [
      "the name can't be shown any more",
      (user) => owner.user.update({ where: { id: user.userId }, data: { firstName: "נועה" } }),
    ],
  ])("has to be as it is, and nothing says what differs: %s", async (_name, change) => {
    const user = await person();
    const ids = {
      milk: await add(user, "allergy", { allergen: "Milk", allergyType: "food" }),
      known: await add(user, "condition", { name: "Known", ...sensitive }),
      read: await imported(user, "medication", { name: "Read", ...unchecked }),
    };
    const before = await told(user);
    expect(before.leftOut).toHaveLength(2);
    // As long as nothing has changed, it can be made as often as they like.
    await make(user, before);
    await make(user, before);
    await change(user, ids);
    const res = await make(user, before, 409);
    expect(res.body).toEqual(changed);
    const made = { eventType: "export.generated", targetUserId: user.userId };
    expect(await owner.auditEntry.count({ where: made })).toBe(2);
    // Told of it, they can go on.
    await make(user);
  });

  it("is nothing, for a client that says nothing", async () => {
    const user = await person();
    await send(user, "post", PATH).expect(201);
    await add(user, "condition", { name: "Zebra", ...sensitive });
    expect((await send(user, "post", PATH).expect(409)).body).toEqual(changed);
  });

  it("is only about parts that are wanted, and not about versions", async () => {
    const user = await person();
    const id = await add(user, "condition", { name: "Zebra", ...sensitive });
    // Chosen, so it isn't left out. To say that it is would be wrong too.
    const includeSensitive = await chosen(user);
    const { leftOut } = await told(user);
    await make(user, { leftOut: [], includeSensitive });
    await make(user, { leftOut, includeSensitive }, 409);
    await make(user, { leftOut: [], sections: without("conditions") });
    // Changed, but still left out as they were told.
    await send(user, "patch", `/health/conditions/${id}`, { notes: "New" }).expect(200);
    const text = await read(user, { leftOut });
    expect(text).toContain(INCOMPLETE);
    expect(text).not.toContain("Zebra");
  });
});

describe("what is left out", () => {
  it.each(PacketSection.options)("makes it incomplete: %s", async (section) => {
    const user = await person();
    const text = await read(user, { sections: without(section) });
    expect(text).toContain(INCOMPLETE);
    expect(text).toContain("left out of this summary");
  });

  it("is said at the top and on every page, and only then", async () => {
    const user = await person();
    for (let i = 0; i < 60; i++) {
      await imported(user, "condition", { name: `Condition ${i}` });
    }
    for (const page of await pagesOfPdf(await file(user))) expect(page).not.toContain(INCOMPLETE);
    const pages = await pagesOfPdf(await file(user, { sections: without("notes") }));
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) expect(page).toContain(INCOMPLETE);
    expect(pages[0]?.indexOf(INCOMPLETE)).toBeLessThan(pages[0]?.indexOf("Allergies") ?? 0);
  });

  it("is refused in the words of older clients, who would believe that it was", async () => {
    const user = await person();
    await send(user, "post", PATH, { includeMedications: false }).expect(400);
    await send(user, "post", PATH, { sections: ["nonsense"] }).expect(400);
  });

  it("is anything about families, moods and genders", async () => {
    const user = await person();
    await owner.user.update({
      where: { id: user.userId },
      data: { genderIdentity: "Zebra gender" },
    });
    await owner.family.create({
      data: {
        ...{ id: "zebra", name: "Zebra family", creatorUserId: user.userId, state: "open" },
        members: { create: { userId: user.userId, state: "member", joinedAt: new Date() } },
      },
    });
    await send(user, "post", "/health/check-ins", { mental: 2, freeText: "Zebra mood" });
    expect(await read(user)).not.toMatch(/zebra/i);
  });
});

describe("the file", () => {
  it("has dates as in the country, and says when and in which time zone it was made", async () => {
    const user = await person();
    await owner.user.update({
      where: { id: user.userId },
      data: { country: "GB", timezone: "Asia/Kolkata" },
    });
    await add(user, "condition", {
      ...{ name: "Testitis", onset: { value: "2020-05-14", precision: "day" } },
    });
    const text = await read(user);
    expect(text).toContain("Date of birth: 3 February 1980");
    expect(text).toContain("Began: 14 May 2020");
    expect(text).toMatch(/Made on \d+ \w+ 20\d\d at \d\d:\d\d \(Asia\/Kolkata, UTC\+05:30\)/);
    await owner.user.update({ where: { id: user.userId }, data: { timezone: "Nowhere/None" } });
    expect(await read(user)).toMatch(/Made on .* at \d\d:\d\d \(UTC\)/);
  });

  it("is tagged for screen readers: language, title, headings, lists and reading order", async () => {
    const user = await person();
    await add(user, "allergy", { allergen: "Latex", allergyType: "other" });
    const { lang, tagged, showsTitle, tree, outline } = await factsOfPdf(await file(user));
    expect({ lang, tagged, showsTitle }).toEqual({ lang: "en", tagged: true, showsTitle: true });
    expect(tree[0]).toMatchObject(["H1", "Patient health summary"]);
    const headings = tree.filter(([role]) => role === "H2").map(([, text]) => text);
    expect(headings.slice(0, 2)).toEqual(["Allergies", "Medications: not recorded"]);
    expect(outline).toEqual(headings);
    const item = tree.find(([role]) => role === "LBody")?.[1];
    expect(item).toMatch(/^Latex Type: other/);
    // The foot of a page is not read out in the middle of a list.
    expect(tree.map(([, text]) => text).join(" ")).not.toContain("Page 1 of");
  });

  it("keeps long texts whole, over pages that say whose they are and what goes on", async () => {
    const user = await person();
    const long = Array.from({ length: 230 }, (_, i) => `word${i}`).join(" ");
    for (let i = 0; i < 12; i++) {
      await add(user, "medication", { name: `Medicine ${i}`, notes: `${long}\nlast line ${i}` });
    }
    await add(user, "condition", { name: "x".repeat(200) });
    const pages = await pagesOfPdf(await file(user));
    const all = pages.join(" ");
    expect(all.match(/word229 last line \d+/g)).toHaveLength(12);
    expect(all.replace(/\s/g, "")).toContain("x".repeat(200));
    pages.forEach((page, i) => {
      expect(page).toContain(`Date of birth: February 3, 1980 Page ${i + 1} of ${pages.length}`);
    });
    expect(pages[1]).toContain("Medications, continued");
    expect(pages[0]).not.toContain("continued");
  });

  it("keeps the lines of a note, and marks where one ended in what has one line", async () => {
    const user = await person();
    const notes =
      "No reaction to penicillin\r\nIbuprofen causes hives\n\n\n\nTake 1\u20282 weeks\n ";
    await imported(user, "allergy", {
      allergen: "Nuts\u0085Seeds",
      reaction: "Rash.\nHives",
      notes,
    });
    await imported(user, "medication", { name: "Testol", doseText: "Take 1\n2 weeks" });
    const [page = ""] = await linesOfPdf(await file(user, { reason: "Knee\r\n\r\nHip" }));
    const lines = page.split(/\n+/).map((line) => line.trim());
    const first = lines.indexOf("Notes: No reaction to penicillin");
    expect(lines.slice(first, first + 4)).toEqual([
      "Notes: No reaction to penicillin",
      "Ibuprofen causes hives",
      "Take 1",
      "2 weeks",
    ]);
    expect(lines).toContain("Nuts; Seeds");
    expect(page).toContain("Reaction: Rash. Hives");
    expect(page).toContain("Dose: Take 1; 2 weeks");
    expect(lines).toContain("For: Knee; Hip");
  });

  it("goes on with a text that is longer than a page, and loses nothing of it", async () => {
    const user = await person();
    const notes = Array.from({ length: 3_000 }, (_, i) => `w${i}`).join(" ");
    await imported(user, "medication", { name: "Testol", notes });
    await add(user, "condition", { name: "Testitis" });
    const pages = await pagesOfPdf(await file(user));
    expect(pages.length).toBeGreaterThan(3);
    const all = pages.join(" ").match(/\bw\d+\b/g) ?? [];
    expect(all.join(" ")).toBe(notes);
    // It begins on a page of its own, and the next one says what it belongs to.
    expect(pages[1]).toMatch(/^Medications Testol/);
    expect(pages[2]).toMatch(/w\d+/);
    expect(pages[2]).toContain("Medications, continued");
    expect(pages.at(-1)).toContain("Conditions Testitis");
  });

  it("shows an emoji in a note as a word, and refuses other letters it can't show", async () => {
    const user = await person();
    await add(user, "condition", { name: "Testitis", notes: "Better 👍🏽 now" });
    expect(await read(user)).toContain("Notes: Better [emoji] now");
  });
});

describe("letters that the file can't show", () => {
  it("are refused with every place, and never with a word of what is there", async () => {
    const user = await person();
    const condition = await add(user, "condition", { name: "Zebra 艾滋病" });
    const allergy = await add(user, "allergy", {
      ...{ allergen: "Zebra", allergyType: "food", reaction: "חום", sensitivity: "sensitive" },
    });
    await answer(user, {
      hadCancer: { state: "answered", value: { had: true, which: ["Zebra 癌"] } },
    });
    const place = { kind: "condition", id: condition, field: "name", sensitive: false };
    let { body, text } = await make(user, { reason: "体检" }, 422);
    expect(body).toEqual({
      error: "packet_unprintable_text",
      places: [{ kind: "reason", id: null, field: "reason", sensitive: false }, place],
    });
    ({ body, text } = await make(user, { includeSensitive: await chosen(user) }, 422));
    expect(body.places).toEqual([
      { kind: "allergy", id: allergy, field: "reaction", sensitive: true },
      place,
      { kind: "answer", id: null, field: "hadCancer", sensitive: true },
    ]);
    expect(text).not.toMatch(/zebra|艾|病|癌|ח/i);
    // It is not one more PDF in the activity log.
    const entries = { eventType: "export.generated", targetUserId: user.userId };
    expect(await owner.auditEntry.count({ where: entries })).toBe(0);
    await read(user, { sections: without("conditions") });
  });

  it("in a name leave a line to write it on, and the person is told", async () => {
    const user = await person();
    expect((await choices(user)).nameByHand).toBe(false);
    await owner.user.update({ where: { id: user.userId }, data: { firstName: "נועה" } });
    expect((await choices(user)).nameByHand).toBe(true);
    expect(await read(user)).toContain("Please write it here. This file can't show its letters.");
  });
});

describe("limits", () => {
  it("stop someone who makes too many, and say when to go on", async () => {
    const user = await person();
    const { policyVersion } = await owner.auditEntry.findFirstOrThrow();
    const entry = (minutes: number) => ({
      ...{ eventType: "export.generated", subjectId: user.userId, metadata: {} },
      ...{ actorUserId: user.userId, targetUserId: user.userId, requestSource: "api" },
      ...{ policyVersion, createdAt: new Date(Date.now() - minutes * 60_000) },
    });
    await owner.auditEntry.createMany({ data: Array.from({ length: 30 }, () => entry(61)) });
    await owner.auditEntry.createMany({ data: Array.from({ length: 29 }, () => entry(50)) });
    await make(user);
    const res = await make(user, {}, 429);
    const wait = Number(res.headers["retry-after"]);
    expect(wait).toBeGreaterThan(9 * 60);
    expect(wait).toBeLessThanOrEqual(10 * 60);
  });

  it("allow one at a time for each person", async () => {
    const user = await person();
    for (let i = 0; i < 100; i++) await imported(user, "condition", { name: `C ${i}` });
    const statuses = (await Promise.all([1, 2, 3].map(() => send(user, "post", PATH)))).map(
      (r) => r.status,
    );
    expect(statuses.sort()).toEqual([201, 429, 429]);
    await make(user);
  });

  it("refuse too much instead of cutting it off", async () => {
    const user = await person();
    const { userId, profileId } = user;
    const row = { userId, profileId, source: "fhir_import", status: "active" };
    await owner.condition.createMany({
      data: Array.from({ length: 2001 }, (_, i) => ({ ...row, name: `C ${i}` })),
    });
    const { body } = await make(user, {}, 422);
    expect(body).toEqual({ error: "packet_too_large" });
    await make(user, { sections: without("conditions") });
  });

  it("fit the most that can be chosen, and say so if it is more", async () => {
    const user = await person();
    const { userId, profileId } = user;
    const row = { userId, profileId, source: "fhir_import", status: "active" };
    const some = (from: number, count: number) =>
      owner.condition.createMany({
        data: Array.from({ length: count }, (_, i) => ({
          ...{ ...row, name: `C ${from + i}`, sensitivity: "sensitive" },
        })),
      });
    await some(0, 2000);
    const all = await chosen(user);
    expect(all).toHaveLength(2000);
    expect(await read(user, { leftOut: [], includeSensitive: all })).not.toContain(INCOMPLETE);
    await make(user, { leftOut: all });
    await some(2000, 1000);
    const more = [...all, ...all.slice(0, 700)];
    for (const body of [{ includeSensitive: more }, { leftOut: more }]) {
      const res = await send(user, "post", PATH, body).expect(422);
      expect(res.body).toEqual({ error: "packet_too_large" });
    }
    const huge = Array.from({ length: 6000 }, () => ({ kind: "condition", id: randomUUID() }));
    await send(user, "post", PATH, { leftOut: huge }).expect(413);
  }, 60_000);

  it("don't let a large one keep the server from others", async () => {
    const user = await person();
    const { userId, profileId } = user;
    const row = { userId, profileId, source: "fhir_import", status: "active" };
    const notes = "Some words about it that go on for a while. ".repeat(5);
    await owner.condition.createMany({
      data: Array.from({ length: 1900 }, (_, i) => ({ ...row, name: `Condition ${i}`, notes })),
    });
    let last = performance.now();
    let longest = 0;
    const timer = setInterval(() => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    }, 1);
    const started = performance.now();
    const pages = await pagesOfPdfAfter(make(user), () => clearInterval(timer));
    process.stderr.write(
      `1900 records: ${pages} pages, longest pause ${Math.round(longest)} ms, ` +
        `${Math.round(performance.now() - started)} ms in all\n`,
    );
    expect(pages).toBeGreaterThan(100);
    // Generous, because others test on this machine too.
    expect(longest).toBeLessThan(1_000);
  }, 60_000);
});

async function pagesOfPdfAfter(sent: ReturnType<typeof make>, done: () => void): Promise<number> {
  const { body } = await sent;
  done();
  return (await pagesOfPdf(body as Buffer)).length;
}

it("writes that a PDF was made, and nothing about health, into logs and the audit trail", async () => {
  const written: string[] = [];
  const spies = [process.stdout, process.stderr].map((stream) =>
    vi.spyOn(stream, "write").mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    }),
  );
  const user = await person();
  try {
    await add(user, "condition", { name: "Zebra", sensitivity: "sensitive" });
    await make(user, { reason: "Zebra", includeSensitive: await chosen(user) });
    await make(user, { reason: "Zebra", sections: without("visits") });
    await make(user, { reason: "Zebra 体" }, 422);
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  expect(written.join("")).not.toMatch(/zebra/i);
  const entries = await owner.auditEntry.findMany({ where: { targetUserId: user.userId } });
  expect(JSON.stringify(entries)).not.toMatch(/zebra|sensitive|visits/i);
  const made = entries.filter(({ eventType }) => eventType === "export.generated");
  expect(made.map(({ metadata }) => metadata)).toEqual([{ format: "pdf" }, { format: "pdf" }]);
  const reads = entries.filter(({ eventType }) => eventType === "record.read");
  expect(new Set(reads.map(({ metadata }) => JSON.stringify(metadata)))).toEqual(
    new Set(['{"kind":"packet_choices"}']),
  );
});
