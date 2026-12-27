import { POLICY_VERSION } from "@familia/consent-engine";

import type { AuditService } from "../audit/audit.service";
import type { ConsentKind } from "@familia/copy";
import type { Prisma } from "@prisma/client";

/**
 * Saves that a person agrees to this version, unless they do already. `tx` must have them
 * as app.current_user_id. The database takes any version: call requireNewest first.
 */
export async function acceptText(
  tx: Prisma.TransactionClient,
  audit: AuditService,
  args: { userId: string; kind: ConsentKind; version: string; clientIp: string | null },
): Promise<void> {
  const { userId, kind, version } = args;
  const [saved] = await tx.$queryRaw<{ done: boolean }[]>`
    SELECT app.accept_consent(${kind}, ${version}) AS done`;
  if (!saved?.done) return;
  await audit.write(
    {
      eventType: "consent.accepted",
      subjectId: userId,
      actorUserId: userId,
      targetUserId: userId,
      fromState: null,
      toState: "accepted",
      metadata: { kind, version },
      policyVersion: POLICY_VERSION,
      requestSource: "api",
      clientIp: args.clientIp,
    },
    tx,
  );
}
