// The permission to read a person's records in another system: asking for it, keeping it
// encrypted, and giving it up. Nothing here saves a health record: see import.service.ts.

import { randomUUID } from "node:crypto";

import { POLICY_VERSION } from "@familia/consent-engine";
import { decryptField, encryptField, generateToken, sha256 } from "@familia/crypto";
import { ageGroup, teenMay } from "@familia/domain";
import { fromFhirPatient } from "@familia/fhir";
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { type HealthConnection, Prisma } from "@prisma/client";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";

import { KIND_NAMES, type Missing, tableOf } from "./import-kinds";
import { authorizeUrl, exchangeCode, FhirReader, newPkce, type Tokens } from "./smart-client";
import { type ConnectSystem, ConnectSystems } from "./systems";

import type { ReqMeta } from "../health-records/record-changes";

const ATTEMPT_MS = 10 * 60_000;

/** Whose records they are there, as that system says. */
export type PatientThere = { id: string; name: string | null; birthDate: string | null };

export type Connection = {
  id: string;
  system: string;
  /** Null if the system is no longer in the settings. It can still be disconnected. */
  name: string | null;
  patient: Omit<PatientThere, "id"> | null;
  isPersonConfirmed: boolean;
  /** The birth date there is another one than in the account. Then nothing is brought in. */
  isOtherBirthDate: boolean;
  /** The permission has ended, so the person has to sign in there again. */
  mustSignInAgain: boolean;
  lastImportAt: string | null;
  /** What the last import could not bring in. Null if nothing is missing, or before it. */
  missing: Missing | null;
};

type Tx = Prisma.TransactionClient;

/** Bound to the person, the connection and the column, so that no value works elsewhere. */
export const secretContext = (
  { id, userId }: Pick<HealthConnection, "id" | "userId">,
  column: "accessToken" | "refreshToken" | "patient",
) => `HealthConnection.${column}:${userId}:${id}`;

/** Adults may, and for teens teen.ts of @familia/domain decides. */
function mayConnect(person: { dateOfBirth: Date | null; timezone: string | null } | null): boolean {
  if (!person?.dateOfBirth) return false;
  const born = person.dateOfBirth.toISOString().slice(0, 10);
  return ageGroup(born, person.timezone) === "adult" || teenMay("connect_health_system");
}

async function requireMayConnect(tx: Tx, userId: string): Promise<void> {
  const person = await tx.user.findUnique({
    where: { id: userId },
    select: { dateOfBirth: true, timezone: true },
  });
  if (!mayConnect(person)) throw new ForbiddenException({ error: "adults_only" });
}

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    private readonly systems: ConnectSystems,
  ) {}

  async list(userId: string) {
    return this.db.read(userId, async (tx) => {
      const rows = await tx.healthConnection.findMany({
        where: { userId },
        orderBy: { createdAt: "asc" },
      });
      const account = await tx.user.findUnique({
        where: { id: userId },
        select: { dateOfBirth: true, timezone: true },
      });
      let toCheck = 0;
      for (const kind of KIND_NAMES) {
        const where = { userId, source: "fhir_import_pending" };
        toCheck += await tableOf(tx as Tx, kind).count({ where });
      }
      return {
        // None for someone who may not connect, so that no page offers any.
        systems: (mayConnect(account) ? this.systems.all : []).map(({ id, name }) => ({
          id,
          name,
        })),
        connections: rows.map((row) => this.toConnection(row, account?.dateOfBirth ?? null)),
        toCheck,
      };
    });
  }

  private toConnection(row: HealthConnection, birthDate: Date | null): Connection {
    const patient = patientOf(row);
    const hasEnded = row.tokenEndsAt !== null && row.tokenEndsAt.getTime() <= Date.now();
    return {
      id: row.id,
      system: row.system,
      name: this.systems.find(row.system)?.name ?? null,
      patient: patient && { name: patient.name, birthDate: patient.birthDate },
      isPersonConfirmed: row.personConfirmedAt !== null,
      isOtherBirthDate: isOtherBirthDate(patient, birthDate),
      mustSignInAgain: hasEnded && row.refreshTokenEnc === null,
      lastImportAt: row.lastImportAt?.toISOString() ?? null,
      missing: missingOf(row),
    };
  }

  /** The address at which the person signs in and says yes. */
  async start(systemId: string, redirectUri: string, meta: ReqMeta): Promise<{ url: string }> {
    const system = this.offered(systemId);
    const { actorUserId: userId } = meta;
    const [id, state] = [randomUUID(), generateToken(32)];
    const { verifier, challenge } = newPkce();
    await this.db.run(userId, async (tx) => {
      await requireMayConnect(tx, userId);
      await tx.connectionAttempt.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
      await tx.connectionAttempt.create({
        data: {
          ...{ id, userId, system: system.id, redirectUri },
          stateHash: sha256(state),
          verifierEnc: encryptField(verifier, attemptContext(userId, id)),
          expiresAt: new Date(Date.now() + ATTEMPT_MS),
        },
        select: { id: true },
      });
    });
    return { url: authorizeUrl(system, { redirectUri, state, challenge }) };
  }

  /**
   * The person is back. `state` shows that this same person started it here, and works once.
   * A second connection to the same system replaces the first.
   */
  async finish(sent: { state: string; code: string }, meta: ReqMeta): Promise<{ id: string }> {
    const { actorUserId: userId } = meta;
    const attempt = await this.db.run(userId, async (tx) => {
      const where = { stateHash: sha256(sent.state), userId };
      const found = await tx.connectionAttempt.findFirst({ where });
      // Whoever deletes it goes on, if it arrives twice.
      const { count } = await tx.connectionAttempt.deleteMany({ where });
      return count === 1 ? found : null;
    });
    if (!attempt || attempt.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException({ error: "attempt_over" });
    }
    const system = this.offered(attempt.system);
    const verifier = decryptField(attempt.verifierEnc, attemptContext(userId, attempt.id));

    const { tokens, patient } = await this.permission(system, {
      ...{ code: sent.code, verifier, redirectUri: attempt.redirectUri },
    });

    return this.db.run(userId, async (tx) => {
      await requireMayConnect(tx, userId);
      const where = { userId_system: { userId, system: system.id } };
      const before = await tx.healthConnection.findUnique({ where });
      const id = before?.id ?? randomUUID();
      const isSamePerson = before !== null && patientOf(before)?.id === patient.id;
      const data = {
        ...tokenColumns({ id, userId }, tokens),
        patientEnc: encryptField(JSON.stringify(patient), secretContext({ id, userId }, "patient")),
        personConfirmedAt: isSamePerson ? before.personConfirmedAt : null,
        ...(!isSamePerson && { missing: Prisma.DbNull }),
      };
      await tx.healthConnection.upsert({
        where,
        create: { id, userId, system: system.id, ...data },
        update: data,
        select: { id: true },
      });
      await writeConnectionEntry(this.audit, tx, "created", id, meta);
      return { id };
    });
  }

  private async permission(
    system: ConnectSystem,
    fields: { code: string; verifier: string; redirectUri: string },
  ): Promise<{ tokens: Tokens; patient: PatientThere }> {
    let tokens: Tokens;
    let resource;
    try {
      tokens = await exchangeCode(system, fields);
      if (!tokens.patientId) throw new BadGatewayException({ error: "no_patient" });
      resource = await new FhirReader(system, tokens.accessToken).patient(tokens.patientId);
    } catch (err) {
      if (err instanceof BadGatewayException) throw err;
      throw new BadGatewayException({ error: "system_refused" });
    }
    return { tokens, patient: factsOf(tokens.patientId, resource) };
  }

  /** The person says that the records there are their own. */
  async confirmPerson(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    const { actorUserId: userId } = meta;
    await this.db.run(userId, async (tx) => {
      const row = await tx.healthConnection.findFirst({ where: { id, userId } });
      if (!row) throw new NotFoundException();
      await requireSameBirthDate(tx, row);
      await tx.healthConnection.updateMany({
        where: { id, userId },
        data: { personConfirmedAt: new Date() },
      });
    });
    return { ok: true };
  }

  /** Forgets the permission. What was brought in stays: it is the person's own record now. */
  async disconnect(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    const { actorUserId: userId } = meta;
    await this.db.run(userId, async (tx) => {
      const { count } = await tx.healthConnection.deleteMany({ where: { id, userId } });
      if (count === 0) throw new NotFoundException();
      await writeConnectionEntry(this.audit, tx, "deleted", id, meta);
    });
    return { ok: true };
  }

  offered(systemId: string): ConnectSystem {
    const system = this.systems.find(systemId);
    if (!system) throw new NotFoundException({ error: "unknown_system" });
    return system;
  }
}

const attemptContext = (userId: string, id: string) => `ConnectionAttempt.verifier:${userId}:${id}`;

export function tokenColumns(
  connection: { id: string; userId: string },
  { accessToken, refreshToken, endsAt }: Tokens,
) {
  return {
    accessTokenEnc: encryptField(accessToken, secretContext(connection, "accessToken")),
    refreshTokenEnc:
      refreshToken && encryptField(refreshToken, secretContext(connection, "refreshToken")),
    tokenEndsAt: endsAt,
  };
}

function factsOf(id: string, resource: object): PatientThere {
  try {
    const patient = fromFhirPatient(resource as Parameters<typeof fromFhirPatient>[0]);
    const { displayName, firstName, lastName, dateOfBirth } = patient;
    const name = [firstName, lastName].filter(Boolean).join(" ") || displayName;
    return { id, name: name?.slice(0, 200) ?? null, birthDate: dateOfBirth };
  } catch {
    return { id, name: null, birthDate: null };
  }
}

/** Null if the key is gone. Then only disconnecting helps. */
export function patientOf(row: HealthConnection): PatientThere | null {
  try {
    return JSON.parse(decryptField(row.patientEnc, secretContext(row, "patient"))) as PatientThere;
  } catch {
    return null;
  }
}

export function missingOf({ missing }: Pick<HealthConnection, "missing">): Missing | null {
  const said = missing as Missing | null;
  return said && Object.values(said).some((kinds) => kinds.length > 0) ? said : null;
}

/** Only if both are known. The person decides by the name then. */
const isOtherBirthDate = (patient: PatientThere | null, birthDate: Date | null): boolean =>
  Boolean(patient?.birthDate && birthDate) &&
  patient?.birthDate !== birthDate?.toISOString().slice(0, 10);

/** Someone who looks after a child or a parent there can pick the wrong record. */
export async function requireSameBirthDate(tx: Tx, row: HealthConnection): Promise<void> {
  const account = await tx.user.findUnique({
    where: { id: row.userId },
    select: { dateOfBirth: true },
  });
  if (isOtherBirthDate(patientOf(row), account?.dateOfBirth ?? null)) {
    throw new ConflictException({ error: "other_birth_date" });
  }
}

/** No name of the system: the audit trail is permanent, and that says where someone was treated. */
export async function writeConnectionEntry(
  audit: AuditService,
  tx: Tx,
  what: "created" | "updated" | "deleted",
  id: string,
  { actorUserId, clientIp }: ReqMeta,
): Promise<void> {
  await audit.write(
    {
      eventType: `record.${what}`,
      subjectId: id,
      actorUserId,
      targetUserId: actorUserId,
      fromState: what === "created" ? null : "saved",
      toState: what === "deleted" ? "removed" : "saved",
      metadata: { kind: "connection" },
      policyVersion: POLICY_VERSION,
      requestSource: "api",
      clientIp: clientIp ?? null,
    },
    tx,
  );
}
