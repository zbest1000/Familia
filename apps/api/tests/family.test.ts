// The family flows over HTTP, with the restricted database users.

import { Prisma, PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { UserDbService } from "../src/common/user-db.service";
import { AlertsService } from "../src/family/alerts.service";
import { FamiliesService } from "../src/family/families.service";
import { NOTIFIER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb, waitUntilBlocked } from "./support/db";
import { shareFamily } from "./support/families";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

type TestUser = Awaited<ReturnType<typeof createUser>>;

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let sender: TestUser;
let relative: TestUser;

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  sender = await createUser(db, "sender@example.com");
  relative = await createUser(db, "relative@example.com");
  await owner.familyRelationship.createMany({
    data: [
      { userId: sender.userId, relatedUserId: relative.userId, type: "cousin" },
      { userId: relative.userId, relatedUserId: sender.userId, type: "cousin" },
    ],
  });
  await shareFamily(owner, sender.userId, relative.userId);
});

beforeEach(() => {
  // No jobs: another worker on this Redis server must not pick them up.
  vi.spyOn(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }), "add").mockResolvedValue(
    {} as never,
  );
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

function as(user: TestUser, method: "get" | "post" | "delete", path: string) {
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
  return request(app.getHttpServer())[method](path).set("Authorization", `Bearer ${user.bearer}`);
}

it("sends an alert that the recipient can read and acknowledge", async () => {
  const alert = {
    type: "general_health_update",
    topic: "Zebrafever",
    recipientUserIds: [relative.userId],
  };
  const sent = await as(sender, "post", "/family/alerts").send(alert).expect(201);
  const inbox = await as(relative, "get", "/family/alerts/inbox").expect(200);
  expect(inbox.body).toEqual([expect.objectContaining({ alertId: sent.body.id })]);
  await as(relative, "post", `/family/alerts/${sent.body.id}/ack`).expect(201);

  const entries = await owner.auditEntry.findMany({ where: { subjectId: sent.body.id } });
  expect(entries.map((e) => e.eventType).sort()).toEqual([
    "alert.acknowledged",
    "alert.approved",
    "alert.created",
    "alert.delivered",
    "alert.previewed",
    "alert.sent",
  ]);
  const metadata = JSON.stringify(entries.map((e) => e.metadata));
  expect(metadata).not.toContain("Zebrafever");
  expect(metadata).not.toContain("health_update");
});

it("reports an alert as sent when the push queue is down", async () => {
  const queue = app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false });
  vi.mocked(queue.add).mockRejectedValueOnce(new Error("queue down"));
  await as(sender, "post", "/family/alerts")
    .send({
      type: "general_health_update",
      topic: "Checkup",
      recipientUserIds: [relative.userId],
    })
    .expect(201);
});

describe("a push message about an alert", () => {
  let third: TestUser;
  const recipientIds = () => [relative.userId, third.userId];

  beforeAll(async () => {
    third = await createUser(db, "third@example.com");
    await owner.familyRelationship.createMany({
      data: [
        { userId: sender.userId, relatedUserId: third.userId, type: "cousin" },
        { userId: third.userId, relatedUserId: sender.userId, type: "cousin" },
      ],
    });
    await shareFamily(owner, sender.userId, third.userId);
  });

  const withdraw = (user: TestUser) =>
    owner.consentRecord.updateMany({
      where: { userId: user.userId, kind: "health_data" },
      data: { withdrawnAt: new Date() },
    });
  const restrict = (user: TestUser) =>
    owner.user.update({ where: { id: user.userId }, data: { restrictedReason: "under_18" } });
  afterEach(async () => {
    await owner.consentRecord.updateMany({ data: { withdrawnAt: null } });
    await owner.user.updateMany({ data: { restrictedReason: null } });
  });

  const send = (recipientUserIds: string[]) =>
    as(sender, "post", "/family/alerts").send({
      type: "general_health_update",
      topic: "Checkup",
      recipientUserIds,
    });
  /** Who got one since the last call. */
  function pushedTo(): string[] {
    const { mock } = vi.mocked(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }).add);
    return mock.calls
      .splice(0)
      .map(([, data]) => data.recipientUserId as string)
      .sort();
  }
  beforeEach(() => void pushedTo());

  it.each([
    ["withdrew", withdraw],
    ["is restricted", restrict],
  ])("goes to nobody who %s, and the sender can't tell", async (_, change) => {
    const ready = await send(recipientIds()).expect(201);
    expect(pushedTo()).toEqual(recipientIds().sort());
    await change(third);
    const notReady = await send(recipientIds()).expect(201);
    expect(pushedTo()).toEqual([relative.userId]);

    // The same answer, the same list and the same activity, apart from IDs and times.
    const shape = (body: object) => ({ ...body, id: "", sentAt: "" });
    expect(shape(notReady.body)).toEqual(shape(ready.body));
    const { body: sent } = await as(sender, "get", "/family/alerts").expect(200);
    const listed = (id: string) => sent.find((alert: { id: string }) => alert.id === id);
    const { id: _a, sentAt: _b, createdAt: _c, ...before } = listed(ready.body.id);
    expect(listed(notReady.body.id)).toMatchObject(before);
    const audit = async (subjectId: string) =>
      (await owner.auditEntry.findMany({ where: { subjectId } }))
        .map(({ eventType, metadata }) => JSON.stringify([eventType, metadata]))
        .sort();
    expect(await audit(notReady.body.id)).toEqual(await audit(ready.body.id));
  });

  it("does not make the sender wait, which would show that there is one", async () => {
    const queue = app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false });
    // As while Redis is down.
    vi.mocked(queue.add).mockReturnValue(new Promise(() => {}));
    const start = Date.now();
    await send([third.userId]).expect(201);
    expect(Date.now() - start).toBeLessThan(2_000);
    expect(pushedTo()).toEqual([third.userId]);
  });
});

describe("an alert while the other person leaves the family", () => {
  const alertTo = (from: TestUser, to: TestUser) =>
    as(from, "post", "/family/alerts").send({
      type: "general_health_update",
      topic: "Zebrafever",
      recipientUserIds: [to.userId],
    });
  const refusal = ({ userId }: TestUser) =>
    `no deliverable recipients (skipped: ${userId}:no_relationship)`;
  const familyOf = async ({ userId }: TestUser) =>
    (await owner.familyMember.findFirstOrThrow({ where: { userId } })).familyId;

  it("is refused as at any other time", async () => {
    const [one, two] = await pair("remove-first", ["cousin", "cousin"]);
    const family = await familyOf(two);
    // They left, but the change is not saved yet when the alert is sent.
    const { sent } = await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${two.userId}, true)`;
      await tx.$queryRaw`SELECT app.leave_family(${family})`;
      const sent = alertTo(one, two).then((res) => res);
      await waitUntilBlocked(owner, 1);
      return { sent };
    });
    const during = await sent;
    expect([during.status, during.body.message]).toEqual([403, refusal(two)]);
    const after = await alertTo(one, two);
    expect(after.body).toEqual(during.body);
    expect(await owner.alert.count({ where: { senderUserId: one.userId } })).toBe(0);
  });

  it("is sent or refused, whichever comes first", async () => {
    // Without a limit on requests: what is tested here is the database.
    const families = app.get(FamiliesService, { strict: false });
    const alerts = app.get(AlertsService, { strict: false });
    const dto = { type: "general_health_update", topic: "Zebrafever" } as const;
    const outcomes: string[] = [];
    for (let round = 0; round < 25; round++) {
      const [one, two] = await pair(`race-${round}`, ["cousin", "cousin"]);
      const family = await familyOf(two);
      const send = () =>
        alerts
          .send(
            { ...dto, recipientUserIds: [two.userId], disclosureMode: "identified" },
            { actorUserId: one.userId },
          )
          .then(
            () => "sent",
            (err: Error) => (err.message === refusal(two) ? "refused" : err.message),
          );
      const [, ...sent] = await Promise.all([
        families.leaveFamily(family, { userId: two.userId, clientIp: null }),
        send(),
        send(),
        send(),
      ]);
      outcomes.push(...sent);
    }
    expect(outcomes.filter((outcome) => outcome !== "sent" && outcome !== "refused")).toEqual([]);
    expect(outcomes).toContain("refused");
  });
});

/** Two new people. With `types`, in a family: what the second is to the first, and back. */
async function pair(name: string, types?: [string, string], blood: [boolean?, boolean?] = []) {
  const one = await createUser(db, `${name}-one@example.com`);
  const two = await createUser(db, `${name}-two@example.com`);
  if (types) {
    await shareFamily(owner, one.userId, two.userId);
    await owner.familyRelationship.createMany({
      data: [
        {
          userId: one.userId,
          relatedUserId: two.userId,
          type: types[0],
          biologicalLink: blood[0] ?? null,
        },
        {
          userId: two.userId,
          relatedUserId: one.userId,
          type: types[1],
          biologicalLink: blood[1] ?? null,
        },
      ],
    });
  }
  return [one, two] as const;
}

const rename = (user: TestUser, firstName: string, lastName: string | null = null) =>
  owner.user.update({ where: { id: user.userId }, data: { firstName, lastName } });

describe("the words of an alert", () => {
  async function send(from: TestUser, to: TestUser, more: object = {}) {
    const alert = { type: "general_health_update", topic: "Checkup", ...more };
    return as(from, "post", "/family/alerts").send({ ...alert, recipientUserIds: [to.userId] });
  }
  async function message(from: TestUser, to: TestUser, more: object = {}): Promise<string> {
    expect((await send(from, to, more)).status).toBe(201);
    const inbox = await as(to, "get", "/family/alerts/inbox").expect(200);
    return inbox.body[0].renderedMessage;
  }

  it("always say who it is from, even without a name", async () => {
    const [one, two] = await pair("nameless", ["cousin", "cousin"]);
    await rename(one, "  ");
    expect(await message(one, two)).toMatch(/^A family member shared/);
    await rename(one, " Ada ", " ");
    expect(await message(one, two)).toMatch(/^Ada shared/);
    expect(await message(one, two, { disclosureMode: "partial" })).toMatch(/^A family member /);
  });

  it("call the sender what they are to the recipient, not the other way round", async () => {
    const [one, two] = await pair("direction", ["parent", "child"]);
    const more = { type: "emergency", disclosureMode: "relationship_only" };
    expect(await message(one, two, more)).toMatch(/^Your child /);
    expect(await message(two, one, more)).toMatch(/^Your parent /);
  });

  it("do not stop someone whose name is also a medical word", async () => {
    const [one, two] = await pair("lynch", ["cousin", "cousin"]);
    await rename(one, "Ada", "Lynch");
    expect(await message(one, two)).toMatch(/^Ada Lynch shared/);
  });

  const hereditary = { type: "hereditary_risk", topic: "BRCA1" };
  const KINDS_OF_RELATIVE: [string, string][] = [
    ["child", "parent"],
    ["step_child", "step_parent"],
    ["adopted_child", "adoptive_parent"],
    ["foster_parent", "foster_child"],
    ["spouse", "spouse"],
    ["partner", "partner"],
    ["caregiver", "care_recipient"],
    ["cousin", "cousin"],
    ["not_said", "not_said"],
  ];

  it.each(KINDS_OF_RELATIVE)(
    "speak of a shared risk when both said yes about blood, also to a %s",
    async (...types) => {
      const [one, two] = await pair(`both-yes-${types[0]}`, types, [true, true]);
      expect(await message(one, two, hereditary)).toBe(
        "Test shared something that can run in families: BRCA1. This may be relevant for your own screening decisions. This is not a diagnosis. Consider a conversation with a genetic counselor or your doctor.",
      );
    },
  );

  it.each(KINDS_OF_RELATIVE)(
    "are those of any other update when they did not both say so, and never say who is not affected, to a %s",
    async (...types) => {
      for (const [i, blood] of [
        [true, undefined],
        [undefined, true],
        [false, true],
        [false, false],
        [],
      ].entries()) {
        const people = await pair(
          `not-both-${types[0]}-${i}`,
          types,
          blood as [boolean?, boolean?],
        );
        const update = await message(...people, { topic: "BRCA1" });
        expect(await message(...people, hereditary)).toBe(update);
        expect(update).not.toMatch(/affected|suggest|risk|run in|aware/i);
      }
    },
  );

  it.each(["anonymous", "partial"])("of an alert sent as '%s' fit any relative", async (mode) => {
    const words = new Set<string>();
    for (const [i, types] of (
      [
        ["spouse", "spouse"],
        ["child", "parent"],
        ["caregiver", "care_recipient"],
        ["cousin", "cousin"],
      ] as [string, string][]
    ).entries()) {
      const [one, two] = await pair(`${mode}-${i}`, types, [true, true]);
      words.add(await message(one, two, { ...hereditary, disclosureMode: mode }));
      words.add(await message(one, two, { disclosureMode: mode }));
    }
    expect([...words]).toEqual([
      "A family member shared a health update they'd like you to know about.",
    ]);
  });

  it("need a topic that says something", async () => {
    const [one, two] = await pair("blank-topic", ["cousin", "cousin"]);
    expect((await send(one, two, { topic: "  " })).status).toBe(400);
  });

  it("go only to someone in a family with the sender, and otherwise say the same as to a stranger", async () => {
    const [one, two] = await pair("half");
    const [, stranger] = await pair("half-stranger");
    // From before both had to agree. The other has nothing to remove.
    await owner.familyRelationship.create({
      data: { userId: one.userId, relatedUserId: two.userId, type: "cousin" },
    });
    const answers = await Promise.all(
      [two, stranger].map(async (to) => {
        const { status, text } = await send(one, to);
        return [status, text.replaceAll(to.userId, "ID")];
      }),
    );
    expect(answers[0]?.[0]).toBe(403);
    expect(answers[0]).toEqual(answers[1]);
    expect((await as(two, "get", "/family/alerts/inbox").expect(200)).body).toEqual([]);
  });

  it("can't promise to hide a name that the topic gives away", async () => {
    const [one, two] = await pair("named-topic", ["cousin", "cousin"]);
    await rename(one, "Quillon", "Ray");
    for (const disclosureMode of ["anonymous", "partial", "relationship_only"]) {
      for (const topic of ["quillon's surgery", "Surgery (RAY)"]) {
        const refused = await send(one, two, { topic, disclosureMode });
        expect(refused.status).toBe(400);
        expect(refused.body.message).toBe(
          "The topic has your name in it. Take it out, or send the alert with your name.",
        );
      }
      expect((await send(one, two, { topic: "X-ray", disclosureMode })).status).toBe(400);
      expect((await send(one, two, { topic: "Array", disclosureMode })).status).toBe(201);
    }
    expect((await send(one, two, { topic: "Quillon's surgery" })).status).toBe(201);
  });
});

describe("an anonymous alert", () => {
  let spouse: TestUser;
  let alertId: string;
  /** Anything that gives the sender away. */
  let secrets: RegExp;

  beforeAll(async () => {
    const anonymous = await createUser(db, "anonymous@example.com");
    spouse = await createUser(db, "recipient@example.com");
    const { userId } = anonymous;
    secrets = new RegExp(`${userId}|Quillon|203\\.0\\.113\\.7|spouse|care, planning`);
    await owner.user.update({ where: { id: userId }, data: { firstName: "Quillon" } });
    await owner.familyRelationship.createMany({
      data: [
        { userId, relatedUserId: spouse.userId, type: "spouse" },
        { userId: spouse.userId, relatedUserId: userId, type: "spouse" },
      ],
    });
    await shareFamily(owner, userId, spouse.userId);
    const add = vi
      .spyOn(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }), "add")
      .mockResolvedValue({} as never);
    add.mockClear();
    const sent = await as(anonymous, "post", "/family/alerts")
      .send({
        type: "general_health_update",
        topic: "Checkup",
        personalNote: "Quillon here",
        recipientUserIds: [spouse.userId],
        disclosureMode: "anonymous",
      })
      .expect(201);
    alertId = sent.body.id;
    // The identity is kept for the record.
    const stored = await owner.auditEntry.findFirstOrThrow({
      where: { subjectId: alertId, targetUserId: spouse.userId },
    });
    expect(stored).toMatchObject({ actorUserId: userId, clientIp: expect.any(String) });
    // An address that no other request in this test comes from.
    await owner.auditEntry.updateMany({
      where: { subjectId: alertId },
      data: { clientIp: "203.0.113.7" },
    });

    // The push message.
    expect(add).toHaveBeenCalledOnce();
    expect(JSON.stringify(add.mock.calls)).not.toMatch(secrets);
  });

  it("does not tell the recipient who sent it through the API", async () => {
    const inbox = await as(spouse, "get", "/family/alerts/inbox").expect(200);
    expect(inbox.body).toEqual([expect.objectContaining({ alertId })]);
    expect(inbox.text).not.toMatch(secrets);

    await as(spouse, "post", `/family/alerts/${alertId}/ack`).expect(201);
    const all = await as(spouse, "get", "/audit").expect(200);
    expect(all.body.items).toHaveLength(2); // delivered and acknowledged
    const first = all.body.items[0].eventId;
    for (const query of ["", "?scope=by_me", "?eventType=alert.delivered", `?cursor=${first}`]) {
      const page = await as(spouse, "get", `/audit${query}`).expect(200);
      expect(page.body.items.length).toBeGreaterThan(0);
      expect(page.text).not.toMatch(secrets);
    }
  });

  it("does not tell the recipient who sent it through the database", async () => {
    // Where the recipient may see their own relative, whoever sent the alert.
    const family: string[] = ["FamilyRelationship"];
    const forbidden: string[] = [
      "AuthChallenge",
      "Family",
      "FamilyHandover",
      "FamilyInvite",
      "FamilyJoinRequest",
      "FamilyLink",
      "FamilyMember",
      "FirstBlock",
      "RecoveryCode",
      "Session",
      "TotpCredential",
    ];
    const read = <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) =>
      app.get(UserDbService).run(spouse.userId, fn);
    for (const model of Object.values(Prisma.ModelName)) {
      if (family.includes(model) || forbidden.includes(model)) continue;
      const rows = await read((tx) => tx.$queryRawUnsafe(`SELECT * FROM "${model}"`));
      expect(JSON.stringify(rows), model).not.toMatch(secrets);
    }
    for (const call of ["received_alerts(50)", "audit_trail(false, NULL, NULL, 50)"]) {
      const rows = await read((tx) => tx.$queryRawUnsafe<object[]>(`SELECT * FROM app.${call}`));
      expect(rows.length).toBeGreaterThan(0);
      expect(JSON.stringify(rows), call).not.toMatch(secrets);
    }
  });
});
