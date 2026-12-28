import { ForbiddenException, NotFoundException } from "@nestjs/common";

import type { AuditService } from "../audit/audit.service";
import type { ReadTx, UserDbService } from "../common/user-db.service";
import type { ConsentService } from "../consent/consent.service";

/**
 * Reads one kind of the person's own records, if consent allows it, and records the decision in
 * their audit trail. For the ID of anyone else the answer is the same whether or not there is
 * such a person, and nothing is written: otherwise a stranger who has an ID could find out that
 * it is an account, and fill that person's trail.
 */
export async function auditedRead<T>(
  services: { db: UserDbService; consent: ConsentService; audit: AuditService },
  args: {
    scope: "conditions" | "medications" | "allergies" | "immunizations" | "encounters" | "labs";
    actor: string;
    target: string;
    ip: string | null | undefined;
  },
  read: (tx: ReadTx) => Promise<T>,
): Promise<T> {
  const { scope, actor, target } = args;
  if (actor !== target) throw new NotFoundException();

  const decision = await services.consent.evaluate({
    actorUserId: actor,
    targetUserId: target,
    resource: { id: "list", category: scope, sensitivity: "standard", ownerUserId: target },
    purpose: "read",
  });

  const result = await services.db.read(actor, async (tx) => {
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
  if (!result) throw new ForbiddenException(`access denied: ${decision.reason}`);
  return result.value;
}
