// Run once, after the upgrade to step 2: node dist/scripts/mark-sensitive.js
//
// Marks the records that look sensitive and for which the person made no choice, and leaves a
// note for each person it concerns, which the website shows. It is not part of a migration
// because the word list is code. It connects as the database owner, through
// MIGRATION_DATABASE_URL, and prints only how many it marked.
//
// Running it again is safe, and people can use the app meanwhile.

import { looksSensitive } from "@familia/domain";
import { Prisma, PrismaClient } from "@prisma/client";

/** The text columns of each kind of record that can say what it is about. */
const TEXTS = {
  Condition: ["name", "notes"],
  Medication: ["name", "genericName", "prescriber", "reason", "notes"],
  Allergy: ["allergen", "reaction", "notes"],
  Immunization: ["name", "notes"],
  Encounter: ["type", "providerName", "facilityName", "location", "reason", "notes"],
} as const;
type Table = keyof typeof TEXTS;

type Row = { id: string; userId: string; texts: (string | null)[] };

export async function markSensitive(owner: PrismaClient, rowsAtOnce = 500) {
  const people = new Set<string>();
  const marked = {} as Record<Table, number>;
  for (const table of Object.keys(TEXTS) as Table[]) {
    let count = 0;
    let after = "";
    for (;;) {
      const rows = await owner.$queryRaw<Row[]>`
        ${openRecords(table)} AND id > ${after} ORDER BY id LIMIT ${rowsAtOnce}`;
      const byPerson = new Map<string, string[]>();
      for (const { id, userId } of rows.filter(isSensitive)) {
        byPerson.set(userId, [...(byPerson.get(userId) ?? []), id]);
      }
      for (const [userId, ids] of byPerson) {
        const found = await markOf(owner, table, userId, ids);
        count += found;
        if (found > 0) people.add(userId);
      }
      const last = rows.at(-1);
      if (!last) break;
      after = last.id;
    }
    Reflect.set(marked, table, count);
  }
  return { ...marked, people: people.size };
}

const isSensitive = ({ texts }: Row) => looksSensitive(...texts);

/** The records that the person has made no choice about. */
function openRecords(table: Table): Prisma.Sql {
  // eslint-disable-next-line security/detect-object-injection -- one of the tables above
  const texts = Prisma.raw(TEXTS[table].map((column) => `"${column}"`).join(", "));
  return Prisma.sql`
    SELECT id, "userId", ARRAY[${texts}] AS texts FROM ${Prisma.raw(`"${table}"`)}
    WHERE sensitivity = 'standard' AND NOT "sensitivityChosen"`;
}

/**
 * Marks what one person has among `ids`, and tells them in the same moment. Returns how many.
 *
 * It locks the person first and then the records, as `UserDbService.run` does for a change by
 * the person, so that neither waits for the other. For the same reason, it holds one person
 * at a time. Only then does it look at the records, in a statement of its own, because until
 * then the person can change them, and make the choice.
 */
async function markOf(owner: PrismaClient, table: Table, userId: string, ids: string[]) {
  return retryAfterDeadlock(() =>
    owner.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
        const rows = await tx.$queryRaw<Row[]>`
          ${openRecords(table)} AND id = ANY(${ids}) ORDER BY id FOR UPDATE`;
        const found = rows.filter(isSensitive).map(({ id }) => id);
        if (found.length === 0) return 0;
        // Not `updatedAt`: the person did not change it.
        await tx.$executeRaw`
          UPDATE ${Prisma.raw(`"${table}"`)} SET sensitivity = 'sensitive'
          WHERE id = ANY(${found})`;
        await tx.$executeRaw`
          UPDATE "User" SET "sensitiveNoticeAt" = timezone('UTC', now()) WHERE id = ${userId}`;
        return found.length;
      },
      // Somebody who is busy with their records can keep it waiting.
      { maxWait: 10_000, timeout: 60_000 },
    ),
  );
}

const MOST_TRIES = 5;

/** The database ends one of two transactions that wait for each other. Nothing of it is saved. */
async function retryAfterDeadlock<T>(run: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await run();
    } catch (err) {
      if (tries === MOST_TRIES || !isDeadlock(err)) throw err;
    }
  }
}

function isDeadlock(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return err.code === "P2034" || (err.code === "P2010" && err.meta?.code === "40P01");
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
