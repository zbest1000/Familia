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
import {
  lockRecords,
  nextVersion,
  ownProfileId,
  withEndedAnswers,
} from "../health-records/record-changes";

import {
  ConnectionsService,
  missingOf,
  patientOf,
  requireSameBirthDate,
  secretContext,
  tokenColumns,
  writeConnectionEntry,
} from "./connections.service";
import {
  importKind,
  KIND_NAMES,
  type KindCounts,
  type KindName,
  type Missing,
  tableOf,
} from "./import-kinds";
import {
  doubtsOf,
  isSameOriginal,
  itemHash,
  type ReadItem,
  readResource,
  savedMedicine,
} from "./read-resource";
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

/** `Missing` is also kept with the connection, for as long as it is so. */
export type ImportResult = Missing & {
  added: number;
  /** Changed there since the last time. The person has to check them again. */
  changed: number;
  unchanged: number;
  /** The person removed them here before. */
  removedBefore: number;
  /** Entered by mistake there, and never here. */
  withdrawn: KindCounts;
  otherPerson: KindCounts;
  /** The system says that there are no known allergies. We don't save that for the person. */
  saysNoAllergies: boolean;
  endedAnswers: NoneStatement[];
};

type Found = {
  name: KindName;
  resources: Fhir.FhirResource[];
  cutOff: boolean;
  /** At least one of its types gave an answer. */
  answered: boolean;
  /** At least one did not. */
  failed: boolean;
};
type Medicines = {
  read: Map<string, Fhir.Medication>;
  /** The links that could not be followed this time. */
  unread: Set<string>;
};
type Counts = Record<"added" | "changed" | "unchanged" | "removedBefore" | "withdrawn", number>;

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
      const { unreadable, notRead, cutOff } = result;
      await this.release(connection, {
        lastImportAt: new Date(),
        missing: { unreadable, notRead, cutOff },
      });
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

  private async release(
    { id, userId }: HealthConnection,
    data: { lastImportAt?: Date; missing?: Missing },
  ) {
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
    if (!found.some(({ answered }) => answered)) {
      throw new BadGatewayException({ error: "system_unreachable" });
    }
    const medicines = await readMedicines(reader, found);

    const kept = await this.savedMedicines(connection.userId, system, found, medicines);

    const notRead = found
      .filter(({ name, failed }) => failed || (name === "medications" && medicines.unread.size > 0))
      .map(({ name }) => name);
    const result: ImportResult = {
      ...{ added: 0, changed: 0, unchanged: 0, removedBefore: 0 },
      ...{ withdrawn: [], otherPerson: [], unreadable: [], saysNoAllergies: false },
      notRead,
      cutOff: found.filter(({ cutOff }) => cutOff).map(({ name }) => name),
      endedAnswers: [],
    };
    for (const { name, resources } of found) {
      const items = new Map<string, ReadItem>();
      const left = { withdrawn: 0, otherPerson: 0, unreadable: 0 };
      for (const resource of resources) {
        const medication = medicines.read.get(medicineOf(resource) ?? "") ?? kept.get(resource);
        const from = { fhirUrl: system.fhirUrl, patientId, medication };
        const reading = readResource(name, resource, from);
        if (reading.outcome === "read") items.set(reading.item.recordId, reading.item);
        if (reading.outcome === "other_person") left.otherPerson += 1;
        if (reading.outcome === "unreadable") left.unreadable += 1;
        if (reading.outcome === "withdrawn") left.withdrawn += 1;
        if (reading.outcome === "no_allergies") result.saysNoAllergies = true;
      }
      if (items.size > 0) {
        const { endedAnswers = [], ...counts } = await this.save(
          { name, items: [...items.values()], system, connectionId: connection.id },
          meta,
        );
        for (const key of ["added", "changed", "unchanged", "removedBefore"] as const) {
          // eslint-disable-next-line security/detect-object-injection -- one of the names above
          result[key] += counts[key];
        }
        left.withdrawn += counts.withdrawn;
        result.endedAnswers.push(...endedAnswers);
      }
      // What could not be read before is still missing if we could not ask for all of it now.
      if (left.unreadable === 0 && notRead.includes(name)) {
        const before = missingOf(connection)?.unreadable.find(({ kind }) => kind === name);
        left.unreadable = before?.count ?? 0;
      }
      for (const key of ["withdrawn", "otherPerson", "unreadable"] as const) {
        // eslint-disable-next-line security/detect-object-injection -- one of the names above
        if (left[key] > 0) result[key].push({ kind: name, count: left[key] });
      }
    }
    return result;
  }

  /** For each prescription whose medicine can't be read now, the one that is saved with it. */
  private async savedMedicines(
    userId: string,
    { fhirUrl }: ConnectSystem,
    found: Found[],
    { unread }: Medicines,
  ): Promise<Map<Fhir.FhirResource, Fhir.Medication>> {
    const kept = new Map<Fhir.FhirResource, Fhir.Medication>();
    const open = found
      .flatMap(({ resources }) => resources)
      .filter((one) => unread.has(medicineOf(one) ?? ""));
    if (open.length === 0) return kept;
    const ids = open.map(({ id }) => `MedicationRequest/${id}`);
    const rows = await this.db.read(userId, (tx) =>
      tx.medication.findMany({
        where: { userId, sourceSystem: fhirUrl, sourceRecordId: { in: ids } },
        select: { sourceRecordId: true, fhirOriginal: true },
      }),
    );
    const saved = new Map(rows.map((row) => [row.sourceRecordId, row.fhirOriginal]));
    for (const one of open) {
      const medicine = savedMedicine(saved.get(`MedicationRequest/${one.id}`), one);
      if (medicine) kept.set(one, medicine);
    }
    return kept;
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
      // Not if the person has connected again meanwhile: that has tokens of its own.
      tx.healthConnection.updateMany({
        where: { id, userId, refreshTokenEnc: connection.refreshTokenEnc },
        data,
      }),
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
      const changes: { row: SavedRow; item: ReadItem }[] = [];
      for (const item of items) {
        const row = saved.get(item.recordId);
        if (row) {
          if (isSameOriginal(row.fhirOriginal, item.original)) counts.unchanged += 1;
          else changes.push({ row, item });
        } else if (item.isWithdrawn) counts.withdrawn += 1;
        else if (cameBefore.has(hashes.get(item.recordId) ?? "")) counts.removedBefore += 1;
        else fresh.push(item);
      }
      // All of them before the first change, because a change can lock the person's profile, and
      // that comes last: see the order of locks in the README.
      const ids = changes.map(({ row }) => row.id);
      await lockRecords(tx, importKind(name).kind, ids);
      for (const { row, item } of changes) {
        // Not one that the person was changing at this moment. The next time finds it again.
        const where = { id: row.id, userId, updatedAt: row.updatedAt };
        const { count } = await table.updateMany({ where, data: change(name, row, item) });
        counts[count > 0 ? "changed" : "unchanged"] += 1;
      }
      if (fresh.length > 0) {
        const profileId = await ownProfileId(tx, userId);
        const { count } = await table.createMany({
          data: fresh.map((item) => ({
            ...item.columns,
            ...{ id: randomUUID(), userId, profileId, sourceSystem },
            sourceRecordId: item.recordId,
            ...comesFrom(name, item),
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

const comesFrom = (name: KindName, item: ReadItem) => ({
  source: "fhir_import_pending",
  sourceUpdatedAt: item.changedThereAt,
  fhirOriginal: item.original as Prisma.InputJsonObject,
  hasImportDoubts: doubtsOf(name, item.original).hasDoubts,
});

/**
 * It says something new there, so the person has to check it again. What they changed here
 * themselves stays: only the original beside it is new.
 */
function change(name: KindName, row: SavedRow, item: ReadItem) {
  const { sensitivity: given, ...columns } = item.columns;
  const isHigher = TIERS.indexOf(given) > TIERS.indexOf(row.sensitivity);
  return {
    ...(row.changedByUserAt === null && columns),
    // It is never less private than before, and the person's own choice stays.
    sensitivity: isHigher && !row.sensitivityChosen ? given : row.sensitivity,
    ...comesFrom(name, item),
    updatedAt: nextVersion(row),
  };
}

/** Never throws for one kind that fails, because the others may work. */
async function search(reader: FhirReader, name: KindName, patientId: string): Promise<Found> {
  const found: Found = { name, resources: [], cutOff: false, answered: false, failed: false };
  const { searches, filter } = importKind(name);
  for (const type of searches) {
    try {
      const { resources, cutOff } = await reader.search(type, patientId, filter);
      Object.assign(found, { resources, cutOff, answered: true });
      if (resources.length > 0 || cutOff) break;
    } catch (err) {
      if (err instanceof SystemError && err.reason === "signed_out") throw signInAgain();
      // Also if the next type answers: what this one has is missing then.
      found.failed = true;
    }
  }
  return found;
}

/** Where a prescription points for its medicine, if it is not in it. */
function medicineOf(resource: Fhir.FhirResource): string | null {
  if (resource.resourceType !== "MedicationRequest" || resource.medicationCodeableConcept) {
    return null;
  }
  const reference: unknown = resource.medicationReference?.reference;
  return typeof reference === "string" && !reference.startsWith("#") ? reference : null;
}

async function readMedicines(reader: FhirReader, found: Found[]): Promise<Medicines> {
  const references = found.flatMap(({ resources }) => resources.map(medicineOf));
  const all = [...new Set(references)].filter((one) => one !== null);
  const open = all.slice(0, MOST_MEDICINES);
  const unread = new Set(all.slice(MOST_MEDICINES));
  const read = new Map<string, Fhir.Medication>();
  const work = async () => {
    for (let next = open.pop(); next; next = open.pop()) {
      try {
        const medicine = await reader.read("Medication", next);
        // Null if it is at another system. Then there is the name beside the link, or nothing.
        if (medicine) read.set(next, medicine as Fhir.Medication);
      } catch {
        unread.add(next);
      }
    }
  };
  await Promise.all(Array.from({ length: MEDICINES_AT_ONCE }, work));
  return { read, unread };
}
