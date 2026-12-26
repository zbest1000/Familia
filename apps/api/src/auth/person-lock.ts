import { UnauthorizedException } from "@nestjs/common";

import type { RequestUser } from "./auth.types";
import type { Prisma } from "@prisma/client";

/**
 * Everything that signs a person in, or changes how they sign in, takes turns.
 * Otherwise a sign-in that is under way could miss that the second step was just
 * turned on, and a code could be used twice.
 *
 * Held until the transaction ends. Read nothing that decides before it.
 */
export async function lockPerson(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
}

/** Locks, and stops if the session was ended while the request waited. */
export async function lockSession(tx: Prisma.TransactionClient, me: RequestUser): Promise<void> {
  await lockPerson(tx, me.userId);
  const active = await tx.session.count({
    where: { id: me.sessionId, userId: me.userId, revokedAt: null },
  });
  if (active === 0) throw new UnauthorizedException({ error: "session_ended" });
}
