// One person cannot reach another's data: checked table by table as the app's
// own restricted database user, then route by route over HTTP.

import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";

import { LEGAL } from "@familia/copy";
import { encryptField, generateToken, sha256 } from "@familia/crypto";
import { ConsentScope } from "@familia/domain";
import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from "@nestjs/common/constants";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum";
import { ModulesContainer } from "@nestjs/core";
import { Prisma, PrismaClient } from "@prisma/client";
import request, { type Response } from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { UserDbService } from "../../src/common/user-db.service";
import { StorageService } from "../../src/storage/storage.service";
import { createTestApp } from "../support/app";
import { createTestDb, createUser, type TestDb } from "../support/db";
import { connectEnv, PATIENT_ID, SYSTEM_ID } from "../support/fake-health-system";
import { proposeFamily, shareFamily } from "../support/families";
import { confirmTeen } from "../support/teens";

import type { INestApplication } from "@nestjs/common";

type TestUser = Awaited<ReturnType<typeof createUser>> & { email: string };
type Row = Record<string, unknown>;

let db: TestDb;
let app: INestApplication;
/** Owns the tables, so row-level security does not apply to it. */
let owner: PrismaClient;
/** The app's restricted user, with no signed-in person. */
let signedOut: PrismaClient;

beforeAll(async () => {
  db = await createTestDb();
  // Offered, and never asked: the one route that would has its answer in `connectionToRead`.
  Object.assign(process.env, connectEnv("https://lab.invalid"));
  app = await createTestApp(db);
  owner = new PrismaClient({ datasourceUrl: db.ownerUrl });
  signedOut = new PrismaClient({ datasourceUrl: db.appUrl });
});

afterAll(async () => {
  await signedOut?.$disconnect();
  await owner?.$disconnect();
  await app?.close();
  await db?.drop();
});

async function newUser(): Promise<TestUser> {
  const email = `${randomUUID()}@example.com`;
  return { ...(await createUser(db, email)), email };
}

/** Text that appears in the person's records and nowhere else. */
const secretOf = (user: TestUser) => `private-to-${user.userId}`;

const inOneHour = () => new Date(Date.now() + 3_600_000);

/**
 * Creates one row that belongs to `owner` and returns its ID. Keyed by every
 * model, so a new table without a fixture does not compile.
 */
export const ISOLATION_FIXTURES: Record<Prisma.ModelName, (owner: TestUser) => Promise<string>> = {
  Alert: (u) => createAlert(u.userId, secretOf(u)),
  AlertRecipient: async (u) => {
    const recipient = await newUser();
    return (await addRecipient(await createAlert(u.userId, "Topic"), recipient, secretOf(u))).id;
  },
  Allergy: async (u) => {
    const data = { ...ownedBy(u), allergen: secretOf(u), allergyType: "food", severity: "mild" };
    return (await owner.allergy.create({ data })).id;
  },
  AuditEntry: async (u) => {
    const entry = await owner.auditEntry.create({
      data: {
        eventType: "record.created",
        subjectId: secretOf(u),
        actorUserId: u.userId,
        targetUserId: u.userId,
        metadata: {},
        policyVersion: "test",
        requestSource: "test",
      },
    });
    return entry.eventId;
  },
  AuthChallenge: async (u) => {
    const data = { email: secretOf(u), codeHash: "x", purpose: "signin", expiresAt: inOneHour() };
    return (await owner.authChallenge.create({ data })).id;
  },
  CheckIn: async (u) => {
    const { userId, profileId } = u;
    const data = { userId, profileId, cadence: "daily", scoredAt: new Date() };
    return (await owner.checkIn.create({ data: { ...data, freeText: secretOf(u) } })).id;
  },
  Condition: async (u) => {
    const data = { ...ownedBy(u), name: secretOf(u), status: "active" };
    return (await owner.condition.create({ data })).id;
  },
  ConnectionAttempt: async (u) => {
    const id = randomUUID();
    const verifierEnc = encryptField("verifier", `ConnectionAttempt.verifier:${u.userId}:${id}`);
    const attempt = { system: SYSTEM_ID, redirectUri: secretOf(u), expiresAt: inOneHour() };
    const data = { id, userId: u.userId, stateHash: sha256(id), verifierEnc, ...attempt };
    return (await owner.connectionAttempt.create({ data })).id;
  },
  ConsentGrant: async (u) => {
    const grant = await owner.consentGrant.create({
      data: {
        grantorUserId: u.userId,
        recipientUserId: (await newUser()).userId,
        preset: secretOf(u),
        consentTermsVersion: "test",
        state: "active",
      },
    });
    return grant.id;
  },
  ConsentRecord: async (u) => {
    const data = { id: secretOf(u), userId: u.userId, kind: "terms", version: "2026-12-26" };
    return (await owner.consentRecord.create({ data })).id;
  },
  Encounter: async (u) => {
    const data = { ...ownedBy(u), type: "visit", reason: secretOf(u) };
    return (await owner.encounter.create({ data })).id;
  },
  Family: createFamily,
  MedicationSchedule: async (u) => {
    const medicationId = await F.Medication(u);
    const data = {
      ...{ userId: u.userId, medicationId, startedAt: new Date(), wholeFirstDay: true },
      ...{ schedule: { kind: "as_needed" }, timeZone: "UTC" },
    };
    return (await owner.medicationSchedule.create({ data })).id;
  },
  MedicationRefill: async (u) => {
    const medicationId = await F.Medication(u);
    const refill = { kind: "date", on: "2030-01-01" };
    const data = { userId: u.userId, medicationId, refill, countedAt: new Date(), timeZone: "UTC" };
    return (await owner.medicationRefill.create({ data })).medicationId;
  },
  DoseMark: async (u) => {
    const [at, markedAt] = ["2026-03-01T08:00", new Date()];
    const data = { userId: u.userId, medicationId: await F.Medication(u), state: "taken" };
    return (await owner.doseMark.create({ data: { ...data, at, dueAt: at, markedAt } })).id;
  },
  LateAction: async (u) => {
    const data = { userId: u.userId, id: randomUUID(), receivedAt: new Date() };
    return (await owner.lateAction.create({ data })).id;
  },
  Checkup: async (u) => {
    const next = { nextOn: new Date("2030-01-01"), nextSetOn: new Date("2026-01-01") };
    const data = { userId: u.userId, name: secretOf(u), ...next };
    return (await owner.checkup.create({ data })).id;
  },
  CheckupDone: async (u) => {
    const checkupId = await F.Checkup(u);
    const data = { userId: u.userId, checkupId, doneOn: "2020", draftId: randomUUID() };
    return (await owner.checkupDone.create({ data })).id;
  },
  CheckupChoices: async (u) => {
    const data = { userId: u.userId, sexualHealth: true };
    return (await owner.checkupChoices.create({ data })).userId;
  },
  FamilyHandover: async (u) => {
    const data = { familyId: await createFamily(u), toUserId: u.userId, state: "offered" };
    return (await owner.familyHandover.create({ data })).id;
  },
  FamilyHistoryEntry: async (u) => {
    const data = { profileId: u.profileId, relative: "mother", condition: "breast" };
    return (await owner.familyHistoryEntry.create({ data })).id;
  },
  FamilyInvite: async (u) => {
    const invite = await owner.familyInvite.create({
      data: {
        senderUserId: u.userId,
        proposedRelationship: secretOf(u),
        proposedBiologicalLink: false,
        proposedPreset: "none",
        state: "pending",
        tokenHash: randomUUID(),
        expiresAt: inOneHour(),
      },
    });
    return invite.id;
  },
  FamilyJoinRequest: async (u) => {
    const familyId = await createFamily(await newUser());
    const linkId = await createFamilyLink(familyId, randomUUID());
    const data = { familyId, linkId, userId: u.userId, state: "waiting", expiresAt: inOneHour() };
    return (await owner.familyJoinRequest.create({ data })).id;
  },
  FamilyLink: async (u) => createFamilyLink(await createFamily(u), secretOf(u)),
  FamilyMember: async (u) => {
    const familyId = await createFamily(await newUser());
    const data = { familyId, userId: u.userId, state: "member", joinedAt: new Date() };
    return (await owner.familyMember.create({ data })).id;
  },
  FirstBlock: async (u) => {
    const data = { firstId: u.userId, otherId: (await newUser()).userId };
    return (await owner.firstBlock.create({ data })).otherId;
  },
  FamilyRelationship: async (u) => {
    const relatedUserId = (await newUser()).userId;
    const data = { userId: u.userId, relatedUserId, type: "cousin", notes: secretOf(u) };
    return (await owner.familyRelationship.create({ data })).id;
  },
  HealthConnection: async (u) => {
    const [id, { userId }] = [randomUUID(), u];
    const enc = (text: string, column: string) =>
      encryptField(text, `HealthConnection.${column}:${userId}:${id}`);
    const patient = { id: PATIENT_ID, name: secretOf(u), birthDate: null };
    const data = {
      // A person has only one for each system, and some tests make several.
      ...{ id, userId, system: randomUUID(), personConfirmedAt: new Date() },
      accessTokenEnc: enc("token", "accessToken"),
      patientEnc: enc(JSON.stringify(patient), "patient"),
    };
    return (await owner.healthConnection.create({ data })).id;
  },
  HealthProfile: async (u) => {
    const at = new Date().toISOString();
    const which = { state: "answered", value: { has: true, which: { name: secretOf(u) } }, at };
    const data = { profileId: u.profileId, answers: { riskGene: which } };
    return (await owner.healthProfile.create({ data })).id;
  },
  CareTeamMember: async (u) =>
    (await owner.careTeamMember.create({ data: { ...ownedBy(u), name: secretOf(u) } })).id,
  Immunization: async (u) =>
    (await owner.immunization.create({ data: { ...ownedBy(u), name: secretOf(u) } })).id,
  Measurement: async (u) => {
    const data = { ...ownedBy(u), kind: "weight", value: 70, unit: "kg", notes: secretOf(u) };
    return (await owner.measurement.create({ data: { ...data, measuredOn: new Date() } })).id;
  },
  InsurancePlan: async (u) => {
    const photo = { id: await createDocument(u), contentType: "image/png" };
    await owner.vaultDocument.update({ where: { id: photo.id }, data: photo });
    // Not the main one: a person has only one of those, and some tests make several.
    const data = { ...ownedBy(u), type: "medical", insurer: secretOf(u), frontPhotoId: photo.id };
    return (await owner.insurancePlan.create({ data })).id;
  },
  LabResult: async (u) => {
    const data = { ...ownedBy(u), name: secretOf(u), status: "final" };
    return (await owner.labResult.create({ data })).id;
  },
  ImportedItem: async (u) =>
    (
      await owner.importedItem.create({
        data: { userId: u.userId, itemHash: secretOf(u) + randomUUID() },
      })
    ).id,
  Medication: async (u) => {
    const data = { ...ownedBy(u), name: secretOf(u), status: "active" };
    return (await owner.medication.create({ data })).id;
  },
  Notice: async (u) =>
    (await owner.notice.create({ data: { userId: u.userId, kind: "joined" } })).id,
  PendingUpload: async (u) => {
    const data = { storageKey: `users/${u.userId}/documents/${secretOf(u)}`, userId: u.userId };
    return (await owner.pendingUpload.create({ data })).storageKey;
  },
  PersonBlock: async (u) => {
    const data = { blockerId: u.userId, blockedId: (await newUser()).userId };
    return (await owner.personBlock.create({ data })).blockedId;
  },
  PrivateNote: async (u) => {
    const about = { userId: u.userId, relatedUserId: (await newUser()).userId };
    const note = { id: randomUUID(), type: "cousin", notes: secretOf(u), createdAt: new Date() };
    return (await owner.privateNote.create({ data: { ...about, ...note } })).id;
  },
  Profile: async (u) => {
    const data = { ownerUserId: u.userId, kind: "minor", displayName: secretOf(u) };
    return (await owner.profile.create({ data })).id;
  },
  ProfileCoManager: async (u) => {
    const { profileId } = await newUser();
    const data = { userId: u.userId, profileId, role: secretOf(u), status: "active" };
    return (await owner.profileCoManager.create({ data })).id;
  },
  RecoveryCode: async (u) =>
    (
      await owner.recoveryCode.create({
        data: { userId: u.userId, setId: randomUUID(), codeHash: secretOf(u) },
      })
    ).id,
  Session: async (u) => {
    const data = { userId: u.userId, refreshTokenHash: secretOf(u), expiresAt: inOneHour() };
    return (await owner.session.create({ data })).id;
  },
  StagedExtraction: async (u) => {
    const extraction = await owner.stagedExtraction.create({
      data: {
        documentId: await createDocument(u),
        kind: "lab_report",
        data: { text: secretOf(u) },
        modelVersion: "test",
        overallConfidence: 1,
      },
    });
    return extraction.id;
  },
  TotpCredential: async (u) => {
    const data = { userId: u.userId, secretEnc: secretOf(u), confirmedAt: new Date() };
    return (await owner.totpCredential.create({ data })).id;
  },
  User: async (u) => u.userId,
  VaultDocument: (u) => createDocument(u),
  WearableSample: async (u) => {
    const data = { userId: u.userId, source: "manual", metric: secretOf(u), value: 1 };
    return (await owner.wearableSample.create({ data: { ...data, capturedAt: new Date() } })).id;
  },
  CycleSettings: async (u) =>
    (await owner.cycleSettings.create({ data: { userId: u.userId, on: true } })).id,
  // Nobody can type into it, so it has no text of the person's own.
  CycleDay: async (u) => {
    const data = { userId: u.userId, date: new Date("2026-12-03"), bleeding: "medium", pain: 7 };
    return (await owner.cycleDay.create({ data })).id;
  },
  Pregnancy: async ({ userId }) => {
    // Only one can be current. This one leaves room for another.
    const data = { userId, basis: "due_date", basisDate: new Date(), endedAt: new Date() };
    return (await owner.pregnancy.create({ data })).id;
  },
  PregnancyCheckIn: async (u) => {
    const pregnancyId = await createPregnancy(u);
    const data = { pregnancyId, userId: u.userId, day: new Date(), note: secretOf(u) };
    return (await owner.pregnancyCheckIn.create({ data })).id;
  },
  EmergencyCard: async (u) => {
    const data = { userId: u.userId, choice: { bloodType: secretOf(u) } };
    return (await owner.emergencyCard.create({ data })).id;
  },
  EmergencyLink: async (u) => {
    const data = { userId: u.userId, tokenHash: secretOf(u) };
    return (await owner.emergencyLink.create({ data })).id;
  },
  Reminder: async (u) => {
    const schedule = { kind: "times", times: ["08:00"], weekdays: [1] };
    const data = { userId: u.userId, kind: "own", text: secretOf(u), schedule, isOn: true };
    return (await owner.reminder.create({ data })).id;
  },
  ReminderSettings: async (u) => {
    const data = { userId: u.userId, timeZone: "UTC", lookedUntil: new Date() };
    const where = { userId: u.userId };
    return (await owner.reminderSettings.upsert({ where, create: data, update: {} })).userId;
  },
  SharingChoice: async (u) => (await aSharingChoice(u)).id,
  SharingIncluded: async (u) => {
    const [choice, readerId] = [await aSharingChoice(u), (await newUser()).userId];
    await owner.sharingIncluded.create({ data: { choiceId: choice.id, readerId } });
    return readerId;
  },
  SharingItem: async (u) => {
    const [choice, recordId] = [await aSharingChoice(u), randomUUID()];
    await owner.sharingItem.create({ data: { choiceId: choice.id, kind: "visits", recordId } });
    return recordId;
  },
  GuardianLink: async (u) => {
    const id = await confirmTeen(owner, u.userId, (await newUser()).userId);
    await owner.guardianLink.update({ where: { id }, data: { statement: secretOf(u) } });
    return id;
  },
  GuardianInvite: async (u) => {
    const token = { tokenHash: secretOf(u), tokenEncrypted: "test", expiresAt: inOneHour() };
    return (await owner.guardianInvite.create({ data: { teenUserId: u.userId, ...token } })).id;
  },
  GuardianNotice: async (u) => {
    const other = { otherUserId: (await newUser()).userId, otherName: secretOf(u) };
    const data = { userId: u.userId, kind: "confirmed", ...other };
    return (await owner.guardianNotice.create({ data })).id;
  },
  DoctorShare: async (u) => {
    const data = {
      ...{ userId: u.userId, choice: { sections: ["notes"], items: [] } },
      ...{ tokenHash: `${secretOf(u)} ${randomUUID()}`, codeHash: "x", expiresAt: inOneHour() },
    };
    return (await owner.doctorShare.create({ data })).id;
  },
  DoctorNote: async (u) => {
    const shareId = await F.DoctorShare(u);
    const data = {
      ...{ userId: u.userId, shareId, draftId: randomUUID(), place: 1, doctorName: "Dr. Test" },
      ...{ kind: "note", content: { kind: "note", text: secretOf(u) } },
    };
    return (await owner.doctorNote.create({ data })).id;
  },
};

const MODELS = Object.values(Prisma.ModelName);

function ownedBy({ userId, profileId }: TestUser) {
  return { userId, profileId, source: "manual" };
}

async function createAlert(senderUserId: string, topic: string): Promise<string> {
  const alert = await owner.alert.create({
    data: {
      senderUserId,
      topic,
      type: "general_health_update",
      disclosureMode: "identified",
      state: "sent",
      contentHash: "test",
    },
  });
  return alert.id;
}

function addRecipient(alertId: string, recipient: TestUser, renderedMessage: string) {
  return owner.alertRecipient.create({
    data: {
      alertId,
      renderedMessage,
      recipientUserId: recipient.userId,
      relationshipClass: "general_family",
      messageVariantKey: "test",
      renderedMessageHash: "test",
      state: "delivered",
    },
  });
}

async function createFamily(creator: TestUser): Promise<string> {
  // A name has 40 characters at most, and the ID of its creator has 36.
  const data = { name: creator.userId, creatorUserId: creator.userId, state: "open" };
  return (await owner.family.create({ data })).id;
}

/** One that the API can open, with its creator as a member. */
async function openFamily(creator: TestUser, other?: TestUser): Promise<string> {
  const familyId = await createFamily(creator);
  for (const { userId } of other ? [creator, other] : [creator]) {
    const data = { familyId, userId, state: "member", joinedAt: new Date() };
    await owner.familyMember.create({ data });
  }
  return familyId;
}

/** The token of a link that works. */
async function openLink(familyId: string): Promise<string> {
  const token = generateToken(32);
  const tokenHash = sha256(token);
  const tokenEncrypted = encryptField(token, `familyLink:${tokenHash}`);
  await owner.familyLink.create({
    data: { familyId, tokenHash, tokenEncrypted, expiresAt: inOneHour() },
  });
  return token;
}

async function openRequest(familyId: string, from: TestUser): Promise<string> {
  const linkId = await createFamilyLink(familyId, randomUUID());
  const data = { familyId, linkId, userId: from.userId, state: "waiting", expiresAt: inOneHour() };
  return (await owner.familyJoinRequest.create({ data })).id;
}

async function createFamilyLink(familyId: string, tokenHash: string): Promise<string> {
  const data = { familyId, tokenHash, tokenEncrypted: "test", expiresAt: inOneHour() };
  return (await owner.familyLink.create({ data })).id;
}

async function createPregnancy({ userId }: TestUser): Promise<string> {
  const data = { userId, basis: "due_date", basisDate: new Date() };
  return (await owner.pregnancy.create({ data })).id;
}

const aSharingChoice = async ({ userId }: TestUser) =>
  owner.sharingChoice.create({
    data: { userId, readerId: (await newUser()).userId, kinds: ["visits"] },
  });

/** The two IDs in the address of a check-in. */
const aPregnancyCheckIn = async (u: TestUser) => {
  const where = { id: await F.PregnancyCheckIn(u) };
  const { id, pregnancyId } = await owner.pregnancyCheckIn.findUniqueOrThrow({ where });
  return { id: pregnancyId, checkInId: id };
};

async function createDocument(u: TestUser): Promise<string> {
  const document = await owner.vaultDocument.create({
    data: {
      ...ownedBy(u),
      kind: "lab_report",
      title: secretOf(u),
      storageKey: "test",
      contentType: "text/plain",
      sizeBytes: 1,
      contentHash: "test",
    },
  });
  return document.id;
}

// ─── Table by table ──────────────────────────────────────────────────────

/** The part of a Prisma model that every model shares. */
type Table = {
  findMany(args?: { where: Row }): Promise<Row[]>;
  updateMany(args: { where: Row; data: Row }): Promise<{ count: number }>;
  deleteMany(args: { where: Row }): Promise<{ count: number }>;
  create(args: { data: Row }): Promise<Row>;
};

function table(client: Prisma.TransactionClient, model: Prisma.ModelName): Table {
  return Reflect.get(client, model.charAt(0).toLowerCase() + model.slice(1)) as Table;
}

const BY_POLICY = "refused by row-level security";
const BY_GRANT = "refused: no access to the table";

/** The result of `fn`, or which of the two protections stopped it. */
async function outcome<T>(fn: () => Promise<T>): Promise<T | string> {
  try {
    return await fn();
  } catch (err) {
    const { message } = err as Error;
    if (message.includes("violates row-level security policy")) return BY_POLICY;
    if (message.includes("permission denied for table")) return BY_GRANT;
    return `other error: ${message}`;
  }
}

/** The column that says whose row it is. Keyed by every model, like the fixtures. */
const OWNER_COLUMN: Record<Prisma.ModelName, string> = {
  Alert: "senderUserId",
  AlertRecipient: "alertId",
  Allergy: "userId",
  AuditEntry: "targetUserId",
  AuthChallenge: "email",
  CheckIn: "userId",
  DoseMark: "userId",
  LateAction: "userId",
  MedicationRefill: "userId",
  MedicationSchedule: "userId",
  Checkup: "userId",
  CheckupDone: "userId",
  CheckupChoices: "userId",
  Condition: "userId",
  ConnectionAttempt: "userId",
  ConsentGrant: "grantorUserId",
  ConsentRecord: "userId",
  Encounter: "userId",
  Family: "creatorUserId",
  FamilyHandover: "toUserId",
  FamilyHistoryEntry: "profileId",
  FamilyInvite: "senderUserId",
  FamilyJoinRequest: "userId",
  FamilyLink: "familyId",
  FamilyMember: "userId",
  FamilyRelationship: "userId",
  FirstBlock: "firstId",
  HealthConnection: "userId",
  HealthProfile: "profileId",
  CareTeamMember: "userId",
  Immunization: "userId",
  Measurement: "userId",
  InsurancePlan: "userId",
  LabResult: "userId",
  ImportedItem: "userId",
  Medication: "userId",
  Notice: "userId",
  PendingUpload: "userId",
  PersonBlock: "blockerId",
  PrivateNote: "userId",
  Profile: "ownerUserId",
  ProfileCoManager: "userId",
  RecoveryCode: "userId",
  Session: "userId",
  StagedExtraction: "documentId",
  TotpCredential: "userId",
  User: "id",
  VaultDocument: "userId",
  WearableSample: "userId",
  CycleSettings: "userId",
  CycleDay: "userId",
  Pregnancy: "userId",
  PregnancyCheckIn: "userId",
  EmergencyCard: "userId",
  EmergencyLink: "userId",
  Reminder: "userId",
  ReminderSettings: "userId",
  SharingChoice: "userId",
  SharingIncluded: "choiceId",
  SharingItem: "choiceId",
  GuardianLink: "teenUserId",
  GuardianInvite: "teenUserId",
  GuardianNotice: "userId",
  DoctorShare: "userId",
  DoctorNote: "userId",
};

type Shared = Partial<Record<Prisma.ModelName, Record<string, string>>>;

/**
 * Makes A and B relatives who share everything, both ways. Returns the IDs of
 * the rows that involve both of them.
 */
async function connect(a: TestUser, b: TestUser): Promise<Shared> {
  const relate = async (from: TestUser, to: TestUser) => {
    const data = { userId: from.userId, relatedUserId: to.userId, type: "cousin" };
    return (await owner.familyRelationship.create({ data })).id;
  };
  const note = async (from: TestUser, to: TestUser) => {
    const about = { id: randomUUID(), userId: from.userId, relatedUserId: to.userId };
    const data = { ...about, type: "cousin", createdAt: new Date() };
    return (await owner.privateNote.create({ data })).id;
  };
  const grant = async (from: TestUser, to: TestUser) => {
    const people = { grantorUserId: from.userId, recipientUserId: to.userId };
    const scopes = ConsentScope.options;
    const terms = { preset: "full_record", scopes, consentTermsVersion: "test", state: "active" };
    return (await owner.consentGrant.create({ data: { ...people, ...terms } })).id;
  };
  const audit = async (actor: TestUser, target: TestUser) => {
    const entry = await owner.auditEntry.create({
      data: {
        eventType: "consent.access_evaluated",
        subjectId: "test",
        actorUserId: actor.userId,
        targetUserId: target.userId,
        metadata: {},
        policyVersion: "test",
        requestSource: "test",
      },
    });
    return entry.eventId;
  };
  const block = async (from: TestUser, to: TestUser) => {
    const data = { blockerId: from.userId, blockedId: to.userId };
    return (await owner.personBlock.create({ data })).blockedId;
  };
  const alertFromA = await createAlert(a.userId, "Topic");
  const alertFromB = await createAlert(b.userId, "Topic");
  return {
    Alert: { "from A": alertFromA, "from B": alertFromB },
    AlertRecipient: {
      "from A": (await addRecipient(alertFromA, b, "Message")).id,
      "from B": (await addRecipient(alertFromB, a, "Message")).id,
    },
    AuditEntry: { "A did to B": await audit(a, b), "B did to A": await audit(b, a) },
    ConsentGrant: { "A gives B": await grant(a, b), "B gives A": await grant(b, a) },
    FamilyRelationship: { "A's side": await relate(a, b), "B's side": await relate(b, a) },
    PersonBlock: { "A blocked B": await block(a, b), "B blocked A": await block(b, a) },
    PrivateNote: { "A about B": await note(a, b), "B about A": await note(b, a) },
  };
}

// Of those rows, what A can read. "B gives A" is the only one that is B's. What A said about B
// is missing, because of the blocks.
const READABLE: Partial<Record<Prisma.ModelName, string[]>> = {
  Alert: ["from A"],
  AlertRecipient: ["from A"],
  ConsentGrant: ["A gives B", "B gives A"],
  PersonBlock: ["A blocked B"],
  PrivateNote: ["A about B"],
};

// And what A can change or remove. "A's side" is missing, because only a function
// may end a relationship.
const WRITABLE: Partial<Record<Prisma.ModelName, string[]>> = {
  Alert: ["from A"],
  ConsentGrant: ["A gives B"],
  PrivateNote: ["A about B"],
};

const MINE = "A's own";
const NOT_MINE = "someone else's";

/**
 * Runs a statement as A, then undoes it. Returns whose rows it changed or
 * removed. For statements without a WHERE: with one, Postgres also applies the
 * policies for reading, which would hide an UPDATE or DELETE policy that is too
 * open.
 */
function touches(
  a: TestUser,
  model: Prisma.ModelName,
  key: string,
  whose: Map<string, string>,
  statement: string,
  ...values: unknown[]
): Promise<string[] | string> {
  return outcome(() =>
    owner.$transaction(async (tx) => {
      // An update always moves a row to another ctid, whatever it sets.
      const places = async () => {
        const rows = await tx.$queryRawUnsafe<{ id: string; place: string }[]>(
          `SELECT "${key}" AS id, ctid::text AS place FROM "${model}"`,
        );
        return new Map(rows.map((row) => [row.id, row.place]));
      };
      const before = await places();
      await tx.$executeRaw`SAVEPOINT untouched`;
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${a.userId}, true)`;
      await tx.$executeRaw`SET LOCAL ROLE familia_app`;
      await tx.$executeRawUnsafe(statement, ...values);
      await tx.$executeRaw`RESET ROLE`;
      const after = await places();
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT untouched`;

      const ids = [...before].filter(([id, place]) => after.get(id) !== place).map(([id]) => id);
      return [...new Set(ids.map((id) => whose.get(id) ?? NOT_MINE))].sort();
    }),
  );
}

function idColumnOf(model: Prisma.ModelName): string {
  const { fields, primaryKey } = Prisma.dmmf.datamodel.models.find((m) => m.name === model) ?? {};
  // A block has no ID of its own: here it goes by who is blocked.
  const column = fields?.find((field) => field.isId)?.name ?? primaryKey?.fields.at(-1);
  if (!column) throw new Error(`${model} has no ID column`);
  return column;
}

/** A change that every row can take: any date, or the ID as it is where there is no date. */
function harmlessChangeOf(model: Prisma.ModelName): string {
  const fields = Prisma.dmmf.datamodel.models.find((m) => m.name === model)?.fields;
  const date = fields?.find((field) => field.type === "DateTime")?.name;
  return date ? `"${date}" = now()` : `"${idColumnOf(model)}" = "${idColumnOf(model)}"`;
}

/** What user A can do with a row of user B, and with A's own row. */
async function reachAsAnotherUser(model: Prisma.ModelName, options = { connected: false }) {
  const [a, b] = [await newUser(), await newUser()];
  const connection = options.connected ? await connect(a, b) : {};
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of models
  const shared = Object.entries(connection[model] ?? {});
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of models
  const fixture = ISOLATION_FIXTURES[model];
  const [idOfA, idOfB] = [await fixture(a), await fixture(b)];
  const key = idColumnOf(model);
  const where = { [key]: idOfB };
  const readAsOwner = () => table(owner, model).findMany({ where });

  const [rowOfB] = await readAsOwner();
  if (!rowOfB) throw new Error("user B's row was not created");

  // A new transaction for each attempt, because an error ends it.
  const asA = <T>(fn: (rows: Table) => Promise<T>) =>
    outcome(() => app.get(UserDbService).run(a.userId, (tx) => fn(table(tx, model))));
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of models
  const ownerColumn = OWNER_COLUMN[model];
  const has = (rows: Row[], id: string) => rows.some((row) => Reflect.get(row, key) === id);

  const [rowOfA] = await table(owner, model).findMany({ where: { [key]: idOfA } });
  if (!rowOfA) throw new Error("user A's row was not created");
  const whose = new Map([
    [idOfA, MINE],
    [a.profileId, MINE],
    ...shared.map(([k, id]) => [id, k]),
  ] as [string, string][]);
  const asAOnAllRows = (statement: string, ...values: unknown[]) =>
    touches(a, model, key, whose, statement, ...values);

  return {
    updatesAll: await asAOnAllRows(`UPDATE "${model}" SET ${harmlessChangeOf(model)}`),
    takesAll: await asAOnAllRows(
      `UPDATE "${model}" SET "${ownerColumn}" = $1`,
      Reflect.get(rowOfA, ownerColumn),
    ),
    deletesAll: await asAOnAllRows(`DELETE FROM "${model}"`),
    seesOwn: await asA(async (rows) => has(await rows.findMany(), idOfA)),
    seesOther: await asA(async (rows) => has(await rows.findMany(), idOfB)),
    seesShared: await asA(async (rows) => {
      const seen = await rows.findMany();
      return shared.filter(([, id]) => has(seen, id)).map(([name]) => name);
    }),
    signedOutSees: await outcome(async () => (await table(signedOut, model).findMany()).length),
    updates: await asA(async (rows) => (await rows.updateMany({ where, data: where })).count),
    deletes: await asA(async (rows) => (await rows.deleteMany({ where })).count),
    // A copy of B's row, so it names B wherever this table names its owner.
    creates: await asA(async (rows) => {
      await rows.create({ data: { ...rowOfB, [key]: randomUUID() } });
      return "created";
    }),
    otherUnchanged: JSON.stringify(await readAsOwner()) === JSON.stringify([rowOfB]),
    // Without a WHERE. With one, Postgres also applies the policies for reading,
    // which would hide a policy that lets people give rows away. Last, because it
    // moves every row if row-level security is off.
    givesAway: await outcome(() =>
      app
        .get(UserDbService)
        .run(a.userId, (tx) =>
          tx.$executeRawUnsafe(
            `UPDATE "${model}" SET "${ownerColumn}" = $1`,
            Reflect.get(rowOfB, ownerColumn),
          ),
        ),
    ),
  };
}

const ISOLATED = {
  updatesAll: [MINE],
  takesAll: [MINE],
  deletesAll: [MINE],
  seesOwn: true,
  seesOther: false,
  seesShared: [] as string[],
  signedOutSees: 0,
  givesAway: BY_POLICY,
  updates: 0,
  deletes: 0,
  creates: BY_POLICY,
  otherUnchanged: true,
} as const;

// Tables where the app's database user has no right at all to do something, to
// anyone's rows.
const NOTHING = {
  updatesAll: BY_GRANT,
  takesAll: BY_GRANT,
  deletesAll: BY_GRANT,
  seesOwn: BY_GRANT,
  seesOther: BY_GRANT,
  seesShared: BY_GRANT,
  signedOutSees: BY_GRANT,
  givesAway: BY_GRANT,
  updates: BY_GRANT,
  deletes: BY_GRANT,
  creates: BY_GRANT,
};
const NOTHING_BUT_READ = {
  updatesAll: BY_GRANT,
  takesAll: BY_GRANT,
  deletesAll: BY_GRANT,
  givesAway: BY_GRANT,
  updates: BY_GRANT,
  deletes: BY_GRANT,
  creates: BY_GRANT,
};
const NO_GRANT: Partial<Record<Prisma.ModelName, object>> = {
  AuditEntry: {
    updatesAll: BY_GRANT,
    takesAll: BY_GRANT,
    deletesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
    deletes: BY_GRANT,
  },
  AuthChallenge: NOTHING,
  // Only the functions reach these. See families.test.ts.
  Family: NOTHING,
  FamilyHandover: NOTHING,
  // Neither can move to another person, and the answers go only with the account.
  FamilyHistoryEntry: {
    updatesAll: BY_GRANT, // its first date is when it was added, which stays
    takesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
  },
  HealthProfile: {
    takesAll: BY_GRANT,
    deletesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
    deletes: BY_GRANT,
  },
  // Nor can these three move, and of a schedule only its end can change.
  DoseMark: { takesAll: BY_GRANT, givesAway: BY_GRANT, updates: BY_GRANT },
  MedicationRefill: { takesAll: BY_GRANT, givesAway: BY_GRANT, updates: BY_GRANT },
  MedicationSchedule: {
    updatesAll: BY_GRANT,
    takesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
  },
  // That it was undone is all that can change.
  LateAction: {
    updatesAll: BY_GRANT,
    takesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
  },
  // Nor can a checkup or its dates move, and the choices also go only with the account.
  Checkup: {
    takesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
  },
  CheckupDone: {
    updatesAll: BY_GRANT, // removed and added again, never changed
    takesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
  },
  CheckupChoices: {
    takesAll: BY_GRANT,
    deletesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
    deletes: BY_GRANT,
  },
  FamilyInvite: NOTHING, // no longer read
  FamilyJoinRequest: NOTHING,
  FamilyLink: NOTHING,
  FamilyMember: NOTHING,
  FirstBlock: NOTHING,
  // People can mark a notice as seen, and change nothing else in it.
  Notice: NOTHING_BUT_READ,
  // Written by functions only, and never removed.
  ConsentRecord: {
    updatesAll: BY_GRANT,
    takesAll: BY_GRANT,
    deletesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
    deletes: BY_GRANT,
    creates: BY_GRANT,
  },
  // An upload is never changed by the app: saved or not, its row goes away.
  PendingUpload: {
    updatesAll: BY_GRANT,
    takesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
  },
  PersonBlock: NOTHING_BUT_READ,
  // Nobody writes a new one, or changes an old one.
  PrivateNote: {
    updatesAll: BY_GRANT,
    takesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
    creates: BY_GRANT,
  },
  // One attempt is used once, and what was brought in once stays known.
  ConnectionAttempt: {
    updatesAll: BY_GRANT,
    takesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
  },
  ImportedItem: {
    updatesAll: BY_GRANT,
    takesAll: BY_GRANT,
    deletesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
    deletes: BY_GRANT,
  },
  RecoveryCode: NOTHING,
  Session: NOTHING,
  TotpCredential: NOTHING,
  User: { deletesAll: BY_GRANT, deletes: BY_GRANT },
  // Neither can move to another person, or a day to another date. The settings stay.
  CycleSettings: {
    updatesAll: BY_GRANT, // its first date is when it was made
    takesAll: BY_GRANT,
    deletesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
    deletes: BY_GRANT,
  },
  CycleDay: {
    updatesAll: BY_GRANT,
    takesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
  },
  // What people share with each other goes through functions only.
  SharingChoice: NOTHING,
  SharingIncluded: NOTHING,
  SharingItem: NOTHING,
  // Only functions write these, and only they read an invite. See teen-accounts.test.ts.
  GuardianLink: NOTHING_BUT_READ,
  GuardianInvite: NOTHING,
  GuardianNotice: NOTHING_BUT_READ,
  // It ends, and stays to say what was shown and when it was opened.
  DoctorShare: { deletesAll: BY_GRANT, deletes: BY_GRANT },
  // Only a function adds one, and only what the person did with it can change.
  DoctorNote: {
    updatesAll: BY_GRANT,
    takesAll: BY_GRANT,
    givesAway: BY_GRANT,
    updates: BY_GRANT,
    creates: BY_GRANT,
  },
};

// People cannot change their own rows here either, except through a function.
const NO_CHANGES = { updatesAll: [], takesAll: [], deletesAll: [], givesAway: 0 };
const READ_ONLY: Partial<Record<Prisma.ModelName, object>> = {
  AlertRecipient: NO_CHANGES,
  FamilyRelationship: NO_CHANGES,
  ProfileCoManager: NO_CHANGES,
};

/* eslint-disable security/detect-object-injection -- a fixed set of models */
function expectedReach(model: Prisma.ModelName, options = { connected: false }) {
  const seesShared = (options.connected && READABLE[model]) || [];
  const own = [MINE, ...((options.connected && WRITABLE[model]) || [])].sort();
  const all: Record<"updatesAll" | "takesAll" | "deletesAll", string[] | string> = {
    updatesAll: own,
    takesAll: own,
    deletesAll: own,
  };
  return { ...ISOLATED, seesShared, ...all, ...READ_ONLY[model], ...NO_GRANT[model] };
}
/* eslint-enable security/detect-object-injection */

describe("tables", () => {
  it("covers every table, and each has row-level security", async () => {
    const tables = await owner.$queryRaw<{ name: string; secured: boolean }[]>`
      SELECT relname AS name, relrowsecurity AS secured FROM pg_class
      WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm', 'f')
        AND relname <> '_prisma_migrations'`;
    expect(tables.map((t) => t.name).sort()).toEqual([...MODELS].sort());
    expect(tables.filter((t) => !t.secured)).toEqual([]);
  });

  it.each(MODELS)("%s: a stranger cannot reach another's rows", async (model) => {
    expect(await reachAsAnotherUser(model)).toEqual(expectedReach(model));
  });

  it.each(MODELS)("%s: a relative with every kind of access reaches no more", async (model) => {
    const connected = { connected: true };
    expect(await reachAsAnotherUser(model, connected)).toEqual(expectedReach(model, connected));
  });

  // Proves that the tests above can fail. Tables that the app has no access to,
  // with or without row-level security, are left out.
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of models
  it.each(MODELS.filter((m) => NO_GRANT[m] !== NOTHING))(
    "%s: the check notices when row-level security is off",
    async (model) => {
      await owner.$executeRawUnsafe(`ALTER TABLE "${model}" DISABLE ROW LEVEL SECURITY`);
      try {
        const reach = await reachAsAnotherUser(model);
        // eslint-disable-next-line security/detect-object-injection -- a fixed set of models
        expect(reach).toMatchObject({
          seesOther: true,
          updates: 1,
          deletes: 1,
          ...NO_GRANT[model],
        });
        const isolated = expectedReach(model);
        for (const attempt of ["updatesAll", "takesAll", "deletesAll"] as const) {
          /* eslint-disable security/detect-object-injection -- a fixed set of names */
          if (isolated[attempt] !== BY_GRANT) {
            expect(reach[attempt], attempt).not.toEqual(isolated[attempt]);
          }
          /* eslint-enable security/detect-object-injection */
        }
        expect(reach.creates).not.toBe(BY_POLICY);
        expect([0, BY_POLICY]).not.toContain(reach.givesAway);
        expect(reach.signedOutSees).not.toBe(0);
      } finally {
        await owner.$executeRawUnsafe(`ALTER TABLE "${model}" ENABLE ROW LEVEL SECURITY`);
      }
    },
  );
});

// ─── Route by route ──────────────────────────────────────────────────────

const F = ISOLATION_FIXTURES;

/** The ID, or what goes in for each parameter of the route, and in the body. */
type Target = string | { params: Record<string, string>; body?: object };

const inMyFamily = async (u: TestUser) => {
  const { userId } = await newUser();
  await shareFamily(owner, u.userId, userId);
  return { params: { userId } };
};

/** Its file would be in the storage. The answer to anyone else comes before that. */
const insurancePhoto = async (u: TestUser) => {
  const stored = { stream: Readable.from("a picture"), contentType: null };
  vi.spyOn(app.get(StorageService, { strict: false }), "get").mockResolvedValueOnce(stored);
  return { params: { id: await F.InsurancePlan(u), side: "front" } };
};

/** The system has nothing for the person. The answer to anyone else comes before that. */
const connectionToRead = async (u: TestUser) => {
  const id = await F.HealthConnection(u);
  await owner.healthConnection.update({ where: { id }, data: { system: SYSTEM_ID } });
  const empty = JSON.stringify({ resourceType: "Bundle", type: "searchset" });
  vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(new Response(empty)));
  return id;
};

/** Brought in, and not checked yet. */
const recordToCheck = async (u: TestUser) => {
  const id = await F.Allergy(u);
  const data = { source: "fhir_import_pending", fhirOriginal: {} };
  const { updatedAt } = await owner.allergy.update({ where: { id }, data });
  return { params: { kind: "allergies", id }, body: { ifUpdatedAt: updatedAt.toISOString() } };
};

/** The person confirmed the account of a teen. */
const myTeen = async (u: TestUser) => confirmTeen(owner, (await newUser()).userId, u.userId);

/** A record that a doctor wrote and its person accepted. */
const doctorNoteOnRecord = async (u: TestUser): Promise<string> => {
  const where = { id: await F.DoctorNote(u) };
  const recordId = await F.Condition(u);
  const data = { state: "added", content: Prisma.DbNull, recordId };
  await owner.doctorNote.update({ where, data });
  return recordId;
};

/** For every route that takes a record's ID: creates such a record for `owner`. */
const RECORD_ROUTES: Record<string, (owner: TestUser) => Promise<Target>> = {
  "DELETE /auth/sessions/:id": F.Session,
  "GET /health/conditions/:id": F.Condition,
  "PATCH /health/conditions/:id": F.Condition,
  "DELETE /health/conditions/:id": F.Condition,
  "GET /health/medications/:id": F.Medication,
  "PATCH /health/medications/:id": F.Medication,
  "DELETE /health/medications/:id": F.Medication,
  "GET /health/allergies/:id": F.Allergy,
  "PATCH /health/allergies/:id": F.Allergy,
  "DELETE /health/allergies/:id": F.Allergy,
  "GET /health/immunizations/:id": F.Immunization,
  "PATCH /health/immunizations/:id": F.Immunization,
  "DELETE /health/immunizations/:id": F.Immunization,
  "GET /health/care-team/:id": F.CareTeamMember,
  "PATCH /health/care-team/:id": F.CareTeamMember,
  "DELETE /health/care-team/:id": F.CareTeamMember,
  "GET /health/lab-results/:id": F.LabResult,
  "PATCH /health/lab-results/:id": F.LabResult,
  "DELETE /health/lab-results/:id": F.LabResult,
  "GET /health/visits/:id": F.Encounter,
  "PATCH /health/visits/:id": F.Encounter,
  "DELETE /health/visits/:id": F.Encounter,
  "GET /health/measurements/:id": F.Measurement,
  "PATCH /health/measurements/:id": F.Measurement,
  "DELETE /health/measurements/:id": F.Measurement,
  "GET /health/check-ins/:id": F.CheckIn,
  "PATCH /health/check-ins/:id": async (u) => ({
    params: { id: await F.CheckIn(u) },
    body: { pain: 3 },
  }),
  "DELETE /health/check-ins/:id": F.CheckIn,
  "GET /health/insurance-plans/:id": F.InsurancePlan,
  "GET /health/insurance-plans/:id/photos/:side": insurancePhoto,
  "PATCH /health/insurance-plans/:id": async (u) => ({
    params: { id: await F.InsurancePlan(u) },
    body: { planName: "changed" },
  }),
  "DELETE /health/insurance-plans/:id": F.InsurancePlan,
  "PATCH /family-history/:id": async (u) => ({
    params: { id: await F.FamilyHistoryEntry(u) },
    body: { relative: "father" },
  }),
  "DELETE /family-history/:id": F.FamilyHistoryEntry,
  "DELETE /medication-day/marks/:id": F.DoseMark,
  "DELETE /checkups/:id": F.Checkup,
  "DELETE /checkups/done/:id": F.CheckupDone,
  "DELETE /family/notes/:id": F.PrivateNote,
  "POST /families/proposed/:id/agree": async (u) => ({
    params: { id: await proposeFamily(owner, (await newUser()).userId, u.userId) },
    body: { accept: { family_name_age: LEGAL.family_name_age.version } },
  }),
  "DELETE /families/proposed/:id": async (u) =>
    proposeFamily(owner, (await newUser()).userId, u.userId),
  "DELETE /family/grants/:id": F.ConsentGrant,
  "POST /family/alerts/:id/ack": async (u) => {
    const alertId = await createAlert((await newUser()).userId, "Topic");
    await addRecipient(alertId, u, secretOf(u));
    return alertId;
  },
  "GET /vault/documents/:id": F.VaultDocument,
  "PATCH /vault/documents/:id": async (u) => ({
    params: { id: await F.VaultDocument(u) },
    body: { sensitivity: "sensitive" },
  }),
  "GET /vault/documents/:id/download": F.VaultDocument,
  "POST /vault/documents/:id/extraction/accept": async (u) => {
    const where = { id: await F.StagedExtraction(u) };
    return (await owner.stagedExtraction.findUniqueOrThrow({ where })).documentId;
  },
  "GET /families/:id/people": async (u) => openFamily(await newUser(), u),
  "GET /families/:id/tree": async (u) => openFamily(await newUser(), u),
  "DELETE /families/:id/me": async (u) => openFamily(await newUser(), u),
  "DELETE /families/:id": (u) => openFamily(u),
  "POST /families/:id/link": (u) => openFamily(u),
  "GET /families/:id/link": async (u) => {
    const id = await openFamily(u);
    await openLink(id);
    return id;
  },
  "DELETE /families/:id/link": async (u) => {
    const id = await openFamily(u);
    await openLink(id);
    return id;
  },
  "GET /families/:id/requests": async (u) => {
    const id = await openFamily(u);
    await openRequest(id, await newUser());
    return id;
  },
  "POST /families/:id/requests/:requestId": async (u) => {
    const id = await openFamily(u);
    const requestId = await openRequest(id, await newUser());
    return { params: { id, requestId }, body: { approve: true } };
  },
  "DELETE /families/requests/:id": async (u) => openRequest(await openFamily(await newUser()), u),
  "DELETE /families/:id/people/:userId": async (u) => {
    const member = await newUser();
    return { params: { id: await openFamily(u, member), userId: member.userId } };
  },
  "POST /families/:id/handover": async (u) => {
    const member = await newUser();
    return { params: { id: await openFamily(u, member) }, body: { userId: member.userId } };
  },
  "DELETE /families/:id/handover": async (u) => {
    const member = await newUser();
    const id = await openFamily(u, member);
    await owner.familyHandover.create({
      data: { familyId: id, toUserId: member.userId, state: "offered" },
    });
    return id;
  },
  "POST /families/handovers/:id": async (u) => {
    const data = {
      familyId: await openFamily(await newUser(), u),
      toUserId: u.userId,
      state: "offered",
    };
    const { id } = await owner.familyHandover.create({ data });
    return { params: { id }, body: { accept: true } };
  },
  "POST /notices/:id/seen": F.Notice,
  "GET /families/people/:userId": inMyFamily,
  "PUT /families/people/:userId/relationship": async (u) => ({
    ...(await inMyFamily(u)),
    body: { type: "cousin", biologicalLink: true },
  }),
  "PUT /families/people/:userId/mute": async (u) => ({
    ...(await inMyFamily(u)),
    body: { muted: true },
  }),
  "DELETE /blocks/:userId": async (u) => {
    const them = await newUser();
    await owner.personBlock.create({ data: { blockerId: u.userId, blockedId: them.userId } });
    return { params: { userId: them.userId } };
  },
  "DELETE /cycle/days/:id": F.CycleDay,
  "PATCH /weeks/:id": async (u) => ({
    params: { id: await createPregnancy(u) },
    body: { showOnHome: true },
  }),
  "DELETE /weeks/:id": F.Pregnancy,
  "GET /weeks/:id/check-ins": async (u) => ({
    params: { id: (await aPregnancyCheckIn(u)).id },
  }),
  "POST /weeks/:id/check-ins": async (u) => ({
    params: { id: await createPregnancy(u) },
    body: {
      ...{ day: new Date().toISOString().slice(0, 10), feeling: "okay", pains: [], pain: 0 },
      ...{ movement: null, note: null, tellDoctor: false, ifUpdatedAt: null },
    },
  }),
  "PATCH /weeks/:id/check-ins/:checkInId": async (u) => ({
    params: await aPregnancyCheckIn(u),
    body: { tellDoctor: true },
  }),
  "DELETE /weeks/:id/check-ins/:checkInId": async (u) => ({
    params: await aPregnancyCheckIn(u),
  }),
  "DELETE /connections/:id": F.HealthConnection,
  "POST /connections/:id/person": F.HealthConnection,
  "POST /connections/:id/import": connectionToRead,
  "DELETE /guardians/:id": myTeen,
  "GET /guardians/:id/emergency-card": myTeen,
  "GET /connections/to-check/:kind/:id": recordToCheck,
  "POST /connections/to-check/:kind/:id": recordToCheck,
  "PATCH /reminders/:id": async (u) => ({
    params: { id: await F.Reminder(u) },
    body: { isOn: false },
  }),
  "DELETE /reminders/:id": F.Reminder,
  "POST /doctor-shares/:id/show": async (u) => {
    // The link and the code can be shown only if the API made them.
    const { body } = await as(u, "post", "/doctor-shares").send({ sections: ["notes"] });
    return (body as { share: { id: string } }).share.id;
  },
  "DELETE /doctor-shares/:id": F.DoctorShare,
  "GET /doctor-shares/records/:id": doctorNoteOnRecord,
  "POST /doctor-shares/notes/:id/accept": F.DoctorNote,
  "DELETE /doctor-shares/notes/:id": F.DoctorNote,
};

const NO_ID = "takes no ID of a record or a person";

/**
 * Every route that reads the query or the body. Where that can hold an ID, sends
 * one of B's as A. A new route must be added here; a new field in an existing
 * query or body is not noticed, so look here when you add one.
 */
const QUERY_AND_BODY_ROUTES: Record<
  string,
  typeof NO_ID | ((a: TestUser, b: TestUser) => Promise<Response>)
> = {
  // The ID of a sign-in, a check or a setup, useless without its code. See
  // sign-in.test.ts, totp.test.ts and fresh-auth.test.ts.
  "POST /auth/signin/second-step": NO_ID,
  "POST /web/auth/signin/second-step": NO_ID,
  "POST /auth/totp/confirm": NO_ID,
  "POST /auth/totp/recovery-codes/use": NO_ID,
  "POST /auth/totp/undo": NO_ID,
  "POST /auth/fresh": NO_ID,
  "POST /auth/signin/verify": NO_ID,
  "POST /web/auth/signup/confirm": NO_ID,
  "POST /web/auth/signup/complete": NO_ID,
  "POST /account/setup": NO_ID,
  "POST /account/consents": NO_ID,
  "PATCH /account": NO_ID,
  "POST /web/auth/signin/verify": NO_ID,
  "POST /auth/signup/start": NO_ID,
  "POST /auth/signin/start": NO_ID,
  "POST /auth/refresh": NO_ID,
  "GET /audit": async (a, b) => {
    await F.AuditEntry(a); // older than the cursor, so a cursor that works would show it
    expect((await as(a, "get", "/audit").expect(200)).body.items).toHaveLength(1);
    const cursor = await F.AuditEntry(b);
    const res = await as(a, "get", `/audit?cursor=${cursor}`).expect(200);
    expect(res.body.items).toEqual([]);
    return res;
  },
  "GET /health/conditions": async (a, b) => {
    await F.Condition(b);
    return as(a, "get", `/health/conditions?userId=${b.userId}`).expect(404);
  },
  "GET /health/medications": async (a, b) => {
    await F.Medication(b);
    return as(a, "get", `/health/medications?userId=${b.userId}`).expect(404);
  },
  "GET /health/allergies": async (a, b) => {
    await F.Allergy(b);
    return as(a, "get", `/health/allergies?userId=${b.userId}`).expect(404);
  },
  "GET /health/lab-results": async (a, b) => {
    await F.LabResult(b);
    return as(a, "get", `/health/lab-results?userId=${b.userId}`).expect(404);
  },
  "POST /health/lab-results": NO_ID,
  "DELETE /health/lab-results/:id": NO_ID, // the path is tested above
  "PATCH /health/lab-results/:id": NO_ID, // likewise
  "GET /health/immunizations": async (a, b) => {
    await F.Immunization(b);
    return as(a, "get", `/health/immunizations?userId=${b.userId}`).expect(404);
  },
  "GET /health/visits": async (a, b) => {
    await F.Encounter(b);
    return as(a, "get", `/health/visits?userId=${b.userId}`).expect(404);
  },
  "POST /family/alerts": async (a, b) => {
    const alert = { type: "emergency", topic: "Topic", recipientUserIds: [b.userId] };
    const res = await as(a, "post", "/family/alerts").send(alert).expect(403);
    expect(await owner.alertRecipient.count({ where: { recipientUserId: b.userId } })).toBe(0);
    return res;
  },
  // The token is the secret of a link. See families.test.ts.
  "POST /families/preview": NO_ID,
  "POST /families/requests": NO_ID,
  "POST /families": NO_ID,
  "POST /families/:id/requests/:requestId": NO_ID, // in the body; the path is tested above
  "POST /families/handovers/:id": NO_ID, // likewise
  "POST /families/:id/handover": async (a, b) => {
    const id = await openFamily(a);
    const offer = { userId: b.userId };
    const res = await as(a, "post", `/families/${id}/handover`).send(offer).expect(404);
    expect(await owner.familyHandover.count({ where: { toUserId: b.userId } })).toBe(0);
    return res;
  },
  "POST /families/proposed/:id/agree": NO_ID, // likewise
  "PUT /families/people/:userId/relationship": NO_ID, // likewise
  "PUT /families/people/:userId/mute": NO_ID, // likewise
  "POST /blocks": async (a, b) => {
    const res = await as(a, "post", "/blocks").send({ userId: b.userId }).expect(404);
    expect(await owner.personBlock.count({ where: { blockedId: b.userId } })).toBe(0);
    return res;
  },
  "PATCH /health-profile": NO_ID,
  "POST /family-history": NO_ID,
  "PATCH /family-history/:id": NO_ID, // in the body; the path is tested above
  "GET /health/check-ins": NO_ID,
  "POST /health/check-ins": NO_ID,
  "PATCH /health/check-ins/:id": NO_ID, // in the body; the path is tested above
  "DELETE /health/check-ins/:id": NO_ID, // likewise
  "POST /health/conditions": NO_ID,
  "DELETE /health/conditions/:id": NO_ID, // likewise
  "PATCH /health/conditions/:id": NO_ID, // in the body; the path is tested above
  "POST /health/medications": NO_ID,
  "DELETE /health/medications/:id": NO_ID, // likewise
  "PATCH /health/medications/:id": NO_ID, // likewise
  "POST /health/allergies": NO_ID,
  "DELETE /health/allergies/:id": NO_ID, // likewise
  "PATCH /health/allergies/:id": NO_ID, // likewise
  "POST /health/immunizations": NO_ID,
  "DELETE /health/immunizations/:id": NO_ID, // likewise
  "PATCH /health/immunizations/:id": NO_ID, // likewise
  "POST /health/visits": NO_ID,
  "DELETE /health/visits/:id": NO_ID, // likewise
  "PATCH /health/visits/:id": NO_ID, // likewise
  "PATCH /vault/documents/:id": NO_ID, // likewise
  "POST /exports/doctor-packet": async (a, b) => {
    const { userId, profileId } = b;
    const { id } = await owner.condition.create({
      data: {
        ...{ userId, profileId, name: "Theirs", status: "active", source: "manual" },
        sensitivity: "sensitive",
      },
    });
    const chosen = { includeSensitive: [{ kind: "condition", id }] };
    // As for an ID that never existed.
    return as(a, "post", "/exports/doctor-packet").send(chosen).expect(409);
  },
  "POST /vault/documents": NO_ID,
  "GET /wearables/summary": NO_ID,
  "POST /wearables/samples": NO_ID,
  "POST /wearables/measurements": NO_ID, // an ID of the health app, and never looked up
  "DELETE /wearables/imported": NO_ID,
  "PATCH /cycle/settings": NO_ID,
  "POST /cycle/days": NO_ID,
  "DELETE /cycle/days": NO_ID,
  "DELETE /cycle/days/:id": NO_ID, // in the query
  "POST /health/measurements": NO_ID,
  "DELETE /health/measurements/:id": NO_ID, // the path is tested above
  "PATCH /health/measurements/:id": NO_ID, // likewise
  "GET /medication-day": NO_ID,
  "GET /medication-day/history": NO_ID,
  "GET /medication-day/coming": NO_ID,
  "POST /medication-day/actions": async (a, b) => {
    const medicationId = await F.Medication(b);
    const at = "2026-03-01T08:00";
    // The ID of B's action too: it is A's own from here on, and says nothing about B's.
    const id = await F.LateAction(b);
    const action = { id, at, timeZone: "UTC", medicationIds: [medicationId], state: "taken" };
    const res = await as(a, "post", "/medication-day/actions").send(action).expect(200);
    expect(res.body).toEqual({ doses: [{ medicationId, went: "gone", state: null }] });
    expect(await owner.doseMark.count({ where: { medicationId } })).toBe(0);
    return res;
  },
  "POST /medication-day/actions/undo": async (a, b) => {
    const id = await F.LateAction(b);
    const markId = await F.DoseMark(b);
    await owner.doseMark.update({ where: { id: markId }, data: { actionId: id } });
    const res = await as(a, "post", "/medication-day/actions/undo").send({ id }).expect(200);
    // As for an ID that never existed.
    expect(res.body).toEqual({ removed: false, changed: false });
    expect(await owner.doseMark.count({ where: { id: markId } })).toBe(1);
    const where = { userId_id: { userId: b.userId, id } };
    expect((await owner.lateAction.findUniqueOrThrow({ where })).undoneAt).toBeNull();
    return res;
  },
  "POST /medication-day/marks": async (a, b) => {
    const medicationId = await F.Medication(b);
    const mark = { medicationId, draftId: randomUUID() };
    const res = await as(a, "post", "/medication-day/marks").send(mark).expect(404);
    expect(await owner.doseMark.count({ where: { medicationId } })).toBe(0);
    return res;
  },
  "POST /medication-day/dose-times": async (a, b) => {
    const medicationId = await F.Medication(b);
    const times = { medicationId, schedule: { kind: "as_needed" } };
    const res = await as(a, "post", "/medication-day/dose-times").send(times).expect(404);
    expect(await owner.medicationSchedule.count({ where: { medicationId } })).toBe(0);
    return res;
  },
  "POST /medication-day/refill": async (a, b) => {
    const medicationId = await F.MedicationRefill(b);
    const none = { medicationId, refill: null };
    const res = await as(a, "post", "/medication-day/refill").send(none).expect(404);
    expect(await owner.medicationRefill.count({ where: { medicationId } })).toBe(1);
    return res;
  },
  "POST /health/care-team": NO_ID,
  "PATCH /health/care-team/:id": NO_ID, // the path is tested above
  "DELETE /health/care-team/:id": NO_ID, // likewise
  "POST /health/insurance-plans": async (a, b) => {
    // The photo is the only ID in it. One in a change is tested in insurance.test.ts.
    const plan = await owner.insurancePlan.findUniqueOrThrow({
      where: { id: await F.InsurancePlan(b) },
    });
    const { frontPhotoId } = plan;
    const sent = { type: "medical", insurer: "Mine", frontPhotoId };
    const res = await as(a, "post", "/health/insurance-plans").send(sent).expect(400);
    expect(await owner.insurancePlan.count({ where: { userId: a.userId } })).toBe(0);
    return res;
  },
  "DELETE /health/insurance-plans/:id": NO_ID, // the path is tested above
  "PATCH /health/insurance-plans/:id": NO_ID, // likewise
  "POST /checkups": NO_ID,
  "PATCH /checkups/choices": NO_ID,
  "PATCH /checkups": async (a, b) => {
    const checkup = await F.Checkup(b);
    const res = await as(a, "patch", "/checkups").send({ checkup, isHidden: true }).expect(404);
    const { isHidden } = await owner.checkup.findUniqueOrThrow({ where: { id: checkup } });
    expect(isHidden).toBe(false);
    return res;
  },
  "POST /checkups/done": async (a, b) => {
    const checkup = await F.Checkup(b);
    const done = { checkup, on: { value: "2020", precision: "year" }, draftId: randomUUID() };
    const res = await as(a, "post", "/checkups/done").send(done).expect(404);
    expect(await owner.checkupDone.count({ where: { checkupId: checkup } })).toBe(0);
    return res;
  },
  "POST /weeks": NO_ID,
  "PATCH /weeks/:id": NO_ID, // in the body; the path is tested above
  "DELETE /weeks/:id": NO_ID, // likewise
  "POST /weeks/:id/check-ins": NO_ID, // likewise
  "PATCH /weeks/:id/check-ins/:checkInId": NO_ID, // likewise
  "DELETE /weeks/:id/check-ins/:checkInId": NO_ID, // likewise
  "PATCH /emergency/card": async (a, b) => {
    const choice = emergencyChoice(await F.Allergy(b));
    // As for an ID that never existed.
    const res = await as(a, "patch", "/emergency/card").send({ choice, since: null }).expect(409);
    expect(await owner.emergencyCard.count({ where: { userId: a.userId } })).toBe(0);
    return res;
  },
  "POST /emergency/card/preview": async (a, b) => {
    const choice = emergencyChoice(await F.Allergy(b));
    return as(a, "post", "/emergency/card/preview").send({ choice }).expect(409);
  },
  // The token is the secret of a code. See emergency.test.ts.
  "POST /emergency/open": NO_ID,
  "POST /connections/start": NO_ID, // the system, which is the same for everyone
  "POST /connections/finish": async (a, b) => {
    // The fixture's state is its own ID.
    const sent = { state: await F.ConnectionAttempt(b), code: "code" };
    const res = await as(a, "post", "/connections/finish").send(sent).expect(400);
    expect(await owner.connectionAttempt.count({ where: { userId: b.userId } })).toBe(1);
    return res;
  },
  "POST /connections/to-check/:kind/:id": NO_ID, // in the body; the path is tested above
  "GET /reminders": NO_ID,
  "GET /reminders/plan": NO_ID,
  "POST /reminders": NO_ID,
  "PATCH /reminders/automatic": NO_ID,
  "PATCH /reminders/settings": NO_ID,
  "PATCH /reminders/:id": NO_ID, // the path is tested above
  // More about these four in family-sharing.test.ts.
  "PUT /sharing/family": async (a, b) => {
    const familyId = await openFamily(b);
    const body = { familyId, kinds: ["visits"], notes: true, people: [b.userId] };
    const res = await as(a, "put", "/sharing/family").send(body).expect(404);
    expect(await owner.sharingChoice.count({ where: { userId: a.userId } })).toBe(0);
    return res;
  },
  "PUT /sharing/person": async (a, b) => {
    const setting = { kinds: ["visits"], notes: true, items: [] };
    const body = { userId: b.userId, setting };
    const res = await as(a, "put", "/sharing/person").send(body).expect(404);
    expect(await owner.sharingChoice.count({ where: { userId: a.userId } })).toBe(0);
    return res;
  },
  "POST /sharing/preview": async (a, b) => {
    await F.Condition(b);
    const body = { userId: b.userId, kind: "conditions" };
    return as(a, "post", "/sharing/preview").send(body).expect(404);
  },
  "POST /sharing/read": async (a, b) => {
    await F.Condition(b);
    const body = { userId: b.userId, kind: "conditions" };
    return as(a, "post", "/sharing/read").send(body).expect(404);
  },
  // The token is the secret of a teen's link. See teen-accounts.test.ts.
  "POST /guardians/preview": NO_ID,
  "POST /guardians/confirm": NO_ID,
  "POST /doctor-shares": async (a, b) => {
    const chosen = [{ kind: "allergy", id: await F.Allergy(b) }];
    const sent = { sections: ["allergies"], includeSensitive: chosen };
    // As for an ID that never existed.
    const res = await as(a, "post", "/doctor-shares").send(sent).expect(409);
    expect(await owner.doctorShare.count({ where: { userId: a.userId } })).toBe(0);
    return res;
  },
  // The token and the code are the secret of a share. See doctor-access.test.ts.
  "POST /doctor-shares/open": NO_ID,
  "POST /doctor-shares/notes": NO_ID, // likewise
  "POST /doctor-shares/notes/:id/accept": NO_ID, // in the body; the path is tested above
  // The token of someone else's code is refused. See wallet-cards.test.ts.
  "POST /emergency/wallet/google": NO_ID,
  "POST /emergency/wallet/apple": NO_ID,
};

const emergencyChoice = (allergyId: string) => ({
  ...{ showName: true, showBirthDate: true, bloodType: null, contacts: [] },
  items: [{ kind: "allergy", id: allergyId, sensitive: true }],
});

/** Every route whose handler takes the query or the body, from Nest's own metadata. */
function routesWithQueryOrBody(): string[] {
  const routes: string[] = [];
  const modules = [...app.get(ModulesContainer).values()];
  for (const { metatype } of modules.flatMap((module) => [...module.controllers.values()])) {
    if (typeof metatype !== "function") continue;
    const base = String(Reflect.getMetadata(PATH_METADATA, metatype));
    for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
      const handler = Reflect.get(metatype.prototype as object, name) as object;
      const path = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
      if (path === undefined) continue;
      // Keys are "<kind>:<position>".
      const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, metatype, name) as object | undefined;
      const kinds = Object.keys(args ?? {}).map((key) => Number(key.split(":")[0]));
      if (kinds.includes(RouteParamtypes.QUERY) || kinds.includes(RouteParamtypes.BODY)) {
        const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
        routes.push(`${method} /${[base, path].filter((p) => p !== "/").join("/")}`);
      }
    }
  }
  return routes;
}

type Method = "get" | "post" | "put" | "patch" | "delete";

function as(user: TestUser, method: Method, path: string) {
  const http = request(app.getHttpServer());
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of methods
  return http[method](path).set("Authorization", `Bearer ${user.bearer}`);
}

type ExpressLayer = { route?: { path: string; methods: Record<string, boolean> } };

/** Every route the running app serves, such as "GET /users/me". */
function servedRoutes(): string[] {
  const express = app.getHttpAdapter().getInstance() as { router: { stack: ExpressLayer[] } };
  return express.router.stack.flatMap(({ route }) =>
    route ? Object.keys(route.methods).map((m) => `${m.toUpperCase()} ${route.path}`) : [],
  );
}

/** The contents of every table, to show that a request changed nothing. */
async function wholeDatabase(): Promise<string> {
  const contents = [];
  for (const model of MODELS) {
    const rows = await table(owner, model).findMany();
    // Each request updates its session's "last seen" time.
    contents.push(rows.map((row) => JSON.stringify({ ...row, lastSeenAt: null })).sort());
  }
  return JSON.stringify(contents);
}

describe("routes", () => {
  it("has a check for every route with a parameter", () => {
    const served = servedRoutes();
    expect(served).toContain("GET /users/me");
    expect(served.filter((r) => /[:*]/.test(r)).sort()).toEqual(Object.keys(RECORD_ROUTES).sort());
  });

  it.each(Object.entries(RECORD_ROUTES))("%s refuses another user's ID", async (route, create) => {
    const [a, b] = [await newUser(), await newUser()];
    const target = await create(b);
    const { params, body } =
      typeof target === "string" ? { params: { id: target }, body: undefined } : target;
    const [method = "", path = ""] = route.split(" ");
    // Deleting a record cannot be undone, so the request has to say that it is meant.
    const query = /^DELETE \/(health|cycle|weeks)\//.test(route) ? "?permanent=true" : "";
    const filled = Object.entries(params).reduce((p, [k, id]) => p.replace(`:${k}`, id), path);
    const send = (user: TestUser) =>
      as(user, method.toLowerCase() as Method, filled + query).send(
        body ?? (method === "PATCH" ? { notes: "changed" } : undefined),
      );

    const before = await wholeDatabase();
    const refused = await send(a);
    expect([403, 404]).toContain(refused.status);
    // The user ID is also part of secretOf(b).
    for (const secret of [b.userId, b.email, b.profileId]) {
      expect(refused.text).not.toContain(secret);
    }
    expect(await wholeDatabase()).toBe(before);

    // The same request works for B, so A was refused for being A.
    const allowed = await send(b);
    expect([200, 201, 204]).toContain(allowed.status);
  });

  it("has an entry for every route that reads the query or the body", () => {
    const routes = routesWithQueryOrBody();
    expect(routes.sort()).toEqual(Object.keys(QUERY_AND_BODY_ROUTES).sort());
    // The two ways of listing routes agree on how to write them.
    expect(servedRoutes()).toEqual(expect.arrayContaining(routes));
  });

  it.each(Object.entries(QUERY_AND_BODY_ROUTES).filter(([, check]) => check !== NO_ID))(
    "%s refuses another user's ID in the query or body",
    async (_route, check) => {
      if (check === NO_ID || typeof check === "string") return;
      const b = await newUser();
      const { text } = await check(await newUser(), b);
      // Not the user ID, which A sent.
      for (const secret of [secretOf(b), b.email, b.profileId]) expect(text).not.toContain(secret);
    },
  );
});
