// Every way to combine the text, number and unit of a dose, over every kind of record.
// Whatever is saved, the database, the doctor packet and the FHIR export must not hold
// two amounts that differ, half a coded dose, or none where there was one.

import { toFhirMedication } from "@familia/fhir";
import { PrismaClient } from "@prisma/client";
import PDFDocument from "pdfkit";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { fhirRegion } from "../src/health-records/fhir-region";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";

import type { INestApplication } from "@nestjs/common";

const MEDICATIONS = "/health/medications";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  app.getHttpAdapter().getInstance().set("trust proxy", 1);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

type Sent = { doseText?: string; doseValue?: number; doseUnit?: string };
type Dose = { doseText: string | null; doseValue: number | null; doseUnit: string | null };
type Exported = Parameters<typeof toFhirMedication>[0] & Dose;

const TEXTS = [undefined, "", " ", "10 mg", "10 mg daily", "20 mg", "10 g", "two tablets"];
const COMBINATIONS: Sent[] = TEXTS.flatMap((doseText) =>
  [undefined, 10, 20].flatMap((doseValue) =>
    [undefined, "", "mg", "g"].map((doseUnit) => ({ doseText, doseValue, doseUnit })),
  ),
);

const isText = (text?: string | null) => Boolean(text?.trim());
const isWhole = (dose: Sent) => dose.doseValue !== undefined && isText(dose.doseUnit);
const isHalf = (dose: Sent) =>
  (dose.doseValue !== undefined || isText(dose.doseUnit)) && !isWhole(dose);

const doseOf = ({ doseText, doseValue, doseUnit }: Dose): Dose => ({
  doseText,
  doseValue,
  doseUnit,
});
const plain = (dose: Sent | Dose) =>
  [dose.doseText, dose.doseValue, dose.doseUnit].map((part) => String(part ?? "").trim()).join();

/** In milligrams, or undefined if it says no such amount. Not read by the code under test. */
function amountIn(text: unknown): number | undefined {
  const [, value, unit] = /^(\d+) (mg|g)( daily)?$/.exec(String(text).trim()) ?? [];
  return value === undefined ? undefined : Number(value) * (unit === "g" ? 1000 : 1);
}

/** What is clearly right, so that refusing everything does not pass. */
function mustBeSaved(sent: Sent): boolean {
  if (isHalf(sent)) return false;
  // An empty unit takes the unit from the number that a record has, so it may be refused.
  if (!isWhole(sent)) return isText(sent.doseText) && sent.doseUnit === undefined;
  const written = amountIn(sent.doseText);
  return written === undefined || written === amountIn(`${sent.doseValue} ${sent.doseUnit}`);
}

function mistakesIn(hadDose: boolean, row: Dose, printed: string, exported: Exported): string[] {
  const ref = { patientId: "synthetic", region: fhirRegion("US") };
  const dosage = toFhirMedication(exported, ref).dosage?.[0];
  const quantity = dosage?.doseAndRate?.[0]?.doseQuantity;
  const coded = quantity && `${quantity.value} ${quantity.unit}`;
  const stored = `${row.doseValue} ${row.doseUnit}`;
  const amounts = [row.doseText, stored, printed, dosage?.text, coded].map(amountIn);
  const mistakes: [string, boolean][] = [
    ["two amounts", new Set(amounts.filter((amount) => amount !== undefined)).size > 1],
    ["half in the database", (row.doseValue === null) === isText(row.doseUnit)],
    ["half in the PDF", printed.includes("unit not stated")],
    ["half in FHIR", (quantity?.value === undefined) !== (quantity?.unit === undefined)],
    ["none in the database", hadDose && !isText(row.doseText) && row.doseValue === null],
    ["none in the PDF", hadDose && !printed],
    ["none in FHIR", hadDose && !dosage?.text && quantity?.value === undefined],
  ];
  return mistakes.filter(([, isMade]) => isMade).map(([mistake]) => mistake);
}

let people = 0;

// Some can only come from another system, because the app refuses them.
it.each<[string, Sent | undefined]>([
  ["a new medicine", undefined],
  ["no dose", {}],
  ["a text", { doseText: "10 mg" }],
  ["a text without an amount", { doseText: "two tablets" }],
  ["a coded dose", { doseValue: 10, doseUnit: "mg" }],
  ["a text and the same coded dose", { doseText: "10 mg", doseValue: 10, doseUnit: "mg" }],
  ["tablets and a coded dose", { doseText: "two tablets", doseValue: 10, doseUnit: "mg" }],
  ["an empty text and a coded dose", { doseText: "", doseValue: 10, doseUnit: "mg" }],
  ["a number without a unit", { doseValue: 10 }],
  ["a unit without a number", { doseUnit: "mg" }],
  ["a text and a number", { doseText: "two tablets", doseValue: 10 }],
  ["a text and a unit", { doseText: "two tablets", doseUnit: "mg" }],
])(
  "every combination over %s",
  async (_what, stored) => {
    const { userId, profileId, bearer } = await createUser(db, `person-${++people}@example.com`);
    let requests = 0;
    const send = (method: "get" | "post" | "patch", path: string, body?: object) => {
      const http = request(app.getHttpServer());
      // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
      const sent = http[method](path).set("X-Forwarded-For", `10.${people}.0.${++requests}`);
      return sent.set("Authorization", `Bearer ${bearer}`).send(body);
    };
    const hadDose = isText(stored?.doseText) || stored?.doseValue !== undefined;
    const wrong: unknown[] = [];
    const saved = new Map<string, Sent>();

    for (const [i, sent] of COMBINATIONS.entries()) {
      const name = `Testol ${i}`;
      const find = () => owner.medication.findFirst({ where: { userId, name } });
      if (stored) {
        const data = { userId, profileId, name, status: "active", source: "manual", ...stored };
        await owner.medication.create({ data });
      }
      const before = await find();
      const { status } = before
        ? await send("patch", `${MEDICATIONS}/${before.id}`, sent)
        : await send("post", MEDICATIONS, { name, status: "active", ...sent });
      if (status === 200 || status === 201) {
        saved.set(name, sent);
        continue;
      }
      expect(status).toBe(400);
      expect(await find()).toEqual(before);
      if (mustBeSaved(sent)) wrong.push({ sent, mistakes: ["refused"] });
    }

    const text = vi.spyOn(PDFDocument.prototype as PDFKit.PDFDocument, "text");
    await send("post", "/exports/doctor-packet", {}).expect(201);
    const lines = text.mock.calls.map(([line]) => line);
    text.mockRestore();
    const exported = (await send("get", MEDICATIONS).expect(200)).body as Exported[];
    for (const [name, sent] of saved) {
      const row = await owner.medication.findFirstOrThrow({ where: { userId, name } });
      // The dose is the first detail below the name.
      const [first = ""] = (lines[lines.indexOf(name) + 1] ?? "").split("  ·  ");
      expect(first).toMatch(/^Dose: ./);
      const printed = first.replace(/^Dose: (not recorded$)?/, "");
      const own = exported.find((medication) => medication.name === name);
      if (!own) throw new Error(`${name} is not in the list`);
      const mistakes = mistakesIn(hadDose, row, printed, own);
      // Half a dose from another system stays until somebody changes the dose.
      const isAsItCame = stored && isHalf(stored) && plain(row) === plain(stored);
      if (mistakes.length > 0 && !isAsItCame) wrong.push({ sent, now: doseOf(row), mistakes });
    }
    expect(wrong).toEqual([]);
    expect(saved.size).toBeGreaterThan(10);
  },
  60_000,
);
