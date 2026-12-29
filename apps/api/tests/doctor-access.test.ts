// Visit shares over HTTP: what a person can let a doctor see, what the doctor gets with the link
// and the code, when they get nothing, and what becomes of what they write.

import { randomUUID } from "node:crypto";

import { sha256 } from "@familia/crypto";
import {
  MOST_DOCTOR_NOTES,
  MOST_DOCTOR_NOTES_AT_ONCE,
  MOST_OPEN_DOCTOR_SHARES,
  MOST_WRONG_DOCTOR_CODES,
  UNCHECKED_SOURCES,
} from "@familia/domain";
import { Logger } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { UserDbService } from "../src/common/user-db.service";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { type FakeSes, startFakeSes } from "./support/fake-ses";
import { sender, type TestUser } from "./support/records";

import type { DoctorNote, DoctorShareItem, DoctorView } from "@familia/domain";
import type { INestApplication } from "@nestjs/common";

const SHARES = "/doctor-shares";
const NOTES = "/doctor-shares/notes";
const NOT_FOUND = { error: "not_found" };
const originalEnv = { ...process.env };

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let me: TestUser;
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
  // One server for all, or requests at the same time would start and stop their own.
  await app.listen(0, "127.0.0.1");
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

const newPerson = () => createUser(db, `person-${(people += 1)}@example.com`);

beforeEach(async () => {
  me = await newPerson();
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await ses?.close();
  await db?.drop();
  process.env = originalEnv;
});

type Secret = { token: string; code: string };
type Made = Secret & { id: string; url: string };

let networks = 0;
/** From another network each time, because there is a limit for each. */
const newNetwork = () => `10.2.${(networks += 1) >> 8}.${networks & 255}`;
const mine = (who = me) => ({ userId: who.userId, profileId: who.profileId, source: "manual" });

const make = async (body: object, who = me): Promise<Made> => {
  const res = await send(who, "post", SHARES, body)
    .set("X-Forwarded-For", newNetwork())
    .expect(201);
  const { share, secret } = res.body as {
    share: { id: string };
    secret: { url: string; code: string };
  };
  return { id: share.id, ...secret, token: secret.url.split("#")[1] ?? "" };
};
const signedOut = (path: string, body: object, from = newNetwork()) =>
  request(app.getHttpServer()).post(path).set("X-Forwarded-For", from).send(body);
const open = ({ token, code }: Secret, from?: string) =>
  signedOut(`${SHARES}/open`, { token, code }, from);
const view = async (secret: Secret): Promise<DoctorView> =>
  ((await open(secret).expect(200)).body as { view: DoctorView }).view;
const leave = ({ token, code }: Secret, items: object[], more: object = {}) =>
  signedOut(NOTES, {
    ...{ token, code, doctorName: "Dr. Ada Test", items, draftId: randomUUID(), ...more },
  });
const inbox = async (who = me): Promise<DoctorNote[]> =>
  (await send(who, "get", NOTES).expect(200)).body as DoctorNote[];
const shares = async (who = me) => (await send(who, "get", SHARES).expect(200)).body.shares;
const entries = (eventType: string, who = me) =>
  owner.auditEntry.count({ where: { targetUserId: who.userId, eventType } });
const wrong = ({ token, code }: Secret): Secret => ({
  token,
  code: code === "000000" ? "111111" : "000000",
});
const titles = ({ sections }: DoctorView) => sections.map(({ title }) => title);

const allergy = async (more: object = {}) =>
  (
    await owner.allergy.create({
      data: { ...mine(), allergen: "Penicillin", allergyType: "drug", ...more },
    })
  ).id;
const condition = async (more: object = {}) =>
  (await owner.condition.create({ data: { ...mine(), name: "Asthma", status: "active", ...more } }))
    .id;
const labResult = async (more: object = {}) =>
  (
    await owner.labResult.create({
      data: { ...mine(), name: "Ferritin", value: "41", unit: "ng/mL", status: "final", ...more },
    })
  ).id;

describe("making one", () => {
  it("gives a link with a token in its fragment, and a code of 6 digits, for a day", async () => {
    const { url, code, id } = await make({ sections: ["allergies"] });
    expect(url).toMatch(/^https?:\/\/[^/?#]+\/d#[\w-]{43}$/);
    expect(code).toMatch(/^\d{6}$/);
    const [share] = await shares();
    expect(share).toMatchObject({
      ...{ id, sections: ["allergies"], sensitive: 0, state: "open" },
      ...{ openings: 0, lastOpenedAt: null },
    });
    const hours = (Date.parse(share.expiresAt) - Date.parse(share.createdAt)) / 3_600_000;
    expect(hours).toBe(24);
    expect(await entries("doctor_share.created")).toBe(1);
  });

  it.each([
    { sections: [] },
    { sections: ["cycle"] },
    { sections: ["documents"] },
    { sections: ["allergies"], hours: 0 },
    { sections: ["allergies"], hours: 169 },
    { sections: ["allergies"], hours: 1.5 },
    { sections: ["allergies"], userId: "someone" },
    {},
  ])("refuses %j", async (body) => {
    await send(me, "post", SHARES, body).set("X-Forwarded-For", newNetwork()).expect(400);
    expect(await shares()).toEqual([]);
  });

  it("can last 7 days, and the database allows no more", async () => {
    const { id } = await make({ sections: ["allergies"], hours: 168 });
    const row = await owner.doctorShare.findUniqueOrThrow({ where: { id } });
    const data = { expiresAt: new Date(row.expiresAt.getTime() + 3_600_000) };
    await expect(owner.doctorShare.update({ where: { id }, data })).rejects.toThrow(
      "DoctorShare_expiresAt_check",
    );
  });

  it("needs a new proof of who it is, as does showing the link again", async () => {
    const { id } = await make({ sections: ["allergies"] });
    const old = { freshAuthAt: new Date(Date.now() - 86_400_000) };
    await owner.session.updateMany({ where: { userId: me.userId }, data: old });
    for (const [path, body] of [
      [SHARES, { sections: ["allergies"] }],
      [`${SHARES}/${id}/show`, undefined],
    ] as const) {
      const res = await send(me, "post", path, body).set("X-Forwarded-For", newNetwork());
      expect([res.status, res.body.error]).toEqual([403, "fresh_auth_required"]);
    }
  });

  it("allows a few that are open at the same time", async () => {
    const first = await make({ sections: ["allergies"] });
    for (let i = 1; i < MOST_OPEN_DOCTOR_SHARES; i += 1) await make({ sections: ["allergies"] });
    const more = () =>
      send(me, "post", SHARES, { sections: ["allergies"] }).set("X-Forwarded-For", newNetwork());
    await more().expect(409, { error: "too_many_shares" });
    await send(me, "delete", `${SHARES}/${first.id}`).expect(204);
    await more().expect(201);
  });

  it("shows the same link and code again while it is open, and to nobody else", async () => {
    const { id, url, code } = await make({ sections: ["allergies"] });
    const show = (who = me) =>
      send(who, "post", `${SHARES}/${id}/show`).set("X-Forwarded-For", newNetwork());
    const { body, headers } = await show().expect(200);
    expect(body).toEqual({ url, code });
    expect(headers["cache-control"]).toContain("no-store");
    expect(await entries("doctor_share.shown")).toBe(1);
    await show(await newPerson()).expect(404, NOT_FOUND);
    await send(me, "delete", `${SHARES}/${id}`).expect(204);
    await show().expect(404, NOT_FOUND);
  });
});

describe("what the doctor sees", () => {
  it("is only the parts that were chosen, as the records are now", async () => {
    const id = await allergy({ reaction: "Hives" });
    await condition({ name: "Zebracondition" });
    await labResult({ name: "Zebraresult" });
    const secret = await make({ sections: ["allergies"] });
    await owner.allergy.update({ where: { id }, data: { reaction: "Swelling" } });
    const { headers, body } = await open(secret).expect(200);
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers["x-robots-tag"]).toBe("noindex, nofollow, noarchive");
    expect(headers["set-cookie"]).toBeUndefined();
    expect(Object.keys(body)).toEqual(["view"]);
    const text = JSON.stringify(body);
    expect(text).toContain("Penicillin");
    expect(text).toContain("Swelling");
    expect(text).not.toContain("Zebra");
    for (const internal of [me.userId, me.profileId, id]) expect(text).not.toContain(internal);
    expect(body.view.isIncomplete).toBe(true);
    expect(body.view.name).toContain("Test");
  });

  it("says nothing of a sensitive one that wasn't chosen, but that it may be incomplete", async () => {
    await allergy();
    const hidden = await allergy({ allergen: "Zebraallergen", sensitivity: "sensitive" });
    const result = await labResult({ name: "Zebraresult", sensitivity: "sensitive" });
    const sections = ["allergies", "labResults"];
    const without = await view(await make({ sections }));
    expect(JSON.stringify(without)).not.toContain("Zebra");
    expect(without.isIncomplete).toBe(true);

    const { items } = (await send(me, "get", `${SHARES}/choices`).expect(200)).body as {
      items: DoctorShareItem[];
    };
    expect(items.map(({ kind, id, name }) => [kind, id, name])).toEqual([
      ["allergy", hidden, "Zebraallergen"],
      ["labResult", result, "Zebraresult"],
    ]);
    const one = [{ kind: "allergy", id: hidden }];
    const text = JSON.stringify(await view(await make({ sections, includeSensitive: one })));
    expect(text).toContain("Zebraallergen");
    expect(text).not.toContain("Zebraresult");
    const both = [...one, { kind: "labResult", id: result }];
    const secret = await make({ sections, includeSensitive: both });
    expect(JSON.stringify(await view(secret))).toContain("Zebraresult");
    // One that becomes sensitive later was never chosen.
    await owner.allergy.updateMany({ where: mine(), data: { sensitivity: "sensitive" } });
    expect(JSON.stringify(await view(secret))).not.toContain("Penicillin");
  });

  it("leaves out what nobody has checked, and what was entered by mistake", async () => {
    for (const source of UNCHECKED_SOURCES) {
      await labResult({ name: "Zebraresult", source });
      await condition({ name: "Zebracondition", source });
    }
    await labResult({ name: "Zebramistake", status: "entered_in_error" });
    await labResult({ referenceRange: "15 to 150", flag: "Normal", notes: "Zebranote" });
    const shown = await view(await make({ sections: ["labResults", "conditions"] }));
    const text = JSON.stringify(shown);
    expect(text).not.toContain("Zebra");
    for (const part of ["Ferritin", "41 ng/mL", "15 to 150", "Normal"]) {
      expect(text).toContain(part);
    }
    const { body } = await send(me, "get", `${SHARES}/choices`).expect(200);
    expect(body.hasUnchecked).toBe(true);
  });

  it("shows notes only with that part", async () => {
    await labResult({ notes: "Zebranote" });
    const plain = await view(await make({ sections: ["labResults"] }));
    expect(JSON.stringify(plain)).not.toContain("Zebranote");
    const more = await view(await make({ sections: ["labResults", "notes"] }));
    expect(JSON.stringify(more)).toContain("Zebranote");
  });

  it("shows measurements as they were typed", async () => {
    const day = new Date().toISOString().slice(0, 10);
    for (const reading of [
      { kind: "weight", typed: { value: 70.5, unit: "kg" } },
      { kind: "blood_pressure", systolic: 118, diastolic: 76 },
    ]) {
      const sent = { reading, measuredOn: day, draftId: randomUUID() };
      await send(me, "post", "/health/measurements", sent).expect(201);
    }
    const text = JSON.stringify(await view(await make({ sections: ["measurements"] })));
    expect(text).toContain("70.5 kg");
    expect(text).toContain("118 over 76");
  });

  it("counts the check-ins of the last 30 days, without what was written in them", async () => {
    const { userId, profileId } = me;
    const checkIn = (daysAgo: number, more: object) => ({
      ...{ userId, profileId, cadence: "daily" },
      ...{ scoredAt: new Date(Date.now() - daysAgo * 86_400_000), freeText: "Zebratext", ...more },
    });
    await owner.checkIn.createMany({
      data: [checkIn(1, { pain: 3 }), checkIn(2, { pain: 6 }), checkIn(45, { pain: 9 })],
    });
    const text = JSON.stringify(await view(await make({ sections: ["checkIns"] })));
    expect(text).toContain("lowest 3 of 10, highest 6 of 10");
    expect(text).not.toContain("Zebra");
  });

  describe("on another day where the person is", () => {
    afterEach(() => void vi.useRealTimers());

    /** Opens it when it is `now` for the API. The database still has the real time. */
    const viewAt = async (now: string, secret: Secret) => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
      const shown = await view(secret);
      vi.useRealTimers();
      return shown;
    };

    it.each([
      // 14 hours ahead: it is November 21 there.
      ["Pacific/Kiritimati", "2026-11-20T11:00:00Z", "2026-10-22T10:00:00Z"],
      // Still November 19 there, and an hour was put back on November 1.
      ["America/Los_Angeles", "2026-11-20T07:30:00Z", "2026-10-21T07:00:00Z"],
      // An hour was put forward on March 8.
      ["America/Los_Angeles", "2026-03-20T06:30:00Z", "2026-02-18T08:00:00Z"],
      // The day itself on which it was put back, in its 25th hour.
      ["America/Los_Angeles", "2026-11-02T07:59:00Z", "2026-10-03T07:00:00Z"],
      // As in UTC, if we don't know it.
      ["Mars/Olympus", "2026-11-20T23:59:00Z", "2026-10-22T00:00:00Z"],
      [null, "2026-11-20T00:00:00Z", "2026-10-22T00:00:00Z"],
    ])("counts 30 days in %s at %s, from %s on", async (timezone, now, first) => {
      const { userId, profileId } = me;
      await owner.user.update({ where: { id: userId }, data: { timezone } });
      const at = (moment: number, pain: number) => ({
        ...{ userId, profileId, cadence: "daily", scoredAt: new Date(moment), pain },
      });
      const start = Date.parse(first);
      await owner.checkIn.createMany({
        data: [at(start - 1, 9), at(start, 2), at(Date.parse(now) - 1000, 5)],
      });
      const shown = await viewAt(now, await make({ sections: ["checkIns"] }));
      const text = JSON.stringify(shown);
      expect(text).toContain("lowest 2 of 10, highest 5 of 10");
      expect(text).toContain("Check-ins on 2 of 30 days.");
    });

    it.each([
      ["Pacific/Kiritimati", "10 weeks and 1 day today"],
      ["America/Los_Angeles", "9 weeks and 6 days today"],
      ["Mars/Olympus", "10 weeks today"],
    ])("counts the weeks of a pregnancy in %s", async (timezone, weeks) => {
      const { userId } = me;
      await owner.user.update({ where: { id: userId }, data: { timezone } });
      // 280 days are 40 weeks, so on November 20 there are 210 left.
      const basisDate = new Date(Date.UTC(2026, 10, 20 + 210));
      await owner.pregnancy.create({ data: { userId, basis: "due_date", basisDate } });
      // 2 hours too early in Los Angeles for the 20th, and in Kiritimati it is the 21st.
      const secret = await make({ sections: ["pregnancy"] });
      const hour = timezone === "America/Los_Angeles" ? "06" : "11";
      const shown = await viewAt(`2026-11-20T${hour}:00:00Z`, secret);
      expect(JSON.stringify(shown).toLowerCase()).toContain(weeks);
    });
  });

  it("says how long it is still open", async () => {
    const { openForMs } = await view(await make({ sections: ["allergies"], hours: 2 }));
    expect(openForMs).toBeGreaterThan(7_100_000);
    expect(openForMs).toBeLessThanOrEqual(7_200_000);
  });

  it("shows of a pregnancy only the check-ins that were marked, and names it only if chosen", async () => {
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000);
    await owner.pregnancy.create({
      data: {
        ...{ userId: me.userId, basis: "due_date", basisDate: day(-100) },
        checkIns: {
          create: [
            { day: day(2), pain: 4, note: "Told note", tellDoctor: true },
            { day: day(3), note: "Zebranote", tellDoctor: false },
          ],
        },
      },
    });
    const plain = await view(await make({ sections: ["pregnancy"] }));
    const text = JSON.stringify(plain);
    expect(text).toContain("Check-ins that the patient marked for you");
    expect(text).toContain("Pain: 4 out of 10");
    // What they wrote is a note, as on a record.
    expect(text).not.toContain("Told note");
    expect(text).not.toContain("Zebra");
    expect(plain.isIncomplete).toBe(true);
    const withNotes = await view(await make({ sections: ["pregnancy", "notes"] }));
    expect(JSON.stringify(withNotes)).toContain("Told note");
    expect(JSON.stringify(withNotes)).not.toContain("Zebra");
    const others = await view(await make({ sections: ["allergies"] }));
    expect(JSON.stringify(others)).not.toMatch(/pregnan|check-in/i);
  });

  it("puts all that is left out in one list at the end", async () => {
    const shown = await view(await make({ sections: ["allergies"] }));
    expect(titles(shown).at(-1)).toBe("Left out by the patient");
    expect(shown.sections).toHaveLength(2);
  });

  it("is in the activity log each time, by nobody we know", async () => {
    const secret = await make({ sections: ["allergies"] });
    await view(secret);
    await view(secret);
    const where = { targetUserId: me.userId, eventType: "doctor_share.opened" };
    const opened = await owner.auditEntry.findMany({ where });
    expect(opened).toHaveLength(2);
    expect(opened[0]).toMatchObject({ actorUserId: null, metadata: {}, subjectId: secret.id });
    expect((await shares())[0]).toMatchObject({ openings: 2, lastOpenedAt: expect.any(String) });
  });
});

describe("when it opens nothing", () => {
  /** Both ways in answer in the same way. */
  const isClosed = async (secret: Secret) => {
    await open(secret).expect(404, NOT_FOUND);
    await leave(secret, [{ kind: "note", text: "Too late" }]).expect(404, NOT_FOUND);
    expect(
      await owner.doctorNote.count({ where: { content: { path: ["text"], equals: "Too late" } } }),
    ).toBe(0);
  };

  it("is for a wrong code, or a link that never was", async () => {
    const secret = await make({ sections: ["allergies"] });
    await open(wrong(secret)).expect(404, NOT_FOUND);
    await open({ token: "A".repeat(43), code: secret.code }).expect(404, NOT_FOUND);
    // The code of another share doesn't fit.
    const other = await make({ sections: ["allergies"] }, await newPerson());
    if (other.code !== secret.code) {
      await open({ token: secret.token, code: other.code }).expect(404, NOT_FOUND);
    }
    await open(secret).expect(200);
    // As people type it.
    const { token, code } = secret;
    await open({ token, code: `${code.slice(0, 3)} ${code.slice(3)}` }).expect(200);
  });

  it("is after its time, on the server's clock", async () => {
    const secret = await make({ sections: ["allergies"] });
    const { id } = secret;
    const past = { createdAt: new Date(Date.now() - 7_200_000), expiresAt: new Date() };
    await owner.doctorShare.update({ where: { id }, data: past });
    await isClosed(secret);
    expect((await shares())[0].state).toBe("expired");
    await send(me, "post", `${SHARES}/${id}/show`).expect(404, NOT_FOUND);
  });

  it("is at once when its person ends it, and their secret goes too", async () => {
    const secret = await make({ sections: ["allergies"] });
    await open(secret).expect(200);
    await send(me, "delete", `${SHARES}/${secret.id}`).expect(204);
    await isClosed(secret);
    const row = await owner.doctorShare.findUniqueOrThrow({ where: { id: secret.id } });
    expect(row.secretEnc).toBeNull();
    // Again, it changes nothing.
    await send(me, "delete", `${SHARES}/${secret.id}`).expect(204);
    expect(await entries("doctor_share.ended")).toBe(1);
  });

  it("is ended by nobody else", async () => {
    const secret = await make({ sections: ["allergies"] });
    await send(await newPerson(), "delete", `${SHARES}/${secret.id}`).expect(404, NOT_FOUND);
    await open(secret).expect(200);
  });

  it("is for good after 5 wrong codes, also with the right one", async () => {
    const secret = await make({ sections: ["allergies"] });
    const half = Math.floor(MOST_WRONG_DOCTOR_CODES / 2);
    for (let i = 0; i < MOST_WRONG_DOCTOR_CODES; i += 1) {
      // Counted for both ways in together.
      const answer =
        i < half ? open(wrong(secret)) : leave(wrong(secret), [{ kind: "note", text: "x" }]);
      await answer.expect(404, NOT_FOUND);
    }
    await isClosed(secret);
    expect((await shares())[0].state).toBe("locked");
    expect(await entries("doctor_share.locked")).toBe(1);
    expect(await entries("doctor_share.opened")).toBe(0);
  });

  it("counts wrong codes that come at the same time", async () => {
    const secret = await make({ sections: ["allergies"] });
    await Promise.all(Array.from({ length: 8 }, () => open(wrong(secret)).expect(404)));
    await isClosed(secret);
    expect(await entries("doctor_share.locked")).toBe(1);
  });

  it("starts counting again after the right code", async () => {
    const secret = await make({ sections: ["allergies"] });
    for (let round = 0; round < 2; round += 1) {
      for (let i = 1; i < MOST_WRONG_DOCTOR_CODES; i += 1) await open(wrong(secret)).expect(404);
      await open(secret).expect(200);
    }
  });

  it("limits how often one network can try", async () => {
    const from = newNetwork();
    const nothing = { token: "A".repeat(43), code: "123456" };
    const answers = new Set<number>();
    for (let i = 0; i < 22; i += 1) answers.add((await open(nothing, from)).status);
    expect([...answers]).toEqual([404, 429]);
  });

  it.each(["restricted", "withdrawn", "deleted"])("is while the account is %s", async (why) => {
    const secret = await make({ sections: ["allergies"] });
    const where = { id: me.userId };
    if (why === "restricted") {
      await owner.user.update({ where, data: { restrictedReason: "country_closed" } });
    } else if (why === "deleted") {
      await owner.user.update({ where, data: { deletedAt: new Date() } });
    } else {
      const which = { userId: me.userId, kind: "health_data" };
      await owner.consentRecord.updateMany({ where: which, data: { withdrawnAt: new Date() } });
    }
    await isClosed(secret);
    expect(await entries("doctor_share.opened")).toBe(0);
  });

  it("is when the account is gone, with all that a doctor wrote", async () => {
    const secret = await make({ sections: ["allergies"] });
    await leave(secret, [{ kind: "note", text: "Hello" }]).expect(204);
    await owner.user.delete({ where: { id: me.userId } });
    await isClosed(secret);
    expect(await owner.doctorNote.count({ where: { shareId: secret.id } })).toBe(0);
  });
});

describe("the secret", () => {
  it("is in no log, audit entry or plain column", async () => {
    await allergy({ allergen: "Zebrapenicillin" });
    logged.length = 0;
    const secret = await make({ sections: ["allergies"] });
    const { token, code } = secret;
    await open(secret).expect(200);
    await leave(secret, [{ kind: "note", text: "Zebranote" }]).expect(204);
    await open({ token: `${token}x`, code }).expect(400);
    const real = vi.spyOn(app.get(UserDbService), "asNobody");
    real.mockRejectedValue(new Error(`can't open ${token} ${code} Zebra`));
    await open(secret).expect(500);
    await leave(secret, [{ kind: "note", text: "Zebranote" }]).expect(500);
    real.mockRestore();
    const rows = await owner.doctorShare.findMany({ where: { userId: me.userId } });
    expect(rows[0]).toMatchObject({
      tokenHash: sha256(token),
      codeHash: sha256(`${token}.${code}`),
    });
    const audit = await owner.auditEntry.findMany({ where: { targetUserId: me.userId } });
    expect(logged.join("\n")).toContain("request failed");
    for (const text of [JSON.stringify(rows), JSON.stringify(audit), logged.join("\n")]) {
      expect(text).not.toContain(token);
      expect(text).not.toContain(`"${code}"`);
      expect(text).not.toContain("Zebra");
    }
    expect(logged.join("\n")).not.toContain(sha256(token));
    expect(JSON.stringify(audit)).not.toContain("Ada Test");
  });

  it("is taken only from the body", async () => {
    const { token, code } = await make({ sections: ["allergies"] });
    await signedOut(`${SHARES}/open?token=${token}&code=${code}`, {}).expect(400);
    expect(await entries("doctor_share.opened")).toBe(0);
  });
});

const DAY = new Date().toISOString().slice(0, 10);
const SUGGESTIONS = [
  { kind: "condition", name: "Iron deficiency", notes: "Seen today" },
  {
    ...{ kind: "medication", name: "Ferrous sulfate", doseText: "325 mg" },
    ...{ frequencyText: "Once a day", reason: "Iron" },
  },
  { kind: "allergy", allergen: "Latex", allergyType: "environment", severity: "mild" },
  {
    ...{ kind: "measurement", measuredOn: DAY },
    reading: { kind: "blood_pressure", systolic: 121, diastolic: 79 },
  },
  {
    ...{ kind: "appointment", visitType: "specialist", startTimePrecision: "time" },
    ...{ startTime: "2031-02-03T09:30:00-05:00", facilityName: "Clinic", reason: "Control" },
  },
];

describe("what the doctor writes", () => {
  it("waits for its person, and changes none of their records", async () => {
    const secret = await make({ sections: ["allergies"] });
    await leave(secret, [{ kind: "note", text: "Rest well." }, ...SUGGESTIONS]).expect(204);
    const { body } = await send(me, "get", SHARES).expect(200);
    expect(body.waiting).toBe(6);
    const notes = await inbox();
    expect(notes.map(({ kind, state }) => [kind, state])).toEqual(
      ["note", ...SUGGESTIONS.map(({ kind }) => kind)].map((kind) => [kind, "waiting"]),
    );
    expect(notes[0]).toMatchObject({
      ...{ doctorName: "Dr. Ada Test", recordId: null },
      content: { kind: "note", text: "Rest well." },
    });
    const where = { userId: me.userId };
    for (const count of [
      owner.condition.count({ where }),
      owner.medication.count({ where }),
      owner.allergy.count({ where }),
      owner.measurement.count({ where }),
      owner.encounter.count({ where }),
    ]) {
      expect(await count).toBe(0);
    }
    expect(await entries("doctor_note.received")).toBe(notes.length);
    expect(await inbox(await newPerson())).toEqual([]);
  });

  it("becomes a record that says who wrote it, once, when its person accepts it", async () => {
    const secret = await make({ sections: ["allergies"] });
    await leave(secret, SUGGESTIONS).expect(204);
    for (const { id, kind } of await inbox()) {
      const accept = () =>
        send(me, "post", `${NOTES}/${id}/accept`, { sensitive: true }).expect(200);
      const { body } = await accept();
      expect(body).toMatchObject({ state: "added", content: null, recordId: expect.any(String) });
      expect((await accept()).body).toEqual(body);
      const paths = new Map([
        ["condition", "conditions"],
        ["medication", "medications"],
        ["allergy", "allergies"],
        ["measurement", "measurements"],
        ["appointment", "visits"],
      ]);
      const record = (await send(me, "get", `/health/${paths.get(kind)}/${body.recordId}`)).body;
      expect(record.source).toBe("clinician_reported");
      if (kind !== "measurement") expect(record.sensitivity).toBe("sensitive");
      if (kind === "medication") expect(JSON.stringify(record)).toContain("325");
      if (kind === "appointment") {
        expect(record).toMatchObject({
          ...{ status: "planned", type: "specialist", providerName: "Dr. Ada Test" },
          startTime: "2031-02-03T09:30:00.000-05:00",
        });
      }
      await send(me, "get", `${SHARES}/records/${body.recordId}`).expect(200, {
        doctorName: "Dr. Ada Test",
      });
      // The record stays when the entry in the inbox goes.
      if (kind === "allergy") {
        await send(me, "delete", `${NOTES}/${id}`).expect(204);
        await send(me, "get", `${SHARES}/records/${body.recordId}`).expect(404, NOT_FOUND);
      }
    }
    const where = { userId: me.userId };
    expect(await owner.condition.count({ where })).toBe(1);
    expect(await owner.allergy.count({ where })).toBe(1);
    expect(await owner.encounter.count({ where })).toBe(1);
    expect(await entries("doctor_note.accepted")).toBe(SUGGESTIONS.length);
  });

  it("says so when its person changes a measurement that a doctor wrote", async () => {
    const secret = await make({ sections: ["measurements", "notes"] });
    await leave(secret, [SUGGESTIONS[3] ?? {}]).expect(204);
    const [note] = await inbox();
    const { body } = await send(me, "post", `${NOTES}/${note?.id}/accept`).expect(200);
    const path = `/health/measurements/${body.recordId}`;
    const reading = { kind: "blood_pressure", systolic: 121, diastolic: 79 };
    // Saving it as it is changes nothing.
    const same = (await send(me, "patch", path, { reading }).expect(200)).body;
    expect(same).toMatchObject({ source: "clinician_reported", changedByUser: false });
    const before = JSON.stringify(await view(secret));
    expect(before).toContain("written by a clinician, not verified");
    expect(before).not.toContain("changed by the patient");

    const other = { reading: { ...reading, systolic: 111 } };
    const changed = (await send(me, "patch", path, other).expect(200)).body;
    expect(changed).toMatchObject({ source: "clinician_reported", changedByUser: true });
    expect((await send(me, "get", "/health/measurements").expect(200)).body).toEqual([changed]);
    const after = JSON.stringify(await view(secret));
    expect(after).toContain("111 over 79");
    expect(after).toContain('"written by a clinician, not verified","changed by the patient"');
    // One of their own is theirs, also after a change.
    const own = { reading, measuredOn: DAY, draftId: randomUUID() };
    const { id } = (await send(me, "post", "/health/measurements", own).expect(201)).body;
    const mineNow = await send(me, "patch", `/health/measurements/${id}`, other).expect(200);
    expect(mineNow.body).toMatchObject({ source: "manual", changedByUser: false });
  });

  it("can be kept as a note, or dismissed for good", async () => {
    const secret = await make({ sections: ["allergies"] });
    const texts = [
      { kind: "note", text: "Keep" },
      { kind: "note", text: "Drop" },
    ];
    await leave(secret, texts).expect(204);
    const [keep, drop] = await inbox();
    await send(me, "post", `${NOTES}/${keep?.id}/accept`).expect(200);
    await send(me, "delete", `${NOTES}/${drop?.id}`).expect(204);
    const left = await inbox();
    expect(left).toMatchObject([{ state: "kept", content: { text: "Keep" }, recordId: null }]);
    await send(me, "delete", `${NOTES}/${drop?.id}`).expect(404, NOT_FOUND);
    expect(await entries("doctor_note.dismissed")).toBe(1);
  });

  it("can't be read, accepted or dismissed by someone else", async () => {
    const secret = await make({ sections: ["allergies"] });
    await leave(secret, SUGGESTIONS.slice(0, 1)).expect(204);
    const [note] = await inbox();
    const other = await newPerson();
    await send(other, "post", `${NOTES}/${note?.id}/accept`).expect(404, NOT_FOUND);
    await send(other, "delete", `${NOTES}/${note?.id}`).expect(404, NOT_FOUND);
    expect(await inbox()).toHaveLength(1);
  });

  it("is saved once if it is sent again, also after it was dismissed", async () => {
    const secret = await make({ sections: ["allergies"] });
    const again = () =>
      leave(secret, [{ kind: "note", text: "Once" }], {
        draftId: "0f0e0d0c-0b0a-4908-8706-050403020100",
      });
    await again().expect(204);
    await again().expect(204);
    const [note, ...more] = await inbox();
    expect(more).toEqual([]);
    await send(me, "delete", `${NOTES}/${note?.id}`).expect(204);
    await again().expect(204);
    expect(await inbox()).toEqual([]);
  });

  it("has a limit for each share, which dismissing doesn't lift", async () => {
    const secret = await make({ sections: ["allergies"] });
    const many = Array.from({ length: MOST_DOCTOR_NOTES_AT_ONCE }, () => ({
      ...{ kind: "note", text: "x" },
    }));
    for (let i = 0; i < MOST_DOCTOR_NOTES / many.length; i += 1) {
      await leave(secret, many).expect(204);
    }
    const [note] = await inbox();
    await send(me, "delete", `${NOTES}/${note?.id}`).expect(204);
    await leave(secret, many.slice(0, 1)).expect(409, { error: "too_many_notes" });
    await leave(secret, [...many, ...many]).expect(400);
  });

  it.each([
    [{ kind: "note", text: "  " }],
    [{ kind: "insurance", text: "x" }],
    [{ kind: "condition", name: "x", status: "resolved" }],
    [{ kind: "measurement", measuredOn: DAY, reading: { kind: "heart_rate", perMinute: 9999 } }],
    [
      {
        ...{ kind: "appointment", visitType: "specialist" },
        ...{ startTime: "2031-02-03T09:30:00-05:00", startTimePrecision: "day" },
      },
    ],
  ])("refuses %j while the doctor can still correct it", async (item) => {
    const secret = await make({ sections: ["allergies"] });
    await leave(secret, [item]).expect(400);
    await leave(secret, [{ kind: "note", text: "x" }], { doctorName: " " }).expect(400);
    expect(await inbox()).toEqual([]);
  });

  it("can be added only by the function, also with the app's own role", async () => {
    const { id: shareId } = await make({ sections: ["allergies"] });
    const data = {
      ...{ userId: me.userId, shareId, draftId: randomUUID(), place: 1 },
      ...{ doctorName: "x", kind: "note", content: { kind: "note", text: "x" } },
    };
    const users = app.get(UserDbService);
    await expect(users.run(me.userId, (tx) => tx.doctorNote.create({ data }))).rejects.toThrow(
      "permission denied",
    );
    const nobody = await users.asNobody(
      (tx) => tx.$queryRaw<unknown[]>`SELECT * FROM "DoctorShare"`,
    );
    expect(nobody).toEqual([]);
    await expect(
      users.asNobody(
        (tx) => tx.$queryRaw`SELECT * FROM app.doctor_share_of('a', 'b', '{}', '{}', 'x')`,
      ),
    ).rejects.toThrow("permission denied");
  });
});
