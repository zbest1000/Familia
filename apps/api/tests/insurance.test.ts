// Insurance plans, over HTTP: the member ID stays encrypted, and only its owner sees a plan.

import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { encryptField } from "@familia/crypto";
import { InsurancePlan, type ListedPlan, PLAN_LIMITS } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MOST_PLANS } from "../src/insurance/insurance.service";
import { OCR_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { FOR_GOOD, sender, type TestUser } from "./support/records";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

const PATH = "/health/insurance-plans";
const MEMBER_ID = "XYZ 9876-54321";
const PICTURE = Buffer.from("89504e470d0a1a0a00", "hex");

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let uploads: string;
let a: TestUser;
let b: TestUser;
let addJob: ReturnType<typeof vi.spyOn>;
const send = sender(() => app);

beforeAll(async () => {
  uploads = await mkdtemp(join(tmpdir(), "familia-insurance-"));
  process.env.LOCAL_STORAGE_ROOT = uploads;
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  a = await createUser(db, "a@example.com");
  b = await createUser(db, "b@example.com");
  // No jobs: another worker on this Redis server must not pick them up.
  const queue = app.get<Queue>(OCR_QUEUE_TOKEN, { strict: false });
  addJob = vi.spyOn(queue, "add").mockResolvedValue({} as never);
});

beforeEach(async () => {
  await owner.insurancePlan.deleteMany();
  await owner.auditEntry.deleteMany();
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
  await rm(uploads, { recursive: true, force: true });
  Reflect.deleteProperty(process.env, "LOCAL_STORAGE_ROOT");
});

const LEAST = { type: "medical", insurer: "Blue Sample" };
const ALL = {
  ...{ ...LEAST, planName: "Silver", relationToHolder: "spouse", holderName: "Sam Sample" },
  ...{ memberId: MEMBER_ID, groupNumber: "G-1", rxBin: "004336", rxPcn: "ADV" },
  ...{ memberPhone: "1-800-555-0100", providerPhone: "1-800-555-0101", pharmacyPhone: "711" },
  ...{ startsOn: "2026-01-01", endsOn: "2026-12-31" },
  ...{ deductible: "$500 a year", outOfPocketMax: "$3,000", copays: "Doctor $20" },
};

async function add(user: TestUser, body: object = {}): Promise<InsurancePlan> {
  return (await send(user, "post", PATH, { ...LEAST, ...body }).expect(201)).body as InsurancePlan;
}
const list = async (user: TestUser) =>
  (await send(user, "get", PATH).expect(200)).body as ListedPlan[];
const get = async (user: TestUser, id: string) =>
  (await send(user, "get", `${PATH}/${id}`).expect(200)).body as InsurancePlan;
const change = async (id: string, body: object) =>
  (await send(a, "patch", `${PATH}/${id}`, body).expect(200)).body as InsurancePlan;

async function upload(user: TestUser, contentType = "image/png", read = "no"): Promise<string> {
  const res = await request(app.getHttpServer())
    .post("/vault/documents")
    .set("Authorization", `Bearer ${user.bearer}`)
    .field({ kind: "insurance", title: "Front of a card", sensitivity: "sensitive", read })
    .attach("file", PICTURE, { filename: "card.png", contentType })
    .expect(201);
  return res.body.id as string;
}

it("adds, shows, changes and deletes a plan", async () => {
  const saved = await add(a, ALL);
  expect(InsurancePlan.parse(saved)).toEqual(saved);
  expect(saved).toMatchObject({ ...ALL, isPrimary: true, source: "manual", frontPhotoId: null });
  expect(await get(a, saved.id)).toEqual(saved);

  const changed = await change(saved.id, { copays: "  ", memberId: "NEW 11223344", endsOn: null });
  expect(changed).toMatchObject({ copays: null, memberId: "NEW 11223344", endsOn: null });
  expect(changed).toMatchObject({ insurer: ALL.insurer, groupNumber: ALL.groupNumber });
  expect(await get(a, saved.id)).toEqual(changed);

  await send(a, "delete", `${PATH}/${saved.id}`).expect(400);
  await send(a, "delete", `${PATH}/${saved.id}${FOR_GOOD}`).expect(200);
  await send(a, "get", `${PATH}/${saved.id}`).expect(404);
  expect(await list(a)).toEqual([]);
});

describe("the member ID", () => {
  it("is encrypted for its own plan, and the database refuses plain text", async () => {
    const [one, two] = [await add(a, { memberId: MEMBER_ID }), await add(a, { type: "dental" })];
    const rows = await owner.$queryRaw<{ row: string }[]>`
      SELECT to_jsonb(p)::text AS row FROM "InsurancePlan" p`;
    for (const part of [MEMBER_ID, "9876", "54321"]) {
      expect(rows.map(({ row }) => row).join()).not.toContain(part);
    }
    const { memberIdEnc } = await owner.insurancePlan.findUniqueOrThrow({ where: { id: one.id } });
    expect(memberIdEnc).toMatch(/^v1\./);
    await expect(
      owner.insurancePlan.update({ where: { id: one.id }, data: { memberIdEnc: MEMBER_ID } }),
    ).rejects.toThrow("InsurancePlan_memberIdEnc_check");
    // Copied to another plan, also of the same person, it can't be read.
    await owner.insurancePlan.update({ where: { id: two.id }, data: { memberIdEnc } });
    expect(await get(a, two.id)).toMatchObject({ memberId: null, memberIdUnreadable: true });
  });

  it("that can't be read leaves the rest as it is, and can be typed again", async () => {
    const good = await add(a, { memberId: MEMBER_ID });
    const { id } = await add(a, { type: "dental", memberId: "LOST 13579-24680" });
    const other = await add(a, { type: "vision", memberId: "LOST 13579-24680" });
    // As after the key was lost.
    const lose = async (planId: string) => {
      const memberIdEnc = encryptField("LOST 13579-24680", "somewhere else");
      await owner.insurancePlan.update({ where: { id: planId }, data: { memberIdEnc } });
      return memberIdEnc;
    };
    const lost = await lose(id);
    await lose(other.id);
    const inList = async () =>
      new Map(
        (await list(a)).map((plan) => [plan.id, [plan.memberIdEnd, plan.memberIdUnreadable]]),
      );
    expect(await inList()).toEqual(
      new Map([
        [good.id, ["4321", false]],
        [id, [null, true]],
        [other.id, [null, true]],
      ]),
    );
    const seen = await get(a, id);
    expect(seen).toMatchObject({
      insurer: LEAST.insurer,
      memberId: null,
      memberIdUnreadable: true,
    });

    // A change of something else keeps what is saved: the key may come back.
    expect(await change(id, { planName: "Gold" })).toMatchObject({ memberIdUnreadable: true });
    const row = await owner.insurancePlan.findUniqueOrThrow({ where: { id } });
    expect(row.memberIdEnc).toBe(lost);

    await owner.auditEntry.deleteMany();
    const typed = await change(id, { memberId: "NEW 11223344" });
    expect(typed).toMatchObject({ memberId: "NEW 11223344", memberIdUnreadable: false });
    expect((await inList()).get(id)).toEqual(["3344", false]);
    await lose(id);
    expect(await change(id, { memberId: null })).toMatchObject({ memberIdUnreadable: false });
    const entries = await owner.auditEntry.findMany({ where: { eventType: "record.updated" } });
    const said = { kind: "insurance_plan", changedKeys: ["memberId"] };
    expect(entries.map(({ metadata }) => metadata)).toEqual([said, said]);

    await send(a, "delete", `${PATH}/${other.id}${FOR_GOOD}`).expect(200);
    expect((await list(a)).map((plan) => plan.id).sort()).toEqual([good.id, id].sort());
  });

  it("shows only its end in the list, and never more than half", async () => {
    await add(a, { memberId: MEMBER_ID });
    await add(a, { type: "dental", memberId: "1234" });
    await add(a, { type: "vision" });
    const res = await send(a, "get", PATH).expect(200);
    const ends = (res.body as ListedPlan[]).map(({ memberIdEnd }) => memberIdEnd);
    expect(ends).toEqual(["4321", "", null]);
    expect(res.text).not.toMatch(/9876|1234|"memberId"/);
  });
});

it("another signed-in person gets nothing", async () => {
  const photo = await upload(a);
  const saved = await add(a, { ...ALL, frontPhotoId: photo });
  const path = `${PATH}/${saved.id}`;
  expect(await list(b)).toEqual([]);
  expect((await send(b, "get", `${PATH}?userId=${a.userId}`).expect(200)).body).toEqual([]);
  for (const res of [
    await send(b, "get", path).expect(404),
    await send(b, "get", `${path}/photos/front`).expect(404),
    await send(b, "patch", path, { insurer: "Mine" }).expect(404),
    await send(b, "delete", `${path}${FOR_GOOD}`).expect(404),
    // Nor by putting A's photo on a plan of their own.
    await send(b, "post", PATH, { ...LEAST, frontPhotoId: photo }).expect(400),
    await send(b, "patch", `${PATH}/${(await add(b)).id}`, { backPhotoId: photo }).expect(400),
  ]) {
    expect(res.text).not.toMatch(/Sample|9876/);
  }
  await request(app.getHttpServer()).get(path).expect(401);
  expect(await get(a, saved.id)).toEqual(saved);
});

describe("the main plan of a type", () => {
  const mains = async () =>
    (await list(a)).filter(({ isPrimary }) => isPrimary).map(({ insurer }) => insurer);

  it("is the first one, until another one is chosen or it goes away", async () => {
    const one = await add(a, { insurer: "One" });
    const two = await add(a, { insurer: "Two" });
    const dental = await add(a, { insurer: "Teeth", type: "dental" });
    expect((await mains()).sort()).toEqual(["One", "Teeth"]);

    expect((await change(two.id, { isPrimary: true })).isPrimary).toBe(true);
    expect((await mains()).sort()).toEqual(["Teeth", "Two"]);
    // A form that was opened before that notices.
    const stale = { insurer: "Uno", ifUpdatedAt: one.updatedAt };
    await send(a, "patch", `${PATH}/${one.id}`, stale).expect(409);
    // It moves to where there is a main one already, and leaves the other type to the next.
    expect(await change(two.id, { type: "dental" })).toMatchObject({ isPrimary: false });
    expect((await mains()).sort()).toEqual(["One", "Teeth"]);

    await send(a, "delete", `${PATH}/${dental.id}${FOR_GOOD}`).expect(200);
    expect((await mains()).sort()).toEqual(["One", "Two"]);
    await add(a, { insurer: "Three", isPrimary: true });
    expect((await mains()).sort()).toEqual(["Three", "Two"]);
    await send(a, "patch", `${PATH}/${one.id}`, { isPrimary: false }).expect(400);
  });

  it("is not one that has ended while another goes on, unless they choose it", async () => {
    const over = { endsOn: "2020-12-31" };
    const first = await add(a, { insurer: "Old", ...over });
    expect(first.isPrimary).toBe(true);
    // Of several that have ended, it stays the main one.
    await add(a, { insurer: "Older", ...over });
    expect(await mains()).toEqual(["Old"]);
    // A new year, and a new plan.
    const next = await add(a, { insurer: "Next", startsOn: "2999-01-01" });
    const now = await add(a, { insurer: "Now" });
    expect(await mains()).toEqual(["Next"]);
    // One that goes on takes over before one that is yet to start, or an older one that ended.
    await send(a, "delete", `${PATH}/${next.id}${FOR_GOOD}`).expect(200);
    expect(await mains()).toEqual(["Now"]);
    const later = await add(a, { insurer: "Later" });
    expect(await mains()).toEqual(["Now"]);
    await change(now.id, over);
    expect(await mains()).toEqual(["Later"]);
    await change(later.id, { type: "dental" });
    expect((await mains()).sort()).toEqual(["Later", "Old"]);
    // Their own choice counts, also of one that has ended.
    await change(now.id, { isPrimary: true });
    expect((await mains()).sort()).toEqual(["Later", "Now"]);
  });

  it("has not ended while its last day goes on somewhere on earth", async () => {
    const day = (hours: number) =>
      new Date(Date.now() - hours * 3_600_000).toISOString().slice(0, 10);
    // The last day where it is earliest, 12 hours behind UTC.
    await add(a, { insurer: "Last day", endsOn: day(12) });
    await add(a, { insurer: "New" });
    expect(await mains()).toEqual(["Last day"]);
    await add(a, { type: "dental", insurer: "Day before", endsOn: day(36) });
    await add(a, { type: "dental", insurer: "New teeth" });
    expect((await mains()).sort()).toEqual(["Last day", "New teeth"]);
  });

  it("is one also if several are added at once", async () => {
    await Promise.all([1, 2, 3, 4].map(() => add(a, { isPrimary: true })));
    expect(await mains()).toHaveLength(1);
  });
});

it("a repeated form is saved once", async () => {
  const draftId = randomUUID();
  const saved = await add(a, { ...ALL, draftId });
  expect(await add(a, { ...ALL, draftId })).toEqual(saved);
  const other = { ...ALL, draftId, memberId: "SOMETHING ELSE" };
  const { body } = await send(a, "post", PATH, other).expect(409);
  expect(body).toEqual({ error: "already_saved", id: saved.id });
  expect(await list(a)).toHaveLength(1);
});

it("a change from an older version saves nothing, and shows what is saved", async () => {
  const saved = await add(a, ALL);
  const now = await change(saved.id, { planName: "Gold", ifUpdatedAt: saved.updatedAt });
  const old = { insurer: "Other", ifUpdatedAt: saved.updatedAt };
  const { body } = await send(a, "patch", `${PATH}/${saved.id}`, old).expect(409);
  expect(body).toMatchObject({ error: "changed_since", current: now });
  expect(await get(a, saved.id)).toEqual(now);
});

it("refuses what can't be right", async () => {
  const { id } = await add(a, { startsOn: "2026-05-01" });
  for (const body of [
    { type: "car" },
    { insurer: "   " },
    { relationToHolder: "aunt" },
    { startsOn: "2026-02-30" },
    { endsOn: "2026-04-30" }, // before the start that is saved
    { startsOn: "2026-05-02", endsOn: "2026-05-01" },
    { frontPhotoId: randomUUID() },
  ]) {
    await send(a, "patch", `${PATH}/${id}`, body).expect(400);
    await send(a, "post", PATH, { ...LEAST, startsOn: "2026-05-01", ...body }).expect(400);
  }
  await send(a, "post", PATH, { type: "medical" }).expect(400);
  for (const [field, limit] of Object.entries(PLAN_LIMITS)) {
    const most = "x".repeat(limit);
    expect(await change(id, { [field]: ` ${most} ` })).toMatchObject({ [field]: most });
    await send(a, "patch", `${PATH}/${id}`, { [field]: `${most}x` }).expect(400);
  }
  expect(await list(a)).toHaveLength(1);
});

it("stops at a number that nobody needs", async () => {
  const mine = { userId: a.userId, profileId: a.profileId, source: "manual" };
  await owner.insurancePlan.createMany({
    data: Array.from({ length: MOST_PLANS }, () => ({ ...mine, ...LEAST })),
  });
  const { body } = await send(a, "post", PATH, LEAST).expect(409);
  expect(body.error).toBe("too_many_entries");
});

describe("photos of the card", () => {
  it("come from the vault, and nothing reads the numbers on them", async () => {
    addJob.mockClear();
    const [front, back] = [await upload(a), await upload(a, "image/jpeg")];
    expect(addJob).not.toHaveBeenCalled();
    const { extractionState } = await owner.vaultDocument.findUniqueOrThrow({
      where: { id: front },
    });
    expect(extractionState).toBe("uploaded");
    // Any other document is still read.
    await upload(a, "image/png", "yes");
    expect(addJob).toHaveBeenCalledTimes(1);

    const { id } = await add(a, { frontPhotoId: front, backPhotoId: back });
    const photo = await send(a, "get", `${PATH}/${id}/photos/front`).expect(200);
    expect(photo.body).toEqual(PICTURE);
    expect(photo.headers).toMatchObject({
      ...{ "content-type": "image/png", "content-disposition": "attachment" },
      ...{ "cache-control": "no-store", "x-content-type-options": "nosniff" },
    });
    const { headers } = await send(a, "get", `${PATH}/${id}/photos/back`).expect(200);
    expect(headers["content-type"]).toBe("image/jpeg");
    await send(a, "get", `${PATH}/${id}/photos/side`).expect(404);

    // Taken off the plan, it stays in the vault.
    await change(id, { frontPhotoId: null });
    await send(a, "get", `${PATH}/${id}/photos/front`).expect(404);
    await send(a, "get", `/vault/documents/${front}`).expect(200);
    // And a plan stays without a document that is gone.
    await owner.vaultDocument.delete({ where: { id: back } });
    expect(await get(a, id)).toMatchObject({ backPhotoId: null });
  });

  it("are pictures", async () => {
    for (const type of ["application/pdf", "image/svg+xml", "text/html"]) {
      const frontPhotoId = await upload(a, type);
      const { body } = await send(a, "post", PATH, { ...LEAST, frontPhotoId }).expect(400);
      expect(body.error).toBe("photo_not_found");
    }
  });
});

it("writes each look and change down, without what the plan says", async () => {
  const { id } = await add(a, { ...ALL, frontPhotoId: await upload(a) });
  await owner.auditEntry.deleteMany({ where: { eventType: "document.uploaded" } });
  await list(a);
  await get(a, id);
  await send(a, "get", `${PATH}/${id}/photos/front`).expect(200);
  await change(id, { memberId: "NEW 55667788", planName: "Gold" });
  await send(a, "delete", `${PATH}/${id}${FOR_GOOD}`).expect(200);
  const entries = await owner.auditEntry.findMany({ orderBy: { createdAt: "asc" } });
  const kind = "insurance_plan";
  expect(entries.map(({ eventType, metadata }) => [eventType, metadata])).toEqual([
    ["record.created", { kind }],
    ["record.read", { kind }],
    ["record.read", { kind }],
    ["record.read", { kind: "insurance_photo" }],
    ["record.updated", { kind, changedKeys: ["planName", "memberId"] }],
    ["record.deleted", { kind }],
  ]);
  expect(JSON.stringify(entries)).not.toMatch(/Sample|9876|5566|Gold/);
});
