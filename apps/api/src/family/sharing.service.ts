// Sharing health records inside a family, by choice. The database decides who sees what, and
// writes down each time that someone looks: see the migration "family_sharing". Nothing here
// reads the tables or the records of someone else.

import { POLICY_VERSION } from "@familia/consent-engine";
import { countingVersions } from "@familia/copy";
import {
  type AuditEventType,
  type FamilySharingInput,
  measurementMarks,
  type PersonSharingInput,
  type RecordMark,
  recordMarks,
  type SensitiveToShare,
  type SharedBy,
  type SharedContents,
  type SharedItem,
  type SharedKind,
  type SharedKindOf,
  type SharingChoices,
  type SharingView,
} from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { type Prisma } from "@prisma/client";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";

type Meta = { userId: string; clientIp: string | null };
type Choice = {
  familyId: string | null;
  readerId: string | null;
  kinds: SharedKind[];
  notes: boolean;
  people: string[];
  items: SharedItem[];
};
/** As the database gives it: what the marks are made from is still in it. */
type Basis = Parameters<typeof recordMarks>[0];
type Found = { records: ({ basis?: Basis } & Record<string, unknown>)[]; more: boolean };
type Marker = (basis: Basis) => RecordMark[];
type Contents = Pick<SharedContents, "records" | "more">;

const { terms, health_data } = countingVersions();
const MOST_VIEWS = 100;

/** The same for a stranger, a block, someone who shares nothing, and a kind they don't share. */
const notFound = () => new NotFoundException({ error: "not_found" });

/**
 * The reader gets the marks, and not where a record is from. What the emergency card says about
 * that for others is one of the marks here.
 */
const withMarks = (records: Found["records"], marksOf: Marker = recordMarks): object[] =>
  records.map(({ basis, fromClinician: _isMark, ...record }) =>
    basis ? { ...record, marks: marksOf(basis) } : record,
  );

function contentsOf(kind: SharedKind, { records, more }: Found): { kind: SharedKind } & Contents {
  const marked =
    kind === "emergency_card"
      ? records.map((card) => ({
          ...card,
          allergies: withMarks(card.allergies as Found["records"]),
          medications: withMarks(card.medications as Found["records"]),
          conditions: withMarks(card.conditions as Found["records"]),
        }))
      : withMarks(records, kind === "measurements" ? measurementMarks : recordMarks);
  return { kind, records: marked as Contents["records"], more };
}

@Injectable()
export class SharingService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  async myChoices(userId: string): Promise<SharingChoices> {
    const choices = await this.db.read(
      userId,
      (tx) => tx.$queryRaw<Choice[]>`SELECT * FROM app.my_sharing()`,
    );
    return {
      families: choices.flatMap(({ familyId, kinds, notes, people }) =>
        familyId ? [{ familyId, kinds, notes, people }] : [],
      ),
      people: choices.flatMap(({ readerId, kinds, notes, items }) =>
        readerId ? [{ userId: readerId, kinds, notes, items }] : [],
      ),
    };
  }

  async shareWithFamily(input: FamilySharingInput, meta: Meta): Promise<void> {
    const { familyId, kinds, notes, people } = input;
    await this.change(meta, "sharing.changed", async (tx) => {
      const [result] = await tx.$queryRaw<{ done: boolean }[]>`
        SELECT app.share_with_family(
          ${familyId}, ${kinds}::text[], ${notes}, ${people}::text[]) AS done`;
      if (!result?.done) throw notFound();
    });
  }

  async shareWithPerson({ userId: person, setting }: PersonSharingInput, meta: Meta) {
    await this.change(meta, "sharing.changed", async (tx) => {
      if (!setting) {
        const [result] = await tx.$queryRaw<{ done: boolean }[]>`
          SELECT app.share_as_family(${person}) AS done`;
        if (!result?.done) throw notFound();
        return;
      }
      const [result] = await tx.$queryRaw<{ state: string }[]>`
        SELECT app.share_with_person(${person}, ${setting.kinds}::text[], ${setting.notes},
          ${JSON.stringify(setting.items)}::jsonb) AS state`;
      // A record is gone, or not sensitive or not current any more. The person looks again before it counts.
      if (result?.state === "items_changed") {
        throw new ConflictException({ error: "items_changed" });
      }
      if (result?.state !== "saved") throw notFound();
    });
  }

  async stop(meta: Meta): Promise<void> {
    await this.change(meta, "sharing.ended", async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM app.stop_sharing()`;
    });
  }

  sensitiveRecords({ userId, clientIp }: Meta): Promise<SensitiveToShare[]> {
    return this.db.read(userId, async (tx) => {
      const records = await tx.$queryRaw<SensitiveToShare[]>`
        SELECT * FROM app.sensitive_to_share()`;
      await this.audit.writeOwnRead(userId, { kind: "sharing_choices" }, clientIp, tx);
      return records;
    });
  }

  preview({ userId: person, kind }: SharedKindOf, { userId, clientIp }: Meta) {
    return this.db.read(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ contents: Found | null }[]>`
        SELECT app.preview_shared(${person}, ${kind}) AS contents`;
      if (!row?.contents) throw notFound();
      await this.audit.writeOwnRead(userId, { kind: "sharing_preview" }, clientIp, tx);
      return contentsOf(kind, row.contents);
    });
  }

  async views(userId: string): Promise<SharingView[]> {
    const views = await this.db.read(
      userId,
      (tx) => tx.$queryRaw<(Omit<SharingView, "viewedAt"> & { viewedAt: Date })[]>`
        SELECT * FROM app.sharing_views(${MOST_VIEWS}::int)`,
    );
    return views.map((view) => ({ ...view, viewedAt: view.viewedAt.toISOString() }));
  }

  sharedWithMe(userId: string): Promise<SharedBy[]> {
    return this.db.read(
      userId,
      (tx) => tx.$queryRaw<SharedBy[]>`
        SELECT * FROM app.shared_with_me(${terms}::text[], ${health_data}::text[])`,
    );
  }

  /** `run`, because the function also writes the entry in the other person's log. */
  readShared({ userId: person, kind }: SharedKindOf, userId: string) {
    return this.db.run(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ contents: Found | null }[]>`
        SELECT app.read_shared(
          ${person}, ${kind}, ${terms}::text[], ${health_data}::text[]) AS contents`;
      if (!row?.contents) throw notFound();
      return contentsOf(kind, row.contents);
    });
  }

  /** In the log of whoever chose it, without whom or what it is about. Nobody else is told. */
  private async change(
    { userId, clientIp }: Meta,
    eventType: AuditEventType,
    save: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<void> {
    await this.db.run(userId, async (tx) => {
      await save(tx);
      await this.audit.write(
        {
          eventType,
          subjectId: userId,
          actorUserId: userId,
          targetUserId: userId,
          fromState: null,
          toState: null,
          metadata: {},
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp,
        },
        tx,
      );
    });
  }
}
