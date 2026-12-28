// The summary that a person makes for their doctor. What is in it: packet-content.ts. How it
// looks: packet-pdf.ts.

import { POLICY_VERSION } from "@familia/consent-engine";
import { MOST_PACKET_RECORDS, PACKET_SECTION_OF, UNCHECKED_SOURCES } from "@familia/domain";
import {
  ConflictException,
  HttpException,
  Injectable,
  UnprocessableEntityException,
} from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { profileOf } from "../health-profile/health-profile.service";
import {
  ALLERGY_SELECT,
  CONDITION_SELECT,
  ENCOUNTER_SELECT,
  IMMUNIZATION_SELECT,
  MEDICATION_SELECT,
  toAllergy,
  toCondition,
  toEncounter,
  toImmunization,
  toMedication,
} from "../health-records/record-rows";

import {
  type Content,
  contentOf,
  idOf,
  isAsTold,
  missingChoices,
  printableName,
  RECORD_KINDS,
  type RecordLists,
  sensitiveItems,
  type Stored,
  uncheckedItems,
} from "./packet-content";
import { datesFor } from "./packet-dates";
import { drawPacket } from "./packet-pdf";
import { Printer } from "./printable";

import type { RecordKind } from "./describe";
import type { FamilyHistoryEntry, PacketChoices, PacketInput } from "@familia/domain";
import type { z } from "zod";

type ReqMeta = { actorUserId: string; clientIp?: string | null };

/** Own cancer, genes, and that the person would rather not say about relatives. */
const MOST_ANSWERS = 3;
const HOUR_MS = 3_600_000;
const MOST_IN_AN_HOUR = 30;
/** Drawing one takes most of a processor, so a few at a time are as fast as many. */
const MOST_AT_ONCE = 2;
const MOST_WAITING = 20;

/** 429, with the seconds until another try makes sense. */
export class TooManyPackets extends HttpException {
  constructor(readonly seconds: number) {
    super({ error: "too_many_packets" }, 429);
  }
}

@Injectable()
export class PacketService {
  /** On this server. Two servers could make one each, which does no harm. */
  readonly #making = new Set<string>();
  readonly #turns = new Turns(MOST_AT_ONCE, MOST_WAITING);

  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  /** What the person can choose one by one, and what they should know before they start. */
  async choices({ actorUserId: userId, clientIp }: ReqMeta): Promise<PacketChoices> {
    return this.db.snapshot(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "packet_choices" }, clientIp, tx);
      const { stored, dates } = await this.load(tx, userId, {
        kinds: RECORD_KINDS,
        // Nothing else is needed here.
        where: {
          OR: [{ sensitivity: { not: "standard" } }, { source: { in: [...UNCHECKED_SOURCES] } }],
        },
      });
      return {
        items: sensitiveItems(stored, dates),
        unchecked: uncheckedItems(stored),
        nameByHand: printableName(stored.person) === null,
      };
    });
  }

  async generate(input: z.output<typeof PacketInput>, meta: ReqMeta): Promise<Buffer> {
    const { actorUserId: userId } = meta;
    if (this.#making.has(userId)) throw new TooManyPackets(5);
    this.#making.add(userId);
    try {
      return await this.#turns.take(async () => drawPacket(await this.contentFor(input, meta)));
    } finally {
      this.#making.delete(userId);
    }
  }

  private async contentFor(
    {
      reason,
      sections,
      includeSensitive: chosen,
      leftOut,
      nameByHand,
    }: z.output<typeof PacketInput>,
    { actorUserId: userId, clientIp }: ReqMeta,
  ): Promise<Content> {
    // All of it as it was at one moment: otherwise "no known allergies" could be read just
    // before the person adds one, and the allergy just after. The audit entry is written
    // before the packet leaves: no entry, no packet.
    return this.db.snapshot(userId, async (tx) => {
      await refuseTooMany(tx, userId);
      const wanted = new Set(sections);
      // eslint-disable-next-line security/detect-object-injection -- one of five names
      const kinds = RECORD_KINDS.filter((kind) => wanted.has(PACKET_SECTION_OF[kind]));
      const { stored, dates } = await this.load(tx, userId, { kinds });
      const isTooMuch =
        Object.values(stored.records).flat().length > MOST_PACKET_RECORDS ||
        // Of which there can't be more than of records and answers.
        Math.max(chosen.length, leftOut.length) > MOST_PACKET_RECORDS + MOST_ANSWERS;
      if (isTooMuch) {
        throw new UnprocessableEntityException({ error: "packet_too_large" });
      }

      // Of a part that is left out, look only at what was chosen, to say if it is gone.
      const others = RECORD_KINDS.filter((kind) => !kinds.includes(kind));
      const ids = chosen.map(({ id }) => idOf(id));
      const rest =
        others.length > 0 && ids.length > 0
          ? await this.records(tx, userId, others, { id: { in: ids } })
          : {};
      const all = { ...stored, records: { ...stored.records, ...rest } };
      const isGone = missingChoices(all, chosen, dates).length > 0;
      // One answer for all of it: it doesn't say what has changed, only to look again.
      if (isGone || !isAsTold(stored, { sections, chosen, dates }, { leftOut, nameByHand })) {
        throw new ConflictException({ error: "packet_choice_changed" });
      }

      const printer = new Printer();
      const now = new Date();
      const content = contentOf(stored, { reason, sections, chosen, dates, printer, now });
      if (printer.places.length > 0) {
        const { places } = printer;
        throw new UnprocessableEntityException({ error: "packet_unprintable_text", places });
      }

      await this.audit.write(
        {
          eventType: "export.generated",
          subjectId: userId,
          actorUserId: userId,
          targetUserId: userId,
          fromState: null,
          toState: "generated",
          // Not what was left out, or that something was.
          metadata: { format: "pdf" },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: clientIp ?? null,
        },
        tx,
      );
      return content;
    });
  }

  /** Also for what a doctor sees of a visit share, which has the same parts. */
  async load(
    tx: ReadTx,
    userId: string,
    { kinds, where = {} }: { kinds: RecordKind[]; where?: Where },
  ) {
    const { country, timezone, ...person } = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        ...{ firstName: true, lastName: true, dateOfBirth: true, bloodType: true },
        ...{ country: true, timezone: true },
      },
    });
    const { answers, familyHistory } = await profileOf(tx, userId);
    const stored: Stored = {
      person,
      answers,
      familyHistory: familyHistory as unknown as FamilyHistoryEntry[],
      records: await this.records(tx, userId, kinds, where),
    };
    return { stored, dates: datesFor(country, timezone) };
  }

  /** One more than fits is enough to know that it is too much. */
  private async records(
    tx: ReadTx,
    userId: string,
    kinds: RecordKind[],
    more: Where,
  ): Promise<RecordLists> {
    const query = { where: { userId, ...more }, take: MOST_PACKET_RECORDS + 1 };
    const lists: RecordLists = {};
    if (kinds.includes("allergy")) {
      const rows = await tx.allergy.findMany({ ...query, select: ALLERGY_SELECT });
      lists.allergy = rows.map(toAllergy);
    }
    if (kinds.includes("medication")) {
      const rows = await tx.medication.findMany({ ...query, select: MEDICATION_SELECT });
      lists.medication = rows.map(toMedication);
    }
    if (kinds.includes("condition")) {
      const rows = await tx.condition.findMany({ ...query, select: CONDITION_SELECT });
      lists.condition = rows.map(toCondition);
    }
    if (kinds.includes("immunization")) {
      const rows = await tx.immunization.findMany({ ...query, select: IMMUNIZATION_SELECT });
      lists.immunization = rows.map(toImmunization);
    }
    if (kinds.includes("encounter")) {
      const rows = await tx.encounter.findMany({ ...query, select: ENCOUNTER_SELECT });
      lists.encounter = rows.map(toEncounter);
    }
    return lists;
  }
}

type Where = {
  id?: { in: string[] };
  OR?: ({ sensitivity: { not: string } } | { source: { in: string[] } })[];
};

/** Counted in the audit trail, so for all servers together. */
async function refuseTooMany(tx: ReadTx, userId: string): Promise<void> {
  const now = Date.now();
  const made = await tx.auditEntry.findMany({
    where: {
      ...{ eventType: "export.generated", actorUserId: userId, targetUserId: userId },
      createdAt: { gt: new Date(now - HOUR_MS) },
    },
    orderBy: { createdAt: "desc" },
    take: MOST_IN_AN_HOUR,
    select: { createdAt: true },
  });
  const oldest = made[MOST_IN_AN_HOUR - 1];
  if (oldest) {
    throw new TooManyPackets(Math.ceil((oldest.createdAt.getTime() + HOUR_MS - now) / 1000));
  }
}

/** A few at a time. The others wait for their turn, and too many of them are refused. */
class Turns {
  #running = 0;
  readonly #waiting: (() => void)[] = [];

  constructor(
    private readonly most: number,
    private readonly mostWaiting: number,
  ) {}

  async take<T>(work: () => Promise<T>): Promise<T> {
    if (this.#running >= this.most) {
      if (this.#waiting.length >= this.mostWaiting) throw new TooManyPackets(30);
      // Whoever wakes this one leaves it their place.
      await new Promise<void>((resolve) => this.#waiting.push(resolve));
    } else {
      this.#running++;
    }
    try {
      return await work();
    } finally {
      const next = this.#waiting.shift();
      if (next) next();
      else this.#running--;
    }
  }
}
