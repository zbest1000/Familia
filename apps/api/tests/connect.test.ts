// Connecting to another health system, and what comes in from it. The system is a stand-in on
// this computer (support/fake-health-system.ts) that checks what a real one checks.

import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb, waitUntilBlocked } from "./support/db";
import {
  type FakeHealthSystem,
  sampleLabResults,
  sampleRecords,
  startFakeHealthSystem,
  SYSTEM_ID,
  SYSTEM_NAME,
} from "./support/fake-health-system";
import { textOfPdf } from "./support/pdf";

import type { INestApplication } from "@nestjs/common";
import type { Response } from "supertest";

type TestUser = Awaited<ReturnType<typeof createUser>>;
type ToCheck = { kind: string; record: { id: string; updatedAt: string }; hasDoubts: boolean };

const originalEnv = { ...process.env };
let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let lab: FakeHealthSystem;
let user: TestUser;
let people = 0;

async function startApp(system: FakeHealthSystem) {
  Object.assign(process.env, system.env);
  const started = await createTestApp(db);
  // So that each person has their own address, and their own limit of requests.
  started.getHttpAdapter().getInstance().set("trust proxy", 1);
  return started;
}

beforeAll(async () => {
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  lab = await startFakeHealthSystem();
  app = await startApp(lab);
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await lab?.close();
  await db?.drop();
  process.env = originalEnv;
});

beforeEach(async () => {
  Object.assign(lab, { records: sampleRecords(), tokenAnswer: {}, pageSize: 100, requests: [] });
  lab.patient = { ...lab.patient, id: "pat-1", birthDate: "1980-02-03" };
  lab.failing.clear();
  lab.instead.clear();
  user = await createUser(db, `connect-${++people}@example.com`);
});

const call = (
  method: "get" | "post" | "delete" | "patch",
  path: string,
  { body, as = user, on = app }: { body?: object; as?: TestUser; on?: INestApplication } = {},
) =>
  request(on.getHttpServer())
    [method](path)
    .set("X-Forwarded-For", `10.2.${people}.1`)
    .set("Authorization", `Bearer ${as.bearer}`)
    .send(body);

/** The person presses the button, and says yes on the page of the system. */
async function signInThere(as = user, on = app): Promise<{ state: string; code: string }> {
  const start = await call("post", "/connections/start", {
    ...{ body: { system: SYSTEM_ID }, as, on },
  }).expect(200);
  const res = await fetch((start.body as { url: string }).url, { redirect: "manual" });
  expect(res.status).toBe(302);
  const back = new URL(res.headers.get("location") ?? "");
  expect(back.pathname).toBe("/records/connect/return");
  return {
    state: back.searchParams.get("state") ?? "",
    code: back.searchParams.get("code") ?? "",
  };
}

async function connect({ as = user, on = app, isConfirmed = true } = {}): Promise<string> {
  const body = await signInThere(as, on);
  const { id } = (await call("post", "/connections/finish", { body, as, on }).expect(201)).body as {
    id: string;
  };
  if (isConfirmed) await call("post", `/connections/${id}/person`, { as, on }).expect(200);
  return id;
}

const bringIn = (id: string) => call("post", `/connections/${id}/import`);
const list = async (as = user) =>
  (await call("get", "/connections", { as }).expect(200)).body as {
    systems: object[];
    connections: Record<string, unknown>[];
    toCheck: number;
  };
const toCheck = async (as = user) =>
  ((await call("get", "/connections/to-check", { as }).expect(200)).body as { items: ToCheck[] })
    .items;
const errorOf = (res: Response) => [res.status, (res.body as { error?: string }).error];
const NOTHING = {
  ...{ added: 0, changed: 0, unchanged: 0, removedBefore: 0, withdrawn: [], otherPerson: [] },
  ...{ unreadable: [], saysNoAllergies: false, notRead: [], cutOff: [], endedAnswers: [] },
};
/** Changes one record at the system. */
const changeThere = (id: string, change: object) => {
  lab.records = lab.records.map((one) =>
    one.id === id ? ({ ...one, ...change } as typeof one) : one,
  );
};

describe("connecting", () => {
  it("offers the systems of the settings, by name only", async () => {
    expect(await list()).toEqual({
      systems: [{ id: SYSTEM_ID, name: SYSTEM_NAME }],
      connections: [],
      toCheck: 0,
    });
    const other = await call("post", "/connections/start", { body: { system: "https://a.test" } });
    expect(errorOf(other)).toEqual([404, "unknown_system"]);
  });

  it("asks who the records are about before anything comes in", async () => {
    const id = await connect({ isConfirmed: false });
    const [before] = (await list()).connections;
    expect(before).toEqual({
      ...{ id, system: SYSTEM_ID, name: SYSTEM_NAME },
      patient: { name: "Test Zebra-Person", birthDate: "1980-02-03" },
      ...{ isPersonConfirmed: false, isOtherBirthDate: false, mustSignInAgain: false },
      ...{ lastImportAt: null, missing: null },
    });
    expect(errorOf(await bringIn(id))).toEqual([409, "person_not_confirmed"]);
    await call("post", `/connections/${id}/person`).expect(200);
    await bringIn(id).expect(200);
    expect((await list()).connections[0]?.lastImportAt).toEqual(expect.any(String));
  });

  it("brings in nothing about someone with another birth date", async () => {
    lab.patient = { ...lab.patient, birthDate: "2015-05-05" };
    const id = await connect({ isConfirmed: false });
    expect((await list()).connections[0]?.isOtherBirthDate).toBe(true);
    const yes = await call("post", `/connections/${id}/person`);
    expect(errorOf(yes)).toEqual([409, "other_birth_date"]);
    expect(errorOf(await bringIn(id))).toEqual([409, "person_not_confirmed"]);
  });

  it("takes a return once, in time, and only from the person who started", async () => {
    const other = await createUser(db, `connect-other-${people}@example.com`);
    const body = await signInThere();
    const over = [400, "attempt_over"];
    const theirs = await call("post", "/connections/finish", { body, as: other });
    expect(errorOf(theirs)).toEqual(over);
    const made = { ...body, state: "made-up" };
    expect(errorOf(await call("post", "/connections/finish", { body: made }))).toEqual(over);
    // The tries of others did not use it up.
    await call("post", "/connections/finish", { body }).expect(201);
    expect(errorOf(await call("post", "/connections/finish", { body }))).toEqual(over);

    const late = await signInThere();
    const expiresAt = new Date(Date.now() - 1000);
    await owner.connectionAttempt.updateMany({
      where: { userId: user.userId },
      data: { expiresAt },
    });
    expect(errorOf(await call("post", "/connections/finish", { body: late }))).toEqual(over);
  });

  it("says so if the system refuses, or names no patient", async () => {
    const wrong = { ...(await signInThere()), code: "zebra-wrong" };
    const refused = await call("post", "/connections/finish", { body: wrong });
    expect(errorOf(refused)).toEqual([502, "system_refused"]);
    lab.tokenAnswer = { patient: undefined };
    const nobody = await call("post", "/connections/finish", { body: await signInThere() });
    expect(errorOf(nobody)).toEqual([502, "no_patient"]);
    expect((await list()).connections).toEqual([]);
  });

  it("does not follow a redirect from the system", async () => {
    let reached = false;
    lab.instead.set("/elsewhere", (res) => {
      reached = true;
      res.end("{}");
    });
    lab.instead.set("/token", (res) => res.writeHead(307, { location: "/elsewhere" }).end());
    const res = await call("post", "/connections/finish", { body: await signInThere() });
    expect(errorOf(res)).toEqual([502, "system_refused"]);
    expect(reached).toBe(false);
  });

  it("keeps the tokens and the patient encrypted, and gives them to nobody", async () => {
    lab.tokenAnswer = { refresh_token: true };
    const id = await connect();
    await bringIn(id).expect(200);
    const row = await owner.healthConnection.findUniqueOrThrow({ where: { id } });
    const [saved, answer] = [JSON.stringify(row), JSON.stringify(await list())];
    expect(row.refreshTokenEnc).not.toBeNull();
    for (const secret of lab.secrets) {
      expect(saved).not.toContain(secret);
      expect(answer).not.toContain(secret);
    }
    expect(saved).not.toMatch(/Zebra-Person|pat-1/);
    expect(await owner.connectionAttempt.count({ where: { userId: user.userId } })).toBe(0);
  });

  it("asks who it is again if they pick another patient", async () => {
    const first = await connect();
    expect(await connect({ isConfirmed: false })).toBe(first);
    expect((await list()).connections[0]?.isPersonConfirmed).toBe(true);
    lab.patient = { ...lab.patient, id: "pat-2" };
    await connect({ isConfirmed: false });
    expect((await list()).connections[0]?.isPersonConfirmed).toBe(false);
  });

  it("disconnects: the tokens are gone, and the records stay", async () => {
    const id = await connect();
    await bringIn(id).expect(200);
    await call("delete", `/connections/${id}`).expect(200);
    expect(await owner.healthConnection.count({ where: { userId: user.userId } })).toBe(0);
    expect((await list()).toCheck).toBe(5);
    expect((await bringIn(id)).status).toBe(404);
    expect((await call("delete", `/connections/${id}`)).status).toBe(404);
  });
});

describe("bringing in", () => {
  it("brings in each kind, not checked, and with where it came from", async () => {
    const res = await bringIn(await connect()).expect(200);
    expect(res.body).toEqual({ ...NOTHING, added: 5 });
    const items = await toCheck();
    expect(items.map(({ kind, record }) => ({ kind, record }))).toEqual(
      expect.arrayContaining([
        { kind: "allergies", record: expect.objectContaining({ allergen: "Zebra nuts" }) },
        { kind: "medications", record: expect.objectContaining({ name: "Zebramycin 5 mg" }) },
        { kind: "conditions", record: expect.objectContaining({ name: "Zebra asthma" }) },
        { kind: "vaccines", record: expect.objectContaining({ name: "Zebra flu vaccine" }) },
        { kind: "visits", record: expect.objectContaining({ type: expect.any(String) }) },
      ]),
    );
    expect(items[0]?.kind).toBe("allergies");
    for (const { record } of items) {
      expect(record).toMatchObject({ source: "fhir_import_pending" });
    }
    // Only what belongs to this patient was asked for.
    const searches = lab.requests.filter((one) => one.includes("?patient="));
    expect(searches).toHaveLength(6);
    for (const one of searches) expect(one).toContain("?patient=pat-1&");
  });

  it("does nothing twice, and never brings back what the person removed", async () => {
    const id = await connect();
    await bringIn(id).expect(200);
    expect((await bringIn(id).expect(200)).body).toEqual({ ...NOTHING, unchanged: 5 });
    const allergy = (await toCheck()).find(({ kind }) => kind === "allergies");
    await call("delete", `/health/allergies/${allergy?.record.id}?permanent=true`).expect(200);
    const again = { ...NOTHING, unchanged: 4, removedBefore: 1 };
    expect((await bringIn(id).expect(200)).body).toEqual(again);
  });

  it("asks to check again what has changed there, and keeps what the person changed", async () => {
    const id = await connect();
    await bringIn(id).expect(200);
    const items = await toCheck();
    const idOf = (name: string) => items.find(({ kind }) => kind === name)?.record.id ?? "";
    const [asthma, vaccine] = [idOf("conditions"), idOf("vaccines")];
    await call("patch", `/health/conditions/${asthma}`, { body: { name: "My asthma" } }).expect(
      200,
    );
    for (const item of await toCheck()) {
      const body = { ifUpdatedAt: item.record.updatedAt };
      const path = `/connections/to-check/${item.kind}/${item.record.id}`;
      await call("post", path, { body }).expect(200);
    }
    expect(await toCheck()).toEqual([]);

    changeThere("co-1", { code: { text: "Zebra asthma, severe" } });
    changeThere("im-1", { vaccineCode: { text: "Zebra flu vaccine 2024" } });
    const { body } = await bringIn(id).expect(200);
    expect(body).toEqual({ ...NOTHING, changed: 2, unchanged: 3 });
    const names = new Map((await toCheck()).map(({ record }) => [record.id, record]));
    expect(names.size).toBe(2);
    expect(names.get(asthma)).toMatchObject({ name: "My asthma" });
    expect(names.get(vaccine)).toMatchObject({ name: "Zebra flu vaccine 2024" });
    const opened = await call("get", `/connections/to-check/conditions/${asthma}`).expect(200);
    expect(JSON.stringify((opened.body as { lines: object[] }).lines)).toContain("severe");
  });

  it("leaves out what was entered by mistake, and what is about someone else", async () => {
    changeThere("co-1", {
      verificationStatus: { coding: [{ code: "entered-in-error" }] },
    });
    changeThere("al-1", { patient: { reference: "Patient/pat-9" } });
    const { body } = await bringIn(await connect()).expect(200);
    expect(body).toMatchObject({
      added: 3,
      withdrawn: [{ kind: "conditions", count: 1 }],
      otherPerson: [{ kind: "allergies", count: 1 }],
    });
  });

  it("doesn't let anyone confirm what the system has taken back", async () => {
    const id = await connect();
    await bringIn(id).expect(200);
    changeThere("im-1", { status: "entered-in-error" });
    expect((await bringIn(id).expect(200)).body).toMatchObject({ changed: 1 });
    const item = (await toCheck()).find(({ kind }) => kind === "vaccines");
    const path = `/connections/to-check/vaccines/${item?.record.id}`;
    expect((await call("get", path).expect(200)).body).toMatchObject({ isWithdrawn: true });
    const body = { ifUpdatedAt: item?.record.updatedAt };
    expect(errorOf(await call("post", path, { body }))).toEqual([409, "withdrawn"]);
  });

  it("says what it could not read, and brings in the rest", async () => {
    lab.failing.set("/fhir/AllergyIntolerance", 500);
    lab.failing.set("/fhir/Medication", 403);
    const { body } = await bringIn(await connect()).expect(200);
    const notRead = ["allergies", "medications"];
    expect(body).toEqual({ ...NOTHING, added: 3, notRead });
  });

  it("says so if one kind of prescription could not be read, whatever the other says", async () => {
    const id = await connect();
    lab.failing.set("/fhir/MedicationRequest", 403);
    const first = (await bringIn(id).expect(200)).body as object;
    expect(first).toEqual({ ...NOTHING, added: 4, notRead: ["medications"] });
    lab.failing.set("/fhir/MedicationRequest", 500);
    lab.records.push({
      ...{ resourceType: "MedicationStatement", id: "st-1", status: "active" },
      medicationCodeableConcept: { text: "Zebra syrup" },
      subject: { reference: "Patient/pat-1" },
    });
    const second = (await bringIn(id).expect(200)).body as object;
    expect(second).toEqual({ ...NOTHING, added: 1, unchanged: 4, notRead: ["medications"] });
  });

  it("names the kinds that are missing, for as long as they are", async () => {
    const id = await connect();
    const missing = async () => (await list()).connections[0]?.missing;
    const code = lab.records.find((one) => one.id === "al-1");
    changeThere("al-1", { code: undefined });
    changeThere("en-1", { id: "not an ID" });
    const unreadable = [
      { kind: "allergies", count: 1 },
      { kind: "visits", count: 1 },
    ];
    const { body } = await bringIn(id).expect(200);
    expect(body).toEqual({ ...NOTHING, added: 3, unreadable });
    expect(await missing()).toEqual({ unreadable, notRead: [], cutOff: [] });
    // Kinds and numbers only.
    const row = await owner.healthConnection.findUniqueOrThrow({ where: { id } });
    expect(row.missing).toEqual({ unreadable, notRead: [], cutOff: [] });

    // Nothing is known to be better if the next one can't ask, or can't finish.
    lab.failing.set("/fhir/AllergyIntolerance", 500);
    lab.records = lab.records.filter((one) => one.resourceType !== "Encounter");
    await bringIn(id).expect(200);
    const left = { unreadable: [unreadable[0]], notRead: ["allergies"], cutOff: [] };
    expect(await missing()).toEqual(left);
    lab.failing.set("/fhir/", 503);
    expect((await bringIn(id)).status).toBe(502);
    expect(await missing()).toEqual(left);

    lab.failing.clear();
    changeThere("al-1", { ...code });
    expect((await bringIn(id).expect(200)).body).toMatchObject({ added: 1, unreadable: [] });
    expect(await missing()).toBeNull();
  });

  it("does not ask again about a medicine that can't be read this time", async () => {
    const link = { reference: "Medication/med-1", display: "Zebramycin" };
    changeThere("rx-1", { medicationReference: link });
    lab.records.push({
      ...{ resourceType: "MedicationRequest", id: "rx-2", status: "active", intent: "order" },
      medicationReference: { reference: "Medication/med-1" },
      subject: { reference: "Patient/pat-1" },
    });
    const id = await connect();
    await bringIn(id).expect(200);
    for (const { kind, record } of await toCheck()) {
      const body = { ifUpdatedAt: record.updatedAt };
      await call("post", `/connections/to-check/${kind}/${record.id}`, { body }).expect(200);
    }
    lab.failing.set("/fhir/Medication/", 500);
    const again = { ...NOTHING, unchanged: 6, notRead: ["medications"] };
    expect((await bringIn(id).expect(200)).body).toEqual(again);
    expect(await toCheck()).toEqual([]);
    // But it does if the prescription itself is another.
    changeThere("rx-1", { status: "stopped" });
    expect((await bringIn(id).expect(200)).body).toMatchObject({ changed: 1, unchanged: 5 });
  });

  it("says so if there are more medicines than it reads", async () => {
    const [request] = lab.records.filter((one) => one.id === "rx-1");
    const [medicine] = lab.records.filter((one) => one.id === "med-1");
    for (let n = 2; n <= 101; n += 1) {
      const medicationReference = { reference: `Medication/med-${n}`, display: `Zebra ${n}` };
      lab.records.push({
        ...request,
        id: `rx-${n}`,
        medicationReference,
      } as (typeof lab.records)[number]);
      lab.records.push({ ...medicine, id: `med-${n}` } as (typeof lab.records)[number]);
    }
    const { body } = await bringIn(await connect()).expect(200);
    expect(body).toEqual({ ...NOTHING, added: 105, notRead: ["medications"] });
    expect(lab.requests.filter((one) => one.includes("/fhir/Medication/"))).toHaveLength(100);
  });

  it("holds no lock of the profile while it waits for a record", async () => {
    lab.records.push({ ...lab.records.find((one) => one.id === "co-1"), id: "co-2" } as never);
    const id = await connect();
    await bringIn(id).expect(200);
    changeThere("co-1", { code: { text: "Zebra asthma, new" } });
    changeThere("co-2", { code: { text: "Zebra asthma, new" } });
    // The person is changing one of them, and their change takes the profile next.
    for (const sourceRecordId of ["Condition/co-1", "Condition/co-2"]) {
      const running = await owner.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT 1 FROM "Condition"
          WHERE "userId" = ${user.userId} AND "sourceRecordId" = ${sourceRecordId} FOR UPDATE`;
        const started = bringIn(id).then((res) => res);
        await waitUntilBlocked(owner, 1);
        await tx.$queryRaw`
          SELECT 1 FROM "Profile" WHERE "ownerUserId" = ${user.userId} FOR UPDATE NOWAIT`;
        return { started };
      });
      expect((await running.started).status).toBe(200);
      changeThere("co-1", { code: { text: "Zebra asthma, newer" } });
      changeThere("co-2", { code: { text: "Zebra asthma, newer" } });
    }
  });

  it("says so if nothing could be read", async () => {
    const id = await connect();
    lab.failing.set("/fhir/", 503);
    expect(errorOf(await bringIn(id))).toEqual([502, "system_unreachable"]);
    // It isn't stuck after that.
    lab.failing.clear();
    await bringIn(id).expect(200);
  });

  it("reads all pages, and none at another address", async () => {
    const [vaccine] = lab.records.filter((one) => one.id === "im-1");
    lab.records.push(
      ...[2, 3, 4, 5].map((n) => ({ ...vaccine, id: `im-${n}` }) as (typeof lab.records)[number]),
    );
    lab.pageSize = 2;
    const id = await connect();
    expect((await bringIn(id).expect(200)).body).toEqual({ ...NOTHING, added: 9 });

    const elsewhere = await startFakeHealthSystem();
    const link = [{ relation: "next", url: `${elsewhere.base}/Immunization?patient=pat-1` }];
    lab.instead.set("/fhir/Immunization", (res) =>
      res.end(JSON.stringify({ resourceType: "Bundle", type: "searchset", link, entry: [] })),
    );
    expect((await bringIn(id).expect(200)).body).toMatchObject({ cutOff: ["vaccines"] });
    expect(elsewhere.requests).toEqual([]);
    await elsewhere.close();
  });

  it("runs once at a time", async () => {
    const id = await connect();
    await owner.healthConnection.update({ where: { id }, data: { importStartedAt: new Date() } });
    expect(errorOf(await bringIn(id))).toEqual([409, "import_running"]);
  });

  it("asks to sign in again once the permission has ended", async () => {
    const id = await connect();
    lab.accessTokens.clear();
    expect(errorOf(await bringIn(id))).toEqual([409, "sign_in_again"]);
    await owner.healthConnection.update({ where: { id }, data: { tokenEndsAt: new Date() } });
    expect((await list()).connections[0]?.mustSignInAgain).toBe(true);
    expect(errorOf(await bringIn(id))).toEqual([409, "sign_in_again"]);
  });

  it("gets a new permission by itself if the system allows that", async () => {
    lab.tokenAnswer = { refresh_token: true };
    const id = await connect();
    const before = await owner.healthConnection.findUniqueOrThrow({ where: { id } });
    lab.accessTokens.clear();
    lab.tokenAnswer = {};
    await owner.healthConnection.update({ where: { id }, data: { tokenEndsAt: new Date() } });
    expect((await list()).connections[0]?.mustSignInAgain).toBe(false);
    expect((await bringIn(id).expect(200)).body).toMatchObject({ added: 5 });
    const after = await owner.healthConnection.findUniqueOrThrow({ where: { id } });
    expect(after.accessTokenEnc).not.toBe(before.accessTokenEnc);
    expect(after.refreshTokenEnc).not.toBeNull();
  });

  it("keeps the tokens of a new connection that was made while it renewed the old ones", async () => {
    lab.tokenAnswer = { refresh_token: true };
    const id = await connect();
    await owner.healthConnection.update({ where: { id }, data: { tokenEndsAt: new Date() } });
    const other = await owner.healthConnection.findUniqueOrThrow({ where: { id } });
    const newer = {
      // Any other encrypted value will do.
      ...{ accessTokenEnc: other.patientEnc, refreshTokenEnc: other.patientEnc },
      tokenEndsAt: new Date(Date.now() + 3_600_000),
    };
    lab.accessTokens.add("late-token");
    lab.instead.set("/token", (res) => {
      void owner.healthConnection.update({ where: { id }, data: newer }).then(() =>
        res.end(
          JSON.stringify({
            ...{ access_token: "late-token", token_type: "Bearer", expires_in: 3600 },
            refresh_token: "late-refresh",
          }),
        ),
      );
    });
    await bringIn(id).expect(200);
    const after = await owner.healthConnection.findUniqueOrThrow({ where: { id } });
    expect(after).toMatchObject(newer);
  });

  it("does not repeat that there are no allergies if they have taken that back", async () => {
    changeThere("al-1", {
      code: { coding: [{ system: "http://snomed.info/sct", code: "716186003" }] },
      verificationStatus: { coding: [{ code: "entered-in-error" }] },
    });
    const { body } = await bringIn(await connect()).expect(200);
    const withdrawn = [{ kind: "allergies", count: 1 }];
    expect(body).toEqual({ ...NOTHING, added: 4, withdrawn });
  });

  it("does not say for the person that they have no allergies", async () => {
    changeThere("al-1", {
      code: { coding: [{ system: "http://snomed.info/sct", code: "716186003" }] },
    });
    const { body } = await bringIn(await connect()).expect(200);
    expect(body).toMatchObject({ added: 4, saysNoAllergies: true });
    const profile = (await call("get", "/health-profile").expect(200)).body as object;
    expect(JSON.stringify(profile)).not.toContain('"allergies"');
  });
});

describe("laboratory results", () => {
  /** They came at the same moment, so the list has them in any order. */
  const waiting = async () => {
    const items = await toCheck();
    const named = (name: string) =>
      items.find(({ record }) => Reflect.get(record, "name") === name);
    return [named("Zebra potassium"), named("Zebra protein")];
  };
  const RESULTS = { ...NOTHING, unreadable: [{ kind: "results", count: 1 }] };
  beforeEach(() => {
    lab.records = sampleLabResults();
  });

  it("come in as the lab wrote them, and those that can't be read are counted", async () => {
    const id = await connect();
    const { body } = await bringIn(id).expect(200);
    // The one without a value is not read. The weight is no lab result, so nobody misses it.
    expect(body).toEqual({ ...RESULTS, added: 2 });
    expect((await list()).connections[0]?.missing).toEqual({
      ...{ unreadable: RESULTS.unreadable, notRead: [], cutOff: [] },
    });
    const asked = lab.requests.find((one) => one.includes("/fhir/Observation"));
    expect(asked).toContain("?patient=pat-1&category=laboratory&");

    const items = await waiting();
    const pending = { source: "fhir_import_pending", takenOn: expect.anything() as unknown };
    expect(items).toEqual([
      expect.objectContaining({
        ...{ kind: "results", system: SYSTEM_NAME, hasDoubts: false },
        record: expect.objectContaining({
          ...{ ...pending, name: "Zebra potassium", value: "4.2", unit: "mmol/L" },
          ...{ code: "2823-3", unitCode: "mmol/L", referenceRange: "3.5 to 5.1 mmol/L" },
          ...{ performedBy: "Zebra laboratory", status: "final" },
          takenOn: { value: "2024-05-06", precision: "day" },
        }),
      }),
      expect.objectContaining({
        kind: "results",
        record: expect.objectContaining({ ...pending, name: "Zebra protein", value: "<5" }),
      }),
    ]);
    expect((await list()).toCheck).toBe(2);
    expect((await bringIn(id).expect(200)).body).toEqual({ ...RESULTS, unchanged: 2 });
  });

  it("wait for the person's yes, and what changes there waits again", async () => {
    const id = await connect();
    await bringIn(id).expect(200);
    const [first, second] = await waiting();
    const path = `/connections/to-check/results/${first?.record.id}`;
    const opened = (await call("get", path).expect(200)).body as { lines: object[]; next: object };
    expect(opened.next).toEqual({ kind: "results", id: second?.record.id });
    expect(opened.lines).toContainEqual({
      label: "Value",
      texts: ["4.2 mmol/L"],
      isDoubtful: false,
    });
    await call("post", path, { body: { ifUpdatedAt: first?.record.updatedAt } }).expect(200);
    const record = `/health/lab-results/${first?.record.id}`;
    expect((await call("get", record).expect(200)).body).toMatchObject({ source: "fhir_import" });
    const entries = await owner.auditEntry.findMany({ where: { subjectId: first?.record.id } });
    expect(entries.map((one) => [one.eventType, one.metadata])).toContainEqual([
      "record.updated",
      expect.objectContaining({ kind: "labResult" }),
    ]);
    expect(JSON.stringify(entries)).not.toContain("Zebra");

    changeThere("ob-1", { status: "corrected", valueQuantity: { value: 4.8, unit: "mmol/L" } });
    expect((await bringIn(id).expect(200)).body).toMatchObject({ changed: 1, unchanged: 1 });
    expect((await call("get", record).expect(200)).body).toMatchObject({
      ...{ source: "fhir_import_pending", status: "corrected", value: "4.8" },
    });
  });

  it("don't come back once removed, and one that the lab takes back can't be confirmed", async () => {
    const id = await connect();
    await bringIn(id).expect(200);
    const [first, second] = await waiting();
    await call("delete", `/health/lab-results/${first?.record.id}?permanent=true`).expect(200);
    // Many labs then send no value either.
    changeThere("ob-2", { status: "entered-in-error", valueQuantity: undefined });
    const { body } = await bringIn(id).expect(200);
    expect(body).toMatchObject({ added: 0, changed: 1, removedBefore: 1 });
    const [left] = await toCheck();
    expect(left?.record.id).toBe(second?.record.id);
    const confirm = { body: { ifUpdatedAt: left?.record.updatedAt } };
    const res = await call("post", `/connections/to-check/results/${left?.record.id}`, confirm);
    expect(errorOf(res)).toEqual([409, "withdrawn"]);
  });

  it("of someone else are left out", async () => {
    changeThere("ob-1", { subject: { reference: "Patient/pat-9" } });
    const { body } = await bringIn(await connect()).expect(200);
    const otherPerson = [{ kind: "results", count: 1 }];
    expect(body).toEqual({ ...RESULTS, added: 1, otherPerson });
  });

  it("are named as not read if the permission is without them", async () => {
    lab.records = sampleRecords();
    lab.failing.set("/fhir/Observation", 403);
    const { body } = await bringIn(await connect()).expect(200);
    expect(body).toEqual({ ...NOTHING, added: 5, notRead: ["results"] });
  });
});

describe("checking", () => {
  it("goes through them in the order of the list, the doubtful ones first", async () => {
    changeThere("en-1", { implicitRules: "https://example.org/rules" });
    await bringIn(await connect()).expect(200);
    const items = await toCheck();
    expect(items.map(({ kind, hasDoubts }) => [kind, hasDoubts])).toEqual([
      ["allergies", false],
      ["visits", true],
      ["medications", false],
      ["conditions", false],
      ["vaccines", false],
    ]);
    const nextOf = async ({ kind, record }: ToCheck) =>
      (
        (await call("get", `/connections/to-check/${kind}/${record.id}`).expect(200)).body as {
          next: object | null;
        }
      ).next;
    const [first, second, third] = items;
    if (!first || !second || !third) throw new Error("too few");
    expect(await nextOf(first)).toEqual({ kind: "visits", id: second.record.id });
    // The others start again at the first that is left.
    expect(await nextOf(third)).toEqual({ kind: "allergies", id: first.record.id });
  });

  it("counts all of them, also those that the list has no room for", async () => {
    const { userId, profileId } = user;
    const said = { allergen: "Zebra", allergyType: "food" };
    const row = { userId, profileId, source: "fhir_import_pending", ...said };
    await owner.allergy.createMany({ data: Array.from({ length: 501 }, () => row) });
    const { body } = await call("get", "/connections/to-check").expect(200);
    const { items, total } = body as { items: ToCheck[]; total: number };
    expect([items.length, total, (await list()).toCheck]).toEqual([100, 501, 501]);
    // Nobody knows about these, so the person is asked to look closely.
    expect(items[0]?.hasDoubts).toBe(true);
  });

  it("takes a yes only for what the person saw", async () => {
    await bringIn(await connect()).expect(200);
    const [item] = await toCheck();
    const path = `/connections/to-check/${item?.kind}/${item?.record.id}`;
    const old = { ifUpdatedAt: "2020-01-01T00:00:00.000Z" };
    expect(errorOf(await call("post", path, { body: old }))).toEqual([409, "changed_since"]);
    expect((await call("post", path, { body: {} })).status).toBe(400);
    await call("post", path, { body: { ifUpdatedAt: item?.record.updatedAt } }).expect(200);
    expect((await call("get", path)).status).toBe(404);
    const { body } = await call("get", `/health/${item?.kind}/${item?.record.id}`).expect(200);
    expect(body).toMatchObject({ source: "fhir_import", allergen: "Zebra nuts" });
  });

  it("keeps unchecked records out of the doctor packet, which says that some are missing", async () => {
    await bringIn(await connect()).expect(200);
    const packet = async (count: number) => {
      const choices = await call("get", "/exports/doctor-packet/sensitive").expect(200);
      const { unchecked } = choices.body as { unchecked: object[] };
      expect(unchecked).toHaveLength(count);
      // It is refused unless the person was told about these.
      const untold = await call("post", "/exports/doctor-packet", { body: {} });
      expect(errorOf(untold)).toEqual([409, "packet_choice_changed"]);
      const body = { leftOut: unchecked };
      const res = await call("post", "/exports/doctor-packet", { body }).expect(201);
      return textOfPdf(res.body as Buffer);
    };
    expect(await packet(5)).not.toContain("Zebra");
    const [allergy] = await toCheck();
    const body = { ifUpdatedAt: allergy?.record.updatedAt };
    await call("post", `/connections/to-check/allergies/${allergy?.record.id}`, { body }).expect(
      200,
    );
    const text = await packet(4);
    expect(text).toContain("Zebra nuts");
    expect(text).not.toContain("Zebramycin");
  });

  it.each(["allergies", "results"])("gives another signed-in person nothing: %s", async (kind) => {
    lab.records.push(...sampleLabResults());
    const id = await connect();
    await bringIn(id).expect(200);
    const mine = await toCheck();
    const item = mine.find((one) => one.kind === kind);
    expect(item).toBeDefined();
    const other = await createUser(db, `connect-stranger-${people}@example.com`);
    expect(await list(other)).toMatchObject({ connections: [], toCheck: 0 });
    expect(await toCheck(other)).toEqual([]);
    const path = `/connections/to-check/${item?.kind}/${item?.record.id}`;
    const body = { ifUpdatedAt: item?.record.updatedAt };
    const tries = [
      () => call("get", path, { as: other }),
      () => call("post", path, { as: other, body }),
      ...(kind === "results"
        ? [() => call("get", `/health/lab-results/${item?.record.id}`, { as: other })]
        : []),
      () => call("post", `/connections/${id}/person`, { as: other }),
      () => call("post", `/connections/${id}/import`, { as: other }),
      () => call("delete", `/connections/${id}`, { as: other }),
    ];
    for (const one of tries) expect((await one()).status).toBe(404);
    expect((await list()).connections).toHaveLength(1);
    expect(await toCheck()).toEqual(mine);
  });
});

describe("with other settings", () => {
  it("connects as an app without a secret", async () => {
    const open = await startFakeHealthSystem({ isPublic: true });
    const second = await startApp(open);
    try {
      const id = await connect({ on: second });
      const res = await call("post", `/connections/${id}/import`, { on: second }).expect(200);
      expect(res.body).toMatchObject({ added: 5 });
    } finally {
      await second.close();
      await open.close();
      Object.assign(process.env, lab.env);
    }
  });

  it("offers nothing that is not configured completely", async () => {
    delete process.env.CONNECT_TEST_LAB_CLIENT_ID;
    const second = await createTestApp(db, []);
    try {
      const res = await call("get", "/connections", { on: second }).expect(200);
      expect(res.body).toEqual({ systems: [], connections: [], toCheck: 0 });
    } finally {
      await second.close();
      Object.assign(process.env, lab.env);
    }
  });
});
