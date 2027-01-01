// Web sign-in: an HttpOnly cookie instead of tokens, checked on every route.

import { createHash } from "node:crypto";

import { Prisma, PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { EmailService } from "../src/email/email.service";

import { createTestApp } from "./support/app";
import { createTestDb, type TestDb } from "./support/db";
import { signUpWith } from "./support/sign-in";

import type { INestApplication } from "@nestjs/common";

const ORIGIN = "http://localhost:3001";
// What the web app's own pages send.
const FROM_PAGE = { "X-Requested-With": "familia", Origin: ORIGIN };
const COOKIE = "__Host-session";
const PERSON_HEADER = "X-Familia-Person";
const DAY = 24 * 60 * 60_000;

let db: TestDb;
let app: INestApplication;
let owner: PrismaClient;
let lastCode = "";
let clients = 0;

beforeAll(async () => {
  process.env.TRUSTED_PROXY_HOPS = "1";
  db = await createTestDb();
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  vi.spyOn(app.get(EmailService), "sendOtp").mockImplementation(async ({ code }) => {
    lastCode = code;
  });
  for (const email of ["ada@example.com", "grace@example.com"]) {
    await signUp(email);
  }
});

afterAll(async () => {
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

type Method = "get" | "post" | "put" | "patch" | "delete";

/** A request from a new address each time, so that no rate limit applies. */
const send = (method: Method, path: string) =>
  request(app.getHttpServer())
    [method](path)
    .set("X-Forwarded-For", `10.0.${clients >> 8}.${clients++ & 255}`);

/** The person who got each session token. */
const personOf = new Map<string, string>();

/** From a page that was opened for the person whose session it is. */
const withCookie = (method: Method, path: string, token: string) => {
  const person = personOf.get(token);
  const req = send(method, path).set("Cookie", `${COOKIE}=${token}`);
  return person ? req.set(PERSON_HEADER, person) : req;
};

const sha256 = (token: string) => createHash("sha256").update(token).digest("hex");

async function startChallenge(purpose: "signup" | "signin", email: string): Promise<string> {
  return (await send("post", `/auth/${purpose}/start`).send({ email }).expect(200)).body
    .challengeId;
}

async function signUp(email: string): Promise<request.Response> {
  const challengeId = await startChallenge("signup", email);
  return signUpWith((path) => send("post", path), { email, challengeId, code: lastCode });
}

async function verifyOnWeb(email: string): Promise<request.Response> {
  const challengeId = await startChallenge("signin", email);
  return send("post", "/web/auth/signin/verify")
    .set(FROM_PAGE)
    .send({ challengeId, code: lastCode })
    .expect(200);
}

function setCookies(res: request.Response): string[] {
  return (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
}

function tokenOf(res: request.Response): string {
  const token = /^__Host-session=([^;]+)/.exec(setCookies(res)[0] ?? "")?.[1];
  if (!token) throw new Error("no session cookie");
  if (res.body.userId) personOf.set(token, res.body.userId);
  return token;
}

const signInOnWeb = async (email = "ada@example.com") => tokenOf(await verifyOnWeb(email));

async function signInOnPhone(email = "ada@example.com") {
  const challengeId = await startChallenge("signin", email);
  const res = await send("post", "/auth/signin/verify")
    .send({ challengeId, code: lastCode })
    .expect(200);
  return res.body as { userId: string; accessToken: string; refreshToken: string };
}

const sessionOf = (token: string) =>
  owner.session.findUniqueOrThrow({ where: { webTokenHash: sha256(token) } });

const works = (token: string) => withCookie("get", "/users/me", token).expect(200);
const isRefused = (token: string) => withCookie("get", "/users/me", token).expect(401);

/** Exactly these. Browsers use Max-Age, and Expires says the same for old ones. */
function expectAttributes(attributes: string[], maxAge: number): void {
  const expires = attributes.find((a) => a.startsWith("Expires=")) ?? "";
  expect(attributes.sort()).toEqual([
    expires,
    "HttpOnly",
    `Max-Age=${maxAge}`,
    "Path=/",
    "SameSite=Lax",
    "Secure",
  ]);
  const seconds = (Date.parse(expires.slice("Expires=".length)) - Date.now()) / 1000;
  expect(Math.abs(seconds - maxAge)).toBeLessThan(5);
}

function expectCleared(res: request.Response): void {
  expect(setCookies(res)).toHaveLength(1);
  const [pair, ...attributes] = (setCookies(res)[0] ?? "").split("; ");
  expect(pair).toBe(`${COOKIE}=`);
  // The same attributes as when it was set, or the browser keeps the old one.
  expectAttributes(attributes, 0);
}

describe("signing in", () => {
  it.each(["signup", "signin"] as const)("%s sets the cookie and returns no token", async (how) => {
    const res =
      how === "signup" ? await signUp("new@example.com") : await verifyOnWeb("ada@example.com");
    const token = tokenOf(res);

    // The second names the browser and is no way in: see new-device.test.ts.
    const names = setCookies(res).map((c) => c.split("=")[0]);
    const cleared = how === "signup" ? ["__Host-signup"] : [];
    expect(names).toEqual([COOKIE, "__Host-device", ...cleared]);
    const [, ...attributes] = (setCookies(res)[0] ?? "").split("; ");
    expectAttributes(attributes, 30 * 24 * 60 * 60);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);

    const session = await sessionOf(token);
    expect(res.body).toEqual({ userId: session.userId });
    expect(session.refreshTokenHash).toBeNull();
    // Only the hash is stored, and nothing in the response but the cookie has it.
    expect(JSON.stringify(session)).not.toContain(token);
    expect(JSON.stringify([res.body, { ...res.headers, "set-cookie": "" }])).not.toContain(token);
    await works(token);
  });

  it("makes a new token each time, and ends the session that the browser had", async () => {
    const first = await signInOnWeb();
    const elsewhere = await signInOnWeb();
    const challengeId = await startChallenge("signin", "ada@example.com");
    const res = await withCookie("post", "/web/auth/signin/verify", first)
      .set(FROM_PAGE)
      .send({ challengeId, code: lastCode })
      .expect(200);
    expect(tokenOf(res)).not.toBe(first);
    expect((await sessionOf(tokenOf(res))).id).not.toBe((await sessionOf(first)).id);
    await works(tokenOf(res));
    await isRefused(first);
    await works(elsewhere);
  });

  it("keeps the session that the browser had when the new code is wrong", async () => {
    const first = await signInOnWeb();
    const challengeId = await startChallenge("signin", "ada@example.com");
    const code = lastCode === "00000000" ? "00000001" : "00000000";
    await withCookie("post", "/web/auth/signin/verify", first)
      .set(FROM_PAGE)
      .send({ challengeId, code })
      .expect(401);
    await works(first);
  });

  it("refuses a sign-in that another site started, and does not use up the code", async () => {
    const challengeId = await startChallenge("signin", "ada@example.com");
    const verify = (headers: Record<string, string>) =>
      send("post", "/web/auth/signin/verify").set(headers).send({ challengeId, code: lastCode });
    await verify({}).expect(403);
    await verify({ Origin: ORIGIN }).expect(403);
    await verify({ "X-Requested-With": "familia" }).expect(403);
    await verify({ ...FROM_PAGE, Origin: "https://evil.example" }).expect(403);
    await verify(FROM_PAGE).expect(200);
  });

  it("refuses a wrong code without setting a cookie", async () => {
    const challengeId = await startChallenge("signin", "ada@example.com");
    const code = lastCode === "00000000" ? "00000001" : "00000000";
    const res = await send("post", "/web/auth/signin/verify")
      .set(FROM_PAGE)
      .send({ challengeId, code })
      .expect(401);
    expect(setCookies(res)).toEqual([]);
  });

  it("limits guesses from one address", async () => {
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      const res = await request(app.getHttpServer())
        .post("/web/auth/signin/verify")
        .set({ ...FROM_PAGE, "X-Forwarded-For": "192.0.2.77" })
        .send({});
      statuses.push(res.status);
    }
    expect(statuses).toEqual([...Array(10).fill(400), 429]);
  });
});

/** Every route that the running app serves, such as "get /users/me". */
function allRoutes(): string[] {
  type Layer = { route?: { path: string; methods: Record<string, boolean> } };
  const { router } = app.getHttpAdapter().getInstance() as { router: { stack: Layer[] } };
  return router.stack.flatMap(({ route }) =>
    route ? Object.keys(route.methods).map((m) => `${m} ${route.path}`) : [],
  );
}

// A page stays open while someone else signs in, in another tab of the same browser.
// The cookie is then theirs, and the page is not.
describe("the person that a page was opened for", () => {
  /** Nobody is known yet: these ask for no session, or say whose it is. */
  const NOBODY_KNOWN = [
    "get /health",
    "get /health/live",
    "get /health/ready",
    "get /health/startup",
    "post /auth/signup/start",
    "post /auth/signin/start",
    "post /auth/signin/verify",
    "post /auth/signin/second-step",
    "post /auth/refresh",
    "post /auth/totp/undo",
    "post /web/auth/signup/confirm",
    "get /web/auth/signup",
    "delete /web/auth/signup",
    "post /web/auth/signup/complete",
    "post /web/auth/signin/verify",
    "post /web/auth/signin/second-step",
    "delete /web/auth/session",
    "get /users/me",
    // For whoever scans the code of an emergency card. No session is looked at.
    "post /emergency/open",
    // For a doctor who has the link and the code of a visit share. Likewise.
    "post /doctor-shares/open",
    "post /doctor-shares/notes",
  ];

  const url = (path: string) => path.replace(/:\w+/g, "00000000-0000-4000-8000-000000000000");
  const from = (token: string, route: string, person?: string) => {
    const [method, path = ""] = route.split(" ") as [Method, string];
    const req = send(method, url(path)).set(FROM_PAGE).set("Cookie", `${COOKIE}=${token}`);
    return person === undefined ? req : req.set(PERSON_HEADER, person);
  };
  /** Every row of every table. */
  const wholeDatabase = async () => {
    const tables = [];
    for (const model of Object.values(Prisma.ModelName)) {
      const name = `${model[0]?.toLowerCase()}${model.slice(1)}` as "session";
      // eslint-disable-next-line security/detect-object-injection -- from the schema
      tables.push([model, (await owner[name].findMany()).map((r) => JSON.stringify(r)).sort()]);
    }
    return tables;
  };

  it("is needed on every route but these", async () => {
    const routes = allRoutes();
    expect(routes).toEqual(expect.arrayContaining(NOBODY_KNOWN));
    const rest = routes.filter((r) => !NOBODY_KNOWN.includes(r));
    expect(rest.length).toBeGreaterThan(30);

    const [bob, ada] = [await signInOnWeb("grace@example.com"), await signInOnWeb()];
    // Old enough that any use would renew the cookie and write the time.
    await lastUsed(bob, DAY);
    const [bobId = "", adaId = ""] = [personOf.get(bob), personOf.get(ada)];
    const before = await wholeDatabase();
    for (const route of rest) {
      for (const [person, status, error] of [
        [undefined, 400, "person_required"],
        ["", 400, "person_required"],
        [adaId, 409, "other_person"],
        [`${bobId}, ${bobId}`, 409, "other_person"],
      ] as const) {
        const res = await from(bob, route, person);
        expect([res.status, res.body], `${route} for ${person}`).toEqual([status, { error }]);
        expect(setCookies(res), route).toEqual([]);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await wholeDatabase()).toEqual(before);
  });

  it("is found out with /users/me, which refuses a page of someone else", async () => {
    const token = await signInOnWeb();
    const ada = personOf.get(token) ?? "";
    const { body } = await from(token, "get /users/me").expect(200);
    expect(body.id).toBe(ada);
    await from(token, "get /users/me", ada).expect(200);
    const other = personOf.get(await signInOnWeb("grace@example.com")) ?? "";
    const res = await from(token, "get /users/me", other).expect(409);
    expect(res.body).toEqual({ error: "other_person" });
  });

  it("cannot sign someone else out", async () => {
    const [bob, ada] = [await signInOnWeb("grace@example.com"), await signInOnWeb()];
    const res = await from(bob, "delete /web/auth/session", personOf.get(ada)).expect(409);
    expect(res.body).toEqual({ error: "other_person" });
    expect(setCookies(res)).toEqual([]);
    await works(bob);
    await from(bob, "delete /web/auth/session", personOf.get(bob)).expect(204);
    await isRefused(bob);
    // Nobody is signed in any more, so there is nobody to protect.
    await from(bob, "delete /web/auth/session", personOf.get(ada)).expect(204);
  });

  it("is of no interest to a phone", async () => {
    const { accessToken } = await signInOnPhone();
    for (const person of [{}, { [PERSON_HEADER]: "someone" }]) {
      const auth = { Authorization: `Bearer ${accessToken}`, ...person };
      await send("get", "/health/conditions").set(auth).expect(200);
      await send("post", "/health/conditions")
        .set(auth)
        .send({ name: "Asthma", status: "active" })
        .expect(201);
    }
  });
});

describe("requests from other sites", () => {
  const BAD: [string, Record<string, string>][] = [
    ["nothing", {}],
    ["no X-Requested-With", { Origin: ORIGIN }],
    ["another X-Requested-With", { ...FROM_PAGE, "X-Requested-With": "XMLHttpRequest" }],
    ["no Origin", { "X-Requested-With": "familia" }],
    ["a foreign Origin", { ...FROM_PAGE, Origin: "https://evil.example" }],
    ["a null Origin", { ...FROM_PAGE, Origin: "null" }],
    ["an Origin that only starts the same", { ...FROM_PAGE, Origin: `${ORIGIN}.evil.example` }],
    ["another port", { ...FROM_PAGE, Origin: "http://localhost:3002" }],
  ];

  it.each(BAD)("refuses POST, PATCH and DELETE with %s", async (_case, headers) => {
    const token = await signInOnWeb();
    const { body: condition } = await withCookie("post", "/health/conditions", token)
      .set(FROM_PAGE)
      .send({ name: "Asthma", status: "active" })
      .expect(201);
    const path = `/health/conditions/${condition.id}`;
    const count = await owner.condition.count();

    await withCookie("post", "/health/conditions", token)
      .set(headers)
      .send({ name: "Added", status: "active" })
      .expect(403);
    await withCookie("patch", path, token).set(headers).send({ name: "Changed" }).expect(403);
    await withCookie("delete", `${path}?permanent=true`, token).set(headers).expect(403);
    await withCookie("delete", "/web/auth/session", token).set(headers).expect(403);

    expect(await owner.condition.count()).toBe(count);
    const { body } = await withCookie("get", path, token).expect(200);
    expect(body).toMatchObject({ name: "Asthma", status: condition.status });
  });

  it("allows them from the web app", async () => {
    const token = await signInOnWeb();
    const { body } = await withCookie("post", "/health/conditions", token)
      .set(FROM_PAGE)
      .send({ name: "Asthma", status: "active" })
      .expect(201);
    const path = `/health/conditions/${body.id}`;
    await withCookie("patch", path, token).set(FROM_PAGE).send({ name: "Changed" }).expect(200);
    await withCookie("delete", `${path}?permanent=true`, token).set(FROM_PAGE).expect(200);
  });

  it("asks a bearer request for neither", async () => {
    const auth = `Bearer ${(await signInOnPhone()).accessToken}`;
    const { body } = await send("post", "/health/conditions")
      .set("Authorization", auth)
      .send({ name: "Asthma", status: "active" })
      .expect(201);
    const path = `/health/conditions/${body.id}`;
    await send("patch", path).set("Authorization", auth).send({ name: "Changed" }).expect(200);
    await send("delete", `${path}?permanent=true`).set("Authorization", auth).expect(200);
  });

  it("covers every route that changes something", async () => {
    const routes = allRoutes().filter((r) => !r.startsWith("get "));
    // These use no session: the code or token in the body is the proof.
    const open = [
      "post /auth/signup/start",
      "post /auth/signin/start",
      "post /auth/signin/verify",
      "post /auth/signin/second-step",
      "post /auth/totp/undo",
      "post /auth/refresh",
      "post /emergency/open",
      "post /doctor-shares/open",
      "post /doctor-shares/notes",
    ];
    expect(routes).toEqual(expect.arrayContaining(open));
    const guarded = routes.filter((r) => !open.includes(r));
    expect(guarded.length).toBeGreaterThan(15);

    const token = await signInOnWeb();
    for (const route of guarded) {
      const [method, path = ""] = route.split(" ") as [Method, string];
      const url = path.replace(/:\w+/g, "00000000-0000-4000-8000-000000000000");
      expect((await withCookie(method, url, token)).status, route).toBe(403);
    }
  });
});

describe("one kind of credential", () => {
  it("refuses a request with both a bearer token and the cookie", async () => {
    const token = await signInOnWeb();
    const { accessToken } = await signInOnPhone();
    for (const authorization of [`Bearer ${accessToken}`, `Bearer ${token}`, "Basic eDp5"]) {
      await withCookie("get", "/users/me", token).set("Authorization", authorization).expect(400);
    }
    await withCookie("delete", "/web/auth/session", token)
      .set({ ...FROM_PAGE, Authorization: `Bearer ${accessToken}` })
      .expect(400);
    await works(token);
    await send("get", "/users/me").set("Authorization", `Bearer ${accessToken}`).expect(200);
  });

  it("does not accept a web token as a bearer or refresh token", async () => {
    const token = await signInOnWeb();
    await send("get", "/users/me").set("Authorization", `Bearer ${token}`).expect(401);
    await send("post", "/auth/refresh").send({ refreshToken: token }).expect(401);
    await works(token);
  });

  it("does not accept a phone's tokens as the cookie", async () => {
    const { accessToken, refreshToken } = await signInOnPhone();
    await isRefused(accessToken);
    await isRefused(refreshToken);
  });

  it.each([
    ["an empty cookie", `${COOKIE}=`],
    ["an unknown token", `${COOKIE}=${"A".repeat(43)}`],
    ["a cookie with another name", "session=x; Host-session=y"],
  ])("refuses %s", async (_case, cookie) => {
    await send("get", "/users/me").set("Cookie", cookie).expect(401);
  });

  it("refuses two session cookies, rather than choosing one", async () => {
    const token = await signInOnWeb();
    await send("get", "/users/me")
      .set("Cookie", `${COOKIE}=${token}; ${COOKIE}=${token}`)
      .expect(401);
  });
});

/** As if the session was last used this long ago. */
async function lastUsed(token: string, ago: number) {
  const { id } = await sessionOf(token);
  const at = new Date(Date.now() - ago);
  const data = { lastSeenAt: at, expiresAt: new Date(at.getTime() + 30 * DAY) };
  await owner.session.update({ where: { id }, data });
  return data;
}

describe("how long a session lasts", () => {
  const daysLeft = async (token: string) =>
    ((await sessionOf(token)).expiresAt.getTime() - Date.now()) / DAY;

  it("starts at 30 days", async () => {
    expect(await daysLeft(await signInOnWeb())).toBeCloseTo(30, 2);
  });

  it("extends to day 59 when used on day 29", async () => {
    const token = await signInOnWeb();
    await lastUsed(token, 29 * DAY);
    const res = await works(token);
    // The browser's 30 days start again too.
    expect(setCookies(res)).toHaveLength(1);
    expect(tokenOf(res)).toBe(token);
    expectAttributes((setCookies(res)[0] ?? "").split("; ").slice(1), 30 * 24 * 60 * 60);
    // Written after the response, so wait for it.
    await vi.waitFor(async () => expect(await daysLeft(token)).toBeCloseTo(30, 2), 5_000);
  });

  it("ends after 30 days without use, and does not come back", async () => {
    const token = await signInOnWeb();
    const { expiresAt } = await lastUsed(token, 30 * DAY + 1_000);
    const res = await isRefused(token);
    expect(res.body).toEqual({ error: "session_ended" });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect((await sessionOf(token)).expiresAt).toEqual(expiresAt);
  });

  it("writes the last use at most once every 5 minutes", async () => {
    const token = await signInOnWeb();
    const recent = await lastUsed(token, 4 * 60_000);
    expect(setCookies(await works(token))).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await sessionOf(token)).toMatchObject(recent);

    const older = await lastUsed(token, 6 * 60_000);
    await works(token);
    await vi.waitFor(async () => {
      expect((await sessionOf(token)).lastSeenAt.getTime()).toBeGreaterThan(
        older.lastSeenAt.getTime(),
      );
    }, 5_000);
  });

  it("answers normally when the last use cannot be written", async () => {
    const token = await signInOnWeb();
    const { lastSeenAt } = await lastUsed(token, DAY);
    await owner.$executeRaw`REVOKE UPDATE ON "Session" FROM familia_system`;
    try {
      await works(token);
      // An error that nobody handles in this time fails the test run.
      await new Promise((resolve) => setTimeout(resolve, 300));
    } finally {
      await owner.$executeRaw`GRANT UPDATE ON "Session" TO familia_system`;
    }
    expect((await sessionOf(token)).lastSeenAt).toEqual(lastSeenAt);
  });
});

describe("signing out", () => {
  it("only clears the cookie when that request would also have renewed it", async () => {
    const token = await signInOnWeb();
    await lastUsed(token, DAY);
    const { id } = await sessionOf(token);
    expectCleared(
      await withCookie("delete", `/auth/sessions/${id}`, token).set(FROM_PAGE).expect(204),
    );
  });

  it("is not limited as strictly as signing in", async () => {
    for (let i = 0; i < 12; i++) {
      await request(app.getHttpServer())
        .delete("/web/auth/session")
        .set({ ...FROM_PAGE, "X-Forwarded-For": "192.0.2.78" })
        .expect(204);
    }
  });

  it("ends the session at once and clears the cookie", async () => {
    const token = await signInOnWeb();
    const other = await signInOnWeb();
    const res = await withCookie("delete", "/web/auth/session", token).set(FROM_PAGE).expect(204);
    expectCleared(res);
    await isRefused(token);
    await works(other);
    const { id } = await sessionOf(token);
    const events = await owner.auditEntry.findMany({ where: { subjectId: id } });
    expect(events.map((e) => e.eventType).sort()).toEqual(["auth.signed_in", "auth.signed_out"]);
  });

  it("clears the cookie even if the session has already ended", async () => {
    const token = await signInOnWeb();
    for (let i = 0; i < 2; i++) {
      const res = await withCookie("delete", "/web/auth/session", token).set(FROM_PAGE).expect(204);
      expectCleared(res);
    }
  });
});

describe("the list of sessions", () => {
  const list = async (token: string) =>
    (await withCookie("get", "/auth/sessions", token).expect(200)).body as {
      id: string;
      current: boolean;
    }[];
  const phoneSession = (refreshToken: string) =>
    owner.session.findUniqueOrThrow({ where: { refreshTokenHash: sha256(refreshToken) } });

  it("shows this person's web and phone sessions, with only what the page needs", async () => {
    const email = "list@example.com";
    const token = tokenOf(await signUp(email));
    const phone = await signInOnPhone(email);
    const ended = await signInOnWeb(email);
    await withCookie("delete", "/web/auth/session", ended).set(FROM_PAGE).expect(204);
    const expired = await signInOnWeb(email);
    await owner.session.update({
      where: { webTokenHash: sha256(expired) },
      data: { expiresAt: new Date() },
    });
    const web = await sessionOf(token);
    await owner.session.update({
      where: { id: web.id },
      data: {
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
      },
    });

    const sessions = await list(token);
    expect(sessions).toHaveLength(2);
    expect(sessions).toEqual(
      expect.arrayContaining([
        {
          id: web.id,
          kind: "web",
          browser: "Chrome",
          system: "macOS",
          signedInAt: web.createdAt.toISOString(),
          lastSeenAt: web.lastSeenAt.toISOString(),
          current: true,
        },
        expect.objectContaining({
          id: (await phoneSession(phone.refreshToken)).id,
          kind: "app",
          current: false,
        }),
      ]),
    );

    // The phone sees the same list, with itself as the current one.
    const { body } = await send("get", "/auth/sessions")
      .set("Authorization", `Bearer ${phone.accessToken}`)
      .expect(200);
    expect(body.map((s: { id: string }) => s.id).sort()).toEqual(sessions.map((s) => s.id).sort());
    expect(body.find((s: { current: boolean }) => s.current).kind).toBe("app");
  });

  it("needs a session", async () => {
    await send("get", "/auth/sessions").expect(401);
    await send("delete", "/auth/sessions/x").expect(401);
  });

  it("does not let anyone end someone else's session", async () => {
    const mine = await signInOnWeb("grace@example.com");
    const theirs = await signInOnWeb("ada@example.com");
    const phone = await signInOnPhone("ada@example.com");
    const ids = [(await sessionOf(theirs)).id, (await phoneSession(phone.refreshToken)).id];
    const visible = (await list(mine)).map((s) => s.id);
    for (const id of ids) expect(visible).not.toContain(id);

    for (const id of [...ids, "00000000-0000-4000-8000-000000000000", "x"]) {
      const res = await withCookie("delete", `/auth/sessions/${id}`, mine)
        .set(FROM_PAGE)
        .expect(404);
      expect(setCookies(res)).toEqual([]);
    }
    await works(theirs);
    await send("get", "/users/me").set("Authorization", `Bearer ${phone.accessToken}`).expect(200);
    expect(
      await owner.auditEntry.count({
        where: { subjectId: { in: ids }, eventType: "auth.session_revoked" },
      }),
    ).toBe(0);
  });

  it("ends another browser's session from the next request, and clears its cookie", async () => {
    const mine = await signInOnWeb();
    const other = await signInOnWeb();
    const { id } = await sessionOf(other);
    await withCookie("delete", `/auth/sessions/${id}`, mine).set(FROM_PAGE).expect(204);

    const res = await isRefused(other);
    expect(res.body).toEqual({ error: "session_ended" });
    expectCleared(res);
    await works(mine);
    expect((await list(mine)).map((s) => s.id)).not.toContain(id);
    // Already ended, so there is nothing to end.
    await withCookie("delete", `/auth/sessions/${id}`, mine).set(FROM_PAGE).expect(404);
    expect(
      await owner.auditEntry.count({ where: { subjectId: id, eventType: "auth.session_revoked" } }),
    ).toBe(1);
  });

  it("ends a phone's session, including its refresh token", async () => {
    const mine = await signInOnWeb();
    const phone = await signInOnPhone();
    const { id } = await phoneSession(phone.refreshToken);
    await withCookie("delete", `/auth/sessions/${id}`, mine).set(FROM_PAGE).expect(204);
    await send("get", "/users/me").set("Authorization", `Bearer ${phone.accessToken}`).expect(401);
    await send("post", "/auth/refresh").send({ refreshToken: phone.refreshToken }).expect(401);
  });

  it("clears the cookie when someone ends the session they are using", async () => {
    const token = await signInOnWeb();
    const { id } = await sessionOf(token);
    const res = await withCookie("delete", `/auth/sessions/${id}`, token)
      .set(FROM_PAGE)
      .expect(204);
    expectCleared(res);
    await isRefused(token);
  });

  it("cannot be escaped by refreshing while the session is being ended", async () => {
    const phone = await signInOnPhone();
    const { id } = await phoneSession(phone.refreshToken);
    let refresh: Promise<request.Response> | undefined;
    await owner.$transaction(async (tx) => {
      await tx.session.update({ where: { id }, data: { revokedAt: new Date() } });
      // Not committed yet, so the refresh still reads an active session, and
      // then waits for this transaction before it can change the row.
      refresh = send("post", "/auth/refresh")
        .send({ refreshToken: phone.refreshToken })
        .then((res) => res);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    expect((await refresh)?.status).toBe(401);
  });
});

it("tells browsers and shared caches to keep no response", async () => {
  const token = await signInOnWeb();
  const ok = await works(token);
  const refused = await send("get", "/users/me").expect(401);
  for (const res of [ok, refused]) expect(res.headers["cache-control"]).toBe("no-store");
});

it("does not tell a signed-out visitor that a session ended", async () => {
  const res = await send("get", "/users/me").expect(401);
  expect(res.body.error).not.toBe("session_ended");
  expect(setCookies(res)).toEqual([]);
});
