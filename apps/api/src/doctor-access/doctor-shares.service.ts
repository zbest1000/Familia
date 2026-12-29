import { randomInt, randomUUID } from "node:crypto";

import { POLICY_VERSION } from "@familia/consent-engine";
import { countingVersions } from "@familia/copy";
import { decryptField, encryptField, generateToken, sha256 } from "@familia/crypto";
import {
  DOCTOR_CHECK_IN_DAYS,
  DoctorShareItemRef,
  DoctorShareSection,
  doctorShareState,
  MOST_DOCTOR_MEASUREMENTS,
  MOST_OPEN_DOCTOR_SHARES,
  MOST_PACKET_RECORDS,
  MOST_WRONG_DOCTOR_CODES,
  PACKET_SECTION_OF,
} from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { z } from "zod";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { webOrigins } from "../common/web-origins";
import { RECORD_KINDS, uncheckedItems } from "../exports/packet-content";
import { PacketService } from "../exports/packet.service";
import { LAB_RESULT_SELECT, toLabResult } from "../health-records/record-rows";
import { MEASUREMENT_SELECT, toMeasurement } from "../measurements/measurement-rows";

import { doctorView, type PregnancyRow, shareItems } from "./doctor-view";

import type { NewShareDto, Secret } from "./dto";
import type { RecordKind } from "../exports/describe";
import type { ReqMeta } from "../health-records/record-changes";
import type {
  DoctorShare,
  DoctorShareChoices,
  DoctorShares,
  DoctorShareSecret,
  DoctorView,
  PregnancyBasis,
} from "@familia/domain";
import type { DoctorShare as ShareRow, Prisma } from "@prisma/client";

const { terms, health_data } = countingVersions();
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** The newest ones, on the person's page. */
const MOST_LISTED = 30;
const MOST_MARKED = 100;

/** As it is saved. */
const Choice = z.object({
  sections: z.array(DoctorShareSection),
  items: z.array(DoctorShareItemRef),
});

/**
 * The code alone can be guessed, so only its hash together with the token is saved: whoever reads
 * the database has neither.
 */
export const hashesOf = ({ token, code }: Secret) => ({
  tokenHash: sha256(token),
  codeHash: sha256(`${token}.${code}`),
});

const contextOf = ({ id, userId }: { id: string; userId: string }) =>
  `DoctorShare.secret:${userId}:${id}`;

/**
 * Visit shares: what a doctor without an account can see until its person ends it. Never log the
 * token, the code or the choice, or put them anywhere but in the body of an answer.
 */
@Injectable()
export class DoctorSharesService {
  private readonly page: string;

  constructor(
    config: ConfigService,
    private readonly userDb: UserDbService,
    private readonly audit: AuditService,
    private readonly packets: PacketService,
  ) {
    this.page = `${webOrigins(config)[0]}/d`;
  }

  async list({ actorUserId: userId }: ReqMeta): Promise<DoctorShares> {
    return this.userDb.read(userId, async (tx) => {
      const rows = await tx.doctorShare.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: MOST_LISTED,
      });
      const waiting = await tx.doctorNote.count({ where: { userId, state: "waiting" } });
      return { shares: rows.map(toShare), waiting };
    });
  }

  /** The sensitive ones, with their names: the person can't choose what they can't see. */
  async choices({ actorUserId: userId, clientIp }: ReqMeta): Promise<DoctorShareChoices> {
    return this.userDb.snapshot(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "doctor_choices" }, clientIp, tx);
      return this.choicesIn(tx, userId);
    });
  }

  private async choicesIn(tx: ReadTx, userId: string): Promise<DoctorShareChoices> {
    const { stored, dates } = await this.packets.load(tx, userId, { kinds: RECORD_KINDS });
    const results = await labResultsOf(tx, userId);
    return {
      items: shareItems(stored, results, dates),
      hasUnchecked:
        uncheckedItems(stored).length > 0 ||
        results.some(({ source }) => source.endsWith("_pending")),
    };
  }

  async create(
    dto: NewShareDto,
    meta: ReqMeta,
  ): Promise<{ share: DoctorShare; secret: DoctorShareSecret }> {
    const { actorUserId: userId } = meta;
    const secret = newSecret();
    return this.userDb.run(userId, async (tx) => {
      const now = new Date();
      const isOver = { userId, expiresAt: { lte: now }, secretEnc: { not: null } };
      await tx.doctorShare.updateMany({ where: isOver, data: { secretEnc: null } });
      const open = await tx.doctorShare.count({
        where: {
          ...{ userId, endedAt: null, expiresAt: { gt: now } },
          wrongCodes: { lt: MOST_WRONG_DOCTOR_CODES },
        },
      });
      if (open >= MOST_OPEN_DOCTOR_SHARES) {
        throw new ConflictException({ error: "too_many_shares" });
      }
      const items = dto.includeSensitive;
      if (items.length > 0) {
        const known = new Set((await this.choicesIn(tx, userId)).items.map(keyOf));
        // One answer for all of it, also for the ID of somebody else's record.
        if (!items.every((item) => known.has(keyOf(item)))) {
          throw new ConflictException({ error: "share_choice_changed" });
        }
      }
      const id = randomUUID();
      const row = await tx.doctorShare.create({
        data: {
          ...{ id, userId, choice: { sections: dto.sections, items } },
          ...hashesOf(secret),
          secretEnc: encryptField(JSON.stringify(secret), contextOf({ id, userId })),
          createdAt: now,
          expiresAt: new Date(now.getTime() + dto.hours * HOUR_MS),
        },
      });
      await this.write(tx, "doctor_share.created", id, meta);
      return { share: toShare(row), secret: this.handedOver(secret) };
    });
  }

  /** Again, for as long as it is open: the person may make it at home and show it at the visit. */
  async show(id: string, meta: ReqMeta): Promise<DoctorShareSecret> {
    const { actorUserId: userId } = meta;
    return this.userDb.run(userId, async (tx) => {
      const row = await tx.doctorShare.findFirst({ where: { id, userId } });
      if (!row?.secretEnc || doctorShareState(row, new Date()) !== "open") {
        throw new NotFoundException({ error: "not_found" });
      }
      await this.write(tx, "doctor_share.shown", id, meta);
      return this.handedOver(JSON.parse(decryptField(row.secretEnc, contextOf(row))) as Secret);
    });
  }

  /** Nothing happens if it was ended already. */
  async end(id: string, meta: ReqMeta): Promise<void> {
    const { actorUserId: userId } = meta;
    await this.userDb.run(userId, async (tx) => {
      const { count } = await tx.doctorShare.updateMany({
        where: { id, userId, endedAt: null },
        data: { endedAt: new Date(), secretEnc: null },
      });
      if (count > 0) return this.write(tx, "doctor_share.ended", id, meta);
      if ((await tx.doctorShare.count({ where: { id, userId } })) === 0) {
        throw new NotFoundException({ error: "not_found" });
      }
    });
  }

  /**
   * For whoever has the link and the code. The same 404 for a wrong code, for a share that is
   * over, ended or locked, and for an account that can't be used.
   */
  async open(secret: Secret): Promise<{ view: DoctorView }> {
    const { tokenHash, codeHash } = hashesOf(secret);
    // Saved also if the code is wrong: that is how the wrong ones are counted.
    const [opened] = await this.userDb.asNobody(
      (tx) => tx.$queryRaw<{ share: string; person: string }[]>`
        SELECT share, person FROM app.open_doctor_share(${tokenHash}, ${codeHash},
          ${terms}::text[], ${health_data}::text[], ${POLICY_VERSION})`,
    );
    if (!opened) throw new NotFoundException({ error: "not_found" });
    const { share: id, person: userId } = opened;
    // Read as its person, so that row-level security lets nothing else through.
    return this.userDb.snapshot(userId, async (tx) => {
      const row = await tx.doctorShare.findFirst({ where: { id, userId } });
      // It can have been ended a moment ago.
      if (!row || doctorShareState(row, new Date()) !== "open") {
        throw new NotFoundException({ error: "not_found" });
      }
      return { view: await this.viewOf(tx, row) };
    });
  }

  private async viewOf(tx: ReadTx, row: ShareRow): Promise<DoctorView> {
    const { userId } = row;
    const { sections, items } = Choice.parse(row.choice);
    const isWanted = new Set<DoctorShareSection>(sections);
    const kinds = RECORD_KINDS.filter((kind: RecordKind) =>
      // eslint-disable-next-line security/detect-object-injection -- one of five names
      isWanted.has(PACKET_SECTION_OF[kind]),
    );
    const now = new Date();
    const { stored, dates } = await this.packets.load(tx, userId, { kinds });
    const { timezone } = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true },
    });
    const dayOf = daysIn(timezone);
    const data = {
      ...{ stored, dates },
      labResults: isWanted.has("labResults") ? await labResultsOf(tx, userId) : null,
      measurements: isWanted.has("measurements") ? await measurementsOf(tx, userId) : null,
      checkIns: isWanted.has("checkIns") ? await checkInsOf(tx, userId, now) : null,
      pregnancy: isWanted.has("pregnancy") ? await pregnancyOf(tx, userId) : null,
    };
    const share = { sections, items, expiresAt: row.expiresAt };
    return doctorView(data, share, { now, today: dayOf(now.toISOString()), dayOf });
  }

  /** The token is in the fragment, which browsers send to nobody. */
  private handedOver({ token, code }: Secret): DoctorShareSecret {
    return { url: `${this.page}#${token}`, code };
  }

  private async write(
    tx: Prisma.TransactionClient,
    eventType: "doctor_share.created" | "doctor_share.shown" | "doctor_share.ended",
    subjectId: string,
    { actorUserId, clientIp }: ReqMeta,
  ): Promise<void> {
    await this.audit.write(
      {
        ...{ eventType, subjectId, actorUserId, targetUserId: actorUserId },
        ...{ fromState: null, toState: null },
        // Never what can be seen.
        metadata: {},
        ...{ policyVersion: POLICY_VERSION, requestSource: "api", clientIp: clientIp ?? null },
      },
      tx,
    );
  }
}

const keyOf = ({ kind, id }: DoctorShareItemRef) => `${kind} ${id}`;

const newSecret = (): Secret => ({
  token: generateToken(32),
  code: String(randomInt(0, 1_000_000)).padStart(6, "0"),
});

function toShare(row: ShareRow): DoctorShare {
  const { sections, items } = Choice.parse(row.choice);
  return {
    ...{ id: row.id, sections, sensitive: items.length },
    state: doctorShareState(row, new Date()),
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    openings: row.openings,
    lastOpenedAt: row.lastOpenedAt?.toISOString() ?? null,
  };
}

/** The calendar day of a moment where the person is, as "2026-12-28". */
function daysIn(timezone: string | null): (moment: string) => string {
  const options = { year: "numeric", month: "2-digit", day: "2-digit" } as const;
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat("en-CA", { ...options, timeZone: timezone || "UTC" });
  } catch {
    // The browser said it when they signed up, so it can be unknown here.
    format = new Intl.DateTimeFormat("en-CA", { ...options, timeZone: "UTC" });
  }
  return (moment) => {
    const parts = new Map(
      format.formatToParts(new Date(moment)).map(({ type, value }) => [type, value]),
    );
    return `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}`;
  };
}

async function labResultsOf(tx: ReadTx, userId: string) {
  const rows = await tx.labResult.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: MOST_PACKET_RECORDS + 1,
    select: LAB_RESULT_SELECT,
  });
  return rows.map(toLabResult);
}

async function measurementsOf(tx: ReadTx, userId: string) {
  const rows = await tx.measurement.findMany({
    where: { userId },
    orderBy: [{ measuredOn: "desc" }, { createdAt: "desc" }, { id: "asc" }],
    take: MOST_DOCTOR_MEASUREMENTS + 1,
    select: MEASUREMENT_SELECT,
  });
  return rows.map(toMeasurement);
}

async function checkInsOf(tx: ReadTx, userId: string, now: Date) {
  const rows = await tx.checkIn.findMany({
    where: {
      userId,
      // A day more, because a day begins at another moment where the person is.
      scoredAt: { gte: new Date(now.getTime() - (DOCTOR_CHECK_IN_DAYS + 1) * DAY_MS) },
    },
    select: {
      ...{ scoredAt: true, pain: true, mental: true, energy: true, physical: true },
      // Never the note, which the part doesn't show.
      symptoms: true,
    },
  });
  return rows.map((row) => ({ ...row, scoredAt: row.scoredAt.toISOString(), freeText: null }));
}

async function pregnancyOf(tx: ReadTx, userId: string): Promise<PregnancyRow | undefined> {
  const pregnancy = await tx.pregnancy.findFirst({ where: { userId, endedAt: null } });
  if (!pregnancy) return undefined;
  const marked = await tx.pregnancyCheckIn.findMany({
    where: { userId, pregnancyId: pregnancy.id, tellDoctor: true },
    orderBy: { day: "desc" },
    take: MOST_MARKED,
  });
  const dayOf = (date: Date) => date.toISOString().slice(0, 10);
  return {
    basis: pregnancy.basis as PregnancyBasis,
    basisDate: dayOf(pregnancy.basisDate),
    marked: marked.map(({ day, feeling, pains, pain, movement, note }) => ({
      ...{ day: dayOf(day), feeling, pains, pain, movement, note },
    })),
  };
}
