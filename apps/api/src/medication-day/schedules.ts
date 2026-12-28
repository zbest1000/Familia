// Where the person is, and the end of a schedule. Also for the page of a medication, which can end
// one too.

import { isTimeZone } from "../account/rules";

import type { ReadTx } from "../common/user-db.service";
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;
type Place = { userId: string; timeZone?: string | undefined };

/** What the browser says, or else what their account says. Null if neither is known. */
export async function knownZone(tx: ReadTx | Tx, { userId, timeZone }: Place) {
  if (timeZone) return timeZone;
  const { timezone } = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { timezone: true },
  });
  return timezone && isTimeZone(timezone) ? timezone : null;
}

/**
 * Ends the schedule that holds, if there is one, by the clock where the person is now. That is
 * not always where they were when it began. Lock the medication first.
 */
export async function endSchedule(
  tx: Tx,
  medicationId: string,
  { endedAt, endedTimeZone }: { endedAt: Date; endedTimeZone: string | null },
): Promise<void> {
  await tx.medicationSchedule.updateMany({
    where: { medicationId, endedAt: null },
    data: { endedAt, endedTimeZone },
  });
}
