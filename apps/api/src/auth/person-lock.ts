import { ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import type { RequestUser } from "./auth.types";

const LOCK_NOT_AVAILABLE = "55P03"; // Postgres, after lock_timeout

/**
 * Everything that signs a person in or out, or changes how they sign in, takes
 * turns. Otherwise a sign-in that is under way could miss that the second step was
 * just turned on, a code could be used twice, and a session that is being ended
 * could still turn the second step on.
 *
 * Held until the transaction ends. Read nothing that decides before it.
 */
export async function lockPerson(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  // Less than the 5 seconds that Prisma gives the whole transaction.
  await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`;
  try {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
  } catch (err) {
    const timedOut =
      err instanceof Prisma.PrismaClientKnownRequestError && err.meta?.code === LOCK_NOT_AVAILABLE;
    throw timedOut ? new ServiceUnavailableException({ error: "try_again" }) : err;
  }
}

/** Locks, and stops if the session was ended while the request waited. */
export async function lockSession(tx: Prisma.TransactionClient, me: RequestUser): Promise<void> {
  await lockPerson(tx, me.userId);
  const active = await tx.session.count({
    where: { id: me.sessionId, userId: me.userId, revokedAt: null },
  });
  if (active === 0) throw new UnauthorizedException({ error: "session_ended" });
}
