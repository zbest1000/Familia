// The emergency card over HTTP: what a person can put on it, what someone who opens it gets,
// and when they get nothing.

import { randomUUID } from "node:crypto";

import { sha256 } from "@familia/crypto";
import { UNCHECKED_SOURCES } from "@familia/domain";
import { Logger } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { UserDbService } from "../src/common/user-db.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { type FakeSes, startFakeSes } from "./support/fake-ses";
import { sender, type TestUser } from "./support/records";

import type { EmergencyChoice, EmergencyItemKind } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

const CARD = "/emergency/card";
const LINK = "/emergency/link";
const originalEnv = { ...process.env };

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let me: TestUser;
let email: string;
let people = 0;
const send = sender(() => app);
const logged: string[] = [];

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env);
  const record = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
  const all = { log: record, warn: record, error: record, debug: record, verbose: record };
  app = await createTestApp(db, all);
  Logger.overrideLogger(all);
  app.getHttpAdapter().getInstance().set("trust proxy", 1);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

beforeEach(async () => {
  people += 1;
  email = `person-${people}@example.com`;
  me = await createUser(db, email);
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await ses?.close();
  await db?.drop();
  process.env = originalEnv;
});

const EMPTY: EmergencyChoice = {
  ...{ showName: false, showBirthDate: false, bloodType: null },
  ...{ contacts: [], items: [] },
};
const SENSITIVE = { sensitivity: "sensitive" };
const mine = (who = me) => ({ userId: who.userId, profileId: who.profileId, source: "manual" });
const item = (kind: EmergencyItemKind, id: string, sensitive = false) => ({ kind, id, sensitive });

const allergy = async (more: object = {}, who = me) =>
  (
    await owner.allergy.create({
      data: { ...mine(who), allergen: "Penicillin", allergyType: "drug", ...more },
    })
  ).id;
const medication = async (more: object = {}) =>
  (
    await owner.medication.create({
      data: { ...mine(), name: "Warfarin", status: "active", ...more },
    })
  ).id;
const condition = async (more: object = {}) =>
  (await owner.condition.create({ data: { ...mine(), name: "Asthma", status: "active", ...more } }))
    .id;

const read = async () => (await send(me, "get", CARD).expect(200)).body;
const save = (choice: object, since: string | null = null) =>
  send(me, "patch", CARD, { choice, since });
const saved = async (choice: object) => {
  await save({ ...EMPTY, ...choice }, (await read()).savedAt).expect(200);
};
let strangers = 0;
/** From another network each time, because there is a limit for each. */
const newNetwork = () => `10.1.${(strangers += 1) >> 8}.${strangers & 255}`;
const turnOn = async (): Promise<string> => {
  const { body } = await send(me, "post", LINK).set("X-Forwarded-For", newNetwork()).expect(201);
  return (body.url as string).split("#")[1] ?? "";
};
const open = (token: unknown, from = newNetwork()) =>
  request(app.getHttpServer())
    .post("/emergency/open")
    .set("X-Forwarded-For", from)
    .send({ token } as object);

describe("the card", () => {
  it("starts as nothing, with the current records to choose from", async () => {
    const [a, m, c] = [
      await allergy({ severity: "severe" }),
      await medication(),
      await condition(),
    ];
    await medication({ name: "Old", status: "stopped" });
    await condition({ name: "Wrong", verificationStatus: "refuted" });
    await condition({ name: "Over", status: "resolved" });
    const { choice, savedAt, card, candidates } = await read();
    expect([choice, savedAt, card]).toEqual([null, null, null]);
    expect(candidates.map(({ id }: { id: string }) => id)).toEqual([a, m, c]);
    expect(candidates[0]).toMatchObject({
      kind: "allergy",
      severity: "severe",
      isSensitive: false,
    });
  });

  it("shows only what was chosen, and no IDs or notes", async () => {
    const [a, m, c] = [
      await allergy({ reaction: "Hives", severity: "severe", notes: "Zebranote" }),
      await medication({ doseText: "5 mg", frequencyText: "daily", notes: "Zebranote" }),
      await condition({ notes: "Zebranote" }),
    ];
    await condition({ name: "Not chosen" });
    await owner.user.update({ where: { id: me.userId }, data: { lastName: "Person" } });
    const contacts = [{ name: "Ben", relation: "Brother", phone: "+1 555 0100" }];
    await saved({
      ...{ showName: true, showBirthDate: true, bloodType: "O-", contacts },
      items: [item("condition", c), item("allergy", a), item("medication", m)],
    });
    const { card } = await read();
    expect(card).toEqual({
      name: "Test Person",
      birthDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      bloodType: "O-",
      allergies: [{ name: "Penicillin", reaction: "Hives", severity: "severe", status: "active" }],
      medications: [
        {
          ...{ name: "Warfarin", doseText: "5 mg", doseValue: null, doseUnit: null },
          ...{ route: null, frequency: "daily", status: "active" },
        },
      ],
      conditions: [{ name: "Asthma", status: "active" }],
      contacts,
      country: "US",
      updatedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
    });
    const text = JSON.stringify(card);
    for (const hidden of [me.userId, a, m, c, "Zebranote", "Not chosen", email]) {
      expect(text).not.toContain(hidden);
    }
    await saved({});
    expect((await read()).card).toMatchObject({
      ...{ name: null, birthDate: null, bloodType: null, contacts: [] },
      ...{ allergies: [], medications: [], conditions: [] },
    });
  });

  it("says of a record that a doctor wrote that nobody verified it, to everyone", async () => {
    const source = "clinician_reported";
    const [a, m, c, own] = [
      await allergy({ source }),
      await medication({ source }),
      await condition({ source, verificationStatus: "confirmed" }),
      await condition({ name: "Typed in" }),
    ];
    expect(
      (await read()).candidates.map(({ name, fromClinician }: Record<string, unknown>) => [
        name,
        fromClinician,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ...[
          ["Penicillin", true],
          ["Warfarin", true],
          ["Asthma", true],
        ],
        ["Typed in", undefined],
      ]),
    );
    await saved({
      items: [
        item("allergy", a),
        item("medication", m),
        item("condition", c),
        item("condition", own),
      ],
    });
    const { card } = await read();
    expect(card.allergies).toMatchObject([{ name: "Penicillin", fromClinician: true }]);
    expect(card.medications).toMatchObject([{ name: "Warfarin", fromClinician: true }]);
    expect(card.conditions).toEqual([
      { name: "Asthma", status: "active", fromClinician: true },
      { name: "Typed in", status: "active" },
    ]);
    const { body } = await open(await turnOn());
    expect(body.card ?? body).toMatchObject({ conditions: card.conditions });
  });

  it("shows in the preview what a stranger then gets, and saves nothing", async () => {
    const choice = {
      ...EMPTY,
      ...{ showName: true, items: [item("allergy", await allergy())] },
    };
    const { body } = await send(me, "post", `${CARD}/preview`, { choice }).expect(200);
    expect((await read()).card).toBeNull();
    await saved(choice);
    const { body: opened } = await open(await turnOn()).expect(200);
    const without = ({ updatedAt: _, ...rest }: { updatedAt: string }) => rest;
    expect(without(opened.card)).toEqual(without(body.card));
  });

  it("has a sensitive record only after a yes to that one", async () => {
    const [a, b] = [
      await condition({ name: "Zebrosis", sensitivity: "sensitive" }),
      await condition({ name: "Zyzebritis", sensitivity: "highly_sensitive" }),
    ];
    for (const sensitivity of [a, b]) {
      const { body } = await save({ ...EMPTY, items: [item("condition", sensitivity)] }).expect(
        409,
      );
      expect(body).toEqual({ error: "changed_since" });
    }
    await saved({ items: [item("condition", a, true)] });
    expect((await read()).card.conditions).toEqual([{ name: "Zebrosis", status: "active" }]);
  });

  it("drops a record as soon as it is marked as sensitive, is over or is deleted", async () => {
    const [a, b, c, d] = [
      await condition({ name: "A" }),
      await condition({ name: "B" }),
      await condition({ name: "C" }),
      await condition({ name: "D" }),
    ];
    await saved({ items: [a, b, c, d].map((id) => item("condition", id)) });
    const token = await turnOn();
    await owner.condition.update({ where: { id: a }, data: { sensitivity: "sensitive" } });
    await owner.condition.update({ where: { id: b }, data: { status: "resolved" } });
    await owner.condition.delete({ where: { id: c } });
    const { body } = await open(token).expect(200);
    expect(body.card.conditions).toEqual([{ name: "D", status: "active" }]);
  });

  it.each(UNCHECKED_SOURCES)("has nothing that nobody checked: %s", async (source) => {
    const pending = { source, severity: "severe" };
    const [a, m, c] = [
      await allergy({ ...pending, allergen: "Zebra nuts" }),
      await medication({ source, name: "Zebramycin" }),
      await condition({ source, name: "Zebra asthma" }),
    ];
    await condition({ source, name: "Over", status: "resolved" });
    expect(await read()).toMatchObject({ candidates: [], toCheck: { total: 3, chosen: 0 } });
    const items = [item("allergy", a), item("medication", m), item("condition", c, true)];
    for (const one of items) {
      const choice = { ...EMPTY, items: [one] };
      await save(choice).expect(409, { error: "changed_since" });
      await send(me, "post", `${CARD}/preview`, { choice }).expect(409);
    }

    // Once the person has said that they are right, they are like any other.
    const all = (to: string) =>
      Promise.all([
        owner.allergy.update({ where: { id: a }, data: { source: to } }),
        owner.medication.update({ where: { id: m }, data: { source: to } }),
        owner.condition.update({ where: { id: c }, data: { source: to } }),
      ]);
    await all("fhir_import");
    await saved({ showName: true, items });
    const token = await turnOn();
    const shown = async () => (await open(token).expect(200)).text;
    expect((await shown()).match(/Zebra/g)).toHaveLength(3);

    // They changed there, so they wait again. The card has them back after the next yes.
    const before = (await read()).card.updatedAt;
    await new Promise((done) => setTimeout(done, 5));
    await all(source);
    const now = await read();
    expect(now).toMatchObject({ candidates: [], toCheck: { total: 3, chosen: 3 } });
    expect(Date.parse(now.card.updatedAt)).toBeGreaterThan(Date.parse(before));
    const own = await send(me, "get", "/emergency/shown").expect(200);
    for (const text of [await shown(), own.text, JSON.stringify(now.card)]) {
      expect(text).not.toContain("Zebra");
    }
    await all("fhir_import");
    expect((await shown()).match(/Zebra/g)).toHaveLength(3);
  });

  it("says when it last changed, and that time never goes back", async () => {
    const [a, b, c, d] = [
      await condition({ name: "A" }),
      await condition({ name: "B" }),
      await medication(),
      await allergy(),
    ];
    await saved({
      ...{ showName: true, showBirthDate: false },
      items: [
        ...[a, b].map((id) => item("condition", id)),
        ...[item("medication", c), item("allergy", d)],
      ],
    });
    const { savedAt } = await read();
    const time = async () => Date.parse((await read()).card.updatedAt);
    const user = (data: object) => owner.user.update({ where: { id: me.userId }, data });
    let before = await time();
    expect(before).toBe(Date.parse(savedAt));
    const changes: [string, () => Promise<unknown>][] = [
      ["changed", () => owner.condition.update({ where: { id: a }, data: { name: "AA" } })],
      ["sensitive", () => owner.condition.update({ where: { id: a }, data: SENSITIVE })],
      ["over", () => owner.medication.update({ where: { id: c }, data: { status: "stopped" } })],
      ["deleted", () => owner.condition.delete({ where: { id: b } })],
      ["the last one deleted", () => owner.allergy.delete({ where: { id: d } })],
      ["another name", () => user({ firstName: "Other" })],
      ["another country", () => user({ country: "DE" })],
    ];
    for (const [what, change] of changes) {
      await new Promise((done) => setTimeout(done, 5));
      await change();
      const after = await time();
      expect(after, what).toBeGreaterThan(before);
      before = after;
    }
    // Nothing that the card shows.
    await user({ dateOfBirth: new Date("1980-02-03") });
    await condition({ name: "Not on it" });
    expect(await time()).toBe(before);
    // The page that the person has open can still save.
    expect((await read()).savedAt).toBe(savedAt);
  });

  it("offers the blood type of the profile for the first card", async () => {
    expect((await read()).bloodType).toBeNull();
    await owner.user.update({ where: { id: me.userId }, data: { bloodType: "AB+" } });
    expect((await read()).bloodType).toBe("AB+");
  });

  it("is not overwritten by a page that is older than the card", async () => {
    await saved({ showName: true });
    const { savedAt } = await read();
    await save(EMPTY).expect(409, { error: "changed_since" });
    await save(EMPTY, savedAt).expect(200);
    await save({ ...EMPTY, showBirthDate: true }, savedAt).expect(409);
    expect((await read()).choice).toEqual(EMPTY);
  });

  it.each([
    ["a phone number that is none", { contacts: [{ name: "Ben", relation: "", phone: "call" }] }],
    ["a blood type that there isn't", { bloodType: "C" }],
    ["anything else", { notes: "x" }],
  ])("refuses %s", async (_, more) => {
    await save({ ...EMPTY, ...more }).expect(400);
  });

  it("writes to the activity log that it was looked at and changed, and not what is on it", async () => {
    await saved({ items: [item("condition", await condition({ name: "Zebrosis" }))] });
    const entries = await owner.auditEntry.findMany({ where: { targetUserId: me.userId } });
    expect(entries.map((e) => [e.eventType, e.metadata])).toEqual(
      expect.arrayContaining([
        ["record.read", { kind: "emergency_card" }],
        ["emergency.profile_updated", { kind: "card" }],
      ]),
    );
    expect(JSON.stringify(entries)).not.toContain("Zebrosis");
  });
});

describe("whether a sensitive allergy is on the card", () => {
  const own = async () => (await send(me, "get", "/emergency/shown").expect(200)).body;

  it("is told to the person alone, and never in the card", async () => {
    expect(await own()).toEqual({ card: null, hasSensitiveAllergy: false });
    const plain = await allergy({ allergen: "Latex" });
    const hidden = await allergy({ allergen: "Zebrapenicillin", ...SENSITIVE });
    const other = await condition({ name: "Zebrosis", ...SENSITIVE });
    await saved({ items: [item("allergy", plain), item("condition", other, true)] });
    expect((await own()).hasSensitiveAllergy).toBe(false);

    const since = (await read()).savedAt;
    const choice = { ...EMPTY, items: [item("allergy", plain), item("allergy", hidden, true)] };
    await send(me, "patch", CARD, { choice, since }).expect(200);
    const { card, hasSensitiveAllergy } = await own();
    expect(hasSensitiveAllergy).toBe(true);
    expect(card.allergies).toHaveLength(2);
    const { text: stranger } = await open(await turnOn()).expect(200);
    for (const text of [stranger, JSON.stringify(card)]) {
      expect(text).toContain("Zebrapenicillin");
      expect(text.toLowerCase()).not.toContain("sensitive");
    }

    // One that became sensitive without a yes is not on the card any more.
    const where = { id: hidden };
    await owner.allergy.update({ where, data: { status: "inactive" } });
    await owner.allergy.update({ where: { id: plain }, data: SENSITIVE });
    expect(await own()).toMatchObject({ card: { allergies: [] }, hasSensitiveAllergy: false });
  });
});

describe("someone else", () => {
  it("who is signed in gets nothing of my card, my code or my records", async () => {
    const id = await allergy({ allergen: "Zebrapenicillin" });
    await saved({ items: [item("allergy", id)] });
    await turnOn();
    const other = await createUser(db, `${randomUUID()}@example.com`);
    const choice = { ...EMPTY, items: [item("allergy", id, true)] };
    const answers = [
      await send(other, "get", CARD).expect(200),
      await send(other, "get", "/emergency/shown").expect(200),
      await send(other, "get", LINK).expect(200),
      await send(other, "patch", CARD, { choice, since: null }).expect(409),
      await send(other, "post", `${CARD}/preview`, { choice }).expect(409),
      await send(other, "post", LINK).expect(409),
      await send(other, "post", "/emergency/device").expect(409),
      await send(other, "delete", LINK).expect(204),
    ];
    expect(answers[0]?.body).toEqual({
      choice: null,
      savedAt: null,
      candidates: [],
      toCheck: { total: 0, chosen: 0 },
      bloodType: null,
      card: null,
    });
    expect(answers[1]?.body).toEqual({ card: null, hasSensitiveAllergy: false });
    expect(answers[2]?.body).toEqual({ link: null, openings: [] });
    for (const { text } of answers) expect(text).not.toContain("Zebra");
    // Mine is still on.
    expect((await send(me, "get", LINK).expect(200)).body.link).not.toBeNull();
  });

  it("can't see the card in the database either, and the function shows it to nobody", async () => {
    const id = await allergy();
    await saved({ items: [item("allergy", id)] });
    const other = await createUser(db, `${randomUUID()}@example.com`);
    const look = await app.get(UserDbService).read(
      other.userId,
      (tx) => tx.$queryRaw<{ card: unknown }[]>`
        SELECT app.emergency_card_view(${me.userId}, ${JSON.stringify(EMPTY)}::jsonb, now()::timestamp)
          AS card`,
    );
    expect(look.every(({ card }) => card === null)).toBe(true);
    const seen = await app
      .get(UserDbService)
      .asNobody((tx) => tx.$queryRaw<unknown[]>`SELECT * FROM "EmergencyCard"`);
    expect(seen).toEqual([]);
  });

  it("who is signed out gets 401", async () => {
    for (const path of [CARD, LINK, "/emergency/shown"]) {
      await request(app.getHttpServer()).get(path).expect(401);
    }
  });
});

describe("the code", () => {
  it("needs a card, and a sign-in that was confirmed just now", async () => {
    await send(me, "post", LINK).expect(409, { error: "no_card" });
    await saved({});
    const old = { freshAuthAt: new Date(Date.now() - 10 * 60_000) };
    await owner.session.updateMany({ where: { userId: me.userId }, data: old });
    for (const path of [LINK, "/emergency/device"]) {
      const { body } = await send(me, "post", path).expect(403);
      expect(body.error).toBe("fresh_auth_required");
    }
    expect(await owner.emergencyLink.count({ where: { userId: me.userId } })).toBe(0);
  });

  it("opens the card for a stranger, who may keep no copy and no index", async () => {
    await saved({ showName: true });
    const { headers, body } = await open(await turnOn()).expect(200);
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers["x-robots-tag"]).toBe("noindex, nofollow, noarchive");
    expect(headers["set-cookie"]).toBeUndefined();
    expect(Object.keys(body)).toEqual(["card"]);
    expect(body.card.name).toBe("Test");
  });

  it("is kept only as a hash, and is in no log or audit entry", async () => {
    await saved({ items: [item("allergy", await allergy({ allergen: "Zebrapenicillin" }))] });
    logged.length = 0;
    const token = await turnOn();
    await open(token).expect(200);
    await open({ token }).expect(400);
    const real = vi.spyOn(app.get(UserDbService), "asNobody");
    real.mockRejectedValueOnce(new Error(`can't open ${token}`));
    await open(token).expect(500);
    real.mockRestore();
    const rows = await owner.emergencyLink.findMany();
    expect(rows.map((row) => row.tokenHash)).toContain(sha256(token));
    const audit = await owner.auditEntry.findMany({ where: { targetUserId: me.userId } });
    expect(logged.join("\n")).toContain("request failed");
    for (const text of [JSON.stringify(rows), JSON.stringify(audit), logged.join("\n")]) {
      expect(text).not.toContain(token);
      expect(text).not.toContain("Zebra");
    }
    expect(logged.join("\n")).not.toContain(sha256(token));
    expect(JSON.stringify(audit)).not.toContain(sha256(token));
  });

  it("stops at once when it is replaced or switched off, with the same answer as a wrong one", async () => {
    await saved({});
    const first = await turnOn();
    await open(first).expect(200);
    const second = await turnOn();
    await open(first).expect(404, { error: "not_found" });
    await open(second).expect(200);
    await send(me, "delete", LINK).expect(204);
    await open(second).expect(404, { error: "not_found" });
    await open("A".repeat(43)).expect(404, { error: "not_found" });
    expect((await send(me, "get", LINK)).body.link).toBeNull();
  });

  it.each([
    ["is restricted", "account"],
    ["took the agreement back", "consent"],
    ["is being deleted", "deleted"],
  ])("opens nothing while the person %s", async (_, why) => {
    await saved({ showName: true });
    const token = await turnOn();
    const where = { id: me.userId };
    if (why === "account") {
      await owner.user.update({ where, data: { restrictedReason: "country_closed" } });
    } else if (why === "deleted") {
      await owner.user.update({ where, data: { deletedAt: new Date() } });
    } else {
      const withdrawnAt = new Date();
      const which = { userId: me.userId, kind: "health_data" };
      await owner.consentRecord.updateMany({ where: which, data: { withdrawnAt } });
    }
    await open(token).expect(404, { error: "not_found" });
    expect(await owner.auditEntry.count({ where: opened() })).toBe(0);
  });

  const opened = () => ({ targetUserId: me.userId, eventType: "emergency.access_used" });

  it("tells the person each time that it was opened, and nothing about who did", async () => {
    await saved({});
    const token = await turnOn();
    for (let i = 0; i < 3; i++) await open(token, "203.0.113.9").expect(200);
    const { body } = await send(me, "get", LINK).expect(200);
    expect(body.link).toEqual({ createdAt: expect.any(String) });
    expect(body.openings).toHaveLength(3);
    const now = Date.now();
    for (const at of body.openings) expect(Math.abs(Date.parse(at) - now)).toBeLessThan(60_000);
    const entries = await owner.auditEntry.findMany({ where: opened() });
    for (const entry of entries) {
      expect(entry).toMatchObject({ actorUserId: null, clientIp: null, metadata: {} });
    }
    const { body: log } = await send(me, "get", "/audit").expect(200);
    expect(JSON.stringify(log)).toContain("emergency.access_used");
  });

  it("emails the person, at most once an hour, and says nothing of the card", async () => {
    await saved({ items: [item("allergy", await allergy({ allergen: "Zebrapenicillin" }))] });
    const token = await turnOn();
    const sent = () => ses.requests.filter(({ to }) => to === email);
    await open(token).expect(200);
    await vi.waitFor(() => expect(sent()).toHaveLength(1));
    const told = async () =>
      (await owner.emergencyLink.findUniqueOrThrow({ where: { userId: me.userId } })).toldAt;
    const first = await told();
    expect(first).not.toBeNull();
    await open(token).expect(200);
    expect(await told()).toEqual(first);
    // An email would be on its way by then: the one before took no longer.
    await new Promise((done) => setTimeout(done, 500));
    expect(sent()).toHaveLength(1);
    const toldAt = new Date(Date.now() - 61 * 60_000);
    await owner.emergencyLink.updateMany({ where: { userId: me.userId }, data: { toldAt } });
    await open(token).expect(200);
    await vi.waitFor(() => expect(sent()).toHaveLength(2));
    await new Promise((done) => setTimeout(done, 500));
    expect(sent()).toHaveLength(2);
    const [email1] = sent();
    expect(email1?.subject).toBe("Your emergency card was opened");
    expect(email1?.text).toContain("/me/emergency/code");
    for (const secret of [token, "Zebra", me.userId]) {
      expect(JSON.stringify(sent())).not.toContain(secret);
    }
  });

  it("has a limit for each network", async () => {
    const from = "198.51.100.7";
    for (let i = 0; i < 20; i++) await open("A".repeat(43), from).expect(404);
    const { headers } = await open("A".repeat(43), from).expect(429);
    expect(Number(headers["retry-after"])).toBeGreaterThan(0);
    await open("A".repeat(43), "198.51.100.8").expect(404);
  });
});

describe("the copy for a device", () => {
  it("is the card as it is shown, and only the first one is in the activity log", async () => {
    await saved({ showName: true });
    const { body } = await send(me, "post", "/emergency/device").expect(200);
    const { body: later } = await send(me, "get", "/emergency/shown").expect(200);
    expect(later).toEqual({ ...body, hasSensitiveAllergy: false });
    expect(body.card).toEqual((await read()).card);
    const entries = await owner.auditEntry.findMany({
      where: { targetUserId: me.userId, eventType: "emergency.profile_updated" },
    });
    expect(entries.map(({ metadata }) => metadata)).toEqual([{ kind: "card" }, { kind: "device" }]);
  });
});
