// The doctor packet as its reader gets it: the text is taken from the finished PDF,
// because the file can hold other letters than those that the code meant to print.

import { type CopyKey, t } from "@familia/copy";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { pagesOfPdf, textOfPdf } from "./support/pdf";

import type { INestApplication } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

type TestUser = Awaited<ReturnType<typeof createUser>>;

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let people = 0;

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

async function person(names: { firstName: string; lastName?: string }): Promise<TestUser> {
  const user = await createUser(db, `person-${++people}@example.com`);
  await owner.user.update({ where: { id: user.userId }, data: names });
  return user;
}

const add = {
  medication: (
    { userId, profileId }: TestUser,
    data: Partial<Prisma.MedicationUncheckedCreateInput>,
  ) =>
    owner.medication.create({
      data: { userId, profileId, source: "manual", status: "active", name: "Testol", ...data },
    }),
  condition: (
    { userId, profileId }: TestUser,
    data: Partial<Prisma.ConditionUncheckedCreateInput>,
  ) =>
    owner.condition.create({
      data: { userId, profileId, source: "manual", status: "active", name: "Testitis", ...data },
    }),
};

const ask = (user: TestUser, body: object = {}) =>
  request(app.getHttpServer())
    .post("/exports/doctor-packet")
    .set("X-Forwarded-For", `10.1.0.${people}`)
    .set("Authorization", `Bearer ${user.bearer}`)
    .send(body);

const read = async (user: TestUser, body: object = {}) =>
  textOfPdf((await ask(user, body).expect(201)).body as Buffer);

/** The birth date that createUser gives everyone, because an account needs one. */
const BORN = "Date of birth: 1980-02-03";

describe("the doctor packet", () => {
  it.each([
    ["Zoë", "Žižka-Łuński", "Ağrı kesici"],
    ["Αθηνά", "Παπαδοπούλου", "Παρακεταμόλη"],
    ["Олександра", "Їжакевич", "Аспірин"],
    // As some systems send it: a letter and its accent apart
    ["Zoe\u0308", "Nguye\u0302\u0303n", "Thuo\u0302\u0301c"],
  ])("prints %s %s", async (firstName, lastName, medicine) => {
    const user = await person({ firstName, lastName });
    await add.medication(user, { name: medicine, reason: medicine });
    await add.condition(user, { name: medicine });
    const text = await read(user, { reason: lastName });
    const [first, last, name] = [firstName, lastName, medicine].map((s) => s.normalize("NFC"));
    expect(text).toContain(`Name: ${first} ${last} ${BORN} For: ${last}`);
    expect(text).toContain(`• ${name} · reported by patient for ${name}`);
    expect(text).toContain(`${t("en", "packet.conditions")} • ${name} · reported by patient`);
  });

  it("prints the usual medical signs", async () => {
    const user = await person({ firstName: "Maya" });
    const signs = "≤ 5 µg, ≥ 2 μg, ½–¼ tab ± 1 × 2 → 38 °C ↑ ↓ β₂ m² ‰ ℞ № €";
    await add.medication(user, { doseText: "≤ 50 µg", frequencyText: signs });
    // The font has one shape for the micro sign and the Greek letter.
    const expected = `• Testol · ≤ 50 µg · ${signs} · reported by patient`.replaceAll("µ", "μ");
    expect(await read(user)).toContain(expected);
  });

  it("puts text of several lines on one, without signs that nobody can see", async () => {
    const user = await person({ firstName: "Maya" });
    await add.medication(user, { name: "Tes\u00adtol\u200b\n\tforte\u0007 \u202ex" });
    expect(await read(user)).toContain("• Testol forte x · reported by patient");
  });

  it.each([
    ["medication", "name", "阿司匹林", "阿 司 匹 林"],
    ["medication", "doseText", "5 毫克", "毫 克"],
    ["medication", "route", "口服", "口 服"],
    ["medication", "frequencyText", "كل يوم", "ك ل ي و م"],
    ["medication", "reason", "כאב", "כ א ב"],
    ["condition", "name", "मधुमेह", "म ध ु े ह"],
    ["condition", "name", "Test 🩺", "🩺"],
  ] as const)("is refused for a %s with a %s of %s", async (kind, field, value, characters) => {
    const user = await person({ firstName: "Maya" });
    const { name: entry } = await add[kind](user, { [field]: value });
    const { body } = await ask(user).expect(422);
    expect(body).toEqual({
      error: "packet_unprintable_text",
      field: `${kind}.${field}`,
      characters,
      entry,
      message:
        `The packet can't show these characters: ${characters}. ` +
        `They are in ${t("en", `packet.field.${kind}.${field}` as CopyKey)}: "${entry}". ` +
        `Change them in that record, or leave out your ${kind}s.`,
    });
    // No packet was made, so the log does not say so.
    const entries = { eventType: "export.generated", targetUserId: user.userId };
    expect(await owner.auditEntry.count({ where: entries })).toBe(0);
    // It can be made without that list.
    await ask(user, { includeMedications: false, includeConditions: false }).expect(201);
  });

  it("is refused for a reason that it can't show", async () => {
    const user = await person({ firstName: "Maya" });
    const { body } = await ask(user, { reason: "体检" }).expect(422);
    expect(body).toEqual({
      error: "packet_unprintable_text",
      field: "reason",
      characters: "体 检",
      message:
        "The packet can't show these characters: 体 检. They are in the reason for this packet. " +
        "Write it in Latin, Greek or Cyrillic letters, or leave it empty.",
    });
  });

  // They could not change it, and would never get a packet.
  it("leaves room for a name that it can't show", async () => {
    const text = await read(await person({ firstName: "芳", lastName: "Wang" }));
    expect(text).toContain(t("en", "packet.nameByHand"));
    expect(text).not.toContain("Wang");
  });

  it("says on every page whose it is, and which page", async () => {
    const user = await person({ firstName: "Zoë", lastName: "Testova" });
    const pages = async () => pagesOfPdf((await ask(user).expect(201)).body as Buffer);
    expect((await pages())[0]).toMatch(/ Zoë Testova · Date of birth: 1980-02-03 Page 1 of 1$/);

    // Of different heights, so that a break comes at every place in one.
    for (let i = 0; i < 100; i++) {
      const name = `Medicine ${i} ${"long name ".repeat(i % 5 === 0 ? 14 : 1)}(end)`;
      await add.medication(user, { name, reason: `reason ${i}.` });
    }
    await add.condition(user, { name: "Testitis" });
    const all = await pages();
    expect(all.length).toBeGreaterThan(3);
    all.forEach((page, i) => {
      const line = `Zoë Testova · ${BORN} Page ${i + 1} of ${all.length}`;
      expect(page.endsWith(line), page.slice(-120)).toBe(true);
      // Each entry is whole on the page where it begins.
      const starts = page.match(/• Medicine \d+ /g) ?? [];
      const ends = page.match(/reason \d+\./g) ?? [];
      expect(ends.map((s) => s.match(/\d+/)?.[0])).toEqual(starts.map((s) => s.match(/\d+/)?.[0]));
      if (i > 0) expect(page).toMatch(/^(• Medicine|Current conditions •|Made on)/);
    });
    expect(all.join(" ").match(/• Medicine/g)).toHaveLength(100);
  });

  it("has room on every page for a name that it can't show, and for a long one", async () => {
    const user = await person({ firstName: "芳", lastName: "Wang" });
    expect(await read(user)).toMatch(/ Name: _+ · Date of birth: 1980-02-03 Page 1 of 1$/);
    const long = "Maximiliana ".repeat(8).trim();
    const other = await person({ firstName: long, lastName: long });
    const [page, ...more] = await pagesOfPdf((await ask(other).expect(201)).body as Buffer);
    expect(more).toEqual([]);
    expect(page?.match(/Maximiliana/g)).toHaveLength(32);
  });

  it("prints a dose that came as a number and a unit", async () => {
    const user = await person({ firstName: "Maya" });
    const doses: [string, Partial<Prisma.MedicationUncheckedCreateInput>, string][] = [
      ["A", { doseValue: 12.5, doseUnit: "mg" }, " · 12.5 mg"],
      ["B", { doseValue: 0.0000001, doseUnit: "g", route: "oral" }, " · 0.0000001 g · oral"],
      ["C", { doseValue: 1500, doseUnit: "[iU]" }, " · 1500 [iU]"],
      ["D", { doseValue: 5 }, " · 5 (unit not stated)"],
      ["E", { doseUnit: "mg" }, ""],
      ["F", { doseText: "two tablets", doseValue: 10, doseUnit: "mg" }, " · two tablets"],
      ["G", { doseText: " ", doseValue: 10, doseUnit: "mg" }, " · 10 mg"],
    ];
    for (const [name, dose] of doses) await add.medication(user, { name, ...dose });
    expect(await read(user)).toContain(
      doses.map(([name, , printed]) => `• ${name}${printed} · reported by patient`).join(" "),
    );
  });

  it("lists and marks what is paused or in remission", async () => {
    const user = await person({ firstName: "Maya" });
    await add.medication(user, { name: "Testol", status: "paused", doseText: "5 mg" });
    await add.condition(user, { name: "Testitis", status: "in_remission", severity: "mild" });
    const text = await read(user);
    expect(text).toContain(
      "Current medications • Testol · paused · 5 mg · reported by patient " +
        "Current conditions • Testitis · in remission · mild · reported by patient",
    );
    expect(text).not.toContain("Active");
  });
});
