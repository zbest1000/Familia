// The link in the email "Your second step is on", for an owner who did not turn
// it on: someone else did, with their own app, and so locked the owner out.

import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes } from "node:crypto";

import { activityOf } from "@familia/domain";
import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestApp } from "./support/app";
import { createTestDb, createUser, type TestDb, waitUntilBlocked } from "./support/db";
import { startFakeSes, type FakeSes } from "./support/fake-ses";
import {
  advanceClock,
  appCode,
  type Credential,
  freezeClock,
  type SignInFlow,
  signInFlow,
  STEP_MS,
} from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";
import type { IncomingMessage, Server } from "node:http";

const DAY = 24 * 60 * 60_000;
const ENDED = { error: "link_ended" };
const originalEnv = { ...process.env };

type Entry = Parameters<typeof activityOf>[0];

let db: TestDb;
let ses: FakeSes;
let app: INestApplication;
let owner: PrismaClient;
let flow: SignInFlow;
let people = 0;

beforeAll(async () => {
  db = await createTestDb();
  ses = await startFakeSes();
  Object.assign(process.env, ses.env, { TRUSTED_PROXY_HOPS: "1" });
  app = await createTestApp(db);
  await app.listen(0, "127.0.0.1");
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  flow = signInFlow(app, ses);
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await ses?.close();
  await db?.drop();
  process.env = { ...originalEnv };
});

beforeEach(freezeClock);
afterEach(() => vi.useRealTimers());

const emails = (email: string, subject: string) =>
  ses.requests.filter((r) => r.to === email && r.subject === subject);

/** The token of each "it is on" email so far, once there are `count`. */
async function tokens(email: string, count: number): Promise<string[]> {
  await vi.waitFor(() => expect(emails(email, "Your second step is on")).toHaveLength(count));
  return emails(email, "Your second step is on").map(
    ({ text }) => /\/undo-second-step#([\w-]+)$/m.exec(text)?.[1] ?? "",
  );
}

/** A thief read one emailed code, signed in, and turned the second step on. */
async function lockedOut() {
  const email = `person${people++}@example.com`;
  const { userId } = await createUser(db, email);
  const mine = await flow.signInOnPhone(email);
  const thief = await flow.signInOnPhone(email);
  const second = await flow.turnOn(thief);
  await flow.send("get", "/users/me", mine).expect(401);
  const [token = ""] = await tokens(email, 1);
  return { email, userId, thief, token, ...second };
}

/** Until the function that it returns is called, `X-Clock` moves a request's clock. */
function clockPerRequest(): () => void {
  const offset = new AsyncLocalStorage<number>();
  const server = app.getHttpServer() as Server;
  const emit = server.emit.bind(server);
  server.emit = ((event: string, ...args: unknown[]) => {
    const asked = event === "request" ? (args[0] as IncomingMessage).headers["x-clock"] : 0;
    return offset.run(Number(asked ?? 0), () => emit(event, ...args));
  }) as typeof server.emit;
  const FrozenDate = Date;
  class RequestDate extends FrozenDate {
    constructor(...args: [] | [number]) {
      super(args.length ? args[0] : RequestDate.now());
    }
    static override now() {
      return FrozenDate.now() + (offset.getStore() ?? 0);
    }
  }
  globalThis.Date = RequestDate as DateConstructor;
  return () => {
    globalThis.Date = FrozenDate;
    server.emit = emit;
  };
}

const undo = (token: unknown) => flow.send("post", "/auth/totp/undo").send({ token });
const isOn = async (userId: string) =>
  (await owner.totpCredential.count({ where: { userId, confirmedAt: { not: null } } })) === 1;
const refused = (as: Credential) => flow.send("get", "/users/me", as).expect(401);

it("turns it off, signs everyone out, and lets the owner in with an emailed code", async () => {
  const { email, userId, thief, token } = await lockedOut();
  expect(Buffer.from(token, "base64url")).toHaveLength(32);
  const res = await undo(token).expect(204);
  expect(res.text).toBe("");
  await refused(thief);
  await flow.send("post", "/auth/refresh").send({ refreshToken: thief.refreshToken }).expect(401);
  expect(await owner.session.count({ where: { userId, revokedAt: null } })).toBe(0);
  expect(await owner.totpCredential.count({ where: { userId } })).toBe(0);
  expect(await owner.recoveryCode.count({ where: { userId } })).toBe(0);
  await flow.signInOnPhone(email);

  await vi.waitFor(() => expect(emails(email, "Your second step was undone")).toHaveLength(1));
  const text = emails(email, "Your second step was undone")[0]?.text ?? "";
  expect(text).toContain("hange your email password");
  expect(text).not.toContain(token);
  const [entry] = await owner.auditEntry.findMany({
    where: { targetUserId: userId, eventType: "security.mfa_changed", toState: "off" },
  });
  expect(entry).toMatchObject({
    fromState: "on",
    metadata: { via: "undo_link", sessionsEnded: 1 },
  });
});

it.each([
  ["off", "0"],
  ["on", "1"],
])(
  "says in their activity log that the link was used, not that they did it (family features %s)",
  async (_name, family) => {
    const { email, token } = await lockedOut();
    await undo(token).expect(204);
    const owners = await flow.signInOnPhone(email);
    process.env.FAMILY_ENABLED = family;
    try {
      const read = async (scope: string) =>
        (await flow.send("get", `/audit?scope=${scope}`, owners).expect(200)).body
          .items as (Entry & {
          toState: string;
          byMe: boolean;
          clientIp: string | null;
        })[];
      const all = await read("mine");
      const undone = all.filter(
        (e) => activityOf(e, { familyEnabled: false }) === "secondStepUndone",
      );
      expect(undone).toHaveLength(1);
      expect(undone[0]).toMatchObject({ byMe: false, clientIp: null });
      expect(undone[0]).not.toHaveProperty("actorUserId");
      // What was done with a session still says so.
      const on = all.filter((e) => activityOf(e, { familyEnabled: false }) === "secondStepOn");
      expect(on).toEqual([expect.objectContaining({ byMe: true, clientIp: expect.any(String) })]);
      const mine = (await read("by_me")).map((e) => activityOf(e, { familyEnabled: false }));
      expect(mine).toContain("secondStepOn");
      expect(mine).not.toContain("secondStepUndone");
    } finally {
      delete process.env.FAMILY_ENABLED;
    }
  },
);

it("keeps only a hash of the token", async () => {
  const { userId, token } = await lockedOut();
  const row = await owner.totpCredential.findUniqueOrThrow({ where: { userId } });
  expect(row.undoTokenHash).toBe(createHash("sha256").update(token).digest("hex"));
  const kept = [row, await owner.auditEntry.findMany({ where: { targetUserId: userId } })];
  expect(JSON.stringify(kept)).not.toContain(token);
});

it("gives one answer for every link that does not work", async () => {
  const [used, off, late] = [await lockedOut(), await lockedOut(), await lockedOut()];
  await undo(used.token).expect(204);
  await flow.send("delete", "/auth/totp", off.thief).expect(204);
  await owner.totpCredential.update({
    where: { userId: late.userId },
    data: { undoExpiresAt: new Date(Date.now() - 1) },
  });
  const guess = randomBytes(32).toString("base64url");
  const cases = [
    used.token,
    off.token,
    late.token,
    guess,
    "",
    "x",
    `${late.token}=`,
    late.token + "\n",
  ];
  for (const token of cases) await undo(token).expect(400, ENDED);
  expect(await isOn(late.userId)).toBe(true);
});

it("works for seven days", async () => {
  const [early, late] = [await lockedOut(), await lockedOut()];
  advanceClock(7 * DAY - 1_000);
  await undo(early.token).expect(204);
  advanceClock(2_000);
  await undo(late.token).expect(400, ENDED);
});

it("does not undo a later setup, whose own link works", async () => {
  const { email, userId, thief, token } = await lockedOut();
  await flow.send("delete", "/auth/totp", thief).expect(204);
  // Not while a new setup is only begun, and not after it.
  const { setupId, secret } = (await flow.send("post", "/auth/totp/setup", thief)).body;
  await undo(token).expect(400, ENDED);
  await flow
    .send("post", "/auth/totp/confirm", thief)
    .send({ setupId, code: appCode(secret) })
    .expect(204);
  await undo(token).expect(400, ENDED);
  expect(await isOn(userId)).toBe(true);
  const [, second] = await tokens(email, 2);
  await undo(second).expect(204);
  expect(await isOn(userId)).toBe(false);
});

it("still works after the thief replaced the recovery codes", async () => {
  const { userId, thief, token } = await lockedOut();
  const { setId } = (await flow.send("post", "/auth/totp/recovery-codes", thief)).body;
  await flow.send("post", "/auth/totp/recovery-codes/use", thief).send({ setId }).expect(204);
  await undo(token).expect(204);
  expect(await isOn(userId)).toBe(false);
});

it("works once when it is used twice at the same time", async () => {
  const { email, token } = await lockedOut();
  const statuses = (await Promise.all([undo(token), undo(token)])).map((r) => r.status);
  expect(statuses.sort()).toEqual([204, 400]);
  await vi.waitFor(() => expect(emails(email, "Your second step was undone")).toHaveLength(1));
});

describe("at the same moment as the thief", () => {
  /** The owner's undo and the thief's request both wait for the lock, in both orders. */
  async function race(
    userId: string,
    token: string,
    thiefs: () => PromiseLike<{ status: number }>,
  ) {
    const run = async (undoFirst: boolean) => {
      let results: Promise<{ status: number }[]> | undefined;
      await owner.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
          const [a, b] = undoFirst ? [() => undo(token), thiefs] : [thiefs, () => undo(token)];
          const first = Promise.resolve(a().then((r) => r));
          await waitUntilBlocked(owner, 1);
          const second = Promise.resolve(b().then((r) => r));
          await waitUntilBlocked(owner, 2);
          results = Promise.all([first, second]);
        },
        { timeout: 10_000 },
      );
      const statuses = ((await results) ?? []).map((r) => r.status);
      return undoFirst ? statuses : statuses.reverse(); // the undo first
    };
    return run;
  }

  const live = (userId: string) => owner.session.count({ where: { userId, revokedAt: null } });

  it.each([true, false])("who signs in with the app (undo first: %s)", async (undoFirst) => {
    const { email, userId, secret, token } = await lockedOut();
    advanceClock(STEP_MS);
    const id = await flow.secondStepId(email);
    const run = await race(userId, token, () => flow.secondStep(id, appCode(secret)));
    expect(await run(undoFirst)).toEqual([204, undoFirst ? 401 : 200]);
    expect(await live(userId)).toBe(0);
  });

  it.each([true, false])("who renews the session (undo first: %s)", async (undoFirst) => {
    const { userId, thief, token } = await lockedOut();
    const { refreshToken } = thief;
    const run = await race(userId, token, () =>
      flow.send("post", "/auth/refresh").send({ refreshToken }),
    );
    expect(await run(undoFirst)).toEqual([204, undoFirst ? 401 : 200]);
    expect(await live(userId)).toBe(0);
  });

  it.each([true, false])("who has an emailed code already (undo first: %s)", async (undoFirst) => {
    const { email, userId, token } = await lockedOut();
    const challenge = await flow.emailedCode(email);
    const run = await race(userId, token, () =>
      flow.send("post", "/auth/signin/verify").send(challenge),
    );
    expect((await run(undoFirst))[0]).toBe(204);
    expect(await live(userId)).toBe(0);
  });

  // Two servers run side by side, and their clocks are never quite the same.
  it.each([-10, 10])("on a server whose clock is %s ms off", async (offset) => {
    const { email, userId, token } = await lockedOut();
    const challenge = await flow.emailedCode(email);
    const run = await race(userId, token, () => {
      const res = flow.send("post", "/auth/signin/verify").set("X-Clock", String(offset));
      return res.send(challenge);
    });
    const restore = clockPerRequest();
    try {
      expect(await run(true)).toEqual([204, 401]);
    } finally {
      restore();
    }
    expect(await live(userId)).toBe(0);
  });

  it("who turns it off and on again: the newest link still works", async () => {
    const { email, userId, thief, token } = await lockedOut();
    const run = await race(userId, token, () => flow.send("delete", "/auth/totp", thief));
    expect(await run(false)).toEqual([400, 204]);
    await flow.turnOn(thief);
    const [, newest] = await tokens(email, 2);
    await undo(newest).expect(204);
    expect(await live(userId)).toBe(0);
  });
});

it("ends every session, also one that this server's clock takes for over", async () => {
  const { userId, thief, token } = await lockedOut();
  await owner.session.updateMany({ where: { userId }, data: { expiresAt: new Date() } });
  await flow.send("get", "/users/me", thief).expect(200); // its access token still counts
  await undo(token).expect(204);
  await refused(thief);
});

it("makes emailed codes useless that were sent before it", async () => {
  const { email, token } = await lockedOut();
  const waiting = await flow.emailedCode(email);
  await undo(token).expect(204);
  await flow.send("post", "/auth/signin/verify").send(waiting).expect(401);
  await flow.signInOnPhone(email);
});

it("limits guesses from one address", async () => {
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    const token = randomBytes(32).toString("base64url");
    const from = { "X-Forwarded-For": "192.0.2.90" };
    const res = await flow.send("post", "/auth/totp/undo", undefined, from).send({ token });
    statuses.push(res.status);
  }
  expect(statuses).toEqual([...Array(10).fill(400), 429]);
});
