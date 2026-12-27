// Run once, after the migration `record_editing`: node dist/scripts/mark-sensitive.js
//
// Marks the records from before then that look sensitive, and leaves a note for each person
// it concerns, which the website shows. It is not part of the migration because the word
// list is code. It connects as the database owner, through MIGRATION_DATABASE_URL, and
// prints only how many it marked.
//
// Running it again is safe. It leaves out records added since the migration, for which the
// form has asked, and those whose switch the person has used.

import { looksSensitive } from "@familia/domain";
import { Prisma, PrismaClient } from "@prisma/client";

const MIGRATION = "20261228600000_record_editing";

/** The text columns of each kind of record that can say what it is about. */
const TEXTS = {
  Condition: ["name", "notes"],
  Medication: ["name", "genericName", "reason", "notes"],
  Allergy: ["allergen", "reaction", "notes"],
  Immunization: ["name", "notes"],
  Encounter: ["type", "providerName", "facilityName", "location", "reason", "notes"],
} as const;
type Table = keyof typeof TEXTS;

type Row = { id: string; userId: string; texts: (string | null)[] };

export async function markSensitive(owner: PrismaClient, rowsAtOnce = 500) {
  const [migration] = await owner.$queryRaw<{ at: Date | null }[]>`
    SELECT finished_at AS at FROM _prisma_migrations
    WHERE migration_name = ${MIGRATION} AND rolled_back_at IS NULL`;
  if (!migration?.at) throw new Error(`the migration ${MIGRATION} has not run`);
  const { at } = migration;

  const people = new Set<string>();
  const marked = {} as Record<Table, number>;
  for (const table of Object.keys(TEXTS) as Table[]) {
    let count = 0;
    let after = "";
    for (;;) {
      const { rows, found } = await owner.$transaction((tx) =>
        markNext(tx, table, { at, after, rowsAtOnce }),
      );
      count += found.length;
      for (const { userId } of found) people.add(userId);
      const last = rows.at(-1);
      if (!last) break;
      after = last.id;
    }
    Reflect.set(marked, table, count);
  }
  return { ...marked, people: people.size };
}

/** Goes through the records with the next IDs, and tells their people in the same moment. */
async function markNext(
  tx: Prisma.TransactionClient,
  table: Table,
  { at, after, rowsAtOnce }: { at: Date; after: string; rowsAtOnce: number },
) {
  const name = Prisma.raw(`"${table}"`);
  // eslint-disable-next-line security/detect-object-injection -- one of the tables above
  const texts = Prisma.raw(TEXTS[table].map((column) => `r."${column}"`).join(", "));
  const rows = await tx.$queryRaw<Row[]>`
    SELECT r.id, r."userId", ARRAY[${texts}] AS texts FROM ${name} r
    WHERE r.id > ${after} AND r.sensitivity = 'standard' AND r."createdAt" < ${at}
      AND NOT EXISTS (
        SELECT 1 FROM "AuditEntry" e
        WHERE e."subjectId" = r.id AND e."eventType" = 'record.updated'
          AND e.metadata -> 'changedKeys' ? 'sensitivity'
      )
    ORDER BY r.id LIMIT ${rowsAtOnce} FOR UPDATE`;
  const found = rows.filter((row) => looksSensitive(...row.texts));
  if (found.length > 0) {
    const ids = found.map(({ id }) => id);
    // Not `updatedAt`: the person did not change it.
    await tx.$executeRaw`UPDATE ${name} SET sensitivity = 'sensitive' WHERE id = ANY(${ids})`;
    const users = [...new Set(found.map(({ userId }) => userId))].sort();
    await tx.$executeRaw`
      UPDATE "User" SET "sensitiveNoticeAt" = timezone('UTC', now()) WHERE id = ANY(${users})`;
  }
  return { rows, found };
}

async function main(): Promise<void> {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error("MIGRATION_DATABASE_URL must be set, to connect as the owner");
  // Prisma's longer messages quote the query's values, such as health data.
  const owner = new PrismaClient({ datasourceUrl: url, errorFormat: "minimal" });
  try {
    console.log("Marked as sensitive:", JSON.stringify(await markSensitive(owner)));
  } finally {
    await owner.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err: unknown) => {
    // Its message can hold values too, so only what kind of error it was.
    const { name, code } = err as { name?: string; code?: string };
    console.error("Stopped. What was marked stays marked, and running it again is safe.");
    console.error(
      code ?? (err instanceof Error && !name?.startsWith("Prisma") ? err.message : name),
    );
    process.exitCode = 1;
  });
}
