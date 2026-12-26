import { AuditWriter, type AuditSink, type AuditWriteInput } from "@familia/audit";
import { Injectable } from "@nestjs/common";

import type { AuditEntry } from "@familia/domain";
import type { Prisma } from "@prisma/client";

class PostgresAuditSink implements AuditSink {
  constructor(private readonly tx: Prisma.TransactionClient) {}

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
  async write(entry: AuditWriteInput, tx: Prisma.TransactionClient): Promise<void> {
    await new AuditWriter(new PostgresAuditSink(tx)).write(entry);
  }
}
