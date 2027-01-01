import type { LateAction, Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/** How far the clock of a device may be ahead of ours. */
export const MOST_AHEAD_MS = 5 * 60_000;

/**
 * Keeps the ID of what was pressed on a watch or said to Siri, and nothing else about it. Null if
 * it is new, or else what is known about it. A second copy at the same moment waits here for the
 * first, and so does an undo for its mark. So call it before anything else is locked or saved.
 */
export async function rememberAction(
  tx: Tx,
  { userId, id, isUndo = false }: { userId: string; id: string; isUndo?: boolean },
): Promise<LateAction | null> {
  const receivedAt = new Date();
  const undoneAt = isUndo ? receivedAt : null;
  const { count } = await tx.lateAction.createMany({
    data: { userId, id, receivedAt, undoneAt },
    skipDuplicates: true,
  });
  if (count === 0) {
    await tx.$queryRaw`
      SELECT 1 FROM "LateAction" WHERE "userId" = ${userId} AND id = ${id}::uuid FOR UPDATE`;
    return tx.lateAction.findUniqueOrThrow({ where: { userId_id: { userId, id } } });
  }
  // A device sends nothing that is older than 7 days. The sweep does this too, for whoever sends
  // nothing more. Two that do this at once must not wait for
  // each other.
  await tx.$executeRaw`
    DELETE FROM "LateAction" WHERE "userId" = ${userId} AND id IN (
      SELECT id FROM "LateAction"
      WHERE "userId" = ${userId} AND "receivedAt" < timezone('UTC', now()) - interval '30 days'
      FOR UPDATE SKIP LOCKED
    )`;
  return null;
}
