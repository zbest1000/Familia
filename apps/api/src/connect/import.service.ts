// Brings the records of a connected system into the person's own. Each one is saved as not
// checked, so no packet or file for a doctor holds it until the person has said that it is
// right (check.service.ts).

import { randomUUID } from "node:crypto";

import { decryptField } from "@familia/crypto";
import {
  BadGatewayException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { nextVersion, ownProfileId, withEndedAnswers } from "../health-records/record-changes";

import {
  ConnectionsService,
  patientOf,
  requireSameBirthDate,
  secretContext,
  tokenColumns,
  writeConnectionEntry,
} from "./connections.service";
import { importKind, KIND_NAMES, type KindName, tableOf } from "./import-kinds";
import { isSameOriginal, itemHash, type ReadItem, readResource } from "./read-resource";
import { FhirReader, refreshTokens, SystemError } from "./smart-client";

import type { ConnectSystem } from "./systems";
import type { ReqMeta } from "../health-records/record-changes";
import type { NoneStatement } from "@familia/domain";
import type { Fhir } from "@familia/fhir";
import type { HealthConnection, Prisma } from "@prisma/client";

/** Shorter than the website waits for an answer: see API_STALL_SECONDS in apps/web. */
const READ_FOR_MS = 40_000;
/** After that, one that never ended (a restart) no longer keeps the next from starting. */
const RUNNING_FOR_MS = 2 * 60_000;
/** Prescriptions can point to their medicine instead of naming it. */
const MOST_MEDICINES = 100;
const MEDICINES_AT_ONCE = 5;

const TIERS = ["standard", "sensitive", "highly_sensitive"];

export type ImportResult = {
  added: number;
  /** Changed there since the last time. The person has to check them again. */
  changed: number;
  unchanged: number;
  /** The person removed them here before. */
  removedBefore: number;
  /** Entered by mistake there, and never here. */
  withdrawn: number;
  otherPerson: number;
  unreadable: number;
  /** The system says that there are no known allergies. We don't save that for the person. */
  saysNoAllergies: boolean;
  /** The kinds that could not be read. Not the same as "there are none". */
  notRead: KindName[];
  /** The kinds of which there are more than we read. */
  cutOff: KindName[];
  endedAnswers: NoneStatement[];
};

type Found = { name: KindName; resources: Fhir.FhirResource[]; cutOff: boolean; failed: boolean };
type Counts = Pick<ImportResult, "added" | "changed" | "unchanged" | "removedBefore" | "withdrawn">;

@Injectable()
export class ImportService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    private readonly connections: ConnectionsService,
  ) {}

  async run(id: string, meta: ReqMeta): Promise<ImportResult> {
    const connection = await this.claim(id, meta);
    try {
      const system = this.connections.offered(connection.system);
      const result = await this.bringIn(connection, system, meta);
      await this.release(connection, { lastImportAt: new Date() });
      return result;
    } catch (err) {
      // If this fails too, the first error is the useful one, and the claim ends by itself.
      await this.release(connection, {}).catch(() => undefined);
      throw err;
    }
  }

  /** One at a time for each connection. The entry in the activity log comes before any record. */
  private async claim(id: string, meta: ReqMeta): Promise<HealthConnection> {
    const { actorUserId: userId } = meta;
    return this.db.run(userId, async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "HealthConnection" WHERE id = ${id} FOR UPDATE`;
      const row = await tx.healthConnection.findFirst({ where: { id, userId } });
      if (!row) throw new NotFoundException();
      if (!row.personConfirmedAt) throw new ConflictException({ error: "person_not_confirmed" });
      await requireSameBirthDate(tx, row);
      const started = row.importStartedAt?.getTime() ?? 0;
      if (Date.now() - started < RUNNING_FOR_MS) {
        throw new ConflictException({ error: "import_running" });
      }
      await tx.healthConnection.updateMany({
        where: { id, userId },
        data: { importStartedAt: new Date() },
      });
      await writeConnectionEntry(this.audit, tx, "updated", id, meta);
      return row;
    });
  }

  private async release({ id, userId }: HealthConnection, data: { lastImportAt?: Date }) {
    await this.db.run(userId, (tx) =>
      tx.healthConnection.updateMany({
        where: { id, userId },
        data: { ...data, importStartedAt: null },
      }),
    );
  }

  private async bringIn(
    connection: HealthConnection,
    system: ConnectSystem,
    meta: ReqMeta,
  ): Promise<ImportResult> {
    const patientId = patientOf(connection)?.id;
    if (!patientId) throw signInAgain();
    const signal = AbortSignal.timeout(READ_FOR_MS);
    const reader = new FhirReader(system, await this.accessToken(connection, system), signal);
    const found = await Promise.all(KIND_NAMES.map((name) => search(reader, name, patientId)));
    if (found.every(({ failed }) => failed)) {
      throw new BadGatewayException({ error: "system_unreachable" });
    }
    const medicines = await readMedicines(reader, found);

    const result: ImportResult = {
      ...{ added: 0, changed: 0, unchanged: 0, removedBefore: 0, withdrawn: 0 },
      ...{ otherPerson: 0, unreadable: 0, saysNoAllergies: false },
      notRead: found.filter(({ failed }) => failed).map(({ name }) => name),
      cutOff: found.filter(({ cutOff }) => cutOff).map(({ name }) => name),
      endedAnswers: [],
    };
    for (const { name, resources } of found) {
      const items = new Map<string, ReadItem>();
      for (const resource of resources) {
        const medication = medicines.get(medicineOf(resource) ?? "");
        const from = { fhirUrl: system.fhirUrl, patientId, medication };
        const reading = readResource(name, resource, from);
        if (reading.outcome === "read") items.set(reading.item.recordId, reading.item);
        if (reading.outcome === "other_person") result.otherPerson += 1;
        if (reading.outcome === "unreadable") result.unreadable += 1;
        if (reading.outcome === "no_allergies") result.saysNoAllergies = true;
      }
      if (items.size === 0) continue;
      const { endedAnswers = [], ...counts } = await this.save(
        { name, items: [...items.values()], system, connectionId: connection.id },
        meta,
      );
      for (const key of ["added", "changed", "unchanged", "removedBefore", "withdrawn"] as const) {
        // eslint-disable-next-line security/detect-object-injection -- one of the names above
        result[key] += counts[key];
      }
      result.endedAnswers.push(...endedAnswers);
    }
    return result;
  }

  /** With a new one from the system if the last has ended. */
  private async accessToken(connection: HealthConnection, system: ConnectSystem): Promise<string> {
    const { id, userId, tokenEndsAt } = connection;
    const read = (value: string, column: "accessToken" | "refreshToken") => {
      try {
        return decryptField(value, secretContext(connection, column));
      } catch {
        throw signInAgain();
      }
    };
    // A minute early, so that it does not end while we read.
    if (!tokenEndsAt || tokenEndsAt.getTime() > Date.now() + 60_000) {
      return read(connection.accessTokenEnc, "accessToken");
    }
    if (!connection.refreshTokenEnc) {
      if (tokenEndsAt.getTime() <= Date.now()) throw signInAgain();
      return read(connection.accessTokenEnc, "accessToken");
    }
    const refreshToken = read(connection.refreshTokenEnc, "refreshToken");
    let tokens;
    try {
      tokens = await refreshTokens(system, refreshToken);
    } catch (err) {
      if (err instanceof SystemError && err.reason === "unreachable") {
        throw new BadGatewayException({ error: "system_unreachable" });
      }
      throw signInAgain();
    }
    // Many systems give no new one each time, and the old one goes on.
    const data = tokenColumns(connection, {
      ...tokens,
      refreshToken: tokens.refreshToken ?? refreshToken,
    });
    await this.db.run(userId, (tx) =>
      tx.healthConnection.updateMany({ where: { id, userId }, data }),
    );
    return tokens.accessToken;
  }

  private async save(
    {
      name,
      items,
      system,
      connectionId,
    }: { name: KindName; items: ReadItem[]; system: ConnectSystem; connectionId: string },
    { actorUserId: userId }: ReqMeta,
  ): Promise<Counts & { endedAnswers?: NoneStatement[] }> {
    const sourceSystem = system.fhirUrl;
    return this.db.run(userId, async (tx) => {
      // Nothing more comes in once the person has disconnected.
      const [open] = await tx.$queryRaw<object[]>`
        SELECT 1 FROM "HealthConnection" WHERE id = ${connectionId} FOR UPDATE`;
      if (!open) throw new ConflictException({ error: "connection_ended" });

      const table = tableOf(tx, name);
      const rows = await table.findMany({
        where: { userId, sourceSystem, sourceRecordId: { in: items.map((i) => i.recordId) } },
        select: SAVED,
      });
      const saved = new Map((rows as SavedRow[]).map((row) => [row.sourceRecordId, row]));
      const hashes = new Map(items.map((i) => [i.recordId, itemHash(sourceSystem, i.recordId)]));
      const before = await tx.importedItem.findMany({
        where: { userId, itemHash: { in: [...hashes.values()] } },
        select: { itemHash: true },
      });
      const cameBefore = new Set(before.map((one) => one.itemHash));

      const counts = { added: 0, changed: 0, unchanged: 0, removedBefore: 0, withdrawn: 0 };
      const fresh: ReadItem[] = [];
      for (const item of items) {
        const row = saved.get(item.recordId);
        if (row) {
          const data = isSameOriginal(row.fhirOriginal, item.original) ? null : change(row, item);
          // Not one that the person is changing at this moment. The next time finds it again.
          const where = { id: row.id, userId, updatedAt: row.updatedAt };
          const { count } = data ? await table.updateMany({ where, data }) : { count: 0 };
          counts[count > 0 ? "changed" : "unchanged"] += 1;
        } else if (item.isWithdrawn) counts.withdrawn += 1;
        else if (cameBefore.has(hashes.get(item.recordId) ?? "")) counts.removedBefore += 1;
        else fresh.push(item);
      }
      if (fresh.length > 0) {
        const profileId = await ownProfileId(tx, userId);
        const { count } = await table.createMany({
          data: fresh.map((item) => ({
            ...item.columns,
            ...{ id: randomUUID(), userId, profileId, sourceSystem },
            sourceRecordId: item.recordId,
            ...comesFrom(item),
          })),
          skipDuplicates: true,
        });
        counts.added = count;
        await tx.importedItem.createMany({
          data: fresh.map((item) => ({ userId, itemHash: hashes.get(item.recordId) ?? "" })),
          skipDuplicates: true,
        });
      }
      return withEndedAnswers(tx, counts);
    });
  }
}

const signInAgain = () => new ConflictException({ error: "sign_in_again" });

const SAVED = {
  ...{ id: true, sourceRecordId: true, fhirOriginal: true, updatedAt: true },
  ...{ changedByUserAt: true, sensitivity: true, sensitivityChosen: true },
};
type SavedRow = {
  id: string;
  sourceRecordId: string;
  fhirOriginal: Prisma.JsonValue;
  updatedAt: Date;
  changedByUserAt: Date | null;
  sensitivity: string;
  sensitivityChosen: boolean;
};

const comesFrom = (item: ReadItem) => ({
  source: "fhir_import_pending",
  sourceUpdatedAt: item.changedThereAt,
  fhirOriginal: item.original as Prisma.InputJsonObject,
});

/**
 * It says something new there, so the person has to check it again. What they changed here
 * themselves stays: only the original beside it is new.
 */
function change(row: SavedRow, item: ReadItem) {
  const { sensitivity: given, ...columns } = item.columns;
  const isHigher = TIERS.indexOf(given) > TIERS.indexOf(row.sensitivity);
  return {
    ...(row.changedByUserAt === null && columns),
    // It is never less private than before, and the person's own choice stays.
    sensitivity: isHigher && !row.sensitivityChosen ? given : row.sensitivity,
    ...comesFrom(item),
    updatedAt: nextVersion(row),
  };
}

/** Never throws for one kind that fails, because the others may work. */
async function search(reader: FhirReader, name: KindName, patientId: string): Promise<Found> {
  let answered = false;
  for (const type of importKind(name).searches) {
    try {
      const { resources, cutOff } = await reader.search(type, patientId);
      answered = true;
      if (resources.length > 0) return { name, resources, cutOff, failed: false };
      if (cutOff) return { name, resources, cutOff, failed: false };
    } catch (err) {
      if (err instanceof SystemError && err.reason === "signed_out") throw signInAgain();
    }
  }
  return { name, resources: [], cutOff: false, failed: !answered };
}

/** Where a prescription points for its medicine, if it is not in it. */
function medicineOf(resource: Fhir.FhirResource): string | null {
  if (resource.resourceType !== "MedicationRequest" || resource.medicationCodeableConcept) {
    return null;
  }
  const reference: unknown = resource.medicationReference?.reference;
  return typeof reference === "string" && !reference.startsWith("#") ? reference : null;
}

async function readMedicines(
  reader: FhirReader,
  found: Found[],
): Promise<Map<string, Fhir.Medication>> {
  const references = found.flatMap(({ resources }) => resources.map(medicineOf));
  const open = [...new Set(references)].filter((one) => one !== null).slice(0, MOST_MEDICINES);
  const medicines = new Map<string, Fhir.Medication>();
  const work = async () => {
    for (let next = open.pop(); next; next = open.pop()) {
      // Without it, the prescription still has the name beside the link, or can't be read.
      const medicine = await reader.read("Medication", next).catch(() => null);
      if (medicine) medicines.set(next, medicine as Fhir.Medication);
    }
  };
  await Promise.all(Array.from({ length: MEDICINES_AT_ONCE }, work));
  return medicines;
}
