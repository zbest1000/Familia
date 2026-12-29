import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createTestDb, createUser, runPrismaCli, type TestDb } from "./support/db";

// Who may do what, table by table: S(elect), I(nsert), U(pdate), D(elete).
// A migration that adds a table must grant access explicitly and add it here.
// See the convention in prisma/migrations/20261227000000_roles/migration.sql.
const ACCESS: Record<string, { app: string; system: string; worker: string }> = {
  // Also UPDATE of some columns, see medication-day.test.ts.
  DoseMark: { app: "SID", system: "", worker: "" },
  LateAction: { app: "SID", system: "", worker: "" },
  MedicationRefill: { app: "SID", system: "", worker: "" },
  MedicationSchedule: { app: "SID", system: "", worker: "" },
  Alert: { app: "SIUD", system: "", worker: "" },
  AlertRecipient: { app: "SIUD", system: "", worker: "" },
  Allergy: { app: "SIUD", system: "", worker: "" },
  AuditEntry: { app: "SI", system: "SI", worker: "" },
  AuthChallenge: { app: "", system: "SIUD", worker: "" },
  CheckIn: { app: "SIUD", system: "", worker: "" },
  // Also UPDATE of what the person's doctor told them, and of the choices. See checkups.test.ts.
  Checkup: { app: "SID", system: "", worker: "" },
  CheckupChoices: { app: "SI", system: "", worker: "" },
  CheckupDone: { app: "SID", system: "", worker: "" },
  Condition: { app: "SIUD", system: "", worker: "" },
  ConnectionAttempt: { app: "SID", system: "", worker: "" },
  ConsentGrant: { app: "SIUD", system: "", worker: "" },
  ConsentRecord: { app: "S", system: "S", worker: "" },
  EmergencyCard: { app: "SIUD", system: "", worker: "" },
  EmergencyLink: { app: "SIUD", system: "", worker: "" },
  Encounter: { app: "SIUD", system: "", worker: "" },
  Family: { app: "", system: "", worker: "" },
  FamilyHandover: { app: "", system: "", worker: "" },
  // Also UPDATE of what an entry says. See health-profile.test.ts.
  FamilyHistoryEntry: { app: "SID", system: "", worker: "" },
  FamilyInvite: { app: "", system: "", worker: "" },
  FamilyJoinRequest: { app: "", system: "", worker: "" },
  FamilyLink: { app: "", system: "", worker: "" },
  FamilyMember: { app: "", system: "", worker: "" },
  FamilyRelationship: { app: "SIUD", system: "", worker: "" },
  FirstBlock: { app: "", system: "", worker: "" },
  HealthConnection: { app: "SIUD", system: "", worker: "" },
  // Likewise, of the answers.
  HealthProfile: { app: "SI", system: "", worker: "" },
  CareTeamMember: { app: "SIUD", system: "", worker: "" },
  Immunization: { app: "SIUD", system: "", worker: "" },
  Measurement: { app: "SIUD", system: "", worker: "" },
  InsurancePlan: { app: "SIUD", system: "", worker: "" },
  LabResult: { app: "SIUD", system: "", worker: "" },
  // It says what must not come back, so it goes only with the account.
  ImportedItem: { app: "SI", system: "", worker: "" },
  Medication: { app: "SIUD", system: "", worker: "" },
  // The app can also update one column, "seenAt". See families.test.ts.
  Notice: { app: "S", system: "", worker: "" },
  PendingUpload: { app: "SID", system: "", worker: "" },
  PersonBlock: { app: "S", system: "", worker: "" },
  PrivateNote: { app: "SD", system: "", worker: "" },
  Profile: { app: "SIUD", system: "SIU", worker: "" },
  ProfileCoManager: { app: "SIUD", system: "", worker: "" },
  RecoveryCode: { app: "", system: "SIUD", worker: "" },
  Reminder: { app: "SIUD", system: "", worker: "" },
  ReminderSettings: { app: "SIUD", system: "", worker: "" },
  Session: { app: "", system: "SIU", worker: "" },
  // Only functions read and write what someone shares. See family-sharing.test.ts.
  SharingChoice: { app: "", system: "", worker: "" },
  SharingIncluded: { app: "", system: "", worker: "" },
  SharingItem: { app: "", system: "", worker: "" },
  StagedExtraction: { app: "SIUD", system: "", worker: "SIU" },
  TotpCredential: { app: "", system: "SIUD", worker: "" },
  User: { app: "SI", system: "SIU", worker: "" }, // and UPDATE, but not of every column
  VaultDocument: { app: "SIUD", system: "", worker: "SU" },
  WearableSample: { app: "SIUD", system: "", worker: "" },
  // Both also UPDATE of what they say. See cycle.test.ts.
  CycleDay: { app: "SID", system: "", worker: "" },
  CycleSettings: { app: "SI", system: "", worker: "" },
  Pregnancy: { app: "SIUD", system: "", worker: "" },
  PregnancyCheckIn: { app: "SIUD", system: "", worker: "" },
  // The sign-in connection reads three columns, for the state of an account.
  GuardianLink: { app: "S", system: "", worker: "" },
  GuardianInvite: { app: "", system: "", worker: "" },
  GuardianNotice: { app: "S", system: "", worker: "" },
  DoctorShare: { app: "SIU", system: "", worker: "" },
  // Also UPDATE of its state. Only a function adds one. See doctor-access.test.ts.
  DoctorNote: { app: "SD", system: "", worker: "" },
  _prisma_migrations: { app: "", system: "", worker: "" },
};

// Tables without row-level security, so a role with access sees every user's
// rows. Nothing belongs here: a new table's migration must add its policies.
const WITHOUT_ROW_SECURITY: string[] = [];

const migration = (name: string) => join(__dirname, "../prisma/migrations", name, "migration.sql");
const ROLES_MIGRATION = migration("20261227000000_roles");

let db: TestDb;
let owner: PrismaClient;

beforeAll(async () => {
  db = await createTestDb();
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
});

afterAll(async () => {
  await owner?.$disconnect();
  await db?.drop();
});

async function readAccess(): Promise<typeof ACCESS> {
  const rows = await owner.$queryRaw<{ table: string; role: string; access: string }[]>`
    SELECT c.relname AS table, r.rolname AS role, concat(
      CASE WHEN has_table_privilege(r.oid, c.oid, 'SELECT') THEN 'S' END,
      CASE WHEN has_table_privilege(r.oid, c.oid, 'INSERT') THEN 'I' END,
      CASE WHEN has_table_privilege(r.oid, c.oid, 'UPDATE') THEN 'U' END,
      CASE WHEN has_table_privilege(r.oid, c.oid, 'DELETE') THEN 'D' END,
      CASE WHEN has_table_privilege(r.oid, c.oid, 'TRUNCATE, REFERENCES, TRIGGER') THEN '+' END
    ) AS access
    FROM pg_class c CROSS JOIN pg_roles r
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND r.rolname IN ('familia_app', 'familia_system', 'familia_worker')`;
  const result: typeof ACCESS = {};
  for (const { table, role, access } of rows) {
    const entry = (result[table] ??= { app: "", system: "", worker: "" });
    entry[role.replace("familia_", "") as "app" | "system" | "worker"] = access;
  }
  return result;
}

/** The columns of a user that the app can't change. */
const notChangeable = () => owner.$queryRaw<{ name: string }[]>`
  SELECT attname AS name FROM pg_attribute
  WHERE attrelid = '"User"'::regclass AND attnum > 0 AND NOT attisdropped
    AND NOT has_column_privilege('familia_app', attrelid, attnum, 'UPDATE')`;

it("gives the group roles no login, no special powers and nothing to own", async () => {
  const rows = await owner.$queryRaw<{ name: string; special: boolean; owned: bigint }[]>`
    SELECT rolname AS name,
      (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
        AS special,
      (SELECT count(*) FROM pg_shdepend d WHERE d.refobjid = r.oid AND d.deptype = 'o') AS owned
    FROM pg_roles r
    WHERE rolname IN ('familia_app', 'familia_system', 'familia_worker')
    ORDER BY rolname`;
  expect(rows).toEqual([
    { name: "familia_app", special: false, owned: 0n },
    { name: "familia_system", special: false, owned: 0n },
    { name: "familia_worker", special: false, owned: 0n },
  ]);
});

it("gives each role exactly the listed access to every table", async () => {
  expect(await readAccess()).toEqual(ACCESS);
});

it("logs in as the role each URL is for, without the right to create tables", async () => {
  for (const [url, group] of [
    [db.appUrl, "familia_app"],
    [db.systemUrl, "familia_system"],
    [db.workerUrl, "familia_worker"],
  ] as const) {
    const client = new PrismaClient({ datasourceUrl: url });
    try {
      const groups = await client.$queryRaw<{ name: string }[]>`
        SELECT rolname AS name FROM pg_roles
        WHERE rolname <> current_user AND pg_has_role(current_user, oid, 'MEMBER')`;
      expect(groups).toEqual([{ name: group }]);
      await expect(client.$executeRaw`CREATE TABLE mine (id int)`).rejects.toThrow(
        "permission denied for schema public",
      );
    } finally {
      await client.$disconnect();
    }
  }
});

it("closes a table added by a later migration until access is granted", async () => {
  await owner.$executeRaw`CREATE TABLE "AddedLater" (id text)`;
  try {
    expect((await readAccess()).AddedLater).toEqual({ app: "", system: "", worker: "" });
  } finally {
    await owner.$executeRaw`DROP TABLE "AddedLater"`;
  }
});

it("leaves access unchanged when the roles migration runs again", async () => {
  for (const file of [
    ROLES_MIGRATION,
    migration("20261228100030_restricted_reason"),
    migration("20261228120010_gender_declined_access"),
    migration("20261228500000_connections_to_families"),
    migration("20261228600010_sensitive_notice_access"),
  ]) {
    await runPrismaCli(
      ["db", "execute", "--schema", "prisma/schema.prisma", "--file", file],
      db.ownerUrl,
    );
  }
  expect(await readAccess()).toEqual(ACCESS);
  expect(await notChangeable()).toEqual([{ name: "restrictedReason" }]);
});

it("lets the app change every column of a user except why they are restricted", async () => {
  expect(await notChangeable()).toEqual([{ name: "restrictedReason" }]);
});

it("has row-level security on every table", async () => {
  const rows = await owner.$queryRaw<{ name: string }[]>`
    SELECT relname AS name FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm', 'f')
      AND NOT relrowsecurity
      AND relname <> '_prisma_migrations' -- Prisma's own history; no role can read it`;
  expect(rows.map((r) => r.name).sort()).toEqual(WITHOUT_ROW_SECURITY);
});

it("does not let the app remove audit entries by deleting a user", async () => {
  const { userId } = await createUser(db, "audited@example.com");
  await owner.auditEntry.create({
    data: {
      eventType: "user.created",
      subjectId: userId,
      actorUserId: userId,
      targetUserId: userId,
      metadata: {},
      policyVersion: "test",
      requestSource: "test",
    },
  });

  const client = new PrismaClient({ datasourceUrl: db.appUrl });
  try {
    // As the user, so that row-level security is not what stops the delete.
    const deletion = client.$transaction([
      client.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`,
      client.$executeRaw`DELETE FROM "User" WHERE id = ${userId}`,
    ]);
    await expect(deletion).rejects.toThrow("permission denied for table User");
  } finally {
    await client.$disconnect();
  }
  expect(await owner.auditEntry.count({ where: { targetUserId: userId } })).toBe(1);
});

it.each([
  ["can bypass row-level security", ["ALTER ROLE familia_app BYPASSRLS"]],
  [
    "belongs to another role",
    ["CREATE ROLE t_powerful NOLOGIN", "GRANT t_powerful TO familia_app"],
  ],
])("refuses to migrate when an existing role %s", async (_reason, setup) => {
  const [roleCheck] =
    /^DO \$\$[\s\S]*?^END \$\$;/m.exec(await readFile(ROLES_MIGRATION, "utf8")) ?? [];
  if (!roleCheck) throw new Error("role check not found in the migration");

  // The roles are shared by the whole server. The failed check rolls this back,
  // so no other database ever sees the unsafe role.
  const attempt = owner.$transaction(async (tx) => {
    for (const statement of setup) await tx.$executeRawUnsafe(statement);
    await tx.$executeRawUnsafe(roleCheck);
    throw new Error("the unsafe role was accepted");
  });
  await expect(attempt).rejects.toThrow("existing role(s) familia_app must");
});

it("gives the sign-in role policies only for the actions it uses", async () => {
  const rows = await owner.$queryRaw<{ table: string; action: string }[]>`
    SELECT tablename AS table, cmd AS action FROM pg_policies
    WHERE roles = ARRAY['familia_system']::name[] ORDER BY tablename, cmd`;
  expect(rows.map((r) => `${r.table} ${r.action}`)).toEqual([
    "AuditEntry INSERT",
    "AuthChallenge DELETE",
    "AuthChallenge INSERT",
    "AuthChallenge SELECT",
    "AuthChallenge UPDATE",
    "ConsentRecord SELECT",
    "GuardianLink SELECT",
    "Profile INSERT",
    "RecoveryCode ALL",
    "Session INSERT",
    "Session SELECT",
    "Session UPDATE",
    "TotpCredential ALL",
    "User INSERT",
    "User SELECT",
  ]);
});
