import { AuditWriter, type AuditSink, type AuditWriteInput } from "@familia/audit";
import { POLICY_VERSION } from "@familia/consent-engine";
import { Injectable } from "@nestjs/common";

import type { AuditEntry } from "@familia/domain";
import type { Prisma } from "@prisma/client";

/** The part of a transaction that writing an entry needs. */
type AuditTx = { auditEntry: Pick<Prisma.TransactionClient["auditEntry"], "createMany"> };

class PostgresAuditSink implements AuditSink {
  constructor(private readonly tx: AuditTx) {}

  async writeSync(entry: AuditEntry): Promise<void> {
    // createMany because create also reads the new row back, which needs the
    // right to see it. Writing an entry must not depend on that.
    await this.tx.auditEntry.createMany({
      data: {
        eventId: entry.eventId,
        eventType: entry.eventType,
        subjectId: entry.subjectId,
        actorUserId: entry.actorUserId,
        targetUserId: entry.targetUserId,
        fromState: entry.fromState,
        toState: entry.toState,
        metadata: entry.metadata as Prisma.InputJsonValue,
        policyVersion: entry.policyVersion,
        requestSource: entry.requestSource,
        clientIp: entry.clientIp,
        createdAt: new Date(entry.createdAt),
      },
    });
  }
}

@Injectable()
export class AuditService {
  /**
   * Writes an entry in the transaction of the change it describes, so that both
   * succeed or both fail.
   *
   * `metadata` must not contain health content: no names of conditions or
   * medications, no document types or titles, and no text that a user typed.
   */
  async write(entry: AuditWriteInput, tx: AuditTx): Promise<void> {
    await new AuditWriter(new PostgresAuditSink(tx)).write(entry);
  }

  /**
   * Someone looked at their own records or documents. Write it in the transaction
   * that reads them: no entry, nothing shown. The activity log has a sentence for
   * each kind (activityOf in @familia/domain).
   */
  async writeOwnRead(
    userId: string,
    what: {
      kind:
        | "check_in"
        | "wearable_samples"
        | "document"
        | "document_list"
        | "health_profile"
        | "packet_choices"
        | "measurement"
        | "medication_day"
        | "care_team"
        | "insurance_plan"
        | "insurance_photo"
        | "checkups"
        | "personal_log"
        | "emergency_card"
        | "to_check"
        | "reminders";
        | "sharing_choices"
        | "sharing_preview";
        | "doctor_notes"
        | "doctor_choices";
      subjectId?: string;
    },
    clientIp: string | null | undefined,
    tx: AuditTx,
  ): Promise<void> {
    await this.write(
      {
        eventType: "record.read",
        subjectId: what.subjectId ?? userId,
        actorUserId: userId,
        targetUserId: userId,
        fromState: null,
        toState: null,
        metadata: { kind: what.kind },
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp: clientIp ?? null,
      },
      tx,
    );
  }
}
