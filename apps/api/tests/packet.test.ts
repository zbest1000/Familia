// The doctor packet as its reader gets it: the text is taken from the finished PDF,
// because the file can hold other letters than those that the code meant to print.

import { t } from "@familia/copy";
import { PacketSection } from "@familia/domain";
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
const BORN = "Date of birth: February 3, 1980";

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
    expect(text).toContain(`${name} Dose: not recorded · For: ${name} said by the patient`);
    expect(text).toContain(`Conditions ${name} said by the patient`);
  });

  it("prints the usual medical signs", async () => {
    const user = await person({ firstName: "Maya" });
    const signs = "≤ 5 µg, ≥ 2 μg, ½–¼ tab ± 1 × 2 → 38 °C ↑ ↓ β₂ m² ‰ ℞ № €";
    await add.medication(user, { doseText: "≤ 50 µg", frequencyText: signs });
    // The font has one shape for the micro sign and the Greek letter.
    const expected = `Testol Dose: ≤ 50 µg · How often: ${signs} said by`.replaceAll("µ", "μ");
    expect(await read(user)).toContain(expected);
  });

  it("puts a name of several lines on one, without signs that nobody can see", async () => {
    const user = await person({ firstName: "Maya" });
    await add.medication(user, { name: "Tes\u00adtol\u200b\n\tforte\u0007 \u202ex" });
    expect(await read(user)).toContain("Medications Testol; forte x Dose:");
  });

  it.each([
    ["medication", "name", "阿司匹林"],
    ["medication", "doseText", "5 毫克"],
    ["medication", "route", "口服"],
    ["medication", "frequencyText", "كل يوم"],
    ["medication", "reason", "כאב"],
    ["medication", "pharmacy", "薬局"],
    ["medication", "notes", "ยา"],
    ["condition", "name", "मधुमेह"],
    ["condition", "notes", "당뇨"],
  ] as const)("is refused for a %s with a %s of %s", async (kind, field, value) => {
    const user = await person({ firstName: "Maya" });
    const { id } = await add[kind](user, { [field]: value });
    const { body } = await ask(user).expect(422);
    expect(body).toEqual({
      error: "packet_unprintable_text",
      places: [{ kind, id, field, sensitive: false }],
    });
    // It can be made without that list.
    const left = kind === "medication" ? "medications" : "conditions";
    await ask(user, { sections: PacketSection.options.filter((s) => s !== left) }).expect(201);
  });

  it("says that there is something, where nobody could write it differently", async () => {
    const user = await person({ firstName: "Maya" });
    await add.medication(user, { genericName: "阿司匹林" });
    expect(await read(user)).toContain("Testol Generic name: [text that this file can't show]");
  });

  // They could not change it, and would never get a packet.
  it("leaves room for a name that it can't show", async () => {
    const text = await read(await person({ firstName: "芳", lastName: "Wang" }), {
      nameByHand: true,
    });
    expect(text).toContain(t("en", "pdf.nameByHand"));
    expect(text).not.toContain("Wang");
  });

  it("says on every page whose it is, and which page", async () => {
    const user = await person({ firstName: "Zoë", lastName: "Testova" });
    const pages = async () => pagesOfPdf((await ask(user).expect(201)).body as Buffer);
    expect((await pages())[0]).toMatch(
      / Zoë Testova · Date of birth: February 3, 1980 Page 1 of 1$/,
    );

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
      const starts = page.match(/Medicine \d+ /g) ?? [];
      const ends = page.match(/reason \d+\./g) ?? [];
      expect(ends.map((s) => s.match(/\d+/)?.[0])).toEqual(starts.map((s) => s.match(/\d+/)?.[0]));
      if (i > 0) expect(page).toMatch(/^(Medications, continued Medicine|[A-Z])/);
    });
    expect(all.join(" ").match(/Medicine \d/g)).toHaveLength(100);
  });

  it("has room on every page for a name that it can't show, and for a long one", async () => {
    const user = await person({ firstName: "芳", lastName: "Wang" });
    expect(await read(user, { nameByHand: true })).toMatch(
      / Name: _+ · Date of birth: February 3, 1980 Page 1 of 1$/,
    );
    const long = "Maximiliana ".repeat(8).trim();
    const other = await person({ firstName: long, lastName: long });
    const [page, ...more] = await pagesOfPdf((await ask(other).expect(201)).body as Buffer);
    expect(more).toEqual([]);
    expect(page?.match(/Maximiliana/g)).toHaveLength(32);
  });

  it("prints a dose that came as a number and a unit", async () => {
    const user = await person({ firstName: "Maya" });
    const doses: [string, Partial<Prisma.MedicationUncheckedCreateInput>, string][] = [
      ["A", { doseValue: 12.5, doseUnit: "mg" }, "12.5 mg"],
      ["B", { doseValue: 0.0000001, doseUnit: "g", route: "oral" }, "0.0000001 g · Taken: oral"],
      ["C", { doseValue: 1500, doseUnit: "[iU]" }, "1500 [iU]"],
      ["D", { doseValue: 5 }, "5 (unit not stated)"],
      ["E", { doseUnit: "mg" }, "not recorded"],
      ["F", { doseText: "two tablets", doseValue: 10, doseUnit: "mg" }, "two tablets"],
      ["G", { doseText: " ", doseValue: 10, doseUnit: "mg" }, "10 mg"],
    ];
    for (const [name, dose] of doses) await add.medication(user, { name, ...dose });
    expect(await read(user)).toContain(
      doses.map(([name, , printed]) => `${name} Dose: ${printed} said by the patient`).join(" "),
    );
  });

  it("marks what isn't certain, and has each record in its place", async () => {
    const user = await person({ firstName: "Maya" });
    const { userId, profileId } = user;
    const from = { userId, profileId, source: "fhir_import" };
    const said = "from another health system";
    const verifications = {
      unconfirmed: "unconfirmed",
      provisional: "provisional diagnosis",
      differential: "one of several possible diagnoses",
      confirmed: "confirmed by a clinician",
      unknown: "confirmation not stated",
      refuted: "ruled out",
      entered_in_error: "",
    };
    const statuses = {
      active: "",
      in_remission: "in remission",
      unknown: "not known if the patient has it now",
      inactive: "no longer active",
      resolved: "resolved",
    };
    const all = Object.entries(statuses).flatMap(([status, state]) =>
      Object.entries(verifications).map(([verificationStatus, mark]) => {
        const marks = [said, mark, state].filter(Boolean).join(" · ");
        const isPast =
          ["inactive", "resolved"].includes(status) || verificationStatus === "refuted";
        return { status, verificationStatus, marks, isPast };
      }),
    );
    const nameOf = (i: number) => `C${String(i).padStart(2, "0")}`;
    await owner.condition.createMany({
      data: all.map(({ status, verificationStatus }, i) => ({
        ...{ ...from, name: nameOf(i), status, verificationStatus },
      })),
    });
    const text = await read(user);
    const [current = "", past = ""] = text
      .slice(text.indexOf("Conditions C"))
      .split("Past conditions ");
    all.forEach(({ verificationStatus, marks, isPast }, i) => {
      const line = `${nameOf(i)} ${marks} `;
      const isListed = verificationStatus !== "entered_in_error";
      expect([line, current.includes(line)]).toEqual([line, isListed && !isPast]);
      expect([line, past.includes(line)]).toEqual([line, isListed && isPast]);
      if (!isListed) expect(text).not.toContain(nameOf(i));
    });
  });

  it("has each visit and vaccine in its place", async () => {
    const user = await person({ firstName: "Maya" });
    const { userId, profileId } = user;
    const from = { userId, profileId, source: "manual" };
    const [past, future] = [new Date("2020-02-03"), new Date("2100-02-03")];
    const visits = [
      ["coming", "planned", future, "planned"],
      ["coming", "planned", null, "planned"],
      ["coming", "in_progress", past, "going on now"],
      ["coming", "unknown", future, "not known if it took place"],
      ["past", "unknown", past, "not known if it took place"],
      ["past", "planned", past, "planned"],
      ["past", "finished", past, ""],
      ["past", "cancelled", future, "cancelled"],
      ["nowhere", "entered_in_error", past, ""],
    ] as const;
    await owner.encounter.createMany({
      data: visits.map(([, status, startTime], i) => ({
        ...{ ...from, type: "dental", status, startTime, reason: `V${i}.` },
        startTimePrecision: "day",
      })),
    });
    const vaccines = ["completed", "unknown", "not_done", "entered_in_error"];
    await owner.immunization.createMany({
      data: vaccines.map((status) => ({ ...from, name: `v:${status}`, status })),
    });
    const text = await read(user);
    const coming = text.indexOf("Visits now or coming up");
    const over = text.indexOf("Past visits");
    expect(coming).toBeLessThan(over);
    visits.forEach(([place, , , mark], i) => {
      const at = text.indexOf(`V${i}. said by the patient${mark && ` · ${mark}`}`);
      const found = at < 0 ? "nowhere" : at < over ? "coming" : "past";
      expect([i, found]).toEqual([i, place]);
    });
    expect(text).toContain(
      "Vaccines v:completed Date: not recorded said by the patient Vaccines: not known if given v:unknown",
    );
    expect(text).toContain("Vaccines not given v:not_done");
    expect(text).not.toContain("v:entered");
  });
});
