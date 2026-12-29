// Blocking someone over HTTP. The person who is blocked must never find out from the app, so
// this compares all that each person gets with and without a block.

import { randomInt, randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import { LEGAL } from "@familia/copy";
import { PrismaClient } from "@prisma/client";
import request, { type Response } from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { NOTIFIER_QUEUE_TOKEN } from "../src/notifier/notifier.tokens";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, runPrismaCli, type TestDb } from "./support/db";
import { comparable, familyRoutes, proposeFamily, shareFamily } from "./support/families";

import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";

type Person = Awaited<ReturnType<typeof createUser>>;
type Method = "get" | "post" | "put" | "delete";

const DAY = 86_400_000;
const ACCEPT = { family_name_age: LEGAL.family_name_age.version };
const NOT_FOUND = { error: "not_found" };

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

beforeEach(() => {
  // No jobs: another worker on this Redis server must not pick them up.
  vi.spyOn(app.get<Queue>(NOTIFIER_QUEUE_TOKEN, { strict: false }), "add").mockResolvedValue(
    {} as never,
  );
});

async function person(firstName: string): Promise<Person> {
  const user = await createUser(db, `${randomUUID()}@example.com`);
  await owner.user.update({ where: { id: user.userId }, data: { firstName } });
  return user;
}

/** From a new address each time, so that no rate limit applies. */
function send(me: Person | null, method: Method, path: string, body?: object): request.Test {
  const http = request(app.getHttpServer());
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
  const req = http[method](path).set(
    "X-Forwarded-For",
    `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`,
  );
  if (me) void req.set("Authorization", `Bearer ${me.bearer}`);
  return req.send(body);
}

const block = (me: Person, them: { userId: string }) =>
  send(me, "post", "/blocks", { userId: them.userId });
const unblock = (me: Person, them: { userId: string }) =>
  send(me, "delete", `/blocks/${them.userId}`);
const blocks = async (me: Person) => (await send(me, "get", "/blocks").expect(200)).body;
const about = (me: Person, them: { userId: string }) =>
  send(me, "get", `/families/people/${them.userId}`);
const people = async (me: Person, family: string) =>
  (await send(me, "get", `/families/${family}/people`).expect(200)).body as {
    userId: string;
    firstName: string;
    age: number | null;
  }[];
const alert = (me: Person, them: { userId: string }) =>
  send(me, "post", "/family/alerts", {
    type: "emergency",
    topic: "Test",
    recipientUserIds: [them.userId],
  });
const linkOf = async (me: Person, family: string) =>
  ((await send(me, "post", `/families/${family}/link`).expect(201)).body.url as string).split(
    "#",
  )[1] ?? "";
const events = async (me: Person) =>
  (await send(me, "get", "/audit").expect(200)).body.items as {
    eventType: string;
    subjectId: string;
    metadata: object;
  }[];

// ─── All that each person gets, with and without a block ─────────────────

const NAMES = ["Ada", "Ben", "Cem", "Dia", "Eve"] as const;
type Name = (typeof NAMES)[number];

type Between = "nothing" | "a block" | "Ben has left" | "Ben has just left";

/**
 * Ada's family with Ben, Cem and Dia. Eve asks to join. Ben and Dia have said how they are
 * related, and have sent each other an alert. Cem has another family with both, and one with
 * only Ben. Ben leaves all three, or none. An old invite had connected each of the four with
 * Eve, and each has a private note about Sam. Before there were families, Ben and Dia had shared
 * something with each other. Now all of them share something with that family, and Ben and Dia
 * more with each other, which both have looked at.
 */
async function world(between: Between) {
  const who = Object.fromEntries(
    await Promise.all(NAMES.map(async (name) => [name, await person(name)] as const)),
  ) as Record<Name, Person>;
  const { Ada, Ben, Cem, Dia, Eve } = who;
  const family = await shareFamily(owner, Ada.userId, Ben.userId, Cem.userId, Dia.userId);
  const others = [
    await shareFamily(owner, Cem.userId, Ben.userId, Dia.userId),
    await shareFamily(owner, Cem.userId, Ben.userId),
  ];
  // One after the other, as that is the order in which people see each other and their families.
  for (const [f, familyId] of [family, ...others].entries()) {
    for (const [i, { userId }] of [Ada, Ben, Cem, Dia].entries()) {
      await owner.familyMember.updateMany({
        where: { familyId, userId },
        data: { joinedAt: new Date(Date.now() - (90 - f * 10 - i) * DAY) },
      });
    }
  }
  const pairs = [
    [Ben, Dia],
    [Dia, Ben],
  ] as const;
  for (const [from, to] of pairs) {
    const answer = { type: "sibling", biologicalLink: true };
    await send(from, "put", `/families/people/${to.userId}/relationship`, answer).expect(204);
    await alert(from, to).expect(201);
  }

  for (const [from, to] of pairs) {
    await owner.consentGrant.create({
      data: {
        grantorUserId: from.userId,
        recipientUserId: to.userId,
        preset: "test",
        consentTermsVersion: "test",
        state: "active",
      },
    });
  }

  for (const me of [Ada, Ben, Cem, Dia]) {
    await owner.allergy.create({
      data: {
        ...{ userId: me.userId, profileId: me.profileId, source: "manual" },
        ...{ allergen: "Latex", allergyType: "other" },
      },
    });
    const people = [Ada, Ben, Cem, Dia].filter((one) => one !== me).map(({ userId }) => userId);
    const share = { familyId: family, kinds: ["allergies"], notes: false, people };
    await send(me, "put", "/sharing/family", share).expect(204);
  }
  for (const [from, to] of pairs) {
    const setting = { kinds: ["allergies", "visits"], notes: true, items: [] };
    await send(from, "put", "/sharing/person", { userId: to.userId, setting }).expect(204);
  }
  for (const [from, to] of pairs) {
    const what = { userId: to.userId, kind: "allergies" };
    await send(from, "post", "/sharing/read", what).expect(200);
  }

  const sam = await person("Sam");
  for (const { userId } of [Ada, Ben, Cem, Dia]) {
    await proposeFamily(owner, Eve.userId, userId);
    const note = { userId, relatedUserId: sam.userId, type: "cousin", createdAt: new Date() };
    await owner.privateNote.create({ data: { id: randomUUID(), ...note } });
  }

  const request = await send(Eve, "post", "/families/requests", {
    token: await linkOf(Ada, family),
    accept: ACCEPT,
  }).expect(200);

  if (between === "a block") await block(Ben, Dia).expect(204);
  if (between === "Ben has left" || between === "Ben has just left") {
    // After 30 days nobody sees that he was there.
    const days = between === "Ben has left" ? 60 : 0;
    await owner.familyMember.updateMany({
      where: { userId: Ben.userId, familyId: { in: [family, ...others] } },
      data: {
        state: "ended",
        endedAt: new Date(Date.now() - days * DAY),
        leftFirstName: days < 30 ? "Ben" : null,
      },
    });
    await owner.$queryRaw`SELECT app.revoke_between(${Ben.userId}, ${Dia.userId})`;
    const both = { in: [Ben.userId, Dia.userId] };
    await owner.familyRelationship.deleteMany({ where: { userId: both, relatedUserId: both } });
  }
  return { who, family, others, requestId: request.body.requestId as string };
}
type World = Awaited<ReturnType<typeof world>>;

const linksOf = async ({ who, others }: World) => [
  await linkOf(who.Cem, others[0] ?? ""),
  await linkOf(who.Cem, others[1] ?? ""),
];

type Call = (at: {
  me: Person;
  /** Ben, or Dia if it is Ben who asks. */
  them: Person;
  world: World;
  /** The body of what an earlier route in the list answered. */
  answers: Record<string, any>;
}) => Promise<Response> | Promise<Response[]>;

const call =
  (method: Method, path: string, body?: object): Call =>
  async ({ me, them, world }) =>
    send(
      me,
      method,
      path
        .replace(":family", world.family)
        .replace(":them", them.userId)
        .replace(":request", world.requestId),
      body,
    );

/** Every route of the family module, in an order in which each still finds something. */
const ROUTES: Record<string, Call> = {
  "GET /families": call("get", "/families"),
  "GET /families/:id/people": call("get", "/families/:family/people"),
  "GET /families/people/:userId": call("get", "/families/people/:them"),
  "GET /families/:id/tree": call("get", "/families/:family/tree"),
  "GET /family/relationships": call("get", "/family/relationships"),
  "GET /family/alerts": call("get", "/family/alerts"),
  "GET /family/alerts/inbox": call("get", "/family/alerts/inbox"),
  "GET /family/alerts/unread": call("get", "/family/alerts/unread"),
  "GET /family/grants": call("get", "/family/grants"),
  "GET /family/notes": call("get", "/family/notes"),
  "GET /families/proposed": call("get", "/families/proposed"),
  "GET /notices": call("get", "/notices"),
  "GET /families/requests/mine": call("get", "/families/requests/mine"),
  "GET /families/:id/requests": call("get", "/families/:family/requests"),
  "GET /families/:id/link": call("get", "/families/:family/link"),
  "GET /blocks": call("get", "/blocks"),
  "GET /sharing": call("get", "/sharing"),
  "GET /sharing/with-me": call("get", "/sharing/with-me"),
  "GET /sharing/views": call("get", "/sharing/views"),
  "GET /sharing/sensitive": call("get", "/sharing/sensitive"),
  "POST /sharing/read": async ({ me, them, world }) => [
    await send(me, "post", "/sharing/read", { userId: them.userId, kind: "allergies" }),
    await send(me, "post", "/sharing/read", { userId: them.userId, kind: "conditions" }),
    await send(me, "post", "/sharing/read", { userId: world.who.Cem.userId, kind: "allergies" }),
  ],
  "POST /sharing/preview": async ({ me, them }) =>
    send(me, "post", "/sharing/preview", { userId: them.userId, kind: "allergies" }),
  "PUT /sharing/person": async ({ me, them }) => [
    await send(me, "put", "/sharing/person", { userId: them.userId, setting: null }),
    await send(me, "put", "/sharing/person", {
      userId: them.userId,
      setting: { kinds: [], notes: false, items: [] },
    }),
  ],
  "PUT /sharing/family": async ({ me, them, world }) => {
    const share = { familyId: world.family, kinds: ["visits"], notes: false };
    return [
      await send(me, "put", "/sharing/family", { ...share, people: [them.userId] }),
      // Who is in it now.
      await send(me, "get", "/sharing"),
    ];
  },
  "POST /sharing/stop": call("post", "/sharing/stop"),
  "POST /families/preview": async ({ me, world }) => {
    const token = await linkOf(world.who.Ada, world.family);
    const all = [await send(null, "post", "/families/preview", { token })];
    for (const link of [token, ...(await linksOf(world))]) {
      all.push(await send(me, "post", "/families/preview", { token: link }));
    }
    return all;
  },
  "PUT /families/people/:userId/relationship": call("put", "/families/people/:them/relationship", {
    type: "cousin",
  }),
  "PUT /families/people/:userId/mute": call("put", "/families/people/:them/mute", { muted: true }),
  "POST /family/alerts": async ({ me, them, world }) => {
    const more = { type: "hereditary_risk", topic: "BRCA1" };
    const both = [them.userId, world.who.Cem.userId];
    return [
      await alert(me, them),
      await send(me, "post", "/family/alerts", { ...more, recipientUserIds: both }),
      await send(me, "get", "/family/alerts"),
    ];
  },
  "POST /family/alerts/:id/ack": async ({ me, answers }) => {
    const [first] = answers["GET /family/alerts/inbox"];
    return send(me, "post", `/family/alerts/${first?.alertId ?? randomUUID()}/ack`);
  },
  "POST /notices/:id/seen": async ({ me, answers }) => {
    const [first] = answers["GET /notices"].notices;
    return send(me, "post", `/notices/${first?.id ?? randomUUID()}/seen`);
  },
  "DELETE /family/notes/:id": async ({ me, answers }) =>
    send(me, "delete", `/family/notes/${answers["GET /family/notes"][0].id}`),
  "POST /families/proposed/:id/agree": async ({ me, answers }) => {
    const [{ id }] = answers["GET /families/proposed"];
    return send(me, "post", `/families/proposed/${id}/agree`, { accept: ACCEPT });
  },
  "DELETE /families/proposed/:id": async ({ me, answers }) =>
    send(me, "delete", `/families/proposed/${answers["GET /families/proposed"][0].id}`),
  "DELETE /family/grants/:id": async ({ me, answers }) =>
    send(me, "delete", `/family/grants/${answers["GET /family/grants"][0]?.id ?? randomUUID()}`),
  "POST /families": call("post", "/families", { name: "Second", accept: ACCEPT }),
  "POST /families/requests": async ({ me, world }) => {
    const token = await linkOf(world.who.Ada, world.family);
    return send(me, "post", "/families/requests", { token, accept: ACCEPT });
  },
  "POST /families/:id/requests/:requestId": call("post", "/families/:family/requests/:request", {
    approve: false,
  }),
  "DELETE /families/requests/:id": call("delete", "/families/requests/:request"),
  "POST /families/:id/link": call("post", "/families/:family/link"),
  "DELETE /families/:id/link": call("delete", "/families/:family/link"),
  "POST /families/:id/handover": async ({ me, them, world }) => {
    const path = `/families/${world.family}/handover`;
    // For the next one, which needs an offer.
    if (me !== world.who.Ada) await send(world.who.Ada, "post", path, { userId: me.userId });
    return send(me, "post", path, { userId: them.userId });
  },
  "DELETE /families/:id/handover": async ({ me, them, world }) => {
    const path = `/families/${world.family}/handover`;
    await send(me, "post", path, { userId: them.userId });
    const taken = await send(me, "delete", path);
    // For the next one, which needs an offer.
    if (me !== world.who.Ada) await send(world.who.Ada, "post", path, { userId: me.userId });
    return taken;
  },
  "POST /families/handovers/:id": async ({ me, world }) => {
    const { body } = await send(me, "get", "/families").expect(200);
    const offer = body.find(({ id }: { id: string }) => id === world.family)?.offerId;
    return send(me, "post", `/families/handovers/${offer ?? randomUUID()}`, { accept: false });
  },
  "POST /blocks": call("post", "/blocks", { userId: randomUUID() }),
  "DELETE /blocks/:userId": call("delete", "/blocks/:them"),
  "DELETE /families/:id/people/:userId": async ({ me, them, world }) => {
    const other = me === world.who.Ada ? world.who.Cem : them;
    return send(me, "delete", `/families/${world.family}/people/${other.userId}`);
  },
  "GET /audit": call("get", "/audit"),
  "DELETE /families/:id/me": call("delete", "/families/:family/me"),
  "DELETE /families/:id": call("delete", "/families/:family"),
  "DELETE /account/consents/family_name_age": call("delete", "/account/consents/family_name_age"),
};
/** Not of the family module, but they show what happened in it. */
const ELSEWHERE = ["GET /audit", "DELETE /account/consents/family_name_age"];

it("compares every route that there is", () => {
  const served = familyRoutes();
  expect(served.length).toBeGreaterThan(33);
  const missing = served.filter((route) => !(route in ROUTES));
  const gone = Object.keys(ROUTES).filter((r) => !served.includes(r) && !ELSEWHERE.includes(r));
  expect({ missing, gone }).toEqual({ missing: [], gone: [] });
});

/**
 * What `name` gets from every route: all that a client can see, with names in place of IDs.
 * `first` happens before that.
 */
async function allAnswers(name: Name, between: Between, first?: (who: World) => Promise<unknown>) {
  const at = await world(between);
  await first?.(at);
  const me = at.who[name];
  const them = name === "Ben" ? at.who.Dia : at.who.Ben;
  const names = new Map(NAMES.map((n) => [at.who[n].userId, n as string]));
  for (const [i, id] of [at.family, ...at.others].entries()) names.set(id, `FAMILY ${i}`);

  const answers: Record<string, any> = {};
  const seen: Record<string, unknown> = {};
  for (const [route, ask] of Object.entries(ROUTES)) {
    const all = [await ask({ me, them, world: at, answers })].flat();
    answers[route] = all[0]?.body;
    seen[route] = all.map(({ status, text, headers }) => ({
      status,
      headers: Object.keys(headers).sort().join(),
      type: headers["content-type"],
      text: comparable(text, names),
    }));
  }
  return seen;
}

/** The preview counts everyone, also people with a block. The design accepts this. */
const oneMore = (seen: Record<string, unknown>): Record<string, unknown> => {
  const counted = JSON.stringify(seen["POST /families/preview"]).replace(
    /(\\"members\\":)(\d)/g,
    (_, key: string, members: string) => `${key}${Number(members) + 1}`,
  );
  return { ...seen, "POST /families/preview": JSON.parse(counted) as unknown };
};

describe("after Ben blocks Dia", () => {
  it("Dia gets the same from every route as if Ben had left long ago", async () => {
    const [blocked, left] = [
      await allAnswers("Dia", "a block"),
      await allAnswers("Dia", "Ben has left"),
    ];
    expect(blocked).toEqual(oneMore(left));
    // With Ben there, she sees him: the comparison can find something.
    const before = await allAnswers("Dia", "nothing");
    const different = Object.keys(ROUTES).filter(
      (route) => JSON.stringify(before[route]) !== JSON.stringify(blocked[route]),
    );
    expect(different).toEqual(
      expect.arrayContaining([
        "GET /families/:id/people",
        "GET /families/people/:userId",
        "GET /families/:id/tree",
        "GET /family/relationships",
        "GET /family/grants",
        "PUT /families/people/:userId/relationship",
        "PUT /families/people/:userId/mute",
        "POST /family/alerts",
        "GET /sharing",
        "GET /sharing/with-me",
        "GET /sharing/views",
        "POST /sharing/read",
        "POST /sharing/preview",
        "PUT /sharing/person",
        "PUT /sharing/family",
      ]),
    );
  });

  const blockBack = ({ who }: World) => block(who.Dia, who.Ben).expect(204);
  it.each([
    ["she blocks him back", blockBack],
    [
      "she leaves and blocks him back",
      async (at: World) => {
        await send(at.who.Dia, "delete", `/families/${at.family}/me`).expect(204);
        await blockBack(at);
      },
    ],
    [
      "she blocks him back, undoes it and does it again",
      async (at: World) => {
        await blockBack(at);
        await unblock(at.who.Dia, at.who.Ben).expect(204);
        await blockBack(at);
      },
    ],
    [
      "she blocks him back, and he undoes his and does it again",
      async (at: World, there: boolean) => {
        await blockBack(at);
        if (!there) return;
        await unblock(at.who.Ben, at.who.Dia).expect(204);
        await block(at.who.Ben, at.who.Dia).expect(204);
      },
    ],
  ])("Dia can't tell it from leaving when %s", async (_, happens) => {
    const [first, afterLeaving] = [true, false].map((there) => (at: World) => happens(at, there));
    const blocked = await allAnswers("Dia", "a block", first);
    expect(blocked).toEqual(oneMore(await allAnswers("Dia", "Ben has left", afterLeaving)));

    // If he has only just left, there is a line about it, and so a name for her own block.
    const justLeft = oneMore(await allAnswers("Dia", "Ben has just left", afterLeaving));
    const different = Object.keys(ROUTES).filter(
      (route) => JSON.stringify(justLeft[route]) !== JSON.stringify(blocked[route]),
    );
    expect(different.filter((r) => r !== "GET /families/:id/people")).toEqual(["GET /blocks"]);
    // The preview is where she would look for him.
    const flags = JSON.stringify(blocked["POST /families/preview"]);
    expect(flags).toContain('\\"someoneYouBlocked\\":false');
    expect(flags).not.toContain('\\"someoneYouBlocked\\":true');
  });

  it("Dia can't tell whether he blocks her too, if she did it first", async () => {
    // Up to where she undoes hers: then she sees him again, or not.
    const untilUndone = async (first: (at: World) => Promise<unknown>) => {
      const seen = Object.entries(await allAnswers("Dia", "nothing", first));
      return seen.slice(0, seen.findIndex(([route]) => route === "DELETE /blocks/:userId") + 1);
    };
    const [both, onlyHers] = [
      await untilUndone(async (at) => {
        await blockBack(at);
        await block(at.who.Ben, at.who.Dia).expect(204);
      }),
      await untilUndone(blockBack),
    ];
    expect(both).toEqual(onlyHers);
    // She is in the first two families, and is warned of the third.
    expect(JSON.stringify(both)).toContain('\\"someoneYouBlocked\\":true');

    // Also if she undoes hers and does it again. Only the name in her list then depends on
    // whether she could see him in between, as undoing a block shows.
    const again =
      (he: boolean) =>
      async (at: World): Promise<void> => {
        await blockBack(at);
        if (he) await block(at.who.Ben, at.who.Dia).expect(204);
        await unblock(at.who.Dia, at.who.Ben).expect(204);
        const sees = (await people(at.who.Dia, at.family)).some((p) => p.firstName === "Ben");
        await blockBack(at);
        expect((await blocks(at.who.Dia))[0].firstName).toBe(sees ? "Ben" : null);
      };
    const withoutName = (seen: Awaited<ReturnType<typeof untilUndone>>) =>
      seen.filter(([route]) => route !== "GET /blocks");
    const redone = await untilUndone(again(true));
    expect(withoutName(redone)).toEqual(withoutName(await untilUndone(again(false))));
    expect(JSON.stringify(redone)).toContain('\\"someoneYouBlocked\\":true');
  });

  it("Dia can't tell it from leaving by leaving herself, if she was the first long ago", async () => {
    const leavesAfter =
      (then: (at: World) => Promise<unknown>) =>
      async (at: World): Promise<void> => {
        await blockBack(at);
        await unblock(at.who.Dia, at.who.Ben).expect(204);
        await then(at);
        await blockBack(at);
        for (const id of [at.family, at.others[0]]) {
          await send(at.who.Dia, "delete", `/families/${id}/me`).expect(204);
        }
      };
    const hidden = await allAnswers(
      "Dia",
      "nothing",
      leavesAfter((at) => block(at.who.Ben, at.who.Dia).expect(204)),
    );
    const gone = oneMore(
      await allAnswers(
        "Dia",
        "Ben has left",
        leavesAfter(async () => {}),
      ),
    );
    const preview = "POST /families/preview";
    // Signed out, then the two families she was in, then one that is new to her.
    const [mine, his] = [hidden, gone].map((seen) => seen[preview] as { text: string }[]);
    expect(mine?.slice(0, 3)).toEqual(his?.slice(0, 3));
    expect(mine?.[1]?.text).toContain('"someoneYouBlocked":false,"wasMember":true');
    // There the warning is meant to be, whether he blocks her or not.
    expect(mine?.[3]?.text).toContain('"someoneYouBlocked":true,"wasMember":false');
    expect({ ...hidden, [preview]: null }).toEqual({ ...gone, [preview]: null });
  });

  it.each(["Ada", "Cem"] as const)("%s gets the same from every route as before", async (name) => {
    expect(await allAnswers(name, "a block")).toEqual(await allAnswers(name, "nothing"));
  });

  it("Ben gets the same as if they were apart, and what is about his own block", async () => {
    // Of the two, only Dia could have left without a trace for him: he is the one who blocks.
    const [blocker, before] = [
      await allAnswers("Ben", "a block"),
      await allAnswers("Ben", "nothing"),
    ];
    const text = (seen: Record<string, unknown>, route: string) => JSON.stringify(seen[route]);
    for (const route of [
      "GET /families/:id/people",
      "GET /families/people/:userId",
      "GET /family/relationships",
    ]) {
      expect(text(before, route), route).not.toBe(text(blocker, route));
      expect(text(blocker, route), route).not.toContain("Dia");
    }
    expect(text(blocker, "GET /blocks")).toContain("Dia");
    // He is in all of them already.
    expect(text(blocker, "POST /families/preview")).toBe(text(before, "POST /families/preview"));
    expect(text(blocker, "GET /audit")).toContain("family.person_blocked");
  });
});

describe("a block", () => {
  let ada: Person;
  let ben: Person;
  let dia: Person;
  let family: string;
  beforeEach(async () => {
    [ada, ben, dia] = [await person("Ada"), await person("Ben"), await person("Dia")];
    family = await shareFamily(owner, ada.userId, ben.userId, dia.userId);
  });

  it("can be made twice, listed and undone, by whoever made it only", async () => {
    await block(ben, dia).expect(204);
    await block(ben, dia).expect(204);
    expect(await blocks(ben)).toEqual([
      { userId: dia.userId, firstName: "Dia", lastName: null, blockedAt: expect.any(String) },
    ]);
    expect(await blocks(dia)).toEqual([]);
    expect(await blocks(ada)).toEqual([]);
    await unblock(dia, ben).expect(404, NOT_FOUND);
    await unblock(ada, dia).expect(404, NOT_FOUND);
    await unblock(ben, dia).expect(204);
    await unblock(ben, dia).expect(404, NOT_FOUND);
    expect(await blocks(ben)).toEqual([]);
  });

  it("gives back all that was there before when it is undone", async () => {
    const answer = { type: "sibling", biologicalLink: true };
    await send(ben, "put", `/families/people/${dia.userId}/relationship`, answer).expect(204);
    await send(dia, "put", `/families/people/${ben.userId}/relationship`, answer).expect(204);
    await send(dia, "put", `/families/people/${ben.userId}/mute`, { muted: true }).expect(204);
    const all = async () =>
      Promise.all(
        [ben, dia].map(async (me) => {
          const them = me === ben ? dia : ben;
          return [
            (await about(me, them)).body,
            await people(me, family),
            (await send(me, "get", "/family/relationships")).body,
          ];
        }),
      );
    const before = await all();
    await block(ben, dia).expect(204);
    expect(await all()).not.toEqual(before);
    await unblock(ben, dia).expect(204);
    expect(await all()).toEqual(before);
    await alert(dia, ben).expect(201);
  });

  it("is refused for oneself, and for anyone I never shared a family with, in the same way", async () => {
    const [sam, future] = [await person("Sam"), await person("Fay")];
    await shareFamily(owner, sam.userId, future.userId);
    for (const them of [ben, sam, { userId: randomUUID() }]) {
      await block(ben, them).expect(404, NOT_FOUND);
      await unblock(ben, them).expect(404, NOT_FOUND);
    }
    await send(ben, "post", "/blocks", { userId: "none" }).expect(400);
    await send(ben, "delete", "/blocks/none").expect(400);
    expect((await events(ben)).map((e) => e.eventType)).toEqual([]);
  });

  it("works for someone who has left, and in both directions without a sign of the other", async () => {
    await send(dia, "delete", `/families/${family}/me`).expect(204);
    await block(ben, dia).expect(204);
    await block(dia, ben).expect(204);
    await unblock(ben, dia).expect(204);
    // Dia's own block is still there.
    await shareFamily(owner, ben.userId, dia.userId);
    await about(ben, dia).expect(404, NOT_FOUND);
  });

  it("keeps alerts from going either way, as if they were strangers", async () => {
    const stranger = await person("Sam");
    await block(ben, dia).expect(204);
    for (const [me, them] of [
      [ben, dia],
      [dia, ben],
    ] as const) {
      const [toThem, toStranger] = [await alert(me, them), await alert(me, stranger)];
      expect(toThem.status).toBe(403);
      expect(toThem.text.replace(them.userId, "ID")).toBe(
        toStranger.text.replace(stranger.userId, "ID"),
      );
    }
  });

  it("is in the log of whoever made it, without who it is about", async () => {
    await block(ben, dia).expect(204);
    await unblock(ben, dia).expect(204);
    const mine = await events(ben);
    expect(mine.map((e) => e.eventType).sort()).toEqual([
      "family.person_blocked",
      "family.person_unblocked",
    ]);
    for (const { subjectId, metadata } of mine)
      expect([subjectId, metadata]).toEqual([ben.userId, {}]);
    expect(await events(dia)).toEqual([]);
    const entries = await owner.auditEntry.findMany({ where: { targetUserId: ben.userId } });
    expect(JSON.stringify(entries)).not.toContain(dia.userId);
  });

  it("leaves the name to whoever manages the family, and to the other the manager's", async () => {
    for (const [me, them] of [
      [ada, dia],
      [ben, ada],
    ] as const) {
      await block(me, them).expect(204);
      for (const [one, other] of [
        [me, them],
        [them, me],
      ] as const) {
        const seen = (await people(one, family)).find((p) => p.userId === other.userId);
        expect(seen).toMatchObject({ firstName: expect.stringMatching(/./), age: null });
        await about(one, other).expect(404, NOT_FOUND);
        await alert(one, other).expect(403);
      }
    }
  });

  it("tells whoever made it when the other joins, and nobody else", async () => {
    const late = await person("Lea");
    await shareFamily(owner, ben.userId, late.userId);
    await block(ben, late).expect(204);
    const token = await linkOf(ada, family);
    const { body } = await send(late, "post", "/families/requests", { token, accept: ACCEPT });
    await send(ada, "post", `/families/${family}/requests/${body.requestId}`, {
      approve: true,
    }).expect(204);
    const kinds = async (me: Person) =>
      (await send(me, "get", "/notices").expect(200)).body.notices.map(
        (n: { kind: string }) => n.kind,
      );
    expect(await kinds(ben)).toContain("blocked_person_joined");
    for (const other of [ada, dia, late]) {
      expect(await kinds(other)).not.toContain("blocked_person_joined");
    }
  });
});

describe("when two people have blocked each other", () => {
  /** Each is in a family without the other, and can open its link. */
  async function apart() {
    const [ada, one, two] = [await person("Ada"), await person("Ben"), await person("Dia")];
    // They met in a family that is long over, so neither sees the other anywhere.
    await owner.familyMember.updateMany({
      where: { familyId: await shareFamily(owner, one.userId, two.userId) },
      data: {
        joinedAt: new Date(Date.now() - 90 * DAY),
        state: "ended",
        endedAt: new Date(Date.now() - 60 * DAY),
      },
    });
    const families = [
      await shareFamily(owner, ada.userId, one.userId),
      await shareFamily(owner, ada.userId, two.userId),
    ] as const;
    const links = [await linkOf(ada, families[0]), await linkOf(ada, families[1])] as const;
    const warned = async (me: Person) => {
      const token = me === one ? links[1] : links[0];
      const { body } = await send(me, "post", "/families/preview", { token }).expect(200);
      return body.someoneYouBlocked as boolean;
    };
    const flags = async () => [await warned(one), await warned(two)];
    /** Whether `me` gets a notice when `them` joins the family that `me` is in. */
    const joins = async (me: Person, them: Person) => {
      const token = me === one ? links[0] : links[1];
      const { body } = await send(them, "post", "/families/requests", { token, accept: ACCEPT });
      const path = `/families/${me === one ? families[0] : families[1]}/requests/${body.requestId}`;
      await send(ada, "post", path, { approve: true }).expect(204);
      const { body: list } = await send(me, "get", "/notices").expect(200);
      return list.notices.some((n: { kind: string }) => n.kind === "blocked_person_joined");
    };
    /** All that `me` can learn: the link's warning, the own blocks, and the notice. */
    const learns = async (me: Person) => ({
      flag: await warned(me),
      blocks: (await blocks(me)).map(({ blockedAt: _, ...rest }: { blockedAt: string }) =>
        JSON.stringify(rest).replace(me === one ? two.userId : one.userId, "THEM"),
      ),
      notice: await joins(me, me === one ? two : one),
    });
    return { ada, one, two, families, links, flags, joins, learns };
  }

  it("only the first is warned, by the link and by a notice", async () => {
    for (const secondOnly of [false, true]) {
      const { one, two, flags, joins } = await apart();
      await block(one, two).expect(204);
      expect(await flags()).toEqual([true, false]);
      await block(two, one).expect(204);
      // Again changes nothing about the order.
      await block(one, two).expect(204);
      expect(await flags()).toEqual([true, false]);
      expect(await (secondOnly ? joins(two, one) : joins(one, two))).toBe(!secondOnly);
    }
  });

  const SECOND = {
    nothing: [],
    "one block": ["block"],
    "a block, undone": ["block", "undo"],
    "a block, undone and done again": ["block", "undo", "block"],
  } as const;
  const does = (me: Person, them: Person, step: "block" | "undo" | undefined) =>
    step && (step === "block" ? block(me, them) : unblock(me, them)).expect(204);

  it.each([
    ["blocks", ["block"], true],
    ["undoes it", ["block", "undo"], false],
    ["undoes it and does it again", ["block", "undo", "block"], true],
    ["does so twice", ["block", "undo", "block", "undo", "block"], true],
  ] as const)("the first %s, and learns nothing of the other's block", async (_, steps, warned) => {
    const seen = [];
    for (const others of Object.values(SECOND)) {
      // The other one acts in between, or at the end.
      for (const between of [true, false]) {
        const { one, two, learns } = await apart();
        for (const [i, step] of steps.entries()) {
          await does(one, two, step);
          if (between) await does(two, one, others[i]);
        }
        for (const step of between ? others.slice(steps.length) : others) {
          await does(two, one, step);
        }
        seen.push(await learns(one));
      }
    }
    expect(seen[0]).toMatchObject({ flag: warned, notice: warned });
    for (const one of seen) expect(one).toEqual(seen[0]);
  });

  it.each([
    ["blocks", ["block"]],
    ["undoes it and does it again", ["block", "undo", "block"]],
  ] as const)(
    "the second %s, and is warned only while the first has no block",
    async (_, steps) => {
      for (const [firsts, warned] of [
        [["block"], false],
        [["block", "undo", "block"], false],
        [["block", "undo"], true],
      ] as const) {
        for (const secondStartsAfter of [1, firsts.length]) {
          const { one, two, learns } = await apart();
          for (const step of firsts.slice(0, secondStartsAfter)) await does(one, two, step);
          for (const step of steps) await does(two, one, step);
          for (const step of firsts.slice(secondStartsAfter)) await does(one, two, step);
          expect(await learns(two)).toEqual({
            flag: warned,
            // The name they could see: none, as for someone who left long ago.
            blocks: ['{"userId":"THEM","firstName":null,"lastName":null}'],
            notice: warned,
          });
        }
      }
    },
  );

  it("both are warned of the other as manager, whose name the link shows, but not as a member", async () => {
    const { ada, one, two, links, families, flags } = await apart();
    await block(one, two).expect(204);
    await block(two, one).expect(204);
    expect(await flags()).toEqual([true, false]);
    await owner.family.update({ where: { id: families[0] }, data: { creatorUserId: one.userId } });
    await owner.family.update({ where: { id: families[1] }, data: { creatorUserId: two.userId } });
    expect(await flags()).toEqual([true, true]);
    const { body } = await send(two, "post", "/families/preview", { token: links[0] });
    expect(body.creatorFirstName).toBe("Ben");
    // Someone who blocked nobody gets no warning.
    const { body: other } = await send(ada, "post", "/families/preview", { token: links[0] });
    expect(other.someoneYouBlocked).toBe(false);
    const joinedAt = new Date();
    await owner.familyMember.create({
      data: { familyId: families[0], userId: two.userId, state: "member", joinedAt },
    });
    expect(await flags()).toEqual([true, false]);
  });

  it("exactly one is the first, also when both do it at the same moment", async () => {
    for (let i = 0; i < 8; i++) {
      const { one, two, flags } = await apart();
      await Promise.all([block(one, two).expect(204), block(two, one).expect(204)]);
      expect((await flags()).sort()).toEqual([false, true]);
    }
  });
});

describe("the preview of a link", () => {
  it("warns a signed-in person of someone they blocked, and says nothing of being blocked", async () => {
    const [ada, ben, dia] = [await person("Ada"), await person("Ben"), await person("Dia")];
    await shareFamily(owner, ben.userId, dia.userId);
    await block(ben, dia).expect(204);
    const token = await linkOf(ada, await shareFamily(owner, ada.userId, dia.userId));
    const tokenOfBen = await linkOf(ben, await shareFamily(owner, ben.userId));
    const preview = async (me: Person | null, link: string) =>
      (await send(me, "post", "/families/preview", { token: link }).expect(200)).body;

    expect(await preview(ben, token)).toMatchObject({ members: 2, someoneYouBlocked: true });
    expect(await preview(ada, token)).toMatchObject({ members: 2, someoneYouBlocked: false });
    expect(await preview(dia, tokenOfBen)).toMatchObject({ members: 1, someoneYouBlocked: false });
    // Not signed in, so the answer can't say it, nor whether they were in the family.
    expect(Object.keys(await preview(null, token)).sort()).toEqual([
      "creatorFirstName",
      "members",
      "name",
    ]);
    await unblock(ben, dia).expect(204);
    expect(await preview(ben, token)).toMatchObject({ someoneYouBlocked: false });
  });

  it("says whether the person asking was in the family, however that ended", async () => {
    const [ada, sam] = [await person("Ada"), await person("Sam")];
    const family = await shareFamily(owner, ada.userId);
    const token = await linkOf(ada, family);
    const preview = async (link = token) =>
      (await send(sam, "post", "/families/preview", { token: link }).expect(200)).body;
    const ask = async (link = token): Promise<string> =>
      (await send(sam, "post", "/families/requests", { token: link, accept: ACCEPT }).expect(200))
        .body.requestId;
    const answer = async (id: string, approve: boolean) =>
      send(ada, "post", `/families/${family}/requests/${id}`, { approve }).expect(204);

    expect(await preview()).toMatchObject({ wasMember: false });
    // Asking and being let in. Someone who is in it now is not someone who was.
    const request = await ask();
    expect(await preview()).toMatchObject({ wasMember: false });
    await answer(request, true);
    expect(await preview()).toMatchObject({ wasMember: false });
    await send(sam, "delete", `/families/${family}/me`).expect(204);
    expect(await preview()).toMatchObject({ wasMember: true });
    // Also while asking to come back, and after being removed, which ends the old link.
    const again = await ask();
    expect(await preview()).toMatchObject({ wasMember: true });
    await answer(again, true);
    expect(await preview()).toMatchObject({ wasMember: false });
    await send(ada, "delete", `/families/${family}/people/${sam.userId}`).expect(204);
    const link = await linkOf(ada, family);
    expect(await preview(link)).toMatchObject({ wasMember: true });

    await send(ada, "delete", `/families/${family}`).expect(204);
    await send(sam, "post", "/families/preview", { token: link }).expect(404, {
      error: "link_not_working",
    });
  });

  it("does not take someone who was declined or only proposed for a former member", async () => {
    const [ada, sam] = [await person("Ada"), await person("Sam")];
    const family = await shareFamily(owner, ada.userId);
    const token = await linkOf(ada, family);
    const wasMember = async () =>
      (await send(sam, "post", "/families/preview", { token }).expect(200)).body.wasMember;
    const { body } = await send(sam, "post", "/families/requests", { token, accept: ACCEPT });
    await send(ada, "post", `/families/${family}/requests/${body.requestId}`, {
      approve: false,
    }).expect(204);
    expect(await wasMember()).toBe(false);
    const { id } = await owner.familyMember.create({
      data: { familyId: family, userId: sam.userId, state: "proposed" },
    });
    expect(await wasMember()).toBe(false);
    await owner.familyMember.update({
      where: { id },
      data: { state: "ended", endedAt: new Date() },
    });
    expect(await wasMember()).toBe(false);
  });

  it("says that only by what the person asking did, whatever others do", async () => {
    const [ada, sam, tia, ben] = [
      await person("Ada"),
      await person("Sam"),
      await person("Tia"),
      await person("Ben"),
    ];
    const family = await shareFamily(owner, ada.userId, sam.userId, ben.userId);
    await shareFamily(owner, ben.userId, sam.userId, tia.userId);
    await send(sam, "delete", `/families/${family}/me`).expect(204);
    const token = await linkOf(ada, family);
    const both = async () =>
      Promise.all(
        [sam, tia].map(
          async (me) =>
            (await send(me, "post", "/families/preview", { token }).expect(200)).body.wasMember,
        ),
      );
    for (const change of [
      () => block(ben, sam).expect(204),
      () => block(ben, tia).expect(204),
      () => block(sam, ben).expect(204),
      () => block(tia, ben).expect(204),
      () => unblock(ben, sam).expect(204),
      () =>
        owner.family.update({ where: { id: family }, data: { creatorUserId: ben.userId } }).then(),
      () =>
        owner.family.update({ where: { id: family }, data: { creatorUserId: ada.userId } }).then(),
      () => send(ben, "delete", `/families/${family}/me`).expect(204),
    ]) {
      await change();
      expect(await both()).toEqual([true, false]);
    }
  });

  it("warns a former member only of the manager, whose name it shows", async () => {
    const [ada, ben, dia] = [await person("Ada"), await person("Ben"), await person("Dia")];
    const family = await shareFamily(owner, ada.userId, ben.userId, dia.userId);
    const token = await linkOf(ada, family);
    const preview = async () =>
      (await send(dia, "post", "/families/preview", { token }).expect(200)).body;
    await block(dia, ben).expect(204);
    await send(dia, "delete", `/families/${family}/me`).expect(204);
    expect(await preview()).toMatchObject({ someoneYouBlocked: false, wasMember: true });
    await owner.family.update({ where: { id: family }, data: { creatorUserId: ben.userId } });
    expect(await preview()).toMatchObject({ someoneYouBlocked: true, wasMember: true });
    // Not someone who is a member now.
    await owner.familyMember.updateMany({
      where: { familyId: family, userId: dia.userId },
      data: { state: "member", endedAt: null },
    });
    expect(await preview()).toMatchObject({ someoneYouBlocked: false, wasMember: false });
  });

  it("does not leave out the warning for a session that has ended", async () => {
    const ada = await person("Ada");
    const token = await linkOf(ada, await shareFamily(owner, ada.userId));
    await send({ ...ada, bearer: "old" }, "post", "/families/preview", { token }).expect(401);
    await send(ada, "post", "/families/preview", { token: "wrong" }).expect(404, {
      error: "link_not_working",
    });
  });
});

it("takes the earlier of two blocks from before it was remembered who was first", async () => {
  // Our migrations up to, and without, the one that remembers it.
  const earlier = await mkdtemp(join(tmpdir(), "familia-migrations-"));
  let old: TestDb | undefined;
  let rows: PrismaClient | undefined;
  try {
    await cp(resolve(__dirname, "../prisma"), earlier, {
      recursive: true,
      filter: (source) =>
        !(/^\d{14}_/.test(basename(source)) && basename(source) >= "20261228400020"),
    });
    old = await createTestDb(join(earlier, "schema.prisma"));
    rows = new PrismaClient({ datasourceUrl: old.ownerUrl });
    await rows.$executeRaw`
      INSERT INTO "User" (id, "firstName", "updatedAt")
      SELECT id, 'Test', now() FROM unnest(ARRAY['a', 'b', 'c', 'd', 'e']) AS id`;
    // Saved in this order, which is not the order of the times.
    for (const [blocker, blocked, time] of [
      ["a", "b", "2026-02-02"],
      ["b", "a", "2026-01-01"],
      ["c", "d", "2026-01-01"],
      ["d", "c", "2026-02-02"],
      ["e", "a", "2026-01-01"],
      ["a", "e", "2026-01-01"],
      ["e", "b", "2026-01-01"],
    ]) {
      await rows.$executeRaw`
        INSERT INTO "PersonBlock" ("blockerId", "blockedId", "createdAt")
        VALUES (${blocker}, ${blocked}, ${time}::timestamp)`;
    }
    await runPrismaCli(["migrate", "deploy"], old.ownerUrl);
    expect(
      await rows.$queryRaw`SELECT "firstId", "otherId" FROM "FirstBlock" ORDER BY 1, 2`,
    ).toEqual([
      // At the same time: the lower ID.
      { firstId: "a", otherId: "e" },
      { firstId: "b", otherId: "a" },
      { firstId: "c", otherId: "d" },
      { firstId: "e", otherId: "b" },
    ]);
    expect(await rows.$queryRaw`SELECT count(*)::int AS n FROM "PersonBlock"`).toEqual([{ n: 7 }]);
  } finally {
    await rows?.$disconnect();
    await old?.drop();
    await rm(earlier, { recursive: true, force: true });
  }
});
