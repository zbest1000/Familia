// How many alerts one person can send, that they always say who from, and that sending the
// same one again after a lost answer makes no second one.

import { randomUUID } from "node:crypto";

import { ALERT_LIMITS } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTIFIER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, type TestDb } from "./support/db";
import { familyApi, type Person, shareFamily } from "./support/families";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";
import type { MockInstance } from "vitest";

const HOUR = 3_600_000;

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let jobs: MockInstance;
const { send, people, block, leave, get } = familyApi(
  () => app,
  () => db,
  () => owner,
);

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

beforeEach(() => {
  jobs = vi
    .spyOn(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }), "add")
    .mockResolvedValue({} as never);
  jobs.mockClear();
});

const ordinary = "general_health_update";
const alert = (from: Person, to: Person[], more: object = {}) =>
  send(from, "post", "/family/alerts", {
    type: ordinary,
    topic: "Test",
    recipientUserIds: to.map(({ userId }) => userId),
    ...more,
  });
/** Alerts as if they had been sent this long ago. */
async function earlier(
  from: Person,
  to: Person[],
  count: number,
  hoursAgo: number,
  type = ordinary,
) {
  for (let i = 0; i < count; i++) {
    const at = new Date(Date.now() - hoursAgo * HOUR);
    await owner.alert.create({
      data: {
        senderUserId: from.userId,
        type,
        topic: `Earlier ${i}`,
        disclosureMode: "identified",
        state: "sent",
        contentHash: "x",
        createdAt: at,
        sentAt: at,
        recipients: {
          create: to.map(({ userId }) => ({
            recipientUserId: userId,
            relationshipClass: "general_family",
            messageVariantKey: "x",
            renderedMessage: "x",
            renderedMessageHash: "x",
            state: "delivered",
          })),
        },
      },
    });
  }
}
const family = async (...names: string[]) => {
  const all = await people(...names);
  await shareFamily(owner, ...all.map(({ userId }) => userId));
  return all as [Person, Person, Person, ...Person[]];
};

describe("an alert", () => {
  it.each(["anonymous", "relationship_only", "partial"])("is refused as '%s'", async (mode) => {
    const [ada, ben] = await family("Ada", "Ben");
    const refused = await alert(ada, [ben], { disclosureMode: mode });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toBe("validation_error");
    expect(await get(ben, "/family/alerts/inbox")).toEqual([]);
  });

  it("has the sender's name, also if nothing is said about that", async () => {
    const [ada, ben] = await family("Ada", "Ben");
    await alert(ada, [ben]).expect(201);
    await alert(ada, [ben], { disclosureMode: "identified" }).expect(201);
    const inbox = await get(ben, "/family/alerts/inbox");
    expect(inbox).toHaveLength(2);
    for (const one of inbox) {
      expect(one).toMatchObject({ disclosureMode: "identified" });
      expect(one.renderedMessage).toMatch(/^Ada /);
    }
  });
});

describe("the limit on alerts", () => {
  const { perPerson, perSender } = ALERT_LIMITS;

  it("is for each person that someone writes to, and says when they can again", async () => {
    const [ada, ben, cem] = await family("Ada", "Ben", "Cem");
    await earlier(ada, [ben], 1, 20);
    await earlier(ada, [ben], perPerson.ordinary - 2, 10);
    await alert(ada, [ben]).expect(201);
    const refused = await alert(ada, [ben, cem]);
    expect(refused.status).toBe(409);
    expect(refused.body).toEqual({
      error: "too_many_alerts",
      message: expect.stringMatching(/in about 4 hours/),
      nextAt: expect.any(String),
      recipientUserIds: [ben.userId],
    });
    const wait = new Date(refused.body.nextAt).getTime() - Date.now();
    expect(Math.abs(wait - 4 * HOUR)).toBeLessThan(60_000);
    // Nobody would be left, so it doesn't say to leave someone out.
    const all = await alert(ada, [ben]).expect(409);
    expect(all.body.message).toMatch(/^Everyone you chose .* in about 4 hours\.$/);
    // Nothing was sent, to nobody, and the others can still get it.
    expect(await get(cem, "/family/alerts/inbox")).toEqual([]);
    await alert(ada, [cem]).expect(201);
    // Nor does it hold up anyone else.
    await alert(cem, [ben]).expect(201);
  });

  it("is for all together, however many people get each", async () => {
    const [ada, ben, cem] = await family("Ada", "Ben", "Cem");
    await earlier(ada, [ben], perSender.ordinary, 23);
    const refused = await alert(ada, [cem]).expect(409);
    // Nobody in particular: leaving someone out does not help.
    expect(refused.body).toMatchObject({ error: "too_many_alerts", recipientUserIds: [] });
    expect(refused.body.message).toMatch(/in about 1 hour/);
  });

  it("is over a day later", async () => {
    const [ada, ben] = await family("Ada", "Ben");
    await earlier(ada, [ben], perSender.ordinary, 24.1);
    await alert(ada, [ben]).expect(201);
  });

  it("leaves room for something urgent, and not without end", async () => {
    const [ada, ben, cem, dia] = await family("Ada", "Ben", "Cem", "Dia");
    await earlier(ada, [ben], perSender.ordinary, 1);
    const urgent = { type: "emergency" };
    for (let i = 0; i < perPerson.emergency; i++) await alert(ada, [ben], urgent).expect(201);
    const refused = await alert(ada, [ben], urgent).expect(409);
    expect(refused.body).toMatchObject({ recipientUserIds: [ben.userId] });
    await earlier(ada, [cem], perSender.emergency - perPerson.emergency, 1, "emergency");
    const last = await alert(ada, [dia as Person], urgent).expect(409);
    expect(last.body).toMatchObject({ recipientUserIds: [] });
  });

  it.each([ordinary, "emergency"])("holds when many are sent at once: %s", async (type) => {
    const [ada, ben] = await family("Ada", "Ben");
    const kind = type === ordinary ? "ordinary" : "emergency";
    // eslint-disable-next-line security/detect-object-injection -- one of two names
    const most = perPerson[kind];
    const answers = await Promise.all(
      Array.from({ length: 12 }, () => alert(ada, [ben], { type }).then((r) => r.status)),
    );
    expect(answers.filter((status) => status === 201)).toHaveLength(most);
    expect(answers.filter((status) => status === 409)).toHaveLength(12 - most);
    expect(await get(ben, "/family/alerts/inbox")).toHaveLength(most);
  });

  it("says the same to someone who is muted, and to someone who is not", async () => {
    const seen = [];
    for (const muted of [false, true]) {
      const [ada, ben] = await family("Ada", "Ben");
      await send(ben, "put", `/families/people/${ada.userId}/mute`, { muted }).expect(204);
      const answers = [];
      for (let i = 0; i <= perPerson.ordinary; i++) {
        const { status, body } = await alert(ada, [ben]);
        answers.push([status, body.error, body.message, body.recipientUserIds?.length]);
      }
      seen.push(answers);
    }
    expect(seen[0]?.at(-1)?.[0]).toBe(409);
    expect(seen[1]).toEqual(seen[0]);
  });

  it("says the same about someone who blocked the sender as about someone who left", async () => {
    const seen = [];
    for (const blocks of [true, false]) {
      const all = await family("Ada", "Ben", "Cem");
      const [ada, ben, cem] = all;
      await earlier(ada, [ben], perPerson.ordinary, 1);
      const { id } = await owner.family.findFirstOrThrow({ where: { creatorUserId: ada.userId } });
      if (blocks) await block(ben, ada);
      else await leave(ben, id);
      const answers = [await alert(ada, [ben]), await alert(ada, [ben, cem])];
      seen.push(
        answers.map(({ status, body }) => [
          status,
          body.error,
          String(body.message).replace(ben.userId, "BEN"),
          body.skipped?.map((s: { error: string }) => s.error),
        ]),
      );
    }
    expect(seen[0]).toEqual(seen[1]);
    expect(seen[0]?.map(([status]) => status)).toEqual([403, 201]);
  });
});

describe("the inbox", () => {
  it("keeps what one person sent, however much another one sends", async () => {
    const [ada, ben, cem] = await family("Ada", "Ben", "Cem");
    await earlier(cem, [ben], 1, 70, "emergency");
    await earlier(cem, [ben], 1, 60);
    // From before there were limits.
    await earlier(ada, [ben], 60, 30);
    await earlier(ada, [ben], 60, 29, "emergency");
    const inbox = (await get(ben, "/family/alerts/inbox")) as { type: string; sentAt: string }[];
    const old = new Date(Date.now() - 50 * HOUR).toISOString();
    expect(inbox.filter(({ sentAt }) => sentAt < old).map(({ type }) => type)).toEqual([
      "update",
      "emergency",
    ]);
    expect(inbox.length).toBeLessThanOrEqual(2 + 2 * ALERT_LIMITS.shownFromEach);
    // Newest first, whoever sent them.
    const times = inbox.map(({ sentAt }) => sentAt);
    expect(times).toEqual([...times].sort().reverse());
  });

  it("does not tell who sent an old anonymous alert by what goes when they send more", async () => {
    const [ada, ben] = await family("Ada", "Ben");
    await earlier(ada, [ben], 3, 100);
    await owner.alert.updateMany({
      where: { senderUserId: ada.userId },
      data: { disclosureMode: "anonymous" },
    });
    const anonymous = async () =>
      (await get(ben, "/family/alerts/inbox")).filter(
        (a: { disclosureMode: string }) => a.disclosureMode === "anonymous",
      );
    const before = await anonymous();
    expect(before).toHaveLength(3);
    await earlier(ada, [ben], 60, 30);
    expect(await anonymous()).toEqual(before);
  });
});

describe("the number of unread alerts", () => {
  const unread = (me: Person) => get(me, "/family/alerts/unread");

  it("is that of the inbox, with nothing about what they say", async () => {
    const [ada, ben, cem] = await family("Ada", "Ben", "Cem");
    expect(await unread(ben)).toEqual({ unread: 0, urgent: false });
    await alert(ada, [ben]).expect(201);
    await alert(cem, [ben]).expect(201);
    expect(await unread(ben)).toEqual({ unread: 2, urgent: false });
    const { body: urgent } = await alert(ada, [ben], { type: "emergency" }).expect(201);
    expect(await unread(ben)).toEqual({ unread: 3, urgent: true });
    // Of nobody else.
    for (const other of [ada, cem]) expect(await unread(other)).toMatchObject({ unread: 0 });

    await send(ben, "post", `/family/alerts/${urgent.id}/ack`).expect(201);
    expect(await unread(ben)).toEqual({ unread: 2, urgent: false });
    for (const { alertId } of await get(ben, "/family/alerts/inbox")) {
      await send(ben, "post", `/family/alerts/${alertId}/ack`).expect(201);
    }
    expect(await unread(ben)).toEqual({ unread: 0, urgent: false });
  });

  it("leaves out what the inbox leaves out", async () => {
    const [ada, ben, cem] = await family("Ada", "Ben", "Cem");
    await send(ben, "put", `/families/people/${ada.userId}/mute`, { muted: true }).expect(204);
    await alert(ada, [ben], { type: "emergency" }).expect(201);
    expect(await unread(ben)).toEqual({ unread: 0, urgent: false });
    // What came before a block is still in the inbox, and counts until it is read.
    const { body: before } = await alert(cem, [ben]).expect(201);
    await block(ben, cem);
    expect(await get(ben, "/family/alerts/inbox")).toHaveLength(1);
    expect(await unread(ben)).toEqual({ unread: 1, urgent: false });
    await send(ben, "post", `/family/alerts/${before.id}/ack`).expect(201);
    expect(await unread(ben)).toEqual({ unread: 0, urgent: false });
    // More than the inbox shows would never reach zero.
    await earlier(ada, [cem], ALERT_LIMITS.shownFromEach + 5, 30);
    expect((await unread(cem)).unread).toBe((await get(cem, "/family/alerts/inbox")).length);
  });
});

describe("sending an alert again with the same draft", () => {
  it("answers as the first time, and sends nothing", async () => {
    const [ada, ben, cem] = await family("Ada", "Ben", "Cem");
    const [stranger] = await people("Sam");
    const draftId = randomUUID();
    const to = [ben, stranger as Person];
    const first = await alert(ada, to, { draftId }).expect(201);
    expect(jobs).toHaveBeenCalledTimes(1);
    const before = [await get(ben, "/family/alerts/inbox"), await get(ben, "/audit")];
    const log = await owner.auditEntry.count({ where: { targetUserId: ada.userId } });

    const again = await alert(ada, to, { draftId }).expect(201);
    expect(first.body.repeated).toBe(false);
    expect(again.body).toEqual({ ...first.body, repeated: true });
    // Not changed either, whatever comes with it.
    const other = await alert(ada, [cem], { draftId, topic: "Other", type: "emergency" });
    expect(other.status).toBe(201);
    expect(other.body).toMatchObject({ id: first.body.id, recipients: first.body.recipients });
    expect([await get(ben, "/family/alerts/inbox"), await get(ben, "/audit")]).toEqual(before);
    expect(await get(cem, "/family/alerts/inbox")).toEqual([]);
    expect(await owner.auditEntry.count({ where: { targetUserId: ada.userId } })).toBe(log);
    expect(jobs).toHaveBeenCalledTimes(1);
  });

  it("makes one of many at the same moment", async () => {
    const [ada, ben] = await family("Ada", "Ben");
    const draftId = randomUUID();
    const answers = await Promise.all(
      Array.from({ length: 8 }, () => alert(ada, [ben], { draftId }).expect(201)),
    );
    expect(new Set(answers.map(({ body }) => body.id)).size).toBe(1);
    expect(answers.filter(({ body }) => !body.repeated)).toHaveLength(1);
    expect(await get(ben, "/family/alerts/inbox")).toHaveLength(1);
    expect(jobs).toHaveBeenCalledTimes(1);
  });

  it("works once the limit is used up, and after the family has ended", async () => {
    const [ada, ben] = await family("Ada", "Ben");
    const draftId = randomUUID();
    const first = await alert(ada, [ben], { draftId }).expect(201);
    const repeat = { ...first.body, repeated: true };
    await earlier(ada, [ben], ALERT_LIMITS.perSender.ordinary, 1);
    await alert(ada, [ben]).expect(409);
    expect((await alert(ada, [ben], { draftId }).expect(201)).body).toEqual(repeat);
    await block(ben, ada);
    expect((await alert(ada, [ben], { draftId }).expect(201)).body).toEqual(repeat);
  });

  it("is about one's own drafts only, and one that failed can be sent", async () => {
    const [ada, ben, cem] = await family("Ada", "Ben", "Cem");
    const [stranger] = await people("Sam");
    const draftId = randomUUID();
    await alert(ada, [stranger as Person], { draftId }).expect(403);
    const mine = await alert(ada, [ben], { draftId }).expect(201);
    const theirs = await alert(cem, [ben], { draftId }).expect(201);
    expect(theirs.body.id).not.toBe(mine.body.id);
    await alert(ada, [ben], { draftId: "not one" }).expect(400);
  });
});
