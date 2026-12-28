import { POLICY_VERSION } from "@familia/consent-engine";
import { countingVersions } from "@familia/copy";
import { DoctorNoteInput } from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";

import { hashesOf } from "./doctor-shares.service";
import { addRecord } from "./note-to-record";

import type { LeaveNotesDto } from "./dto";
import type { ReqMeta } from "../health-records/record-changes";
import type { DoctorNote } from "@familia/domain";
import type { DoctorNote as NoteRow } from "@prisma/client";

const { terms, health_data } = countingVersions();

/**
 * What doctors wrote for a person. It waits until the person looks at it, and nothing of it is a
 * record before they say so. Never log any of it.
 */
@Injectable()
export class DoctorNotesService {
  constructor(
    private readonly userDb: UserDbService,
    private readonly audit: AuditService,
  ) {}

  /** For whoever has the link and the code. 404 as for opening. */
  async leave({ token, code, doctorName, items, draftId }: LeaveNotesDto): Promise<void> {
    const { tokenHash, codeHash } = hashesOf({ token, code });
    const [answer] = await this.userDb.asNobody(
      (tx) => tx.$queryRaw<{ result: "saved" | "too_many" | null }[]>`
        SELECT app.leave_doctor_notes(${tokenHash}, ${codeHash}, ${draftId}::uuid, ${doctorName},
          ${JSON.stringify(items)}::jsonb, ${terms}::text[], ${health_data}::text[],
          ${POLICY_VERSION}) AS result`,
    );
    if (!answer?.result) throw new NotFoundException({ error: "not_found" });
    if (answer.result === "too_many") throw new ConflictException({ error: "too_many_notes" });
  }

  /** The newest first, and in the order in which the doctor wrote those of one moment. */
  async list({ actorUserId: userId, clientIp }: ReqMeta): Promise<DoctorNote[]> {
    return this.userDb.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "doctor_notes" }, clientIp, tx);
      const rows = await tx.doctorNote.findMany({
        where: { userId },
        orderBy: [{ createdAt: "desc" }, { draftId: "asc" }, { place: "asc" }],
      });
      return rows.map(toNote);
    });
  }

  /** Who wrote a record that came from here. */
  async writerOf(recordId: string, { actorUserId: userId }: ReqMeta) {
    return this.userDb.read(userId, async (tx) => {
      const row = await tx.doctorNote.findFirst({
        where: { userId, recordId },
        select: { doctorName: true },
      });
      if (!row) throw new NotFoundException({ error: "not_found" });
      return row;
    });
  }

  /** Adds a record, or keeps a note. Again, it changes nothing. */
  async accept(id: string, sensitive: boolean, meta: ReqMeta): Promise<DoctorNote> {
    const { actorUserId: userId } = meta;
    return this.userDb.run(userId, async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "DoctorNote" WHERE id = ${id} FOR UPDATE`;
      const row = await tx.doctorNote.findFirst({ where: { id, userId } });
      if (!row) throw new NotFoundException({ error: "not_found" });
      if (row.state !== "waiting") return toNote(row);
      const content = DoctorNoteInput.parse(row.content);
      const data: Prisma.DoctorNoteUpdateInput =
        content.kind === "note"
          ? { state: "kept" }
          : {
              state: "added",
              content: Prisma.DbNull,
              recordId: await addRecord(
                this.audit,
                tx,
                { id, doctorName: row.doctorName, content, sensitive },
                meta,
              ),
            };
      await this.write(tx, "doctor_note.accepted", id, meta);
      return toNote(await tx.doctorNote.update({ where: { id }, data }));
    });
  }

  /** For good. A record that it became stays, and no longer says who wrote it. */
  async dismiss(id: string, meta: ReqMeta): Promise<void> {
    const { actorUserId: userId } = meta;
    await this.userDb.run(userId, async (tx) => {
      const { count } = await tx.doctorNote.deleteMany({ where: { id, userId } });
      if (count === 0) throw new NotFoundException({ error: "not_found" });
      await this.write(tx, "doctor_note.dismissed", id, meta);
    });
  }

  private async write(
    tx: Prisma.TransactionClient,
    eventType: "doctor_note.accepted" | "doctor_note.dismissed",
    subjectId: string,
    { actorUserId, clientIp }: ReqMeta,
  ): Promise<void> {
    await this.audit.write(
      {
        ...{ eventType, subjectId, actorUserId, targetUserId: actorUserId },
        ...{ fromState: null, toState: null, metadata: {} },
        ...{ policyVersion: POLICY_VERSION, requestSource: "api", clientIp: clientIp ?? null },
      },
      tx,
    );
  }
}

const toNote = (row: NoteRow): DoctorNote => ({
  id: row.id,
  doctorName: row.doctorName,
  kind: row.kind as DoctorNote["kind"],
  state: row.state as DoctorNote["state"],
  content: row.content as DoctorNote["content"],
  recordId: row.recordId,
  createdAt: row.createdAt.toISOString(),
});
