// app.delete_account(), which the operator runs when someone asks support to delete their
// account: see "Deleting an account" in deploy/k8s/README.md. The person has something in every
// table and shares families with others. Afterwards nothing says anything about them, but for
// what is named here, and the others have all that is theirs.

import { randomUUID } from "node:crypto";

import { encryptField } from "@familia/crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDb, createUser, type TestDb } from "./support/db";
import { proposeFamily, shareFamily } from "./support/families";

import type { Prisma } from "@prisma/client";

type Person = Awaited<ReturnType<typeof createUser>> & { email: string };
type Rows = Map<string, string[]>;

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

/** In all that the person wrote, or that was written about them. */
const SECRET = "Quillfeather";
const ADDRESS = "203.0.113.77";
const inOneHour = () => new Date(Date.now() + 3_600_000);

const newPerson = async (firstName: string): Promise<Person> => {
  const email = `${firstName.toLowerCase()}-${randomUUID()}@example.com`;
  const person = await createUser(db, email);
  await owner.user.update({ where: { id: person.userId }, data: { firstName } });
  return { ...person, email };
};

const deleteAccount = async (id: string, email: string): Promise<number> => {
  const [row] = await owner.$queryRaw<{ files: number }[]>`
    SELECT app.delete_account(${id}, ${email}) AS files`;
  if (!row) throw new Error("the function returned no row");
  return row.files;
};

/** Every row of every table, as text. Asks the database which tables there are. */
async function everything(): Promise<Rows> {
  const tables = await owner.$queryRaw<{ name: string }[]>`
    SELECT relname AS name FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
      AND relname <> '_prisma_migrations'
    ORDER BY 1`;
  const all: Rows = new Map();
  for (const { name } of tables) {
    const rows = await owner.$queryRawUnsafe<{ row: string }[]>(
      `SELECT to_jsonb(t)::text AS row FROM "${name}" t ORDER BY 1`,
    );
    all.set(
      name,
      rows.map(({ row }) => row),
    );
  }
  return all;
}

/** The rows for which `test` says yes, without the tables that have none. */
const only = (all: Rows, test: (row: string, table: string) => boolean) =>
  Object.fromEntries(
    [...all]
      .map(([table, rows]) => [table, rows.filter((row) => test(row, table))] as const)
      .filter(([, rows]) => rows.length > 0),
  );

const link = async (familyId: string) =>
  (
    await owner.familyLink.create({
      data: {
        familyId,
        tokenHash: randomUUID(),
        tokenEncrypted: "test",
        expiresAt: inOneHour(),
      },
    })
  ).id;

const request = async (familyId: string, userId: string, state = "waiting") => {
  const data = { familyId, linkId: await link(familyId), userId, state, expiresAt: inOneHour() };
  return (await owner.familyJoinRequest.create({ data })).id;
};

const audit = (actorUserId: string, targetUserId: string, clientIp: string) =>
  owner.auditEntry.create({
    data: {
      ...{ eventType: "alert.delivered", subjectId: randomUUID(), actorUserId, targetUserId },
      ...{ metadata: {}, policyVersion: "test", requestSource: "api", clientIp },
    },
  });

const alert = (from: string, to: string, topic: string) =>
  owner.alert.create({
    data: {
      ...{ senderUserId: from, type: "general_health_update", topic, disclosureMode: "identified" },
      ...{ state: "sent", contentHash: "test" },
      recipients: {
        create: {
          ...{ recipientUserId: to, relationshipClass: "general_family" },
          ...{ messageVariantKey: "test", renderedMessage: topic, renderedMessageHash: "test" },
          state: "delivered",
        },
      },
    },
  });

/**
 * One row or more in each table that belongs to `me`, for whom Ben and Cem are relatives. Keyed
 * by every model, so that a new table without one does not compile.
 */
function fill(me: Person, ben: Person, cem: Person) {
  const { userId, profileId } = me;
  const mine = { userId, profileId, source: "manual" };
  const medication = async () => {
    const data = { ...mine, name: SECRET, status: "active" };
    return (await owner.medication.create({ data })).id;
  };
  const fixtures: Record<Prisma.ModelName, () => Promise<unknown>> = {
    User: () => owner.user.update({ where: { id: userId }, data: { lastName: SECRET } }),
    Profile: () =>
      owner.profile.create({ data: { ownerUserId: userId, kind: "minor", displayName: SECRET } }),
    ProfileCoManager: () =>
      owner.profileCoManager.create({
        data: { userId, profileId: ben.profileId, role: SECRET, status: "active" },
      }),
    Session: () =>
      owner.session.create({
        data: {
          ...{ userId, refreshTokenHash: randomUUID(), expiresAt: inOneHour() },
          ...{ revokedAt: new Date(), ipAddress: ADDRESS },
        },
      }),
    AuthChallenge: () =>
      owner.authChallenge.create({
        data: { email: me.email, codeHash: "x", purpose: "signin", expiresAt: inOneHour() },
      }),
    TotpCredential: () => owner.totpCredential.create({ data: { userId, secretEnc: SECRET } }),
    RecoveryCode: () =>
      owner.recoveryCode.create({ data: { userId, setId: randomUUID(), codeHash: randomUUID() } }),
    ConsentRecord: () =>
      owner.consentRecord.create({
        data: { userId, kind: "family_name_age", version: "2026-12-27" },
      }),
    Condition: () => owner.condition.create({ data: { ...mine, name: SECRET, status: "active" } }),
    Medication: () =>
      owner.medication.create({ data: { ...mine, name: SECRET, status: "active" } }),
    Measurement: () =>
      owner.measurement.create({
        data: {
          ...{ ...mine, kind: "weight", value: 70, unit: "kg" },
          ...{ measuredOn: new Date(), notes: SECRET },
        },
      }),
    Allergy: () =>
      owner.allergy.create({ data: { ...mine, allergen: SECRET, allergyType: "food" } }),
    CareTeamMember: () => owner.careTeamMember.create({ data: { ...mine, name: SECRET } }),
    LabResult: () => owner.labResult.create({ data: { ...mine, name: SECRET, status: "final" } }),
    Immunization: () => owner.immunization.create({ data: { ...mine, name: SECRET } }),
    Encounter: () => owner.encounter.create({ data: { ...mine, type: SECRET } }),
    CheckIn: () =>
      owner.checkIn.create({ data: { userId, profileId, scoredAt: new Date(), freeText: SECRET } }),
    WearableSample: () =>
      owner.wearableSample.create({
        data: { userId, source: "manual", metric: SECRET, value: 1, capturedAt: new Date() },
      }),
    HealthProfile: () =>
      owner.healthProfile.create({
        data: {
          profileId,
          answers: { hadCancer: { state: "answered", value: { had: true, which: SECRET } } },
        },
      }),
    FamilyHistoryEntry: () =>
      owner.familyHistoryEntry.create({
        data: { profileId, relative: "mother", condition: "breast" },
      }),
    MedicationSchedule: async () =>
      owner.medicationSchedule.create({
        data: {
          ...{ userId, medicationId: await medication(), startedAt: new Date() },
          ...{ schedule: { kind: "as_needed" }, wholeFirstDay: true, timeZone: SECRET },
        },
      }),
    MedicationRefill: async () =>
      owner.medicationRefill.create({
        data: {
          ...{ userId, medicationId: await medication(), countedAt: new Date() },
          ...{ refill: { kind: "date", on: "2030-01-01" }, timeZone: SECRET },
        },
      }),
    LateAction: () =>
      owner.lateAction.create({ data: { userId, id: randomUUID(), receivedAt: new Date() } }),
    DoseMark: async () => {
      const at = "2026-03-01T08:00";
      const mark = { at, dueAt: at, state: "taken", markedAt: new Date() };
      return owner.doseMark.create({
        data: { ...mark, userId, medicationId: await medication() },
      });
    },
    InsurancePlan: async () =>
      owner.insurancePlan.create({
        data: {
          ...{ ...mine, type: "medical", insurer: SECRET, isPrimary: true },
          frontPhotoId: await document(me, "card"),
        },
      }),
    Checkup: () => owner.checkup.create({ data: { userId, name: SECRET } }),
    CheckupDone: () =>
      owner.checkupDone.create({
        data: {
          ...{ user: { connect: { id: userId } }, doneOn: "2020", draftId: randomUUID() },
          checkup: { create: { userId, name: SECRET } },
        },
      }),
    CheckupChoices: () => owner.checkupChoices.create({ data: { userId, sexualHealth: true } }),
    HealthConnection: () => {
      const enc = encryptField(SECRET, "test");
      const data = { userId, system: "test-lab", accessTokenEnc: enc, patientEnc: enc };
      return owner.healthConnection.create({ data });
    },
    ConnectionAttempt: () =>
      owner.connectionAttempt.create({
        data: {
          ...{ userId, system: "test-lab", stateHash: randomUUID(), redirectUri: "test" },
          ...{ verifierEnc: encryptField(SECRET, "test"), expiresAt: inOneHour() },
        },
      }),
    ImportedItem: () => owner.importedItem.create({ data: { userId, itemHash: randomUUID() } }),
    VaultDocument: () => document(me, "read"),
    StagedExtraction: async () =>
      owner.stagedExtraction.create({
        data: {
          ...{ documentId: await document(me, "staged"), kind: "lab_report" },
          ...{ data: { text: SECRET }, modelVersion: "test", overallConfidence: 1 },
        },
      }),
    PendingUpload: () =>
      owner.pendingUpload.create({
        data: { storageKey: `users/${userId}/documents/unfinished`, userId },
      }),
    // Mine that others were in: open, so that Ben takes over, and closed.
    Family: async () => {
      const familyId = await shareFamily(owner, userId, ben.userId, cem.userId);
      await owner.familyMember.updateMany({
        where: { familyId, userId: ben.userId },
        data: { joinedAt: new Date(Date.now() - 60_000) },
      });
      const closed = await shareFamily(owner, userId, ben.userId, cem.userId);
      const data = { state: "closed", name: SECRET, closedAt: new Date() };
      await owner.family.update({ where: { id: closed }, data });
      await owner.familyMember.updateMany({
        where: { familyId: closed },
        data: { state: "ended", endedAt: new Date() },
      });
      await owner.notice.create({
        data: { userId: ben.userId, kind: "family_closed", familyId: closed },
      });
    },
    // Closed, and nobody else was ever in it.
    FamilyLink: async () => {
      const alone = await owner.family.create({
        data: { name: SECRET, creatorUserId: userId, state: "closed", closedAt: new Date() },
      });
      await owner.familyMember.create({ data: { familyId: alone.id, userId, state: "ended" } });
      await owner.familyLink.create({
        data: {
          ...{ familyId: alone.id, tokenHash: randomUUID(), tokenEncrypted: SECRET },
          expiresAt: inOneHour(),
        },
      });
    },
    // Ben's, where I am a member whom he has asked to take over.
    FamilyMember: async () => {
      const familyId = await shareFamily(owner, ben.userId, cem.userId, userId);
      await owner.familyMember.updateMany({
        where: { familyId, userId },
        data: { leftLastName: SECRET },
      });
      await owner.familyHandover.create({ data: { familyId, toUserId: userId, state: "offered" } });
    },
    FamilyHandover: async () => undefined, // above
    FamilyJoinRequest: async () => {
      await request(await shareFamily(owner, cem.userId), userId);
      // Someone who asked to join mine.
      const mineOnly = await shareFamily(owner, userId);
      await request(mineOnly, ben.userId);
    },
    Notice: () => owner.notice.create({ data: { userId, kind: "joined" } }),
    FamilyRelationship: async () => {
      const said = { type: "cousin", notes: SECRET };
      await owner.familyRelationship.create({
        data: { userId, relatedUserId: ben.userId, ...said },
      });
      await owner.familyRelationship.create({
        data: { userId: ben.userId, relatedUserId: userId, ...said },
      });
    },
    PrivateNote: async () => {
      const note = () => ({ id: randomUUID(), type: "cousin", createdAt: new Date() });
      await owner.privateNote.create({
        data: { ...note(), userId, relatedUserId: ben.userId, notes: SECRET },
      });
      await owner.privateNote.create({
        data: { ...note(), userId: ben.userId, relatedUserId: userId, notes: "Ben's own words" },
      });
    },
    FamilyInvite: async () => {
      const invite = () => ({
        ...{ proposedRelationship: "cousin", proposedPreset: "none", state: "accepted" },
        ...{ tokenHash: randomUUID(), expiresAt: inOneHour() },
      });
      await owner.familyInvite.create({
        data: { ...invite(), senderUserId: userId, recipientUserId: ben.userId },
      });
      await owner.familyInvite.create({
        data: { ...invite(), senderUserId: ben.userId, recipientUserId: userId },
      });
      await owner.familyInvite.create({
        data: { ...invite(), senderUserId: ben.userId, endedForUserIds: [userId, cem.userId] },
      });
    },
    // The trigger adds the row in FirstBlock.
    PersonBlock: async () => {
      await owner.personBlock.create({ data: { blockerId: userId, blockedId: cem.userId } });
      await owner.personBlock.create({
        data: { blockerId: ben.userId, blockedId: userId, lastName: SECRET },
      });
    },
    FirstBlock: async () => undefined,
    ConsentGrant: async () => {
      const terms = { preset: "none", consentTermsVersion: "test", state: "active" };
      await owner.consentGrant.create({
        data: { ...terms, grantorUserId: userId, recipientUserId: ben.userId },
      });
      await owner.consentGrant.create({
        data: { ...terms, grantorUserId: ben.userId, recipientUserId: userId },
      });
    },
    Alert: () => alert(userId, ben.userId, SECRET),
    AlertRecipient: () => alert(ben.userId, userId, "Ben's news"),
    AuditEntry: async () => {
      await audit(userId, userId, ADDRESS);
      await audit(userId, ben.userId, ADDRESS);
      await audit(ben.userId, userId, "203.0.113.88");
    },
    CycleSettings: () => owner.cycleSettings.create({ data: { userId, on: true } }),
    CycleDay: () =>
      owner.cycleDay.create({ data: { userId, date: new Date("2026-12-03"), bleeding: "light" } }),
    Pregnancy: () =>
      owner.pregnancy.create({
        data: {
          ...{ userId, basis: "due_date", basisDate: new Date() },
          checkIns: { create: { day: new Date(), note: SECRET } },
        },
      }),
    PregnancyCheckIn: async () => undefined, // above
    EmergencyCard: () =>
      owner.emergencyCard.create({
        data: { userId, choice: { contacts: [{ name: SECRET, relation: "", phone: "555 0100" }] } },
      }),
    EmergencyLink: () => owner.emergencyLink.create({ data: { userId, tokenHash: randomUUID() } }),
    Reminder: () =>
      owner.reminder.create({
        data: { userId, kind: "own", text: SECRET, schedule: { kind: "times" }, isOn: true },
      }),
    ReminderSettings: () =>
      owner.reminderSettings.create({
        data: { userId, timeZone: "UTC", lookedUntil: new Date() },
      }),
    SharingChoice: async () => {
      const mine = { userId, readerId: ben.userId, kinds: ["visits"] };
      await owner.sharingChoice.create({ data: mine });
      // And what others chose for her.
      const { id: familyId } = await owner.family.findFirstOrThrow({
        where: { creatorUserId: ben.userId },
      });
      await owner.sharingChoice.create({
        data: {
          ...{ userId: ben.userId, familyId, kinds: ["visits"] },
          included: { create: [{ readerId: userId }, { readerId: cem.userId }] },
        },
      });
      await owner.sharingChoice.create({
        data: { userId: cem.userId, readerId: userId, kinds: [] },
      });
    },
    SharingIncluded: async () => undefined, // above
    SharingItem: async () => {
      // A row has no ID of hers, only that of her choice and of her record.
      const choice = await owner.sharingChoice.create({
        data: { userId, readerId: cem.userId, kinds: [] },
      });
      const item = { choiceId: choice.id, kind: "visits", recordId: SECRET };
      await owner.sharingItem.create({ data: item });
    },
    GuardianLink: async () => {
      const said = { relationship: "parent", statement: "test" };
      await owner.guardianLink.create({
        data: { ...said, teenUserId: userId, guardianUserId: ben.userId },
      });
      await owner.guardianLink.create({
        data: { ...said, teenUserId: ben.userId, guardianUserId: userId },
      });
    },
    GuardianInvite: () =>
      owner.guardianInvite.create({
        data: {
          ...{ teenUserId: userId, tokenHash: randomUUID(), tokenEncrypted: SECRET },
          expiresAt: inOneHour(),
        },
      }),
    GuardianNotice: async () => {
      const about = { kind: "confirmed", otherUserId: ben.userId, otherName: "Ben" };
      await owner.guardianNotice.create({ data: { ...about, userId } });
      await owner.guardianNotice.create({
        data: { ...{ userId: ben.userId, kind: "ended" }, otherUserId: userId, otherName: SECRET },
      });
    },
    DoctorShare: () =>
      owner.doctorShare.create({
        data: {
          ...{ userId, choice: { sections: ["notes"], items: [] }, codeHash: "x" },
          ...{ tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 3_600_000) },
          notes: {
            create: {
              ...{ draftId: randomUUID(), place: 1, doctorName: SECRET, kind: "note" },
              content: { kind: "note", text: SECRET },
            },
          },
        },
      }),
    DoctorNote: async () => undefined, // above
  };
  return fixtures;
}

const document = async (me: Person, name: string): Promise<string> =>
  (
    await owner.vaultDocument.create({
      data: {
        ...{ userId: me.userId, profileId: me.profileId, source: "manual", kind: "lab_report" },
        ...{ title: SECRET, storageKey: `users/${me.userId}/documents/${name}` },
        ...{ contentType: "text/plain", sizeBytes: 1, contentHash: "test" },
      },
    })
  ).id;

describe("deleting an account", () => {
  it("leaves nothing of the person, and leaves the others what is theirs", async () => {
    const [ada, ben, cem] = [
      await newPerson("Ada"),
      await newPerson("Ben"),
      await newPerson("Cem"),
    ];
    for (const add of Object.values(fill(ada, ben, cem))) await add();
    // Between two others, and only theirs.
    await owner.familyRelationship.create({
      data: { userId: ben.userId, relatedUserId: cem.userId, type: "sibling" },
    });
    await alert(ben.userId, cem.userId, "Ben's news");
    await owner.condition.create({
      data: {
        ...{ userId: ben.userId, profileId: ben.profileId, source: "manual" },
        ...{ name: "Asthma", status: "active" },
      },
    });

    const marks = [ada.userId, ada.profileId, ada.email, SECRET, ADDRESS];
    const isHers = (row: string) => marks.some((mark) => row.includes(mark));
    const before = await everything();
    // A new table must have something of hers here, or this test would say nothing about it.
    expect(Object.keys(only(before, isHers))).toEqual([...before.keys()]);

    expect(await deleteAccount(ada.userId, ada.email)).toBe(3);

    const after = await everything();
    const left = only(after, isHers);
    // The names of the files, until the sweep has deleted them.
    const files = left.PendingUpload?.map(
      (row) => (JSON.parse(row) as { storageKey: string }).storageKey,
    );
    expect(files?.sort()).toEqual(
      ["card", "read", "staged", "unfinished"].map(
        (name) => `users/${ada.userId}/documents/${name}`,
      ),
    );
    delete left.PendingUpload;
    // Ruling S2-L: in the log of someone else, the address that something was done from. It no
    // longer says by whom.
    expect(left.AuditEntry).toHaveLength(1);
    expect(JSON.parse(left.AuditEntry?.[0] ?? "")).toMatchObject({
      targetUserId: ben.userId,
      actorUserId: null,
      clientIp: ADDRESS,
    });
    delete left.AuditEntry;
    expect(left).toEqual({});

    // Of what says nothing about her, only this is different: Ben had asked to join a family that
    // has nobody left in it. So his request ended, and the link too.
    const changed = only(before, (row, table) => !isHers(row) && !after.get(table)?.includes(row));
    expect(Object.keys(changed)).toEqual(["FamilyJoinRequest", "FamilyLink"]);
    const [asked, ...others] = changed.FamilyJoinRequest ?? [];
    expect(others).toEqual([]);
    const { id, userId } = JSON.parse(asked ?? "") as { id: string; userId: string };
    expect(userId).toBe(ben.userId);
    expect(await owner.familyJoinRequest.findUnique({ where: { id } })).toMatchObject({
      state: "ended",
    });

    const families = await owner.family.findMany({
      where: { members: { some: { userId: ben.userId } } },
      select: { name: true, state: true, creatorUserId: true },
      orderBy: { createdAt: "asc" },
    });
    expect(families).toEqual([
      { name: "Zebra family", state: "open", creatorUserId: ben.userId }, // was hers
      { name: "Family", state: "closed", creatorUserId: null },
      { name: "Zebra family", state: "open", creatorUserId: ben.userId },
    ]);
    const notices = await owner.notice.findMany({ where: { userId: ben.userId } });
    expect(notices.map(({ kind }) => kind).sort()).toEqual(["family_closed", "now_creator"]);
    // What Ben was told stays, without her name.
    expect(await owner.guardianNotice.findMany()).toMatchObject([
      { userId: ben.userId, kind: "ended", otherUserId: null, otherName: null },
    ]);
    expect(
      await owner.privateNote.findMany({
        select: { userId: true, relatedUserId: true, notes: true },
      }),
    ).toEqual([{ userId: ben.userId, relatedUserId: null, notes: "Ben's own words" }]);
    expect(await owner.familyInvite.findMany({ select: { endedForUserIds: true } })).toEqual(
      expect.arrayContaining([{ endedForUserIds: [cem.userId] }]),
    );
    expect(await owner.familyRelationship.count()).toBe(1);
  });

  it("ends a proposed family, and the other person keeps nothing that names them", async () => {
    const [ada, ben] = [await newPerson("Ada"), await newPerson("Ben")];
    const id = await proposeFamily(owner, ada.userId, ben.userId);
    await deleteAccount(ada.userId, ada.email);
    expect(
      await owner.family.findUniqueOrThrow({ where: { id }, include: { members: true } }),
    ).toMatchObject({
      state: "closed",
      creatorUserId: null,
      members: [{ userId: ben.userId, state: "ended" }],
    });
  });

  it("changes nothing unless the ID and the address are of one account", async () => {
    const [ada, ben] = [await newPerson("Ada"), await newPerson("Ben")];
    const before = await everything();
    for (const [id, email] of [
      [ada.userId, ben.email],
      [randomUUID(), ada.email],
      [ada.userId, ""],
    ] as const) {
      await expect(deleteAccount(id, email)).rejects.toThrow("no account has this ID");
    }
    expect(await everything()).toEqual(before);
  });

  it("is not for any role of the running system", async () => {
    const ada = await newPerson("Ada");
    for (const datasourceUrl of [db.appUrl, db.systemUrl, db.workerUrl]) {
      const client = new PrismaClient({ datasourceUrl });
      try {
        await expect(
          client.$queryRaw`SELECT app.delete_account(${ada.userId}, ${ada.email})`,
        ).rejects.toThrow("permission denied for function delete_account");
      } finally {
        await client.$disconnect();
      }
    }
    expect(await owner.user.count({ where: { id: ada.userId } })).toBe(1);
  });

  it("keeps a profile that someone else looks after too", async () => {
    const [ada, ben] = [await newPerson("Ada"), await newPerson("Ben")];
    const data = { ownerUserId: ada.userId, kind: "minor", displayName: "Mia" };
    const { id } = await owner.profile.create({
      data: {
        ...data,
        coManagers: { create: { userId: ben.userId, role: "parent", status: "active" } },
      },
    });
    await deleteAccount(ada.userId, ada.email);
    expect(await owner.profile.findUniqueOrThrow({ where: { id } })).toMatchObject({
      displayName: "Mia",
      ownerUserId: null,
    });
  });
});

describe("a row in User that is deleted without the function", () => {
  it("takes the person's own profile and their health answers with it", async () => {
    const ada = await newPerson("Ada");
    const { profileId } = ada;
    await owner.healthProfile.create({ data: { profileId } });
    await owner.familyHistoryEntry.create({
      data: { profileId, relative: "mother", condition: "breast" },
    });
    await owner.user.delete({ where: { id: ada.userId } });
    expect(await owner.profile.count({ where: { id: profileId } })).toBe(0);
    expect(await owner.healthProfile.count({ where: { profileId } })).toBe(0);
    expect(await owner.familyHistoryEntry.count({ where: { profileId } })).toBe(0);
  });

  it("is refused while they manage a family, which can't be without a creator", async () => {
    const [ada, ben] = [await newPerson("Ada"), await newPerson("Ben")];
    const id = await shareFamily(owner, ada.userId, ben.userId);
    await expect(owner.user.delete({ where: { id: ada.userId } })).rejects.toThrow(
      "Family_creatorUserId_fkey",
    );
    await expect(
      owner.family.update({ where: { id }, data: { creatorUserId: null } }),
    ).rejects.toThrow("Family_creator_check");
  });
});
