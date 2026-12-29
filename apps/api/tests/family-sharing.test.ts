// Sharing health records inside a family, by choice, over HTTP and as the app's own database
// user. See the migration "family_sharing".

import { SHARED_KINDS, type SharedKind } from "@familia/domain";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTIFIER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, type TestDb, waitUntilBlocked } from "./support/db";
import { familyApi, type Person, shareFamily } from "./support/families";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

const NOT_FOUND = { error: "not_found" };
/** In every record that a reader must not get. */
const HIDDEN = "Hidden words";
const NOTE = "Private note";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
const { send, people, linkOf, ask, approve, block, unblock, leave, get } = familyApi(
  () => app,
  () => db,
  () => owner,
);

let ada: Person;
let ben: Person;
let cem: Person;
let family: string;

beforeAll(async () => {
  process.env.TRUSTED_PROXY_HOPS = "1";
  db = await createTestDb();
  app = await createTestApp(db);
  await app.listen(0, "127.0.0.1");
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  delete process.env.TRUSTED_PROXY_HOPS;
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

beforeEach(async () => {
  vi.spyOn(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }), "add").mockResolvedValue(
    {} as never,
  );
  [ada, ben, cem] = (await people("Ada", "Ben", "Cem")) as [Person, Person, Person];
  family = await shareFamily(owner, ada.userId, ben.userId, cem.userId);
});

type Setting = { kinds?: string[]; notes?: boolean; items?: { kind: string; id: string }[] };

const withFamily = (me: Person, kinds: string[], who: Person[], notes = false, id = family) =>
  send(me, "put", "/sharing/family", {
    ...{ familyId: id, kinds, notes, people: who.map(({ userId }) => userId) },
  });
const withPerson = (me: Person, them: Person, setting: Setting | null) =>
  send(me, "put", "/sharing/person", {
    userId: them.userId,
    setting: setting && { kinds: [], notes: false, items: [], ...setting },
  });
const read = (me: Person, from: Person, kind: string) =>
  send(me, "post", "/sharing/read", { userId: from.userId, kind });
const preview = (me: Person, them: Person, kind: string) =>
  send(me, "post", "/sharing/preview", { userId: them.userId, kind });

/** The kinds that `me` can read of `from`, by asking for each one. */
async function kindsFor(me: Person, from: Person): Promise<string[]> {
  const open: string[] = [];
  for (const kind of SHARED_KINDS) {
    const { status, body } = await read(me, from, kind);
    if (status === 200) open.push(kind);
    else expect({ status, body }).toMatchObject({ status: 404, body: NOT_FOUND });
  }
  // The list says the same.
  const listed = (await get(me, "/sharing/with-me")) as { userId: string; kinds: string[] }[];
  const inList = listed.find(({ userId }) => userId === from.userId)?.kinds ?? [];
  expect([...inList].sort()).toEqual([...open].sort());
  return open;
}
const namesOf = async (me: Person, from: Person, kind: string): Promise<string[]> => {
  const { body } = await read(me, from, kind).expect(200);
  return (body.records as { name: string }[]).map(({ name }) => name).sort();
};

const mine = ({ userId, profileId }: Person) => ({ userId, profileId, source: "manual" });

const condition = async (
  me: Person,
  name: string,
  over: Partial<Prisma.ConditionUncheckedCreateInput> = {},
) => (await owner.condition.create({ data: { ...mine(me), name, status: "active", ...over } })).id;

/** One record of each kind, with a note, and one of each that is sensitive. */
async function fillRecords(me: Person) {
  const [plain, hidden] = [
    { ...mine(me), notes: NOTE },
    { ...mine(me), notes: NOTE, sensitivity: "sensitive" },
  ];
  const day = new Date("2026-03-04");
  const both = async (create: (base: typeof plain, name: string) => Promise<{ id: string }>) => {
    await create(plain, "Shown");
    return (await create(hidden, HIDDEN)).id;
  };
  const items = {
    conditions: await both((base, name) =>
      owner.condition.create({ data: { ...base, name, status: "active" } }),
    ),
    medications: await both((base, name) =>
      owner.medication.create({ data: { ...base, name, status: "active", reason: NOTE } }),
    ),
    allergies: await both((base, name) =>
      owner.allergy.create({ data: { ...base, allergen: name, allergyType: "food" } }),
    ),
    vaccines: await both((base, name) =>
      owner.immunization.create({ data: { ...base, name, administeredAt: day } }),
    ),
    visits: await both((base, facilityName) =>
      owner.encounter.create({
        data: { ...base, facilityName, type: "specialist", reason: NOTE, startTime: day },
      }),
    ),
    lab_results: await both((base, name) =>
      owner.labResult.create({
        data: { ...base, name, status: "final", value: "5", takenOn: day },
      }),
    ),
  };
  await owner.measurement.create({
    data: { ...plain, kind: "weight", value: 70, unit: "kg", measuredOn: day },
  });
  await owner.checkIn.create({
    data: {
      ...{ userId: me.userId, profileId: me.profileId, scoredAt: day, pain: 2 },
      ...{ symptoms: ["Headache"], freeText: NOTE },
    },
  });
  await owner.emergencyCard.create({
    data: {
      userId: me.userId,
      choice: {
        ...{ showName: true, showBirthDate: true, bloodType: "A+" },
        contacts: [{ name: "Grace", relation: "Mother", phone: "555 0100" }],
        // She said yes to this one for an emergency.
        items: [{ kind: "condition", id: items.conditions, sensitive: true }],
      },
    },
  });
  // What can't be shared at all.
  await owner.cycleSettings.create({ data: { userId: me.userId, on: true } });
  await owner.cycleDay.create({
    data: { userId: me.userId, date: day, bleeding: "light" },
  });
  await owner.pregnancy.create({
    data: { userId: me.userId, basis: "due_date", basisDate: day },
  });
  await owner.vaultDocument.create({
    data: {
      ...{ userId: me.userId, profileId: me.profileId, source: "manual", kind: "lab_report" },
      ...{ title: HIDDEN, storageKey: "test", contentType: "text/plain", sizeBytes: 1 },
      contentHash: "test",
    },
  });
  return items;
}

describe("what is shared", () => {
  it("is nothing, for everyone, until the person chooses", async () => {
    await fillRecords(ada);
    expect(await get(ada, "/sharing")).toEqual({ families: [], people: [] });
    for (const reader of [ben, cem]) {
      expect(await get(reader, "/sharing/with-me")).toEqual([]);
      expect(await kindsFor(reader, ada)).toEqual([]);
    }
    for (const kind of SHARED_KINDS) await preview(ada, ben, kind).expect(404);
  });

  it("is only the kinds that were chosen, for a family, and nothing of the other side", async () => {
    await fillRecords(ada);
    await fillRecords(ben);
    await withFamily(ada, ["allergies", "visits"], [ben, cem]).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["allergies", "visits"]);
    expect(await kindsFor(cem, ada)).toEqual(["allergies", "visits"]);
    expect(await kindsFor(ada, ben)).toEqual([]);
    expect(await get(ben, "/sharing/with-me")).toEqual([
      { userId: ada.userId, firstName: "Ada", lastName: null, kinds: ["allergies", "visits"] },
    ]);
  });

  it("has each kind with its own fields, without IDs, sensitive records or notes", async () => {
    await fillRecords(ada);
    await withPerson(ada, ben, { kinds: [...SHARED_KINDS] }).expect(204);
    const day = "2026-03-04";
    const expected: Record<SharedKind, object> = {
      conditions: { name: "Shown", status: "active", severity: null, since: null, notes: null },
      medications: { name: "Shown", status: "active", reason: null, notes: null, doseText: null },
      allergies: { name: "Shown", status: "active", reaction: null, notes: null },
      vaccines: { name: "Shown", date: day, notes: null },
      visits: { type: "specialist", facility: "Shown", date: day, reason: null, notes: null },
      lab_results: { name: "Shown", value: "5", date: day, notes: null },
      measurements: { kind: "weight", value: 70, unit: "kg", date: day, notes: null },
      check_ins: { at: `${day}T00:00:00Z`, pain: 2, symptoms: ["Headache"], notes: null },
      emergency_card: {
        bloodType: "A+",
        ...{ allergies: [], medications: [], conditions: [] },
        contacts: [{ name: "Grace", relation: "Mother", phone: "555 0100" }],
      },
    };
    for (const [kind, record] of Object.entries(expected)) {
      const { body, text } = await read(ben, ada, kind).expect(200);
      expect(body).toMatchObject({ kind, records: [record], more: false });
      expect(body.records).toHaveLength(1);
      expect(text).not.toMatch(/"id"|"userId"|birth|1985|[0-9a-f]{8}-/i);
      for (const secret of [HIDDEN, NOTE]) expect(text).not.toContain(secret);
      // The preview is the same thing.
      expect((await preview(ada, ben, kind).expect(200)).body).toEqual(body);
    }
  });

  it("has notes, and the reasons that they wrote, only if they chose notes too", async () => {
    await fillRecords(ada);
    await withFamily(ada, [...SHARED_KINDS], [ben, cem], true).expect(204);
    for (const kind of SHARED_KINDS.filter((one) => one !== "emergency_card")) {
      const { body } = await read(ben, ada, kind).expect(200);
      expect(body.records[0].notes, kind).toBe(NOTE);
      if (["medications", "visits"].includes(kind)) expect(body.records[0].reason).toBe(NOTE);
    }
    await withFamily(ada, [...SHARED_KINDS], [ben, cem], false).expect(204);
    for (const kind of SHARED_KINDS) {
      expect((await read(ben, ada, kind).expect(200)).text, kind).not.toContain(NOTE);
    }
  });

  it("is only what is current, and nothing that nobody has checked", async () => {
    await condition(ada, "Now");
    await condition(ada, "Over", { status: "resolved" });
    await condition(ada, "A mistake", { verificationStatus: "entered_in_error" });
    await condition(ada, "Not checked", { source: "fhir_import_pending" });
    await owner.immunization.create({
      data: { ...mine(ada), name: "Not given", status: "not_done" },
    });
    await owner.encounter.create({
      data: { ...mine(ada), type: "specialist", status: "cancelled" },
    });
    await owner.labResult.create({
      data: { ...mine(ada), name: "Cancelled", status: "cancelled" },
    });
    await withPerson(ada, ben, { kinds: [...SHARED_KINDS] }).expect(204);
    expect(await namesOf(ben, ada, "conditions")).toEqual(["Now"]);
    for (const kind of ["vaccines", "visits", "lab_results", "emergency_card"]) {
      expect((await read(ben, ada, kind).expect(200)).body.records, kind).toEqual([]);
    }
  });

  it("says of an uncertain record that it is, to the reader and in the preview", async () => {
    const day = new Date("2026-03-04");
    const from = { ...mine(ada), source: "fhir_import", createdAt: day };
    const ids: string[] = [];
    for (const verificationStatus of [
      ...["differential", "provisional", "unconfirmed", "unknown", "confirmed"],
    ]) {
      const over = { source: "fhir_import", verificationStatus };
      ids.push(await condition(ada, verificationStatus, over));
      await owner.allergy.create({
        data: { ...from, allergen: verificationStatus, allergyType: "food", verificationStatus },
      });
    }
    await condition(ada, "Typed in");
    await condition(ada, "Open", {
      ...{ source: "fhir_import", verificationStatus: "confirmed", status: "unknown" },
    });
    const unclear = { ...from, status: "unknown" };
    await owner.medication.create({ data: { ...unclear, name: "Open" } });
    await owner.immunization.create({ data: { ...unclear, name: "Open" } });
    await owner.encounter.create({ data: { ...unclear, type: "specialist" } });
    await owner.labResult.create({ data: { ...unclear, name: "Open" } });
    await owner.emergencyCard.create({
      data: {
        userId: ada.userId,
        choice: {
          ...{ showName: true, showBirthDate: true, bloodType: null, contacts: [] },
          items: ids.map((id) => ({ kind: "condition", id, sensitive: false })),
        },
      },
    });
    await withPerson(ada, ben, { kinds: [...SHARED_KINDS] }).expect(204);

    const marksIn = (records: { name?: string; marks: string[] }[]) =>
      Object.fromEntries(records.map(({ name, marks }) => [name, marks]));
    const uncertain = {
      ...{ differential: ["differential"], provisional: ["provisional"] },
      ...{ unconfirmed: ["unconfirmed"], unknown: ["confirmationNotStated"], confirmed: [] },
    };
    const recordsOf = async (kind: string) => {
      const { body, text } = await read(ben, ada, kind).expect(200);
      expect((await preview(ada, ben, kind).expect(200)).body).toEqual(body);
      // Where a record is from is not the reader's to know.
      expect(text).not.toMatch(/basis|fhir|verificationStatus|"source"/);
      return body.records;
    };
    expect(marksIn(await recordsOf("conditions"))).toEqual({
      ...uncertain,
      ...{ "Typed in": ["reportedByPatient"], Open: ["statusNotStated"] },
    });
    expect(marksIn(await recordsOf("allergies"))).toEqual(uncertain);
    for (const kind of ["medications", "vaccines", "visits", "lab_results"]) {
      expect(await recordsOf(kind), kind).toMatchObject([{ marks: ["statusNotStated"] }]);
    }
    const [card] = await recordsOf("emergency_card");
    expect(marksIn(card.conditions)).toEqual(uncertain);
    // In the order that the person chose.
    expect(card.conditions.map(({ name }: { name: string }) => name)).toEqual(
      Object.keys(uncertain),
    );
  });

  it("says of one that a doctor wrote through a visit share that nobody verified it", async () => {
    await fillRecords(ada);
    const source = "clinician_reported";
    const where = { userId: ada.userId };
    await owner.condition.updateMany({ where, data: { source, verificationStatus: "confirmed" } });
    for (const table of [owner.medication, owner.allergy, owner.immunization, owner.encounter]) {
      await (table as typeof owner.medication).updateMany({ where, data: { source } });
    }
    await owner.labResult.updateMany({ where, data: { source } });
    await owner.measurement.updateMany({ where, data: { source } });
    await withPerson(ada, ben, { kinds: [...SHARED_KINDS] }).expect(204);
    for (const kind of [
      ...["conditions", "medications", "allergies", "vaccines", "visits", "lab_results"],
      "measurements",
    ]) {
      const { body, text } = await read(ben, ada, kind).expect(200);
      expect(body.records, kind).toMatchObject([{ marks: ["fromClinician"] }]);
      expect(text, kind).not.toMatch(/basis|clinician_reported|"source"/);
      expect((await preview(ada, ben, kind).expect(200)).body, kind).toEqual(body);
    }
    // One that they measured themselves needs no mark.
    await owner.measurement.updateMany({ where, data: { source: "manual" } });
    const { body } = await read(ben, ada, "measurements").expect(200);
    expect(body.records).toMatchObject([{ marks: [] }]);
  });

  it("says so once on the emergency card too", async () => {
    const id = await condition(ada, "Low iron", { source: "clinician_reported" });
    await owner.emergencyCard.create({
      data: {
        userId: ada.userId,
        choice: {
          ...{ showName: true, showBirthDate: true, bloodType: null, contacts: [] },
          items: [{ kind: "condition", id, sensitive: false }],
        },
      },
    });
    await withPerson(ada, ben, { kinds: ["emergency_card"] }).expect(204);
    const { body } = await read(ben, ada, "emergency_card").expect(200);
    expect(body.records[0].conditions).toEqual([
      { name: "Low iron", status: "active", marks: ["fromClinician"] },
    ]);
  });

  it("says when there are more than it shows", async () => {
    const at = (n: number) => new Date(Date.UTC(2026, 0, n));
    await owner.checkIn.createMany({
      data: Array.from({ length: 101 }, (_, n) => ({
        ...{ userId: ada.userId, profileId: ada.profileId, scoredAt: at(n + 1), pain: 1 },
      })),
    });
    await withPerson(ada, ben, { kinds: ["check_ins"] }).expect(204);
    const { body } = await read(ben, ada, "check_ins").expect(200);
    expect(body.more).toBe(true);
    expect(body.records).toHaveLength(100);
    expect(body.records[0].at).toBe("2026-04-11T00:00:00Z");
  });

  it("can never be the period calendar, a pregnancy, documents or anything else", async () => {
    await fillRecords(ada);
    for (const kind of ["cycle", "period_calendar", "pregnancy", "documents", "health_profile"]) {
      await withFamily(ada, [kind], [ben]).expect(400);
      await withPerson(ada, ben, { kinds: [kind] }).expect(400);
      await read(ben, ada, kind).expect(400);
      // Nor by going around the API.
      const choice = { userId: ada.userId, readerId: ben.userId, kinds: [kind] };
      await expect(owner.sharingChoice.create({ data: choice })).rejects.toThrow(
        /SharingChoice_kinds/,
      );
    }
    await withPerson(ada, ben, { kinds: [...SHARED_KINDS], notes: true }).expect(204);
    for (const kind of SHARED_KINDS) {
      expect((await read(ben, ada, kind)).text).not.toMatch(/bleeding|due_date|storageKey|Hidden/);
    }
  });
});

describe("a choice for one member", () => {
  it("counts instead of the one for the family, whether it is less or more", async () => {
    await fillRecords(ada);
    await withFamily(ada, ["allergies", "visits"], [ben, cem], true).expect(204);

    await withPerson(ada, ben, { kinds: ["visits"] }).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["visits"]);
    // Also about notes.
    expect((await read(ben, ada, "visits")).text).not.toContain(NOTE);
    expect(await kindsFor(cem, ada)).toEqual(["allergies", "visits"]);

    await withPerson(ada, ben, { kinds: ["conditions", "visits", "vaccines"] }).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["conditions", "vaccines", "visits"]);

    await withPerson(ada, ben, {}).expect(204);
    expect(await kindsFor(ben, ada)).toEqual([]);

    // Taken back: the family's counts again.
    await withPerson(ada, ben, null).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["allergies", "visits"]);
  });

  it("counts in every family that the two share", async () => {
    const second = await shareFamily(owner, cem.userId, ada.userId, ben.userId);
    await withFamily(ada, ["allergies"], [ben, cem]).expect(204);
    await withFamily(ada, ["visits"], [ben, cem], false, second).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["allergies", "visits"]);
    await withPerson(ada, ben, { kinds: ["vaccines"] }).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["vaccines"]);
    // It stays as long as they share one of them.
    await leave(ben, family);
    expect(await kindsFor(ben, ada)).toEqual(["vaccines"]);
    await withPerson(ada, ben, null).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["visits"]);
  });
});

describe("a sensitive record", () => {
  it("is shared only with the one for whom it was chosen by itself", async () => {
    const items = await fillRecords(ada);
    await withFamily(ada, [...SHARED_KINDS], [ben, cem], true).expect(204);
    for (const kind of SHARED_KINDS) {
      expect((await read(ben, ada, kind)).text, kind).not.toContain(HIDDEN);
    }

    const chosen = Object.entries(items).map(([kind, id]) => ({ kind, id }));
    await withPerson(ada, ben, { kinds: ["conditions"], items: chosen }).expect(204);
    // With the others of its kind, or alone.
    expect(await namesOf(ben, ada, "conditions")).toEqual([HIDDEN, "Shown"]);
    expect(await namesOf(ben, ada, "medications")).toEqual([HIDDEN]);
    expect(await kindsFor(ben, ada)).toEqual(Object.keys(items));
    expect((await read(ben, ada, "visits")).body.records).toMatchObject([{ facility: HIDDEN }]);
    expect((await read(cem, ada, "conditions")).text).not.toContain(HIDDEN);
  });

  it("is hidden from the moment that it is marked as sensitive, and again later", async () => {
    const id = await condition(ada, "Asthma");
    await withPerson(ada, ben, { kinds: ["conditions"] }).expect(204);
    expect(await namesOf(ben, ada, "conditions")).toEqual(["Asthma"]);
    const mark = (sensitivity: string) =>
      send(ada, "patch", `/health/conditions/${id}`, { sensitivity }).expect(200);
    await mark("sensitive");
    expect(await namesOf(ben, ada, "conditions")).toEqual([]);

    const items = [{ kind: "conditions", id }];
    await withPerson(ada, ben, { kinds: ["conditions"], items }).expect(204);
    expect(await namesOf(ben, ada, "conditions")).toEqual(["Asthma"]);
    await mark("standard");
    await mark("sensitive");
    expect(await namesOf(ben, ada, "conditions")).toEqual([]);
  });

  it("leaves the choice when it is over, and never stands in the way of sharing less", async () => {
    await fillRecords(ada);
    const id = await condition(ada, "Asthma", { sensitivity: "sensitive" });
    const items = [{ kind: "conditions", id }];
    const kinds = ["allergies", "visits"];
    await withPerson(ada, ben, { kinds, items }).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["conditions", "allergies", "visits"]);

    const mark = (status: string) =>
      send(ada, "patch", `/health/conditions/${id}`, { status }).expect(200);
    await mark("resolved");
    const now = (await get(ada, "/sharing")).people[0];
    expect(now).toMatchObject({ kinds, items: [] });
    // What the form sends when she takes back one kind.
    await withPerson(ada, ben, { ...now, userId: undefined, kinds: ["visits"] }).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["visits"]);
    // Current again: only with a new choice.
    await mark("active");
    expect(await kindsFor(ben, ada)).toEqual(["visits"]);
  });

  it("leaves the choice in every kind, and stays while it is current", async () => {
    const items = await fillRecords(ada);
    const chosen = Object.entries(items).map(([kind, id]) => ({ kind, id }));
    await withPerson(ada, ben, { items: chosen }).expect(204);
    const still = async () =>
      (await get(ada, "/sharing")).people[0].items.map(({ kind }: { kind: string }) => kind);

    const at = (kind: keyof typeof items) => ({ where: { id: items[kind] } });
    await owner.medication.update({ ...at("medications"), data: { status: "paused" } });
    await owner.condition.update({ ...at("conditions"), data: { notes: "Changed" } });
    expect(await still()).toEqual(Object.keys(items).sort());

    await owner.condition.update({
      ...at("conditions"),
      data: { verificationStatus: "refuted" },
    });
    await owner.medication.update({ ...at("medications"), data: { status: "stopped" } });
    await owner.allergy.update({ ...at("allergies"), data: { status: "inactive" } });
    await owner.immunization.update({ ...at("vaccines"), data: { status: "not_done" } });
    expect(await still()).toEqual(["lab_results", "visits"]);
    await owner.encounter.update({ ...at("visits"), data: { status: "cancelled" } });
    await owner.labResult.update({
      ...at("lab_results"),
      data: { source: "fhir_import_pending" },
    });
    expect(await still()).toEqual([]);
    expect(await kindsFor(ben, ada)).toEqual([]);
  });

  it("can't be chosen if it is not theirs, not sensitive, gone or not checked", async () => {
    const wrong = {
      "Ben's": await condition(ben, "His", { sensitivity: "sensitive" }),
      "not sensitive": await condition(ada, "Plain"),
      gone: family,
      "not checked": await condition(ada, "New", {
        ...{ sensitivity: "highly_sensitive", source: "fhir_import_pending" },
      }),
    };
    await withPerson(ada, ben, { kinds: ["visits"] }).expect(204);
    for (const [why, id] of Object.entries(wrong)) {
      const items = [{ kind: "conditions", id }];
      const { body } = await withPerson(ada, ben, { kinds: ["allergies"], items }).expect(409);
      expect(body, why).toEqual({ error: "items_changed" });
    }
    // Nothing of it was saved.
    expect(await kindsFor(ben, ada)).toEqual(["visits"]);
  });

  it("goes from the choice when it is deleted", async () => {
    const id = await condition(ada, "Asthma", { sensitivity: "sensitive" });
    await withPerson(ada, ben, { items: [{ kind: "conditions", id }] }).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["conditions"]);
    await send(ada, "delete", `/health/conditions/${id}?permanent=true`).expect(200);
    expect(await kindsFor(ben, ada)).toEqual([]);
    expect((await get(ada, "/sharing")).people).toMatchObject([{ kinds: [], items: [] }]);
  });

  it("is listed for the person alone, to choose from, and that is in their log", async () => {
    const items = await fillRecords(ada);
    const list = (await get(ada, "/sharing/sensitive")) as { kind: string; id: string }[];
    expect(Object.fromEntries(list.map(({ kind, id }) => [kind, id]))).toEqual(items);
    expect(await get(ben, "/sharing/sensitive")).toEqual([]);
    const { items: log } = await get(ada, "/audit");
    expect(log).toMatchObject([
      { eventType: "record.read", metadata: { kind: "sharing_choices" }, byMe: true },
    ]);
  });
});

describe("taking it back", () => {
  beforeEach(async () => {
    await fillRecords(ada);
    await withFamily(ada, ["allergies"], [ben, cem]).expect(204);
    await withPerson(ada, ben, { kinds: ["allergies", "visits"] }).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["allergies", "visits"]);
  });

  it("counts for the next read, for one kind and for all", async () => {
    await withPerson(ada, ben, { kinds: ["visits"] }).expect(204);
    await read(ben, ada, "allergies").expect(404, NOT_FOUND);
    await withFamily(ada, [], []).expect(204);
    expect(await kindsFor(cem, ada)).toEqual([]);
    expect((await get(ada, "/sharing")).families).toEqual([]);
  });

  it("works for everything at once", async () => {
    await send(ada, "post", "/sharing/stop").expect(204);
    expect(await get(ada, "/sharing")).toEqual({ families: [], people: [] });
    expect(await kindsFor(ben, ada)).toEqual([]);
    expect(await kindsFor(cem, ada)).toEqual([]);
    const { items } = await get(ada, "/audit");
    expect(items[0]).toMatchObject({ eventType: "sharing.ended", metadata: {}, byMe: true });
  });

  it("tells nobody else", async () => {
    await withPerson(ada, ben, {}).expect(204);
    for (const reader of [ben, cem]) {
      expect((await get(reader, "/audit")).items).toEqual([]);
      expect((await get(reader, "/notices")).notices).toEqual([]);
    }
    // And her own log doesn't say whom it was about.
    const log = JSON.stringify((await get(ada, "/audit")).items);
    for (const { userId } of [ben, cem]) expect(log).not.toContain(userId);
  });

  it("happens when they are no longer in a family together, also if one comes back", async () => {
    await leave(ben, family);
    expect(await kindsFor(ben, ada)).toEqual([]);
    expect(await get(ada, "/sharing")).toMatchObject({
      families: [{ kinds: ["allergies"], people: [cem.userId] }],
      people: [],
    });
    const requestId = await ask(ben, await linkOf(ada, family));
    await approve(ada, family, requestId).expect(204);
    expect(await kindsFor(ben, ada)).toEqual([]);
    // Once she includes him, as she saw him there.
    await withFamily(ada, ["allergies"], [ben, cem]).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["allergies"]);
  });

  it("happens when the family closes or someone is removed", async () => {
    await send(ada, "delete", `/families/${family}/people/${cem.userId}`).expect(204);
    expect(await kindsFor(cem, ada)).toEqual([]);
    await send(ada, "delete", `/families/${family}`).expect(204);
    expect(await kindsFor(ben, ada)).toEqual([]);
    expect(await owner.sharingChoice.count({ where: { userId: ada.userId } })).toBe(0);
  });
});

describe("someone who joins later", () => {
  it("sees nothing until the person includes them", async () => {
    await withFamily(ada, ["allergies"], [ben, cem]).expect(204);
    const [dia] = (await people("Dia")) as [Person];
    const requestId = await ask(dia, await linkOf(ada, family));
    await approve(ada, family, requestId).expect(204);
    expect(await kindsFor(dia, ada)).toEqual([]);
    expect((await get(ada, "/sharing")).families[0].people).not.toContain(dia.userId);
    await withFamily(ada, ["allergies"], [ben, cem, dia]).expect(204);
    expect(await kindsFor(dia, ada)).toEqual(["allergies"]);
  });

  it("can't be included by someone who is not with them in that family", async () => {
    const [dia] = (await people("Dia")) as [Person];
    await withFamily(ada, ["allergies"], [ben, dia]).expect(204);
    expect((await get(ada, "/sharing")).families[0].people).toEqual([ben.userId]);
    expect(await kindsFor(dia, ada)).toEqual([]);
    await withPerson(ada, dia, { kinds: ["allergies"] }).expect(404, NOT_FOUND);
    await withFamily(dia, ["allergies"], [ada]).expect(404, NOT_FOUND);
  });
});

describe("a block", () => {
  it.each([
    ["the one who shares", () => [ada, ben] as const],
    ["the one who reads", () => [ben, ada] as const],
  ])("by %s ends it in both directions, and undoing it brings nothing back", async (_, who) => {
    for (const me of [ada, ben]) {
      const other = me === ada ? ben : ada;
      await withFamily(me, ["allergies"], [other, cem]).expect(204);
      await withPerson(me, other, { kinds: ["visits"] }).expect(204);
      expect(await kindsFor(other, me)).toEqual(["visits"]);
    }
    const [from, to] = who();
    await block(from, to);
    const nothing = async () => {
      expect(await kindsFor(ben, ada)).toEqual([]);
      expect(await kindsFor(ada, ben)).toEqual([]);
      for (const [me, other] of [
        [ada, ben],
        [ben, ada],
      ] as const) {
        for (const kind of SHARED_KINDS) await preview(me, other, kind).expect(404);
        const choices = await get(me, "/sharing");
        expect(choices).toMatchObject({ people: [], families: [{ people: [cem.userId] }] });
      }
    };
    await nothing();
    await withPerson(ada, ben, { kinds: ["visits"] }).expect(404, NOT_FOUND);
    await withPerson(ben, ada, { kinds: ["visits"] }).expect(404, NOT_FOUND);
    // Cem still sees what he saw.
    expect(await kindsFor(cem, ada)).toEqual(["allergies"]);
    await unblock(from, to);
    await nothing();
  });

  it("wins over a choice that is saved at the same moment", async () => {
    for (let round = 0; round < 5; round++) {
      const [one, other] = (await people("One", "Other")) as [Person, Person];
      const both = await shareFamily(owner, one.userId, other.userId);
      await Promise.all([
        withFamily(one, ["allergies"], [other], false, both).then((r) => r.status),
        withPerson(one, other, { kinds: ["visits"] }).then((r) => r.status),
        block(other, one),
      ]);
      await unblock(other, one);
      expect(await kindsFor(other, one)).toEqual([]);
    }
  });
});

describe("the person's own account", () => {
  beforeEach(async () => {
    await fillRecords(ada);
    await withPerson(ada, ben, { kinds: ["allergies"] }).expect(204);
    expect(await kindsFor(ben, ada)).toEqual(["allergies"]);
  });

  it("shares nothing once it is deleted", async () => {
    await withPerson(ben, ada, { kinds: ["visits"] }).expect(204);
    await owner.family.update({ where: { id: family }, data: { creatorUserId: cem.userId } });
    await owner.user.delete({ where: { id: ada.userId } });
    expect(await kindsFor(ben, ada)).toEqual([]);
    expect(await owner.sharingChoice.count({ where: { userId: ben.userId } })).toBe(0);
    expect((await get(ben, "/sharing")).people).toEqual([]);
  });

  it.each([
    ["is marked as deleted", { deletedAt: new Date() }],
    ["may not be used", { restrictedReason: "country_closed" }],
  ])("shares nothing while it %s", async (_, data) => {
    await owner.user.update({ where: { id: ada.userId }, data });
    expect(await kindsFor(ben, ada)).toEqual([]);
  });

  it("shares nothing after they took back their agreement about health data", async () => {
    await owner.consentRecord.updateMany({
      where: { userId: ada.userId, kind: "health_data" },
      data: { withdrawnAt: new Date() },
    });
    expect(await kindsFor(ben, ada)).toEqual([]);
  });
});

describe("the log", () => {
  it("has every read, for the owner, and says who looked at what and when", async () => {
    await fillRecords(ada);
    await withFamily(ada, ["allergies", "visits"], [ben, cem]).expect(204);
    await read(ben, ada, "allergies").expect(200);
    await read(cem, ada, "visits").expect(200);
    await read(ben, ada, "allergies").expect(200);
    // Refused: nothing was seen.
    await read(ben, ada, "conditions").expect(404);

    const views = await get(ada, "/sharing/views");
    expect(views).toMatchObject([
      { firstName: "Ben", kind: "allergies" },
      { firstName: "Cem", kind: "visits" },
      { firstName: "Ben", kind: "allergies" },
    ]);
    for (const { viewedAt } of views) {
      expect(Math.abs(Date.parse(viewedAt) - Date.now())).toBeLessThan(60_000);
    }

    const { items } = await get(ada, "/audit?eventType=sharing.viewed");
    expect(items.map((item: { metadata: object }) => item.metadata)).toEqual([
      { kind: "allergies" },
      { kind: "visits" },
      { kind: "allergies" },
    ]);
    for (const item of items) expect(item).toMatchObject({ byMe: false, clientIp: null });
    expect(JSON.stringify([views, items])).not.toContain(ben.userId);
    // Nobody else sees it, also not whoever looked.
    expect(await get(ben, "/sharing/views")).toEqual([]);
    expect((await get(ben, "/audit")).items).toEqual([]);
  });

  it("has no name of someone who is blocked or gone", async () => {
    await withFamily(ada, ["allergies"], [ben, cem]).expect(204);
    await read(ben, ada, "allergies").expect(200);
    await read(cem, ada, "allergies").expect(200);
    await block(ada, ben);
    await leave(cem, family);
    expect(await get(ada, "/sharing/views")).toMatchObject([
      { firstName: null, lastName: null, kind: "allergies" },
      { firstName: null, lastName: null, kind: "allergies" },
    ]);
  });

  it("is written with the read, or nothing is shown", async () => {
    await withPerson(ada, ben, { kinds: ["allergies"] }).expect(204);
    await owner.$executeRaw`
      ALTER TABLE "AuditEntry" ADD CONSTRAINT "no_views"
      CHECK ("eventType" <> 'sharing.viewed') NOT VALID`;
    try {
      const { status, text } = await read(ben, ada, "allergies");
      expect(status).toBe(500);
      expect(text).not.toContain("records");
    } finally {
      await owner.$executeRaw`ALTER TABLE "AuditEntry" DROP CONSTRAINT "no_views"`;
    }
  });
});

describe("nothing else shows what is shared", () => {
  it("to a stranger, who gets the same for someone who is not there", async () => {
    await fillRecords(ada);
    await withFamily(ada, [...SHARED_KINDS], [ben, cem], true).expect(204);
    const [eve] = (await people("Eve")) as [Person];
    const nobody = { ...eve, userId: "00000000-0000-4000-8000-000000000000" };
    for (const kind of SHARED_KINDS) {
      const [real, none] = [await read(eve, ada, kind), await read(eve, nobody, kind)];
      expect([real.status, real.body]).toEqual([404, NOT_FOUND]);
      expect([none.status, none.body]).toEqual([404, NOT_FOUND]);
      await preview(eve, ada, kind).expect(404);
    }
    expect(await get(eve, "/sharing/with-me")).toEqual([]);
    // Nor to someone with a family that only the reader is in.
    await shareFamily(owner, ben.userId, eve.userId);
    expect(await kindsFor(eve, ada)).toEqual([]);
  });

  it("not even by a wait, to a stranger who knows a family's ID", async () => {
    const [eve] = (await people("Eve")) as [Person];
    await owner
      .$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Family" WHERE id = ${family} FOR UPDATE`;
        // Answered while the family is locked.
        await withFamily(eve, ["visits"], [ada]).expect(404, NOT_FOUND);
        // A member does wait.
        const saved = withFamily(ada, ["visits"], [ben]).then(({ status }) => status);
        await waitUntilBlocked(owner, 1);
        return { saved };
      })
      .then(async ({ saved }) => expect(await saved).toBe(204));
  });

  it("on any route for one's own records, to someone with whom all is shared", async () => {
    const items = await fillRecords(ada);
    const chosen = Object.entries(items).map(([kind, id]) => ({ kind, id }));
    const all = { kinds: [...SHARED_KINDS], notes: true, items: chosen };
    await withPerson(ada, ben, all).expect(204);
    expect(await kindsFor(ben, ada)).toEqual([...SHARED_KINDS]);

    const own = [
      ...["conditions", "medications", "allergies", "immunizations", "visits", "lab-results"],
      ...["measurements", "check-ins"],
    ].map((name) => `/health/${name}`);
    own.push("/emergency/card", "/emergency/shown", "/emergency/link", "/vault/documents");
    own.push("/cycle", "/cycle/settings", "/weeks", "/weeks/home", "/timeline");
    for (const path of own) {
      for (const query of ["", `?userId=${ada.userId}`, `?profileId=${ada.profileId}`]) {
        const { text } = await send(ben, "get", path + query);
        for (const secret of ["Shown", HIDDEN, NOTE, "Grace"]) {
          expect(text, path + query).not.toContain(secret);
        }
      }
    }
    for (const [kind, id] of Object.entries(items)) {
      const name = { vaccines: "immunizations", lab_results: "lab-results" }[kind] ?? kind;
      await send(ben, "get", `/health/${name}/${id}`).expect(404);
      await send(ben, "patch", `/health/${name}/${id}`, { notes: "Mine now" }).expect(404);
      await send(ben, "delete", `/health/${name}/${id}?permanent=true`).expect(404);
    }
    // Another member doesn't learn that Ada shares with Ben, or what.
    for (const path of ["/sharing", "/sharing/with-me", "/sharing/views", "/audit"]) {
      const { text } = await send(cem, "get", path).expect(200);
      expect(text, path).not.toContain(ada.userId);
    }
  });

  it("in any table, to the app's own database user, for the reader", async () => {
    await fillRecords(ada);
    await withPerson(ada, ben, { kinds: [...SHARED_KINDS], notes: true }).expect(204);
    const client = new PrismaClient({ datasourceUrl: db.appUrl });
    const asBen = <T>(query: Prisma.Sql) =>
      client.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${ben.userId}, true)`;
        return tx.$queryRaw<T[]>(query);
      });
    try {
      for (const name of [
        ...["Condition", "Medication", "Allergy", "Immunization", "Encounter", "LabResult"],
        ...["Measurement", "CheckIn", "EmergencyCard", "VaultDocument", "CycleDay", "Pregnancy"],
      ]) {
        const rows = await asBen(
          Prisma.sql`SELECT id FROM ${Prisma.raw(`"${name}"`)} WHERE "userId" = ${ada.userId}`,
        );
        expect(rows, name).toEqual([]);
      }
      for (const name of ["SharingChoice", "SharingIncluded", "SharingItem"]) {
        await expect(asBen(Prisma.sql`SELECT * FROM ${Prisma.raw(`"${name}"`)}`)).rejects.toThrow(
          /permission denied/,
        );
      }
      // The functions behind the others are not for the app to call.
      for (const call of [
        Prisma.sql`SELECT app.shared_records(${ada.userId}, ${ben.userId}, 'visits')::text`,
        Prisma.sql`SELECT * FROM app.sharing_between(${ada.userId}, ${cem.userId})`,
      ]) {
        await expect(asBen(call)).rejects.toThrow(/permission denied/);
      }
      // Nobody signed in: nothing, and no error that says more.
      const nobody = await client.$queryRaw<{ found: unknown }[]>`
        SELECT app.preview_shared(${ben.userId}, 'visits') AS found`;
      expect(nobody).toEqual([{ found: null }]);
    } finally {
      await client.$disconnect();
    }
  });

  it("needs a session", async () => {
    const nobody = { ...ada, bearer: "nobody" };
    for (const path of ["/sharing", "/sharing/with-me", "/sharing/views", "/sharing/sensitive"]) {
      await send(nobody, "get", path).expect(401);
    }
    await read(nobody, ada, "visits").expect(401);
  });
});
