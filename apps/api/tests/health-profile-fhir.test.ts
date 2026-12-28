// The health answers through the API, to FHIR, and into another account, for every state.

import {
  fromFhirAllergy,
  fromFhirFamilyHistory,
  fromFhirHealthAnswer,
  fromFhirPatient,
  isNoKnownAllergy,
  toBundle,
} from "@familia/fhir";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { sender, type TestUser } from "./support/records";

import type { HealthProfile } from "@familia/domain";
import type { Region } from "@familia/fhir";
import type { INestApplication } from "@nestjs/common";

type Bundle = ReturnType<typeof toBundle>;
/** What these exports hold. */
type Resource =
  | Parameters<typeof fromFhirPatient>[0]
  | Parameters<typeof fromFhirHealthAnswer>[0]
  | Parameters<typeof fromFhirFamilyHistory>[0];
type Answer = Parameters<typeof fromFhirHealthAnswer>[0];

const PROFILE = "/health-profile";
const FAMILY = "/family-history";

let db: TestDb;
let app: INestApplication;
let people = 0;
const send = sender(() => app);
const someone = () => createUser(db, `answers-${++people}@example.com`);

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
});

afterAll(async () => {
  await app?.close();
  await db?.drop();
});

const read = async (who: TestUser): Promise<HealthProfile> =>
  (await send(who, "get", PROFILE).expect(200)).body;

async function exportOf(who: TestUser, region: Region): Promise<Bundle> {
  const healthProfile = await read(who);
  const { body: allergies } = await send(who, "get", "/health/allergies").expect(200);
  const { body: user } = await send(who, "get", "/users/me").expect(200);
  const patient = {
    ...{ firstName: null, lastName: null, displayName: "A", dateOfBirth: null, phone: null },
    ...{ genderIdentity: null, genderDeclined: false, primaryLanguage: null, deceasedAt: null },
    email: user.email,
    sexAtBirth: user.sexAtBirth,
  };
  const { profileId: patientId } = healthProfile;
  const bundle = toBundle({ patientId, region, patient, allergies, healthProfile });
  return JSON.parse(JSON.stringify(bundle));
}

const resources = (bundle: Bundle) => (bundle.entry ?? []).map((e) => e.resource as Resource);

/** As an importer would, with nothing that needs a review. */
async function importInto(who: TestUser, bundle: Bundle) {
  for (const resource of resources(bundle)) {
    if (resource.resourceType === "FamilyMemberHistory") {
      const { entries, losses } = fromFhirFamilyHistory(resource);
      expect(losses).toEqual([]);
      for (const entry of entries) await send(who, "post", FAMILY, entry).expect(201);
    } else if (isAnswer(resource)) {
      const { answers, losses } = fromFhirHealthAnswer(resource);
      expect(losses).toEqual([]);
      await send(who, "patch", PROFILE, { answers }).expect(200);
    }
  }
}
const isAnswer = (r: Resource): r is Answer =>
  r.resourceType === "Observation" ||
  r.resourceType === "QuestionnaireResponse" ||
  (r.resourceType === "AllergyIntolerance" && isNoKnownAllergy(r));

const withoutDates = (answers: object) =>
  Object.fromEntries(Object.entries(answers).map(([key, { at: _at, ...said }]) => [key, said]));
const said = (value: unknown) => ({ state: "answered", value });
const KEYS = [
  ...["organs", "heightCm", "weightKg", "noAllergies", "noMedications", "noConditions"],
  ...["smoking", "hadCancer", "riskGene", "familyHistoryNone"],
];
const same = (answer: object) => Object.fromEntries(KEYS.map((key) => [key, answer]));

describe.each(["us", "international"] as const)("%s", (region) => {
  it.each([
    ["unknown", same({ state: "unknown" })],
    ["declined", same({ state: "declined" })],
    ["not answered", {}],
    [
      "a value",
      {
        organs: said(["cervix", "breasts"]),
        heightCm: { state: "answered", typed: { value: 70.5, unit: "in" } },
        weightKg: { state: "answered", typed: { value: 154.3, unit: "lb" } },
        ...{ noAllergies: said(true), noMedications: said(true) },
        smoking: said({ status: "former", perDay: 10, years: "unknown", stopped: "declined" }),
        hadCancer: said({ had: true, which: ["Skin"] }),
        riskGene: said({ has: true, which: { name: "BRCA1" } }),
        familyHistoryNone: said(true),
      },
    ],
    [
      "other values",
      {
        organs: said([]),
        heightCm: { state: "answered", typed: { value: 180.5, unit: "cm" } },
        weightKg: { state: "answered", typed: { value: 70, unit: "kg" } },
        smoking: said({ status: "never" }),
        // Not in the first one: it is left out beside a cancer.
        noConditions: said(true),
        hadCancer: said({ had: false }),
        riskGene: said({ has: true, which: "declined" }),
      },
    ],
  ])("%s is the same in the account it comes to", async (_name, answers) => {
    const [from, to] = [await someone(), await someone()];
    await send(from, "patch", PROFILE, { answers }).expect(200);
    const before = await read(from);
    await importInto(to, await exportOf(from, region));
    const after = await read(to);
    expect(Object.keys(before.answers).sort()).toEqual(Object.keys(answers).sort());
    expect(withoutDates(after.answers)).toEqual(withoutDates(before.answers));
  });

  it.each(["female", "male", "intersex", "unknown", "declined"])(
    "sex at birth %s is on the patient",
    async (value) => {
      const from = await someone();
      const isValue = value !== "unknown" && value !== "declined";
      const sexAtBirth = isValue ? said(value) : { state: value };
      await send(from, "patch", PROFILE, { answers: { sexAtBirth } }).expect(200);
      const { body: user } = await send(from, "get", "/users/me").expect(200);
      const [patient, ...others] = resources(await exportOf(from, region));
      expect(others).toEqual([]);
      if (patient?.resourceType !== "Patient") throw new Error("no patient");
      expect(fromFhirPatient(patient).sexAtBirth).toBe(user.sexAtBirth);
    },
  );

  it("each age of a relative stays apart", async () => {
    const [from, to] = [await someone(), await someone()];
    for (const ageAtDiagnosis of [48, "unknown", "declined", null]) {
      const entry = { relative: "mother", condition: "breast", ageAtDiagnosis };
      await send(from, "post", FAMILY, entry).expect(201);
    }
    await importInto(to, await exportOf(from, region));
    const ages = async (who: TestUser) =>
      (await read(who)).familyHistory.map((e) => String(e.ageAtDiagnosis)).sort();
    expect(await ages(to)).toEqual(["48", "declined", "null", "unknown"]);
    expect(await ages(from)).toEqual(await ages(to));
  });

  it("an allergy wins over the statement, before the export and after it", async () => {
    const [from, to] = [await someone(), await someone()];
    const none = { answers: { noAllergies: said(true) } };
    await send(from, "patch", PROFILE, none).expect(200);
    const statement = await exportOf(from, region);
    const allergy = { allergen: "Peanut", allergyType: "food", status: "active" };
    await send(from, "post", "/health/allergies", allergy).expect(201);
    const allergies = resources(await exportOf(from, region)).filter(
      (r) => r.resourceType === "AllergyIntolerance",
    );
    expect(allergies.map((r) => fromFhirAllergy(r).allergen)).toEqual(["Peanut"]);

    // Someone else has an allergy already when the statement comes in.
    await send(to, "post", "/health/allergies", allergy).expect(201);
    const [, incoming] = resources(statement);
    if (!incoming || !isAnswer(incoming)) throw new Error("no statement");
    const { answers } = fromFhirHealthAnswer(incoming);
    await send(to, "patch", PROFILE, { answers }).expect(409);
  });
});
