// How two people in a family are related, muting, and what both do to alerts, over HTTP.

import { randomInt, randomUUID } from "node:crypto";

import { PrismaClient } from "@prisma/client";
import request, { type Response } from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AlertsService } from "../src/family/alerts.service";
import { FamiliesService } from "../src/family/families.service";
import { PeopleService } from "../src/family/people.service";
import { NOTIFIER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { comparable, shareFamily } from "./support/families";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

type Person = Awaited<ReturnType<typeof createUser>>;
type Method = "get" | "post" | "put" | "delete";

const NOT_FOUND = { error: "not_found" };
const NOTHING_SAID = {
  mine: { type: null, biologicalLink: null },
  theirs: null,
  suggested: null,
  muted: false,
};

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;

beforeAll(async () => {
  process.env.TRUSTED_PROXY_HOPS = "1";
  db = await createTestDb();
  app = await createTestApp(db);
  // Otherwise each request starts and stops the server, also under those sent at the same time.
  await app.listen(0, "127.0.0.1");
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  delete process.env.TRUSTED_PROXY_HOPS;
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

const queue = () => vi.mocked(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }).add);
beforeEach(() => {
  // No jobs: another worker on this Redis server must not pick them up.
  vi.spyOn(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }), "add").mockResolvedValue(
    {} as never,
  );
  queue().mockClear();
});

async function person(firstName: string): Promise<Person> {
  const user = await createUser(db, `${randomUUID()}@example.com`);
  await owner.user.update({ where: { id: user.userId }, data: { firstName } });
  return user;
}

/** From a new address each time, so that no rate limit applies. */
const send = (me: Person, method: Method, path: string, body?: object) =>
  request(app.getHttpServer())
    // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
    [method](path)
    .set("X-Forwarded-For", `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`)
    .set("Authorization", `Bearer ${me.bearer}`)
    .send(body);

const about = (me: Person, them: { userId: string }) =>
  send(me, "get", `/families/people/${them.userId}`);
const say = (me: Person, them: { userId: string }, answer: object) =>
  send(me, "put", `/families/people/${them.userId}/relationship`, answer);
const mute = (me: Person, them: { userId: string }, muted = true) =>
  send(me, "put", `/families/people/${them.userId}/mute`, { muted });
const block = (me: Person, them: { userId: string }) =>
  send(me, "post", "/blocks", { userId: them.userId });
const alert = (me: Person, them: { userId: string }[], more: object = {}) =>
  send(me, "post", "/family/alerts", {
    type: "general_health_update",
    topic: "Checkup",
    recipientUserIds: them.map(({ userId }) => userId),
    ...more,
  });
const inbox = async (me: Person) =>
  (await send(me, "get", "/family/alerts/inbox").expect(200)).body as {
    alertId: string;
    renderedMessage: string;
  }[];
const log = async (me: Person) =>
  (await send(me, "get", "/audit").expect(200)).body.items as {
    eventType: string;
    subjectId: string;
    metadata: object;
  }[];

const rowsBetween = (a: Person, b: Person) => {
  const both = { in: [a.userId, b.userId] };
  return owner.familyRelationship.findMany({ where: { userId: both, relatedUserId: both } });
};

/** Two people in one family. */
async function pair() {
  const [ada, ben] = [await person("Ada"), await person("Ben")];
  return { ada, ben, family: await shareFamily(owner, ada.userId, ben.userId) };
}

const seen = ({ status, text }: Response) => ({ status, text: comparable(text) });

describe("how two people are related", () => {
  it("is each one's own answer, and the other gets the type and a suggestion", async () => {
    const { ada, ben } = await pair();
    expect((await about(ada, ben).expect(200)).body).toEqual(NOTHING_SAID);

    await say(ada, ben, { type: "parent", biologicalLink: true }).expect(204);
    expect((await about(ada, ben).expect(200)).body).toEqual({
      ...NOTHING_SAID,
      mine: { type: "parent", biologicalLink: true },
    });
    expect((await about(ben, ada).expect(200)).body).toEqual({
      ...NOTHING_SAID,
      theirs: "parent",
      suggested: "child",
    });
    // The suggestion is not saved.
    expect(await rowsBetween(ada, ben)).toHaveLength(1);

    await say(ben, ada, { type: "adopted_child" }).expect(204);
    expect((await about(ada, ben).expect(200)).body).toEqual({
      mine: { type: "parent", biologicalLink: true },
      theirs: "adopted_child",
      suggested: "adoptive_parent",
      muted: false,
    });
  });

  it("can be changed, unknown, not for saying, or taken back", async () => {
    const { ada, ben } = await pair();
    await say(ada, ben, { type: "sibling", biologicalLink: false }).expect(204);
    // Leaving out the private answer keeps it, and null takes it back.
    await say(ada, ben, { type: "half_sibling" }).expect(204);
    expect((await about(ada, ben)).body.mine).toEqual({
      type: "half_sibling",
      biologicalLink: false,
    });
    await say(ada, ben, { type: "not_sure", biologicalLink: null }).expect(204);
    expect((await about(ada, ben)).body.mine).toEqual({ type: "not_sure", biologicalLink: null });
    expect((await about(ben, ada)).body).toMatchObject({ theirs: "not_sure", suggested: null });

    // Four different answers. That someone would rather not say is not for the other person.
    await say(ada, ben, { type: "not_said" }).expect(204);
    expect((await about(ada, ben)).body.mine.type).toBe("not_said");
    expect((await about(ben, ada)).body).toEqual(NOTHING_SAID);
    expect(await rowsBetween(ada, ben)).toHaveLength(1);

    await say(ada, ben, { type: "custom", biologicalLink: true }).expect(204);
    expect((await about(ben, ada)).body).toMatchObject({ theirs: "custom", suggested: null });
    await say(ada, ben, { type: null }).expect(204);
    expect((await about(ada, ben)).body).toEqual(NOTHING_SAID);
    expect(await rowsBetween(ada, ben)).toEqual([]);
  });

  it("is refused if it is no answer, and nothing is saved", async () => {
    const { ada, ben } = await pair();
    for (const wrong of [
      {},
      { type: "enemy" },
      { biologicalLink: true },
      { type: "parent", biologicalLink: "yes" },
      { type: "parent", muted: true },
      // Taking the answer back takes back all of it.
      { type: null, biologicalLink: true },
    ]) {
      expect((await say(ada, ben, wrong)).status, JSON.stringify(wrong)).toBe(400);
    }
    await send(ada, "put", `/families/people/${ben.userId}/mute`, { muted: "yes" }).expect(400);
    expect(await rowsBetween(ada, ben)).toEqual([]);
  });

  it("replaces all answers from before there was one for each person", async () => {
    const { ada, ben } = await pair();
    const old = { userId: ada.userId, relatedUserId: ben.userId };
    await owner.familyRelationship.createMany({
      data: [
        { ...old, type: "cousin", biologicalLink: true, updatedAt: new Date(1000) },
        { ...old, type: "caregiver", biologicalLink: false, updatedAt: new Date(2000) },
      ],
    });
    expect((await about(ada, ben)).body.mine).toEqual({ type: "caregiver", biologicalLink: false });
    await say(ada, ben, { type: "cousin" }).expect(204);
    expect(await rowsBetween(ada, ben)).toMatchObject([{ type: "cousin", biologicalLink: false }]);
  });

  it("never shows the other person what someone said about blood", async () => {
    const views: unknown[] = [];
    for (const biologicalLink of [true, false, null, undefined]) {
      const { ada, ben } = await pair();
      await say(ben, ada, { type: "sibling", biologicalLink }).expect(204);
      const all = [
        await about(ada, ben),
        await say(ada, ben, { type: "sibling", biologicalLink: false }),
        await about(ada, ben),
        await mute(ada, ben),
        await alert(ada, [ben], { type: "hereditary_risk", topic: "BRCA1" }),
        await send(ada, "get", "/family/alerts"),
        await send(ada, "get", "/family/relationships"),
        await alert(ben, [ada], { type: "hereditary_risk", topic: "BRCA1" }),
        await say(ada, ben, { type: null }),
      ];
      views.push(all.map(seen));
      expect((await log(ben)).map((entry) => JSON.stringify(entry)).join()).not.toMatch(
        /blood|bio/,
      );
    }
    for (const view of views) expect(view).toEqual(views[0]);
  });

  it("is audited in one's own log, without who or what", async () => {
    const { ada, ben } = await pair();
    await say(ada, ben, { type: "parent" }).expect(204);
    await mute(ada, ben).expect(204);
    const entries = await log(ada);
    expect(entries.map((e) => e.eventType).sort()).toEqual([
      "family.alerts_setting_changed",
      "family.relationship_changed",
    ]);
    for (const { subjectId, metadata } of entries) {
      expect([subjectId, metadata]).toEqual([ada.userId, {}]);
    }
    expect(await log(ben)).toEqual([]);
  });
});

describe("someone who is not connected with me now", () => {
  it("gets the same answer as someone who does not exist, for all of it", async () => {
    const { ada, ben, family } = await pair();
    const [stranger, left, blocked, blocker] = [
      await person("Sam"),
      await person("Lea"),
      await person("Bob"),
      await person("Bea"),
    ];
    const others = [left, blocked, blocker];
    await shareFamily(owner, ben.userId, ada.userId, ...others.map((p) => p.userId));
    // Only the old way.
    await owner.familyRelationship.createMany({
      data: [
        { userId: ada.userId, relatedUserId: stranger.userId, type: "cousin" },
        { userId: stranger.userId, relatedUserId: ada.userId, type: "cousin" },
      ],
    });
    await owner.familyMember.updateMany({
      where: { userId: left.userId },
      data: { state: "ended", endedAt: new Date() },
    });
    await block(ada, blocked).expect(204);
    await block(blocker, ada).expect(204);
    // The creator of a family sees the name of someone with a block, and no more.
    await owner.familyMember.create({
      data: { familyId: family, userId: blocker.userId, state: "member", joinedAt: new Date() },
    });

    const before = await owner.familyRelationship.count();
    for (const them of [{ userId: randomUUID() }, stranger, left, blocked, blocker, ada]) {
      await about(ada, them).expect(404, NOT_FOUND);
      await say(ada, them, { type: "cousin" }).expect(404, NOT_FOUND);
      await say(ada, them, { type: null }).expect(404, NOT_FOUND);
      await mute(ada, them).expect(404, NOT_FOUND);
      await mute(ada, them, false).expect(404, NOT_FOUND);
    }
    expect(await owner.familyRelationship.count()).toBe(before);
    expect((await log(ada)).map((e) => e.eventType)).toEqual(["family.person_blocked"]);
    await about(ada, ben).expect(200);
  });
});

describe("the words of an alert", () => {
  const words = async (from: Person, to: Person, more: object = {}) => {
    const { body } = await alert(from, [to], more).expect(201);
    return (await inbox(to)).find(({ alertId }) => alertId === body.id)?.renderedMessage;
  };
  const byRelationship = { type: "emergency", disclosureMode: "relationship_only" };

  it("name a relationship only when both said the same, from then on", async () => {
    const { ada, ben } = await pair();
    const general = "A family member marked this as urgent.";
    expect(await words(ada, ben, byRelationship)).toBe(general);

    await say(ada, ben, { type: "child" }).expect(204);
    expect(await words(ada, ben, byRelationship)).toBe(general);
    expect(await words(ben, ada, byRelationship)).toBe(general);

    // Not the inverse of "child".
    await say(ben, ada, { type: "step_parent" }).expect(204);
    expect(await words(ada, ben, byRelationship)).toBe(general);

    await say(ben, ada, { type: "parent" }).expect(204);
    expect(await words(ada, ben, byRelationship)).toBe("Your parent marked this as urgent.");
    expect(await words(ben, ada, byRelationship)).toBe("Your child marked this as urgent.");

    const old = await inbox(ben);
    await say(ben, ada, { type: null }).expect(204);
    expect(await inbox(ben)).toEqual(old);
    expect(await words(ada, ben, byRelationship)).toBe(general);
  });

  it.each(["not_sure", "not_said", "custom"])("name none when both said %s", async (type) => {
    const { ada, ben } = await pair();
    await say(ada, ben, { type }).expect(204);
    await say(ben, ada, { type }).expect(204);
    expect(await words(ada, ben, byRelationship)).toBe("A family member marked this as urgent.");
  });

  it("are for a spouse or a caregiver only when both said so", async () => {
    const { ada, ben } = await pair();
    const general = "Ada shared a health update they'd like you to know about.";
    await say(ada, ben, { type: "spouse" }).expect(204);
    expect(await words(ada, ben)).toBe(general);
    await say(ben, ada, { type: "spouse" }).expect(204);
    expect(await words(ada, ben)).not.toBe(general);
  });
});

describe("who can be alerted", () => {
  it("is everyone in my families, without any answer", async () => {
    const { ada, ben } = await pair();
    const { body } = await alert(ada, [ben]).expect(201);
    expect(body).toMatchObject({ recipients: [{ recipientUserId: ben.userId }], skipped: [] });
    expect(await inbox(ben)).toMatchObject([{ alertId: body.id }]);
    await alert(ben, [ada]).expect(201);
  });

  it("is nobody else: not a stranger, nor someone connected only by an old invite", async () => {
    const { ada, ben } = await pair();
    const [old, stranger] = [await person("Old"), await person("Sam")];
    await owner.familyRelationship.createMany({
      data: [
        { userId: ada.userId, relatedUserId: old.userId, type: "cousin" },
        { userId: old.userId, relatedUserId: ada.userId, type: "cousin" },
      ],
    });
    const [toOld, toStranger] = [await alert(ada, [old]), await alert(ada, [stranger])];
    expect(toOld.status).toBe(403);
    expect(seen(toOld)).toEqual(seen(toStranger));
    expect(await inbox(old)).toEqual([]);
    const { body } = await alert(ada, [ben, old]).expect(201);
    expect(body.recipients).toEqual([{ recipientUserId: ben.userId }]);
  });
});

describe("muting someone", () => {
  it("needs no answer about how they are related, and shows only to who did it", async () => {
    const { ada, ben } = await pair();
    await mute(ben, ada).expect(204);
    expect((await about(ben, ada)).body).toEqual({ ...NOTHING_SAID, muted: true });
    expect((await about(ada, ben)).body).toEqual(NOTHING_SAID);
    expect((await send(ben, "get", "/family/relationships")).body).toEqual([]);

    // An answer comes and goes without it.
    await say(ben, ada, { type: "cousin", biologicalLink: true }).expect(204);
    await say(ben, ada, { type: null }).expect(204);
    expect((await about(ben, ada)).body).toEqual({ ...NOTHING_SAID, muted: true });
    expect(await rowsBetween(ada, ben)).toHaveLength(1);
    await mute(ben, ada, false).expect(204);
    expect((await about(ben, ada)).body).toEqual(NOTHING_SAID);
    expect(await rowsBetween(ada, ben)).toEqual([]);
  });

  it("keeps their alerts away for good, and the sender can't tell", async () => {
    const views = [];
    for (const muted of [true, false]) {
      const { ada, ben } = await pair();
      const cem = await person("Cem");
      await shareFamily(owner, ada.userId, ben.userId, cem.userId);
      await alert(ada, [ben], { topic: "Earlier" }).expect(201);
      await mute(ben, ada, muted).expect(204);
      queue().mockClear();
      const sent = [await alert(ada, [ben, cem]), await alert(ada, [ben], { type: "emergency" })];
      const everything = [
        ...sent,
        await send(ada, "get", "/family/alerts"),
        await about(ada, ben),
        await send(ada, "get", "/family/relationships"),
        await send(ada, "get", "/audit"),
      ];
      views.push(everything.map(seen));

      const pushed = queue().mock.calls.map(([, data]) => data.recipientUserId as string);
      const arrived = (await log(ben)).filter((e) => e.eventType === "alert.delivered").length;
      expect([pushed.filter((id) => id === ben.userId).length, arrived]).toEqual(
        muted ? [0, 1] : [2, 3],
      );
      expect(await inbox(ben)).toHaveLength(muted ? 1 : 3);
      expect(await inbox(cem)).toHaveLength(1);

      // Whoever learns its ID can't acknowledge it either, as the sender would see that.
      const ack = await send(ben, "post", `/family/alerts/${sent[0]?.body.id}/ack`);
      expect(ack.status).toBe(muted ? 404 : 201);
      const { body: list } = await send(ada, "get", "/family/alerts").expect(200);
      expect(JSON.stringify(list).includes('acknowledged"')).toBe(!muted);

      // Only what comes from now on.
      await mute(ben, ada, false).expect(204);
      expect(await inbox(ben)).toHaveLength(muted ? 1 : 3);
      const { body } = await alert(ada, [ben], { topic: "Later" }).expect(201);
      expect((await inbox(ben))[0]?.alertId).toBe(body.id);
    }
    expect(views[0]).toEqual(views[1]);
  });

  it("does not keep my own alerts from them", async () => {
    const { ada, ben } = await pair();
    await mute(ben, ada).expect(204);
    await alert(ben, [ada]).expect(201);
    expect(await inbox(ada)).toHaveLength(1);
  });

  it("can't be undone by the other person, on the old family page", async () => {
    const { ada, ben } = await pair();
    await say(ada, ben, { type: "cousin" }).expect(204);
    await say(ben, ada, { type: "cousin", biologicalLink: true }).expect(204);
    await mute(ben, ada).expect(204);
    const [mine] = (await send(ada, "get", "/family/relationships").expect(200)).body;
    await send(ada, "delete", `/family/relationships/${mine.id}`).expect(200);
    expect((await about(ben, ada)).body).toEqual({ ...NOTHING_SAID, muted: true });
    await alert(ada, [ben]).expect(201);
    expect(await inbox(ben)).toEqual([]);
  });

  it("does not show on the old family page of the other person", async () => {
    const { ada, ben } = await pair();
    await say(ada, ben, { type: "cousin" }).expect(204);
    const page = async () => seen(await send(ada, "get", "/family/relationships").expect(200));
    const before = await page();
    expect(before.text).toContain("Ben");
    await mute(ben, ada).expect(204);
    expect(await page()).toEqual(before);
  });
});

describe("when two people no longer share a family", () => {
  it("their answers and muting go with the last one, and a block stays", async () => {
    const { ada, ben, family } = await pair();
    const second = await shareFamily(owner, ada.userId, ben.userId);
    await say(ada, ben, { type: "sibling", biologicalLink: true }).expect(204);
    await say(ben, ada, { type: "sibling" }).expect(204);
    await mute(ben, ada).expect(204);
    await send(ben, "delete", `/families/${family}/me`).expect(204);
    expect((await about(ben, ada)).body).toMatchObject({ theirs: "sibling", muted: true });
    await send(ben, "delete", `/families/${second}/me`).expect(204);
    expect(await rowsBetween(ada, ben)).toEqual([]);

    await shareFamily(owner, ada.userId, ben.userId);
    expect((await about(ben, ada)).body).toEqual(NOTHING_SAID);
    // With what Ada had said about blood.
    expect((await about(ada, ben)).body).toEqual(NOTHING_SAID);
    await alert(ada, [ben]).expect(201);
    expect(await inbox(ben)).toHaveLength(1);

    const again = await shareFamily(owner, ada.userId, ben.userId);
    await block(ben, ada).expect(204);
    await owner.familyMember.updateMany({
      where: { userId: ben.userId, familyId: { not: again } },
      data: { state: "ended", endedAt: new Date() },
    });
    await send(ben, "delete", `/families/${again}/me`).expect(204);
    await shareFamily(owner, ada.userId, ben.userId);
    await about(ada, ben).expect(404, NOT_FOUND);
    expect((await send(ben, "get", "/blocks").expect(200)).body).toMatchObject([
      { userId: ada.userId },
    ]);
  });

  it("nothing is left of what either says or sends at that moment", async () => {
    const [people, families, alerts] = [
      app.get(PeopleService, { strict: false }),
      app.get(FamiliesService, { strict: false }),
      app.get(AlertsService, { strict: false }),
    ];
    const outcomes = new Set<string>();
    for (let round = 0; round < 20; round++) {
      const { ada, ben, family } = await pair();
      const meta = (p: Person) => ({ userId: p.userId, clientIp: null });
      const note = (what: string, done: Promise<unknown>) =>
        done.then(
          () => void outcomes.add(`${what} done`),
          (err: { status?: number }) => void outcomes.add(`${what} ${err.status}`),
        );
      await Promise.all([
        note("say", people.setRelationship(ben.userId, { type: "cousin" }, meta(ada))),
        note("mute", people.setMuted(ben.userId, true, meta(ada))),
        note("leave", families.leaveFamily(family, meta(ben))),
        note("say", people.setRelationship(ada.userId, { type: "cousin" }, meta(ben))),
        note(
          "alert",
          alerts.send(
            {
              type: "emergency",
              topic: "Test",
              recipientUserIds: [ben.userId],
              disclosureMode: "identified",
            },
            { actorUserId: ada.userId },
          ),
        ),
      ]);
      expect(await rowsBetween(ada, ben)).toEqual([]);
    }
    const allowed = ["say done", "say 404", "mute done", "mute 404", "leave done"];
    expect(allowed.concat("alert done", "alert 403")).toEqual(
      expect.arrayContaining([...outcomes]),
    );
  });
});

it("limits every route that writes", async () => {
  const id = randomUUID();
  for (const [method, path] of [
    ["put", `/families/people/${id}/relationship`],
    ["put", `/families/people/${id}/mute`],
    ["post", "/blocks"],
    ["delete", `/blocks/${id}`],
  ] as const) {
    const statuses = [];
    for (let i = 0; i <= 30; i++) {
      const http = request(app.getHttpServer());
      // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
      const res = await http[method](path).set("X-Forwarded-For", "192.0.2.93");
      statuses.push(res.status);
    }
    expect(statuses, path).toEqual([...Array(30).fill(401), 429]);
  }
});
