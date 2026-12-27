// What someone says about being related by blood is theirs alone: it can reveal an
// adoption or a donor. The other person must not be able to work it out from anything
// that the API gives them, so whole answers are compared here.

import { LEGAL } from "@familia/copy";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { inverseRelationship } from "../src/family/family.service";
import { NOTIFIER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb } from "./support/db";
import { proposeFamily, shareFamily } from "./support/families";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

type TestUser = Awaited<ReturnType<typeof createUser>>;

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
/** A new one for each pair of people, so that they do not share a rate limit. */
let address = "";
let pairs = 0;

beforeAll(async () => {
  db = await createTestDb();
  app = await createTestApp(db);
  app.getHttpAdapter().getInstance().set("trust proxy", 1);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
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

function as(user: TestUser, method: "get" | "post", path: string) {
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
  return request(app.getHttpServer())
    [method](path)
    .set("Authorization", `Bearer ${user.bearer}`)
    .set("X-Forwarded-For", address);
}

/**
 * Two new people in a family, or connected by an old invite. With `types`: what the second is
 * to the first, and back.
 */
async function pair(
  name: string,
  types?: [string, string],
  blood: [boolean?, boolean?] = [],
  connect = shareFamily,
) {
  address = `10.100.100.${100 + pairs++}`;
  const one = await createUser(db, `${name}-one@example.com`);
  const two = await createUser(db, `${name}-two@example.com`);
  await connect(owner, one.userId, two.userId);
  if (types) {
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

describe("what someone said about blood", () => {
  type Said = boolean | undefined;
  const ANSWERS: Said[] = [true, false, undefined];

  /** Without everything that differs in each run: IDs and times. */
  const plain = (value: unknown) => {
    const ids: string[] = [];
    return JSON.stringify(value)
      .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, (id) => {
        if (!ids.includes(id)) ids.push(id);
        return `ID${ids.indexOf(id)}`;
      })
      .replaceAll(address, "ADDRESS")
      .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "TIME");
  };

  /**
   * Two people whom an old invite connected become a family and alert each other. Returns all
   * that each one gets to see.
   */
  async function everything(
    name: string,
    relationship: string,
    said: [Said, Said],
    alert: { type: string; disclosureMode: string },
  ) {
    const types: [string, string] = [relationship, inverseRelationship(relationship)];
    const [one, two] = await pair(name, types, said, proposeFamily);
    const seen: [unknown[], unknown[]] = [[], []];
    const queue = app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false });
    const push = vi.mocked(queue.add);
    push.mockClear();
    const call = async (who: 0 | 1, method: "get" | "post", path: string, body?: object) => {
      const req = as(who === 0 ? one : two, method, path);
      const { status, body: answer, headers } = await (body ? req.send(body) : req);
      expect(status, path).toBeLessThan(300);
      // Entries of the same moment come in any order, by their random IDs.
      if (path.startsWith("/audit")) {
        const order = (e: { eventType: string; createdAt: string }) => e.eventType + e.createdAt;
        answer.items.sort((x: never, y: never) => (order(x) < order(y) ? -1 : 1));
      }
      seen[who].push([method, path, status, answer, headers["content-length"]]);
      return answer;
    };
    const [proposed] = await call(0, "get", "/families/proposed");
    await call(1, "get", "/families/proposed");
    const agree = { accept: { family_name_age: LEGAL.family_name_age.version } };
    for (const who of [0, 1] as const) {
      await call(who, "post", `/families/proposed/${proposed.id}/agree`, agree);
    }
    for (const [from, to] of [
      [0, two],
      [1, one],
    ] as const) {
      const body = { ...alert, topic: "BRCA1", recipientUserIds: [to.userId] };
      const { id } = await call(from, "post", "/family/alerts", body);
      await call(from === 0 ? 1 : 0, "get", "/family/alerts/inbox");
      await call(from === 0 ? 1 : 0, "post", `/family/alerts/${id}/ack`);
    }
    for (const who of [0, 1] as const) {
      for (const path of [
        "/families/proposed",
        "/family/notes",
        `/families/people/${(who === 0 ? two : one).userId}`,
        "/family/relationships",
        "/family/grants",
        "/family/alerts",
        "/family/alerts/inbox",
        "/audit?limit=200",
        "/audit?limit=200&scope=by_me",
      ]) {
        await call(who, "get", path);
      }
    }
    // The push messages, which are on their way to the other person's phone.
    for (const [job, data] of push.mock.calls) {
      const recipient = (data as { recipientUserId: string }).recipientUserId;
      seen[recipient === one.userId ? 0 : 1].push([job, data]);
    }
    return seen.map((all) => plain(all)) as [string, string];
  }

  it.each([
    ["sibling", "hereditary_risk", "identified"],
    ["step_parent", "hereditary_risk", "identified"],
    ["spouse", "hereditary_risk", "identified"],
    ["caregiver", "hereditary_risk", "relationship_only"],
    ["sibling", "hereditary_risk", "anonymous"],
    ["caregiver", "general_health_update", "identified"],
    ["sibling", "emergency", "identified"],
  ])(
    "changes nothing that the other person gets, unless both said yes (%s, %s, %s)",
    async (relationship, type, disclosureMode) => {
      const alert = { type, disclosureMode };
      const views = new Map<string, [string, string]>();
      for (const one of ANSWERS) {
        for (const two of ANSWERS) {
          const name = `all-${relationship}-${type}-${disclosureMode}-${one}-${two}`;
          views.set(`${one} ${two}`, await everything(name, relationship, [one, two], alert));
        }
      }
      const view = (one: Said, two: Said, who: 0 | 1) => views.get(`${one} ${two}`)?.[who];
      // Someone who said no, or nothing, sees the same whatever the other person said.
      for (const mine of [false, undefined]) {
        for (const theirs of ANSWERS) {
          expect(view(mine, theirs, 0)).toBe(view(mine, undefined, 0));
          expect(view(theirs, mine, 1)).toBe(view(undefined, mine, 1));
        }
      }
      // Someone who said yes can't tell a no from no answer,
      expect(view(true, false, 0)).toBe(view(true, undefined, 0));
      expect(view(false, true, 1)).toBe(view(undefined, true, 1));
      // and gets something else only in the words of an alert that is meant for that.
      const told = type === "hereditary_risk" && disclosureMode !== "anonymous";
      const neutral = (text = "") =>
        text.replaceAll(/"renderedMessage":"[^"]*"/g, "WORDS").replaceAll(/"\d+"/g, "SIZE");
      for (const [yes, other] of [
        [view(true, true, 0), view(true, undefined, 0)],
        [view(true, true, 1), view(undefined, true, 1)],
      ]) {
        expect(yes === other).toBe(!told);
        expect(neutral(yes)).toBe(neutral(other));
      }
    },
    30_000,
  );

  it("does not let the sender compute it from the answer to an alert", async () => {
    const [one, two] = await pair("hash", ["sibling", "sibling"], [true, true]);
    const { body } = await as(one, "post", "/family/alerts")
      .send({ type: "hereditary_risk", topic: "BRCA1", recipientUserIds: [two.userId] })
      .expect(201);
    expect(Object.keys(body).sort()).toEqual(["id", "recipients", "sentAt", "skipped", "state"]);
    // Nor is there one that depends on it where the sender's own rows are.
    const hashOf = async (id: string) =>
      (await owner.alert.findUniqueOrThrow({ where: { id } })).contentHash;
    await owner.familyRelationship.updateMany({
      where: { userId: two.userId },
      data: { biologicalLink: false },
    });
    const { body: later } = await as(one, "post", "/family/alerts")
      .send({ type: "hereditary_risk", topic: "BRCA1", recipientUserIds: [two.userId] })
      .expect(201);
    expect(await hashOf(later.id)).toBe(await hashOf(body.id));
  });

  it("is not in old entries of the activity log either", async () => {
    const [one, two] = await pair("old-entries", ["spouse", "spouse"]);
    const { id } = await owner.alert.create({
      data: {
        senderUserId: one.userId,
        type: "hereditary_risk",
        topic: "Test",
        disclosureMode: "identified",
        state: "sent",
        contentHash: "old",
      },
    });
    const old = { policyVersion: "test", requestSource: "test", actorUserId: one.userId };
    await owner.auditEntry.createMany({
      data: [
        {
          ...old,
          eventType: "alert.delivered",
          subjectId: id,
          targetUserId: two.userId,
          metadata: {
            relationshipClass: "non_biological",
            variantKey: "alert.hereditary.nonBiological",
          },
        },
        {
          ...old,
          eventType: "invite.accepted",
          subjectId: "invite",
          targetUserId: two.userId,
          metadata: { acceptedRelationship: "biological_parent" },
        },
      ],
    });
    const log = await as(two, "get", "/audit").expect(200);
    expect(log.body.items).toHaveLength(2);
    expect(log.text).not.toMatch(/relationshipClass|variantKey|biological/i);
  });
});
