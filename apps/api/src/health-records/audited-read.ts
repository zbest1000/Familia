import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import type { AuditService } from "../audit/audit.service";
import type { ReadTx, UserDbService } from "../common/user-db.service";
import type { ConsentService } from "../consent/consent.service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FOREIGN_KEY_VIOLATION = "P2003";

/**
 * Reads one kind of record as `actor`, if consent allows it, and records the
 * decision in the target's audit trail, whether it was allowed or denied.
 */
export async function auditedRead<T>(
  services: { db: UserDbService; consent: ConsentService; audit: AuditService },
  args: {
    scope: "conditions" | "medications" | "allergies" | "immunizations" | "encounters";
    actor: string;
    target: string;
    ip: string | null | undefined;
  },
  read: (tx: ReadTx) => Promise<T>,
): Promise<T> {
  const { scope, actor, target } = args;
  if (!UUID_RE.test(target)) throw new NotFoundException();

  const decision = await services.consent.evaluate({
    actorUserId: actor,
    targetUserId: target,
    resource: { id: "list", category: scope, sensitivity: "standard", ownerUserId: target },
    purpose: "read",
  });

  let result: { value: T } | null;
  try {
    result = await services.db.read(actor, async (tx) => {
      await services.audit.write(
        {
          eventType: "consent.access_evaluated",
          subjectId: `${scope}:${target}`,
          actorUserId: actor,
          targetUserId: target,
          fromState: null,
          toState: decision.decision,
          metadata: { reason: decision.reason, scope },
          policyVersion: decision.policyVersion,
          requestSource: "api",
          clientIp: args.ip ?? null,
        },
        tx,
      );
      // A denial is returned, not thrown: throwing would undo its audit entry.
      return decision.decision === "deny" ? null : { value: await read(tx) };
    });
  } catch (err) {
    // The audit entry refers to the target user. Row-level security hides other
    // users, so this is how a user ID that does not exist shows up.
    if (
      actor !== target &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === FOREIGN_KEY_VIOLATION
    ) {
      throw new NotFoundException();
    }
    throw err;
  }
  if (!result) throw new ForbiddenException(`access denied: ${decision.reason}`);
  return result.value;
}
