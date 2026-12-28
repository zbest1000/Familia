// What a security review of families found, over HTTP: warnings for someone who joins, names
// of people who left, what a block stops, and offers to take over.

import { randomUUID } from "node:crypto";

import { LEGAL, t } from "@familia/copy";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EmailService } from "../src/email/email.service";
import { NOTIFIER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";
import { DocumentSweepService } from "../src/sweep/document-sweep.service";

import { createTestApp } from "./support/app";
import { createTestDb, type TestDb } from "./support/db";
import { comparable, familyApi, type Person, shareFamily } from "./support/families";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

const WARNING = "blocked_person_joined";

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
const { send, people, linkOf, ask, approve, block, unblock, leave, get, notices } = familyApi(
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
  vi.spyOn(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }), "add").mockResolvedValue(
    {} as never,
  );
});

/** What `me` gets, with names in place of IDs. */
async function all(me: Person, paths: string[], names: Record<string, string>) {
  const map = new Map(Object.entries(names).map(([name, id]) => [id, name]));
  return Promise.all(
    paths.map(async (path) => comparable((await send(me, "get", path)).text, map)),
  );
}

// ─── 1. A warning for whoever joins ──────────────────────────────────────

describe("someone who joins a family with a person they blocked in it", () => {
  let cara: Person;
  let rina: Person;
  let abe: Person;
  let family: string;
  let token: string;
  /** Rina and Abe know each other from here. */
  let before: string;
  beforeEach(async () => {
    const all = await people("Cara", "Rina", "Abe", "Bob");
    [cara, rina, abe] = all as [Person, Person, Person];
    before = await shareFamily(owner, all[3]?.userId ?? "", rina.userId, abe.userId);
    family = await shareFamily(owner, cara.userId);
    token = await linkOf(cara, family);
  });
  const joins = async (who: Person) => approve(cara, family, await ask(who, token)).expect(204);
  const warnings = async (who: Person) => (await notices(who)).filter((kind) => kind === WARNING);

  it("is warned when that person was let in first, while both waited", async () => {
    await block(rina, abe);
    const [hers, his] = [await ask(rina, token), await ask(abe, token)];
    await approve(cara, family, his).expect(204);
    await approve(cara, family, hers).expect(204);
    expect(await notices(rina)).toEqual(expect.arrayContaining(["joined", WARNING]));
    expect(await get(rina, `/families/${family}/people`)).toMatchObject([{ firstName: "Cara" }]);
    // The other order was never the problem: she is in it, and told when he joins.
    for (const who of [cara, abe]) expect(await warnings(who)).toEqual([]);
  });

  it("is warned when she blocked them while her own request waited", async () => {
    await joins(abe);
    const hers = await ask(rina, token);
    await block(rina, abe);
    await approve(cara, family, hers).expect(204);
    expect(await warnings(rina)).toEqual([WARNING]);
    expect(await warnings(abe)).toEqual([]);
  });

  it("gets one notice for several people, which says of which family and nothing else", async () => {
    const [cleo, dan] = (await people("Cleo", "Dan")) as [Person, Person];
    await shareFamily(owner, rina.userId, cleo.userId, dan.userId);
    for (const them of [abe, cleo, dan]) {
      await joins(them);
      await block(rina, them);
    }
    await joins(rina);
    const { notices: hers } = await get(rina, "/notices");
    const warned = hers.filter((n: { kind: string }) => n.kind === WARNING);
    expect(warned).toEqual([
      {
        id: expect.any(String),
        kind: WARNING,
        familyId: family,
        createdAt: expect.any(String),
        seenAt: null,
      },
    ]);
  });

  it("is not warned if she was in the family before, unless the person manages it", async () => {
    await joins(abe);
    await joins(rina);
    await leave(rina, family);
    await block(rina, abe);
    await joins(rina);
    expect(await warnings(rina)).toEqual([]);

    await leave(rina, family);
    await owner.family.update({ where: { id: family }, data: { creatorUserId: abe.userId } });
    await approve(abe, family, await ask(rina, token)).expect(204);
    expect(await warnings(rina)).toEqual([WARNING]);
  });

  it.each([
    ["she was the first, and he blocked back", true, true],
    ["he was the first, and she blocked back", false, false],
  ])("follows who blocked first: %s", async (_, sheIsFirst, warned) => {
    await joins(abe);
    if (sheIsFirst) await block(rina, abe);
    await block(abe, rina);
    if (!sheIsFirst) await block(rina, abe);
    // The page before she asks says the same as the notice after.
    const { body } = await send(rina, "post", "/families/preview", { token }).expect(200);
    expect(body.someoneYouBlocked).toBe(warned);
    await joins(rina);
    expect(await warnings(rina)).toEqual(warned ? [WARNING] : []);
    // He is in the family already. He is told that she joined if he was the first.
    expect(await warnings(abe)).toEqual(warned ? [] : [WARNING]);
  });

  it("is warned of him again once he, who was the first, has undone his block", async () => {
    await joins(abe);
    await block(abe, rina);
    await block(rina, abe);
    await unblock(abe, rina);
    await joins(rina);
    expect(await warnings(rina)).toEqual([WARNING]);
    expect(await warnings(abe)).toEqual([]);
  });

  it("is not warned of someone who only waits, was declined, or has left", async () => {
    await block(rina, abe);
    const his = await ask(abe, token);
    await joins(rina);
    expect(await warnings(rina)).toEqual([]);
    await approve(cara, family, his).expect(204);
    expect(await warnings(rina)).toEqual([WARNING]);
  });

  it("changes nothing that the blocked person or the manager gets", async () => {
    const seen = async (blocks: boolean) => {
      const [cara, rina, abe, bob] = (await people("Cara", "Rina", "Abe", "Bob")) as [
        Person,
        Person,
        Person,
        Person,
      ];
      const known = await shareFamily(owner, bob.userId, rina.userId, abe.userId);
      const family = await shareFamily(owner, cara.userId);
      const token = await linkOf(cara, family);
      if (blocks) await block(rina, abe);
      await approve(cara, family, await ask(abe, token)).expect(204);
      const hers = await ask(rina, token);
      const emails = vi.spyOn(app.get(EmailService, { strict: false }), "sendJoinedNotice");
      emails.mockClear();
      const answer = await approve(cara, family, hers);
      const sent = emails.mock.calls.length;
      emails.mockRestore();
      const names = {
        Cara: cara.userId,
        Rina: rina.userId,
        Abe: abe.userId,
        Bob: bob.userId,
        FAMILY: family,
        KNOWN: known,
      };
      const paths = [
        "/notices",
        "/families",
        "/audit",
        "/blocks",
        "/family/alerts/inbox",
        "/family/alerts/unread",
        "/family/alerts",
      ];
      return {
        answer: [answer.status, answer.text, Object.keys(answer.headers).sort()],
        sent,
        cara: await all(
          cara,
          [...paths, `/families/${family}/people`, `/families/${family}/requests`],
          names,
        ),
        abe: await all(abe, paths, names),
        // Rina is hidden from him, as we say. Nothing else is different.
        abeSees: (await get(abe, `/families/${family}/people`)).map(
          (p: { firstName: string }) => p.firstName,
        ),
      };
    };
    const [plain, blocked] = [await seen(false), await seen(true)];
    expect(plain.abeSees).toEqual(["Cara", "Rina"]);
    expect(blocked).toEqual({ ...plain, abeSees: ["Cara"] });
    expect(before).toBeTruthy();
  });
});

// ─── 2. The name of someone who left ─────────────────────────────────────

describe("someone who left and has a new name since", () => {
  const rename = (who: Person, firstName: string) =>
    send(who, "patch", "/account", { firstName, lastName: "Newname" }).expect(204);

  it.each(["leaves", "is removed", "withdraws"])(
    "is only seen by the old one if she %s",
    async (how) => {
      const [ada, vera, ben] = (await people("Ada", "Vera", "Ben")) as [Person, Person, Person];
      const family = await shareFamily(owner, ada.userId, vera.userId, ben.userId);
      await send(vera, "post", "/family/alerts", {
        type: "general_health_update",
        topic: "Test",
        recipientUserIds: [ben.userId],
      }).expect(201);
      if (how === "leaves") await leave(vera, family);
      if (how === "is removed") {
        await send(ada, "delete", `/families/${family}/people/${vera.userId}`).expect(204);
      }
      if (how === "withdraws") {
        const { version } = LEGAL.family_name_age;
        await owner.consentRecord.create({
          data: { userId: vera.userId, kind: "family_name_age", version },
        });
        await send(vera, "delete", "/account/consents/family_name_age").expect(204);
      }
      await rename(vera, "Nora");

      const line = { userId: vera.userId, firstName: "Vera", age: null, state: "ended" };
      const listed = await get(ben, `/families/${family}/people`);
      expect(listed.find((p: { userId: string }) => p.userId === vera.userId)).toMatchObject(line);
      await block(ben, vera);
      expect(await get(ben, "/blocks")).toMatchObject([{ firstName: "Vera", lastName: null }]);
      const everything = await Promise.all(
        [
          "/families",
          `/families/${family}/people`,
          "/families/proposed",
          "/family/relationships",
          "/family/notes",
          "/family/grants",
          "/family/alerts",
          "/family/alerts/inbox",
          "/notices",
          "/blocks",
          "/audit",
        ].flatMap((path) => [ada, ben].map(async (me) => JSON.stringify(await get(me, path)))),
      );
      expect(everything.join()).not.toMatch(/Nora|Newname/);
      // For herself it is the new one.
      expect(await get(vera, "/users/me")).toMatchObject({ firstName: "Nora" });
    },
  );
});

// ─── 4 and 5. What a block stops ─────────────────────────────────────────

describe("sharing from before there were families", () => {
  const share = (from: Person, to: Person) =>
    owner.consentGrant.create({
      data: {
        grantorUserId: from.userId,
        recipientUserId: to.userId,
        preset: "emergency",
        consentTermsVersion: "test",
        state: "active",
      },
    });
  const PATHS = [
    "/family/grants",
    "/audit",
    "/notices",
    "/family/alerts",
    "/family/alerts/inbox",
    "/family/alerts/unread",
    "/blocks",
  ];

  it("ends with a block, as if the other person had left, and nothing shows when they do leave", async () => {
    /** What Dia gets after Ben has gone from her, and after he has left for good. */
    const seen = async (blocks: boolean) => {
      const [ada, ben, dia] = (await people("Ada", "Ben", "Dia")) as [Person, Person, Person];
      const family = await shareFamily(owner, ada.userId, ben.userId, dia.userId);
      await share(ben, dia);
      await share(dia, ben);
      if (blocks) await block(ben, dia);
      else await leave(ben, family);
      const active = await owner.consentGrant.count({
        where: { state: "active", grantorUserId: { in: [ben.userId, dia.userId] } },
      });
      const names = { Ada: ada.userId, Ben: ben.userId, Dia: dia.userId, FAMILY: family };
      const first = await all(dia, PATHS, names);
      if (blocks) await leave(ben, family);
      return { active, first, then: await all(dia, PATHS, names) };
    };
    const [blocked, left] = [await seen(true), await seen(false)];
    expect(blocked.active).toBe(0);
    expect(blocked.first).toEqual(left.first);
    expect(blocked.then).toEqual(blocked.first);
    expect(blocked.first[0]).toContain('"state":"revoked"');
  });

  it("does not come back when the block is undone", async () => {
    const [ben, dia] = (await people("Ben", "Dia")) as [Person, Person];
    await shareFamily(owner, ben.userId, dia.userId);
    await share(ben, dia);
    await block(dia, ben);
    await unblock(dia, ben);
    expect(await get(ben, "/family/grants")).toMatchObject([{ state: "revoked" }]);
  });
});

describe("an alert from before a block", () => {
  const sent = async (from: Person, to: Person): Promise<string> =>
    (
      await send(from, "post", "/family/alerts", {
        type: "general_health_update",
        topic: "Test",
        recipientUserIds: [to.userId],
      }).expect(201)
    ).body.id;
  const ack = (who: Person, id: string) =>
    send(who, "post", `/family/alerts/${id}/ack`).expect(201);
  const pair = async () => {
    const [ben, dia] = (await people("Ben", "Dia")) as [Person, Person];
    await shareFamily(owner, ben.userId, dia.userId);
    return [ben, dia] as const;
  };

  it.each(["the recipient", "the sender"])(
    "read after %s blocked the other, stays unread for the sender",
    async (who) => {
      const [ben, dia] = await pair();
      const [read, unread] = [await sent(ben, dia), await sent(ben, dia)];
      await ack(dia, read);
      const before = await send(ben, "get", "/family/alerts").expect(200);
      if (who === "the recipient") await block(dia, ben);
      else await block(ben, dia);
      // Again for the first one, too: the time must not move.
      for (const id of [read, unread]) await ack(dia, id);
      expect((await send(ben, "get", "/family/alerts")).text).toBe(before.text);
      // She has read both, and has no more to do.
      const inbox = await get(dia, "/family/alerts/inbox");
      expect(inbox.map((a: { state: string }) => a.state)).toEqual([
        "acknowledged",
        "acknowledged",
      ]);
      for (const { acknowledgedAt, openedAt } of inbox) {
        expect(acknowledgedAt).toBeTruthy();
        expect(openedAt).toBeTruthy();
      }
      // Nor does it come out once the block is undone.
      await (who === "the recipient" ? unblock(dia, ben) : unblock(ben, dia));
      expect((await send(ben, "get", "/family/alerts")).text).toBe(before.text);
    },
  );
});

// ─── 2. The name of that moment goes ─────────────────────────────────────

describe("the name that someone left with", () => {
  const kept = async ({ userId }: Person) =>
    (await owner.familyMember.findMany({ where: { userId } })).map((m) => m.leftFirstName);

  it("is deleted after 30 days, and not before", async () => {
    const [ada, ben, vera] = (await people("Ada", "Ben", "Vera")) as [Person, Person, Person];
    const family = await shareFamily(owner, ada.userId, ben.userId, vera.userId);
    await owner.familyMember.updateMany({
      where: { familyId: family },
      data: { joinedAt: new Date(Date.now() - 60 * 86_400_000) },
    });
    await leave(ben, family);
    await leave(vera, family);
    const ended = (who: Person, days: number) =>
      owner.familyMember.updateMany({
        where: { userId: who.userId },
        data: { endedAt: new Date(Date.now() - days * 86_400_000) },
      });
    await ended(ben, 29.9);
    await ended(vera, 30.1);
    const sweep = app.get(DocumentSweepService, { strict: false });
    expect((await sweep.run()).namesDeleted).toBe(1);
    expect(await kept(ben)).toEqual(["Ben"]);
    expect(await kept(vera)).toEqual([null]);
    const listed = await get(ada, `/families/${family}/people`);
    expect(listed.map((p: { firstName: string }) => p.firstName)).toEqual(["Ben"]);
    // A block that is made now has none to keep.
    await block(ada, vera).expect(204);
    expect(await get(ada, "/blocks")).toMatchObject([{ userId: vera.userId, firstName: null }]);
  });

  it("goes at once when they are back, or the family closes", async () => {
    const [ada, ben] = (await people("Ada", "Ben")) as [Person, Person];
    const family = await shareFamily(owner, ada.userId, ben.userId);
    await leave(ben, family);
    expect(await kept(ben)).toEqual(["Ben"]);
    await approve(ada, family, await ask(ben, await linkOf(ada, family))).expect(204);
    expect(await kept(ben)).toEqual([null]);
    await leave(ben, family);
    await send(ada, "delete", `/families/${family}`).expect(204);
    expect(await kept(ben)).toEqual([null]);
  });
});

// ─── 6. Names with something hidden in them ──────────────────────────────

describe("a name", () => {
  const MESSAGE = t("en", "name.hidden");
  const family = (me: Person, name: string) =>
    send(me, "post", "/families", {
      name,
      accept: { family_name_age: LEGAL.family_name_age.version },
    });
  const own = (me: Person, more: object) => send(me, "patch", "/account", more);

  it.each(["Mom\u202E moc.elgoog", "An\u200Bna", "a\nb", "a\tb", "\u2066Ada\u2069"])(
    "of a person or a family can't be %j",
    async (name) => {
      const [ada] = (await people("Ada")) as [Person];
      for (const answer of [
        await family(ada, name),
        await own(ada, { firstName: name }),
        await own(ada, { lastName: name }),
      ]) {
        expect(answer.status).toBe(400);
        expect(JSON.stringify(answer.body)).toContain(MESSAGE);
      }
      expect(await get(ada, "/families")).toEqual([]);
    },
  );

  it.each(["Аnna", "علی\u200Cزاده", "👨\u200D👩\u200D👧", "O'Neill-Šimić"])(
    "can be %j",
    async (name) => {
      const [ada] = (await people("Ada")) as [Person];
      await family(ada, name).expect(201);
      await own(ada, { firstName: name, lastName: name }).expect(204);
      expect(await get(ada, "/families")).toMatchObject([{ name, creatorFirstName: name }]);
    },
  );

  it("from before that rule stays, and does not stop other changes", async () => {
    const old = "Ad\u200Ba";
    const [ada, ben] = (await people(old, "Ben")) as [Person, Person];
    const id = await shareFamily(owner, ada.userId, ben.userId);
    await owner.family.update({ where: { id }, data: { name: "a\nb" } });
    await own(ada, { lastName: "Lee" }).expect(204);
    expect(await get(ben, `/families/${id}/people`)).toMatchObject([
      { firstName: old, lastName: "Lee" },
    ]);
    expect(await get(ben, "/families")).toMatchObject([{ name: "a\nb" }]);
  });
});

// ─── 7. Creating a family again after a lost answer ──────────────────────

describe("creating a family again with the same draft", () => {
  const create = (me: Person, draftId: string, name = "Tests") =>
    send(me, "post", "/families", {
      name,
      draftId,
      accept: { family_name_age: LEGAL.family_name_age.version },
    });

  it("answers with the first one, and makes and records nothing", async () => {
    const [ada, ben] = (await people("Ada", "Ben")) as [Person, Person];
    const draftId = randomUUID();
    const first = await create(ada, draftId).expect(201);
    const log = await owner.auditEntry.count({ where: { targetUserId: ada.userId } });
    const consents = await owner.consentRecord.count({ where: { userId: ada.userId } });
    expect((await create(ada, draftId, "Other").expect(201)).body).toEqual(first.body);
    expect(await get(ada, "/families")).toMatchObject([{ id: first.body.id, name: "Tests" }]);
    expect(await owner.auditEntry.count({ where: { targetUserId: ada.userId } })).toBe(log);
    expect(await owner.consentRecord.count({ where: { userId: ada.userId } })).toBe(consents);
    // It is about one's own drafts only.
    const theirs = await create(ben, draftId).expect(201);
    expect(theirs.body.id).not.toBe(first.body.id);
    await create(ada, "not one").expect(400);
  });

  it("makes one of many at the same moment, also as the tenth", async () => {
    const [ada] = (await people("Ada")) as [Person];
    for (let i = 0; i < 9; i++) await shareFamily(owner, ada.userId);
    const draftId = randomUUID();
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => create(ada, draftId).expect(201)),
    );
    expect(new Set(answers.map(({ body }) => body.id)).size).toBe(1);
    expect(await get(ada, "/families")).toHaveLength(10);
    await create(ada, randomUUID()).expect(409, { error: "too_many_families" });
  });

  it("works for someone who has handed it over and is still in it", async () => {
    const [ada, ben] = (await people("Ada", "Ben")) as [Person, Person];
    const draftId = randomUUID();
    const { id } = (await create(ada, draftId).expect(201)).body;
    await approve(ada, id, await ask(ben, await linkOf(ada, id))).expect(204);
    await send(ada, "post", `/families/${id}/handover`, { userId: ben.userId }).expect(204);
    const [{ offerId }] = await get(ben, "/families");
    await send(ben, "post", `/families/handovers/${offerId}`, { accept: true }).expect(204);
    expect((await create(ada, draftId).expect(201)).body).toEqual({ id });
    // It is not the draft of whoever manages it now.
    expect((await create(ben, draftId).expect(201)).body.id).not.toBe(id);
  });

  it.each(["left", "closed", "withdrawn from"])("makes no new one once it is %s", async (how) => {
    const [ada] = (await people("Ada")) as [Person];
    const draftId = randomUUID();
    const { id } = (await create(ada, draftId).expect(201)).body;
    if (how === "left") await leave(ada, id);
    if (how === "closed") await send(ada, "delete", `/families/${id}`).expect(204);
    if (how === "withdrawn from") {
      await send(ada, "delete", "/account/consents/family_name_age").expect(204);
    }
    const consents = await owner.consentRecord.count({
      where: { userId: ada.userId, withdrawnAt: null },
    });
    await create(ada, draftId).expect(409, { error: "family_ended" });
    expect(await get(ada, "/families")).toEqual([]);
    // Nor does the repeat agree to anything again.
    expect(
      await owner.consentRecord.count({ where: { userId: ada.userId, withdrawnAt: null } }),
    ).toBe(consents);
  });
});

// ─── 8. An offer to take over ────────────────────────────────────────────

describe("an offer to take over a family", () => {
  const offers = async (me: Person) =>
    (await get(me, "/families")).map((f: { offeredToUserId: string | null }) => f.offeredToUserId);
  const three = async () => {
    const all = (await people("Ada", "Ben", "Cem")) as [Person, Person, Person];
    const family = await shareFamily(owner, ...all.map(({ userId }) => userId));
    const [ada, ben, cem] = all;
    const offer = (to: Person) =>
      send(ada, "post", `/families/${family}/handover`, { userId: to.userId }).expect(204);
    const answer = async (who: Person, accept: boolean) => {
      const [{ offerId }] = await get(who, "/families");
      await send(who, "post", `/families/handovers/${offerId}`, { accept }).expect(204);
    };
    return { ada, ben, cem, family, offer, answer };
  };

  it("is shown to the creator only, until it is answered", async () => {
    const { ada, ben, cem, offer, answer } = await three();
    expect(await offers(ada)).toEqual([null]);
    await offer(ben);
    expect(await offers(ada)).toEqual([ben.userId]);
    for (const other of [ben, cem]) expect(await offers(other)).toEqual([null]);
    // A later one takes its place.
    await offer(cem);
    expect(await offers(ada)).toEqual([cem.userId]);
    await answer(cem, true);
    for (const who of [ada, ben, cem]) expect(await offers(who)).toEqual([null]);
    expect(await notices(ada)).not.toContain("handover_declined");
  });

  it("ends with a no, which the creator gets a notice of, and nobody else", async () => {
    const { ada, ben, cem, family, offer, answer } = await three();
    await offer(ben);
    await answer(ben, false);
    expect(await offers(ada)).toEqual([null]);
    const { notices: list, unseen } = await get(ada, "/notices");
    expect(unseen).toBe(1);
    // It names nobody.
    expect(list).toEqual([
      {
        id: expect.any(String),
        kind: "handover_declined",
        familyId: family,
        createdAt: expect.any(String),
        seenAt: null,
      },
    ]);
    for (const other of [ben, cem]) expect(await notices(other)).not.toContain("handover_declined");
    // A new offer is the answer to the notice, which must not look like one to the new offer.
    await offer(cem);
    expect((await get(ada, "/notices")).unseen).toBe(0);
    await answer(cem, false);
    expect((await get(ada, "/notices")).unseen).toBe(1);
  });

  it("ends when it is taken back, without a word to anyone, and again it changes nothing", async () => {
    const { ada, ben, cem, family, offer, answer } = await three();
    const takeBack = (who: Person) => send(who, "delete", `/families/${family}/handover`);
    const log = async () =>
      (await owner.auditEntry.findMany({ where: { actorUserId: ada.userId } })).filter(
        ({ eventType }) => eventType === "family.handover_taken_back",
      );
    await takeBack(ada).expect(204);
    expect(await log()).toEqual([]);

    await offer(ben);
    const [{ offerId }] = await get(ben, "/families");
    for (const other of [ben, cem]) await takeBack(other).expect(404);
    expect(await offers(ada)).toEqual([ben.userId]);
    await takeBack(ada).expect(204);
    await takeBack(ada).expect(204);
    expect(await log()).toHaveLength(1);
    expect(await offers(ada)).toEqual([null]);
    expect(await get(ben, "/families")).toMatchObject([{ offerId: null, isCreator: false }]);
    for (const who of [ada, ben, cem]) expect((await get(who, "/notices")).unseen).toBe(0);
    await send(ben, "post", `/families/handovers/${offerId}`, { accept: true }).expect(404);

    // Once they have accepted, it is not this person's to take back.
    await offer(ben);
    await answer(ben, true);
    await takeBack(ada).expect(404);
    expect(await get(ben, "/families")).toMatchObject([{ isCreator: true }]);
  });

  it("asks only the last one: whoever was asked before has nothing left to read", async () => {
    const { ben, cem, offer } = await three();
    await offer(ben);
    await offer(cem);
    expect((await get(ben, "/notices")).unseen).toBe(0);
    expect((await get(cem, "/notices")).unseen).toBe(1);
  });

  it("ends when the person leaves, and the creator sees that they have left", async () => {
    const { ada, ben, family, offer } = await three();
    await offer(ben);
    await leave(ben, family);
    expect(await offers(ada)).toEqual([null]);
    expect(await notices(ada)).toEqual([]);
  });

  it.each(["the member", "the creator"])(
    "shows the creator the same if %s blocked the other",
    async (who) => {
      const PATHS = ["/families", "/notices", "/audit", "/blocks"];
      const seen = async (blocks: "before" | "after" | "never", ending: "no" | "leaves") => {
        const { ada, ben, cem, family, offer, answer } = await three();
        const names = { Ada: ada.userId, Ben: ben.userId, Cem: cem.userId, FAMILY: family };
        const blockNow = () => (who === "the member" ? block(ben, ada) : block(ada, ben));
        if (blocks === "before") await blockNow();
        await offer(ben);
        if (blocks === "after") await blockNow();
        const open = await all(ada, PATHS.slice(0, 2), names);
        if (ending === "no") await answer(ben, false);
        else await leave(ben, family);
        const paths = who === "the member" ? PATHS : PATHS.slice(0, 2);
        return { open, ended: await all(ada, paths, names) };
      };
      for (const ending of ["no", "leaves"] as const) {
        const plain = await seen("never", ending);
        expect(await seen("before", ending)).toEqual(plain);
        expect(await seen("after", ending)).toEqual(plain);
        expect(plain.open[0]).toContain('"offeredToUserId":"Ben"');
      }
    },
  );
});
