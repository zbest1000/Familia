// Rows that involve two people, and the database functions that let one person
// act on another's rows. Run as the app's restricted database user.

import { randomUUID } from "node:crypto";

import { presetScopes } from "@familia/consent-engine";
import { countingVersions } from "@familia/copy";
import { Preset } from "@familia/domain";
import { ConfigService } from "@nestjs/config";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { UserDbService } from "../../src/common/user-db.service";
import { createTestDb, createUser, type TestDb } from "../support/db";
import { shareFamily } from "../support/families";

type Tx = Prisma.TransactionClient;

let db: TestDb;
let owner: PrismaClient;
let userDb: UserDbService;

// New for each test. `me` and `relative` have a relationship on both sides;
// `stranger` has none with either.
let me: string;
let relative: string;
let stranger: string;

const REFUSED = "violates row-level security policy";

beforeAll(async () => {
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  process.env.DATABASE_URL = db.appUrl;
  userDb = new UserDbService(new ConfigService());
});

afterAll(async () => {
  await userDb?.onModuleDestroy();
  await owner?.$disconnect();
  await db?.drop();
});

beforeEach(async () => {
  const newUserId = async () => (await createUser(db, `${randomUUID()}@example.com`)).userId;
  [me, relative, stranger] = [await newUserId(), await newUserId(), await newUserId()];
  await relate(me, relative);
  await relate(relative, me);
});

const as = <T>(userId: string, fn: (tx: Tx) => Promise<T>) => userDb.runForAnyAccount(userId, fn);

async function relate(userId: string, relatedUserId: string, type = "cousin"): Promise<string> {
  return (await owner.familyRelationship.create({ data: { userId, relatedUserId, type } })).id;
}

async function grant(
  grantorUserId: string,
  recipientUserId: string,
  state = "active",
): Promise<string> {
  const data = { preset: "emergency", consentTermsVersion: "test", state };
  const created = await owner.consentGrant.create({
    data: { ...data, grantorUserId, recipientUserId, scopes: ["emergency_profile"] },
  });
  return created.id;
}

const alertData = (senderUserId: string) => ({
  senderUserId,
  type: "general_health_update",
  topic: "Topic",
  personalNote: "private note",
  disclosureMode: "anonymous",
  state: "sent",
  contentHash: "test",
});

const recipientData = (alertId: string, recipientUserId: string) => ({
  alertId,
  recipientUserId,
  relationshipClass: "general_family",
  messageVariantKey: "test",
  renderedMessage: "Message",
  renderedMessageHash: "test",
  state: "delivered",
});

/** An alert from `sender` to `recipient`. Returns its ID. */
async function sendAlert(sender: string, recipient: string): Promise<string> {
  const { id } = await owner.alert.create({ data: alertData(sender) });
  await owner.alertRecipient.create({ data: recipientData(id, recipient) });
  return id;
}

describe("functions that run as the owner", () => {
  it("are open only to the roles that need them, and have a fixed search path", async () => {
    const functions = await owner.$queryRaw<{ name: string; roles: string[]; config: string[] }[]>`
      SELECT p.proname AS name, p.proconfig AS config, ARRAY(
        SELECT r.rolname::text FROM pg_roles r
        WHERE r.rolname IN ('familia_app', 'familia_system', 'familia_worker')
          AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
        ORDER BY r.rolname
      ) AS roles
      FROM pg_proc p
      WHERE p.prosecdef AND p.pronamespace IN ('app'::regnamespace, 'public'::regnamespace)
      ORDER BY p.proname`;
    expect(functions.map(({ name, roles }) => [name, ...roles])).toEqual([
      ["abandoned_uploads", "familia_system"],
      ["accept_consent", "familia_app", "familia_system"], // sign-up is on the second one
      ["acknowledge_alert", "familia_app"],
      ["address_for_request", "familia_app"],
      ["agree_to_family", "familia_app"],
      ["agreed_blood_relatives", "familia_app"],
      ["alert_limit", "familia_app"],
      ["alert_recipients", "familia_app"],
      ["answer_offer", "familia_app"],
      ["answers_with", "familia_app"],
      ["ask_to_join", "familia_app"],
      ["audit_trail", "familia_app"],
      ["block_person", "familia_app"],
      ["blocked_in", "familia_app"],
      ["blocked_people", "familia_app"],
      ["cancel_join_request", "familia_app"],
      ["close_family", "familia_app"],
      ["confirm_guardian", "familia_app"],
      ["connected_people", "familia_app"],
      ["create_family", "familia_app"],
      ["decide_join_request", "familia_app"],
      ["decline_proposed_family", "familia_app"],
      ["delete_old_codes", "familia_system"],
      ["delete_old_late_actions", "familia_system"],
      ["emergency_card_changed"], // a trigger: nobody calls it
      ["end_family_link", "familia_app"],
      ["end_family_sharing"], // a trigger, when someone is no longer in a family
      ["end_guardian_invite", "familia_app"],
      ["end_guardian_link", "familia_app"],
      ["end_item_sharing"], // a trigger: nobody calls it
      ["end_links_of_minor"], // a trigger: nobody calls it
      ["end_medication_schedule"], // a trigger: nobody calls it
      ["end_my_guardian_links", "familia_app"],
      ["end_none_statement"], // a trigger: nobody calls it
      ["family_link", "familia_app"],
      ["family_of_draft", "familia_app"],
      ["family_people", "familia_app"],
      ["finish_grown_up_links", "familia_system"],
      ["forget_names_of_former_members", "familia_system"],
      ["forget_upload", "familia_system"],
      ["give_up_on_document", "familia_system"],
      ["guardian_deleted"], // a trigger: nobody calls it
      ["guardian_emergency_card", "familia_app"],
      ["join_requests", "familia_app"],
      ["keep_birth_date_of_minor"], // a trigger: nobody calls it
      ["leave_all_families", "familia_app"],
      // For whoever has the link and the code of a visit share. See doctor-access.test.ts.
      ["leave_doctor_notes", "familia_app"],
      ["leave_family", "familia_app"],
      ["lock_my_account_if_ready", "familia_app", "familia_worker"],
      ["lock_my_alerts", "familia_app"],
      ["my_families", "familia_app"],
      ["my_family_of_link", "familia_app"],
      ["my_guardian_invite", "familia_app"],
      ["my_guardian_links", "familia_app"],
      ["my_join_requests", "familia_app"],
      ["my_offers", "familia_app"],
      ["my_proposed_families", "familia_app"],
      ["my_relationships", "familia_app"],
      ["my_sharing", "familia_app"],
      ["my_teen_shares", "familia_app"],
      ["offer_family", "familia_app"],
      ["open_doctor_share", "familia_app"], // for the link and the code of a visit share, likewise
      // For whoever has the code of a card, signed out. See emergency.test.ts.
      ["open_emergency_card", "familia_app"],
      ["preview_family", "familia_app", "familia_system"], // a link can be opened signed out
      ["preview_guardian_invite", "familia_app"],
      ["preview_shared", "familia_app"],
      ["read_shared", "familia_app"],
      ["ready_recipients", "familia_app"],
      ["received_alerts", "familia_app"],
      ["refuse_connection_of_minor"], // a trigger: nobody calls it
      ["refuse_none_statement"], // likewise
      ["reminders_to_look_at", "familia_system"],
      ["remove_member", "familia_app"],
      ["requeue_document", "familia_system"],
      ["restrict_my_account", "familia_app"],
      ["see_guardian_notices", "familia_app"],
      ["sensitive_to_share", "familia_app"],
      ["set_family_link", "familia_app"],
      ["set_guardian_invite", "familia_app"],
      ["set_muted", "familia_app"],
      ["set_relationship", "familia_app"],
      ["share_as_family", "familia_app"],
      ["share_with_family", "familia_app"],
      ["share_with_person", "familia_app"],
      ["shared_with_me", "familia_app"],
      ["sharing_views", "familia_app"],
      ["stop_sharing", "familia_app"],
      ["take_back_offer", "familia_app"],
      ["take_guardian_emails", "familia_system"],
      ["unblock_person", "familia_app"],
      ["waiting_documents", "familia_system"],
      ["was_member", "familia_app"],
      ["withdraw_consent", "familia_app"],
    ]);
    for (const { config } of functions) {
      expect(config).toEqual(["search_path=pg_catalog, pg_temp"]);
    }
  });
});

describe("agreements", () => {
  const [V1, V2] = ["2026-01-01", "2026-01-01-2"];
  const consentsOf = (userId: string) =>
    owner.consentRecord.findMany({ where: { userId }, orderBy: { acceptedAt: "asc" } });
  const call = async (tx: Tx, query: Prisma.Sql) =>
    (await tx.$queryRaw<{ done: boolean }[]>(query))[0]?.done;
  const accept = (tx: Tx, version = V2, kind = "terms") =>
    call(tx, Prisma.sql`SELECT app.accept_consent(${kind}, ${version}) AS done`);
  const withdraw = (tx: Tx, kind = "terms") =>
    call(tx, Prisma.sql`SELECT app.withdraw_consent(${kind}) AS done`);

  beforeEach(async () => {
    await owner.consentRecord.deleteMany();
  });

  it("are saved for the person who gives them, once for each version", async () => {
    expect(await as(me, (tx) => accept(tx, V1))).toBe(true);
    expect(await as(me, (tx) => accept(tx, V1))).toBe(false);
    expect(await as(me, (tx) => accept(tx, V2))).toBe(true);
    const saved = await consentsOf(me);
    expect(saved).toMatchObject([
      { kind: "terms", version: V1, withdrawnAt: null },
      { kind: "terms", version: V2, withdrawnAt: null },
    ]);
    for (const { acceptedAt } of saved) {
      expect(Math.abs(acceptedAt.getTime() - Date.now())).toBeLessThan(60_000);
    }
    expect(await consentsOf(stranger)).toEqual([]);
  });

  it("are withdrawn for every version of one kind, and stay as history", async () => {
    await as(me, (tx) => accept(tx, V1));
    await as(me, (tx) => accept(tx, V2));
    await as(me, (tx) => accept(tx, V1, "health_data"));
    await as(stranger, (tx) => accept(tx, V1));

    expect(await as(me, (tx) => withdraw(tx))).toBe(true);
    const withdrawn = await consentsOf(me);
    expect(withdrawn.map((c) => [c.kind, c.version, c.withdrawnAt !== null])).toEqual([
      ["terms", V1, true],
      ["terms", V2, true],
      ["health_data", V1, false],
    ]);
    expect((await consentsOf(stranger)).map((c) => c.withdrawnAt)).toEqual([null]);

    // A second time changes nothing, and agreeing again is a new entry.
    expect(await as(me, (tx) => withdraw(tx))).toBe(false);
    expect(await as(me, (tx) => accept(tx, V2))).toBe(true);
    const [first, second, , again] = await consentsOf(me);
    expect([first, second]).toEqual(withdrawn.slice(0, 2));
    expect(again).toMatchObject({ kind: "terms", version: V2, withdrawnAt: null });
  });

  it("are saved once when a person agrees twice at the same moment", async () => {
    const answers = await Promise.all([1, 2, 3, 4].map(() => as(me, (tx) => accept(tx))));
    expect(answers.filter(Boolean)).toHaveLength(1);
    expect(await consentsOf(me)).toHaveLength(1);
  });

  it("cannot be saved for nobody, or for a kind or a version that no text can have", async () => {
    const nobody = new PrismaClient({ datasourceUrl: db.appUrl });
    try {
      // Postgres: a column that must have a value got none.
      await expect(accept(nobody)).rejects.toThrow("23502");
      expect(await withdraw(nobody)).toBe(false);
    } finally {
      await nobody.$disconnect();
    }
    await expect(as(me, (tx) => accept(tx, V1, "other"))).rejects.toThrow("ConsentRecord_kind");
    const wrong = [
      "",
      "no-such-version",
      "2026-1-1",
      "2026-01-01-0",
      `${V1}\n`,
      V1.repeat(100_000),
    ];
    for (const version of wrong) {
      await expect(as(me, (tx) => accept(tx, version))).rejects.toThrow("ConsentRecord_version");
    }
    expect(await owner.consentRecord.count()).toBe(0);
  });

  it("can be saved by sign-up, for the person it names, but not withdrawn", async () => {
    const system = new PrismaClient({ datasourceUrl: db.systemUrl });
    const asMe = <T>(fn: (tx: Tx) => Promise<T>) =>
      system.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${me}, true)`;
        return fn(tx);
      });
    try {
      expect(await asMe((tx) => accept(tx))).toBe(true);
      await expect(asMe((tx) => withdraw(tx))).rejects.toThrow("permission denied for function");
      expect(await consentsOf(me)).toMatchObject([{ version: V2, withdrawnAt: null }]);
    } finally {
      await system.$disconnect();
    }
  });
});

describe("a restriction", () => {
  const reasonOf = async (id: string) =>
    (await owner.user.findUniqueOrThrow({ where: { id } })).restrictedReason;
  const restrict = (reason: string | null) =>
    as(me, async (tx) => {
      const [row] = await tx.$queryRaw<{ done: boolean }[]>`
        SELECT app.restrict_my_account(${reason}) AS done`;
      return row?.done;
    });

  it("is for the person themselves, and never changes or ends", async () => {
    await expect(restrict(null)).rejects.toThrow("a reason is required");
    await expect(restrict("other")).rejects.toThrow("User_restricted_reason");
    expect(await reasonOf(me)).toBeNull();

    expect(await restrict("under_18")).toBe(true);
    expect(await restrict("country_closed")).toBe(false);
    await expect(restrict(null)).rejects.toThrow("a reason is required");
    expect([await reasonOf(me), await reasonOf(stranger)]).toEqual(["under_18", null]);
  });

  it("can't be changed by the app in another way, unlike the rest of the account", async () => {
    await restrict("under_18");
    const change = (data: Prisma.UserUpdateInput) =>
      as(me, (tx) => tx.user.update({ where: { id: me }, data }));
    await expect(change({ restrictedReason: null })).rejects.toThrow("permission denied");
    await change({ firstName: "Changed", dateOfBirth: null });
    expect(await reasonOf(me)).toBe("under_18");
  });
});

describe("whether an account is ready", () => {
  // createUser gives everyone these.
  const { terms, health_data } = countingVersions();

  it("is told to a sender about the recipients of their own alert only", async () => {
    const recipients = (tx: Tx, alertId: string) =>
      tx.$queryRaw<{ id: string }[]>`
        SELECT * FROM app.ready_recipients(${alertId}, ${terms}::text[], ${health_data}::text[])
          AS id`;
    const mine = await sendAlert(me, relative);
    const theirs = await sendAlert(relative, stranger);
    await as(me, async (tx) => {
      expect(await recipients(tx, mine)).toEqual([{ id: relative }]);
      expect(await recipients(tx, theirs)).toEqual([]);
    });
    // And only while the sender is ready too.
    await owner.user.update({ where: { id: me }, data: { restrictedReason: "under_18" } });
    expect(await as(me, (tx) => recipients(tx, mine))).toEqual([]);
  });

  it("is told to the worker about the person it works for, and nothing else is", async () => {
    const worker = new PrismaClient({ datasourceUrl: db.workerUrl });
    const ready = (userId: string) =>
      worker.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
        const [row] = await tx.$queryRaw<{ ready: boolean }[]>`
          SELECT app.lock_my_account_if_ready(${terms}::text[], ${health_data}::text[]) AS ready`;
        return row?.ready;
      });
    try {
      await owner.user.update({
        where: { id: relative },
        data: { restrictedReason: "country_closed" },
      });
      expect([await ready(me), await ready(relative)]).toEqual([true, false]);
      // Nobody, and someone who does not exist.
      expect([await ready(""), await ready("no-such-person")]).toEqual([false, false]);
      for (const table of ["User", "ConsentRecord"]) {
        await expect(worker.$queryRawUnsafe(`SELECT id FROM "${table}"`)).rejects.toThrow(
          `permission denied for table ${table}`,
        );
      }
      await expect(
        worker.$queryRaw`SELECT app.account_state(${me}, ${terms}::text[], ${health_data}::text[])`,
      ).rejects.toThrow("permission denied for function");
    } finally {
      await worker.$disconnect();
    }
  });
});

it.each(Preset.options)(
  "old sharing choices know the same scopes for '%s' as the consent engine",
  async (preset) => {
    const [row] = await owner.$queryRaw<{ scopes: string[] }[]>`
    SELECT app.preset_scopes(${preset}) AS scopes`;
    expect(row?.scopes).toEqual(presetScopes(preset));
  },
);

describe("relatives by blood", () => {
  const agreed = async (userId: string) =>
    (
      await as(
        userId,
        (tx) => tx.$queryRaw<{ id: string }[]>`SELECT * FROM app.agreed_blood_relatives() AS id`,
      )
    ).map((row) => row.id);
  const say = (userId: string, biologicalLink: boolean | null) =>
    owner.familyRelationship.updateMany({ where: { userId }, data: { biologicalLink } });

  it("are those where both people said so", async () => {
    await say(me, true);
    for (const answer of [null, false]) {
      await say(relative, answer);
      expect(await agreed(me)).toEqual([]);
      expect(await agreed(relative)).toEqual([]);
    }
    await say(relative, true);
    expect(await agreed(me)).toEqual([relative]);
    expect(await agreed(relative)).toEqual([me]);
    expect(await agreed(stranger)).toEqual([]);
  });

  // Two people can be connected in more than one way.
  it("are not those where either said no on another connection", async () => {
    await say(me, true);
    await say(relative, true);
    for (const [from, to] of [
      [me, relative],
      [relative, me],
    ] as const) {
      const id = await relate(from, to, "in_law");
      for (const [biologicalLink, expected] of [
        [null, [relative]],
        [true, [relative]],
        [false, []],
      ] as const) {
        await owner.familyRelationship.update({ where: { id }, data: { biologicalLink } });
        expect(await agreed(me)).toEqual(expected);
        expect(await agreed(relative)).toEqual(expected.length ? [me] : []);
      }
      await owner.familyRelationship.delete({ where: { id } });
    }
  });
});

describe("what someone said about another person", () => {
  it("cannot be claimed or changed in the table itself", async () => {
    const claim = as(stranger, (tx) =>
      tx.familyRelationship.create({
        data: { userId: stranger, relatedUserId: me, type: "cousin" },
      }),
    );
    await expect(claim).rejects.toThrow(REFUSED);
    const change = await as(me, (tx) =>
      tx.familyRelationship.updateMany({ data: { relatedUserId: stranger } }),
    );
    expect(change.count).toBe(0);
  });
});

it("nobody can read or change an old invite, not even whoever sent it", async () => {
  await owner.familyInvite.create({
    data: {
      senderUserId: me,
      tokenHash: randomUUID(),
      proposedPreset: "none",
      proposedRelationship: "cousin",
      state: "accepted",
      expiresAt: new Date(),
    },
  });
  for (const statement of [
    `SELECT id FROM "FamilyInvite"`,
    `UPDATE "FamilyInvite" SET state = 'pending'`,
    `DELETE FROM "FamilyInvite"`,
  ]) {
    await expect(as(me, (tx) => tx.$executeRawUnsafe(statement))).rejects.toThrow(
      "permission denied for table FamilyInvite",
    );
  }
});

describe("alerts", () => {
  const received = (userId: string) =>
    as(userId, (tx) => tx.$queryRaw<object[]>`SELECT * FROM app.received_alerts(50)`);
  const acknowledge = async (userId: string, alertId: string) => {
    const [row] = await as(
      userId,
      (tx) => tx.$queryRaw<{ previous: string | null }[]>`
        SELECT app.acknowledge_alert(${alertId}) AS previous`,
    );
    return row?.previous;
  };

  it("show a recipient the topic, but not the sender or the private note", async () => {
    const id = await sendAlert(me, relative);
    expect(await received(relative)).toEqual([
      {
        alertId: id,
        type: "update",
        topic: "Topic",
        disclosureMode: "anonymous",
        sentAt: null,
        renderedMessage: "Message",
        state: "delivered",
        openedAt: null,
        acknowledgedAt: null,
      },
    ]);
    expect(await as(relative, (tx) => tx.alert.findMany())).toEqual([]);
    // This row says how the sender is related to them.
    expect(await as(relative, (tx) => tx.alertRecipient.findMany())).toEqual([]);
    expect(await received(stranger)).toEqual([]);
  });

  it("can be acknowledged by the recipient only", async () => {
    const id = await sendAlert(me, relative);
    expect(await acknowledge(stranger, id)).toBeNull();
    expect(await acknowledge(me, id)).toBeNull();
    expect(await acknowledge(relative, id)).toBe("delivered");
    expect(await acknowledge(relative, id)).toBe("acknowledged");
  });

  it("show the sender who received them, and nobody else", async () => {
    const id = await sendAlert(me, relative);
    const recipients = (userId: string) =>
      as(userId, (tx) => tx.alertRecipient.count({ where: { alertId: id } }));
    expect(await recipients(me)).toBe(1);
    expect(await recipients(stranger)).toBe(0);
  });

  it("can be sent only to someone I share a family with, without a block", async () => {
    await shareFamily(owner, me, relative);
    const send = (recipient: string) =>
      as(me, async (tx) => {
        const alert = await tx.alert.create({ data: alertData(me) });
        await tx.alertRecipient.create({ data: recipientData(alert.id, recipient) });
      });
    await send(relative);
    await expect(send(stranger)).rejects.toThrow(REFUSED);
    await owner.personBlock.create({ data: { blockerId: relative, blockedId: me } });
    await expect(send(relative)).rejects.toThrow(REFUSED);
  });

  it("cannot be joined or redirected by someone who wants to read them", async () => {
    const secret = await sendAlert(me, relative);
    const join = as(stranger, (tx) =>
      tx.alertRecipient.create({ data: recipientData(secret, stranger) }),
    );
    await expect(join).rejects.toThrow(REFUSED);

    await sendAlert(relative, stranger);
    const redirect = await as(stranger, (tx) =>
      tx.alertRecipient.updateMany({ data: { alertId: secret } }),
    );
    expect(redirect.count).toBe(0);
    expect(await received(stranger)).toHaveLength(1); // the one sent to them;
  });
});

it("lets the recipient of a consent grant read it, but not change it", async () => {
  const id = await grant(me, relative);
  const where = { id };
  expect(await as(relative, (tx) => tx.consentGrant.count({ where }))).toBe(1);
  const data = { scopes: ["conditions"] };
  expect((await as(relative, (tx) => tx.consentGrant.updateMany({ where, data }))).count).toBe(0);
  expect((await as(relative, (tx) => tx.consentGrant.deleteMany({ where }))).count).toBe(0);
  expect((await as(me, (tx) => tx.consentGrant.updateMany({ where, data }))).count).toBe(1);
});

it("does not let the grantor hand an existing consent grant to someone else", async () => {
  const id = await grant(me, relative);
  const handOver = as(me, (tx) =>
    tx.consentGrant.update({ where: { id }, data: { recipientUserId: stranger } }),
  );
  await expect(handOver).rejects.toThrow("recipient of a consent grant cannot be changed");
});

it("does not let someone make themselves co-manager of another profile", async () => {
  const { id: profileId } = await owner.profile.findFirstOrThrow({ where: { ownerUserId: me } });
  const attempt = as(stranger, (tx) =>
    tx.profileCoManager.create({
      data: { profileId, userId: stranger, role: "admin", status: "active" },
    }),
  );
  await expect(attempt).rejects.toThrow(REFUSED);
});

describe("alerts", () => {
  it("cannot be put in the inbox of someone who is connected only by an old invite", async () => {
    await relate(me, stranger);
    await relate(stranger, me);
    await shareFamily(owner, me, relative);
    const send = (to: string) =>
      as(me, async (tx) => {
        const { id } = await tx.alert.create({ data: alertData(me) });
        await tx.alertRecipient.create({ data: recipientData(id, to) });
      });
    await expect(send(stranger)).rejects.toThrow(REFUSED);
    await send(relative);
  });

  it("say in the inbox only whether they are urgent, and never that someone is not affected", async () => {
    const id = await sendAlert(me, relative);
    await owner.alert.update({ where: { id }, data: { type: "hereditary_risk" } });
    // As it was once sent.
    await owner.alertRecipient.updateMany({
      where: { alertId: id },
      data: {
        messageVariantKey: "alert.hereditary.nonBiological",
        renderedMessage:
          "Ada Test has shared a health concern they'd like you to know about. They are not suggesting you may be affected.",
      },
    });
    const urgent = await sendAlert(me, relative);
    await owner.alert.update({ where: { id: urgent }, data: { type: "emergency" } });
    type Row = { alertId: string; type: string; renderedMessage: string };
    const inbox = await as(
      relative,
      (tx) => tx.$queryRaw<Row[]>`SELECT * FROM app.received_alerts(50)`,
    );
    const row = (alertId: string) => inbox.find((r) => r.alertId === alertId);
    expect(row(id)).toMatchObject({
      type: "update",
      renderedMessage: "Ada Test shared a health update they'd like you to know about.",
    });
    expect(row(urgent)).toMatchObject({ type: "emergency", renderedMessage: "Message" });
  });
});

describe("the audit trail", () => {
  type Trail = { actorUserId: string | null; clientIp: string | null; metadata: object }[];
  const trail = (userId: string, onlyByMe = false) =>
    as(
      userId,
      (tx) => tx.$queryRaw<Trail>`SELECT * FROM app.audit_trail(${onlyByMe}, NULL, NULL, 50)`,
    );
  const entry = (actorUserId: string, targetUserId: string, subjectId = "test") => ({
    eventType: subjectId === "test" ? "consent.access_evaluated" : "alert.delivered",
    subjectId,
    actorUserId,
    targetUserId,
    metadata: { relationshipClass: "spouse_partner" },
    policyVersion: "test",
    requestSource: "test",
    clientIp: "203.0.113.7",
  });

  it("shows the target who did something, but not from which address", async () => {
    await as(stranger, (tx) => tx.auditEntry.createMany({ data: entry(stranger, me) }));
    expect(await trail(me)).toEqual([
      expect.objectContaining({ actorUserId: stranger, clientIp: null }),
    ]);
    expect(await trail(me, true)).toEqual([]);
    expect(await trail(stranger)).toEqual([]);
    // Not through the table either, which would show the address.
    expect(await as(me, (tx) => tx.auditEntry.count())).toBe(0);
    expect(await as(stranger, (tx) => tx.auditEntry.count())).toBe(0);
  });

  it("shows people their own address", async () => {
    await as(me, (tx) => tx.auditEntry.createMany({ data: entry(me, me) }));
    const own = [expect.objectContaining({ actorUserId: me, clientIp: "203.0.113.7" })];
    expect(await trail(me)).toEqual(own);
    expect(await trail(me, true)).toEqual(own);
  });

  it.each([
    ["anonymous", true],
    ["relationship_only", true],
    ["partial", true],
    ["identified", false],
  ])("for an alert sent as '%s', hides the sender: %s", async (disclosureMode, hidden) => {
    const id = await sendAlert(me, relative);
    await owner.alert.update({ where: { id }, data: { disclosureMode } });
    await as(me, (tx) => tx.auditEntry.createMany({ data: entry(me, relative, id) }));
    const [seen] = await trail(relative);
    expect(seen).toMatchObject(
      hidden
        ? { actorUserId: null, metadata: {}, clientIp: null }
        : { actorUserId: me, metadata: { relationshipClass: "spouse_partner" }, clientIp: null },
    );
    // The stored entry keeps everything.
    expect(await owner.auditEntry.findFirst({ where: { subjectId: id } })).toMatchObject({
      actorUserId: me,
      clientIp: "203.0.113.7",
    });
    // Deleting the alert must not reveal who sent it.
    await owner.alert.delete({ where: { id } });
    expect((await trail(relative))[0]?.actorUserId).toBeNull();
  });

  it("does not reveal the sender of a deleted alert to someone who reuses its ID", async () => {
    const id = await sendAlert(me, relative);
    await as(me, (tx) => tx.auditEntry.createMany({ data: entry(me, relative, id) }));
    await as(me, (tx) => tx.alert.delete({ where: { id } }));
    const identified = { ...alertData(relative), id, disclosureMode: "identified" };
    await as(relative, (tx) => tx.alert.create({ data: identified }));
    expect(await trail(relative)).toEqual([
      expect.objectContaining({ subjectId: id, actorUserId: null, metadata: {}, clientIp: null }),
    ]);
  });

  it("records only the real actor", async () => {
    const forged = as(stranger, (tx) => tx.auditEntry.createMany({ data: entry(me, me) }));
    await expect(forged).rejects.toThrow(REFUSED);
  });
});

it("keeps the sign-in user out of the audit trail, except to add entries", async () => {
  const system = new PrismaClient({ datasourceUrl: db.systemUrl });
  const entry = (targetUserId: string) => ({
    eventType: "auth.signed_in",
    subjectId: "test",
    actorUserId: me,
    targetUserId,
    metadata: {},
    policyVersion: "test",
    requestSource: "test",
  });
  try {
    await system.auditEntry.createMany({ data: entry(me) });
    expect(await owner.auditEntry.count({ where: { targetUserId: me } })).toBe(1);
    expect(await system.auditEntry.count()).toBe(0);
    await expect(system.auditEntry.createMany({ data: entry(relative) })).rejects.toThrow(REFUSED);
  } finally {
    await system.$disconnect();
  }
});

it("limits the scanning worker to the documents of the person it works for", async () => {
  const worker = new PrismaClient({ datasourceUrl: db.workerUrl });
  for (const userId of [me, stranger]) {
    const profile = await owner.profile.findFirstOrThrow({ where: { ownerUserId: userId } });
    await owner.vaultDocument.create({
      data: {
        userId,
        profileId: profile.id,
        kind: "lab_report",
        title: "Test",
        storageKey: "test",
        contentType: "text/plain",
        sizeBytes: 1,
        contentHash: "test",
        source: "manual",
        stagedExtraction: {
          create: { kind: "lab_report", data: {}, modelVersion: "test", overallConfidence: 1 },
        },
      },
    });
  }
  try {
    const [, documents, extractions] = await worker.$transaction([
      worker.$executeRaw`SELECT set_config('app.current_user_id', ${me}, true)`,
      worker.vaultDocument.findMany(),
      worker.stagedExtraction.findMany(),
    ]);
    expect(documents.map((d) => d.userId)).toEqual([me]);
    expect(extractions.map((e) => e.documentId)).toEqual(documents.map((d) => d.id));
    expect(await worker.vaultDocument.count()).toBe(0);
  } finally {
    await worker.$disconnect();
  }
});
