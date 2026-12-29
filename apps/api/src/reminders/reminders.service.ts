import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { POLICY_VERSION } from "@familia/consent-engine";
import {
  AutomaticReminderKind,
  MOST_PLANNED,
  MOST_REMINDERS,
  type Reminder,
  REMINDER_LOOK_AHEAD_DAYS,
  type ReminderKind,
  type ReminderPlan,
  type Reminders,
  ReminderSchedule,
} from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type Reminder as Row } from "@prisma/client";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { knownZone } from "../medication-day/schedules";

import { ReminderTimesService } from "./reminder-times.service";

import type {
  AutomaticReminderDto,
  NewReminderDto,
  ReminderChangeDto,
  ReminderSettingsDto,
} from "./dto";

type Tx = Prisma.TransactionClient;
type Meta = { userId: string; clientIp?: string | null };
type Zone = { timeZone?: string | undefined };

const MS_PER_DAY = 86_400_000;
const AUTOMATIC: readonly string[] = AutomaticReminderKind.options;

/** The person's own reminders. Nobody else can see them. */
@Injectable()
export class RemindersService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    private readonly times: ReminderTimesService,
  ) {}

  async list(zone: Zone, { userId, clientIp }: Meta): Promise<Reminders> {
    return this.db.snapshot(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "reminders" }, clientIp, tx);
      return this.#listOf(tx, userId, zone);
    });
  }

  /**
   * What a phone needs to show the reminders itself. Not in the activity log: the app asks
   * each time it is opened, and that would bury everything else.
   */
  async plan({ days, timeZone }: Zone & { days: number }, userId: string): Promise<ReminderPlan> {
    return this.db.run(userId, async (tx) => {
      // It saves which checkups it tells of. See #change for the lock.
      await lockSettings(tx, userId);
      // The phone knows where it is.
      const zone = timeZone ?? (await zoneOf(tx, userId, {}));
      const after = new Date();
      const upTo = new Date(after.getTime() + days * MS_PER_DAY);
      const planned: ReminderPlan["planned"] = [];
      for (const row of await tx.reminder.findMany({ where: { userId, isOn: true } })) {
        const { id: reminderId, text } = row;
        const kind = row.kind as ReminderKind;
        const when = { timeZone: zone, now: after, upTo };
        const moments = (await this.times.timesOf(tx, row, { ...when, saveIn: tx }))({
          after,
          upTo,
        });
        // More than that never fit, whatever the others have.
        for (const { at, local } of moments.slice(0, MOST_PLANNED + 1)) {
          planned.push({ id: `${reminderId}@${local}`, reminderId, kind, text, at, local });
        }
      }
      planned.sort((a, b) => (a.at < b.at || (a.at === b.at && a.id < b.id) ? -1 : 1));
      const next = planned.at(MOST_PLANNED);
      const until = next?.at ?? upTo.toISOString();
      return { timeZone: zone, until, planned: planned.slice(0, MOST_PLANNED) };
    });
  }

  async add({ draftId, reminder, timeZone }: NewReminderDto, meta: Meta): Promise<Reminders> {
    const { userId } = meta;
    return this.#change(meta, { timeZone }, async (tx) => {
      const saved = await tx.reminder.findFirst({ where: { userId, draftId } });
      if (saved) {
        if (!saysTheSame(saved, reminder)) throw new ConflictException({ error: "already_saved" });
        return null;
      }
      const count = await tx.reminder.count({ where: { userId, kind: { notIn: [...AUTOMATIC] } } });
      if (count >= MOST_REMINDERS) throw new ConflictException({ error: "too_many" });
      const id = randomUUID();
      await tx.reminder.create({ data: { ...reminder, id, userId, draftId } });
      return { what: "created", id };
    });
  }

  async change(id: string, dto: ReminderChangeDto, meta: Meta): Promise<Reminders> {
    const { userId } = meta;
    return this.#change(meta, {}, async (tx) => {
      const saved = await tx.reminder.findFirst({ where: { id, userId } });
      // Of an automatic one only the switches can change.
      if (!saved || ("kind" in dto && saved.schedule === null)) throw new NotFoundException();
      return this.#save(tx, saved, dto);
    });
  }

  async remove(id: string, meta: Meta): Promise<Reminders> {
    const { userId } = meta;
    return this.#change(meta, {}, async (tx) => {
      const { count } = await tx.reminder.deleteMany({ where: { id, userId } });
      if (count === 0) throw new NotFoundException();
      if ((await tx.reminder.count({ where: { userId, kind: "checkup" } })) === 0) {
        await forgetCheckups(tx, userId);
      }
      return { what: "deleted", id };
    });
  }

  /** Turns one on or off that goes by what is recorded. */
  async switchAutomatic(
    { kind, timeZone, ...switches }: AutomaticReminderDto,
    meta: Meta,
  ): Promise<Reminders> {
    const { userId } = meta;
    return this.#change(meta, { timeZone }, async (tx) => {
      const saved = await tx.reminder.findFirst({ where: { userId, kind } });
      if (saved) return this.#save(tx, saved, switches);
      const { isOn = false, byEmail = false } = switches;
      const id = randomUUID();
      await tx.reminder.create({ data: { id, userId, kind, isOn, byEmail } });
      return { what: "created", id };
    });
  }

  async changeSettings({ timeZone, emails }: ReminderSettingsDto, meta: Meta): Promise<Reminders> {
    const { userId } = meta;
    return this.#change(meta, { timeZone }, async (tx) => {
      let isChanged = false;
      if (timeZone) {
        // What was due by the clock of the other place is over.
        const { count } = await tx.reminderSettings.updateMany({
          where: { userId, timeZone: { not: timeZone } },
          data: { timeZone, lookedUntil: new Date() },
        });
        isChanged = count > 0;
      }
      if (emails === false) {
        const { count } = await tx.reminder.updateMany({
          where: { userId, byEmail: true },
          data: { byEmail: false },
        });
        isChanged ||= count > 0;
      }
      return isChanged ? { what: "updated", id: userId } : null;
    });
  }

  async #save(tx: Tx, saved: Row, dto: ReminderChangeDto): Promise<Change> {
    if (saysTheSame(saved, dto)) return null;
    const { isOn = saved.isOn, byEmail = saved.byEmail, ...content } = dto;
    await tx.reminder.update({ where: { id: saved.id }, data: { ...content, isOn, byEmail } });
    // Turned on, it begins anew, with what is due already.
    if (saved.kind === "checkup" && (isOn !== saved.isOn || (byEmail && !saved.byEmail))) {
      await forgetCheckups(tx, saved.userId);
    }
    return { what: "updated", id: saved.id };
  }

  /** One change after the other. The mailer waits for them too, as it locks the same row. */
  async #change(meta: Meta, zone: Zone, fn: (tx: Tx) => Promise<Change>): Promise<Reminders> {
    const { userId, clientIp } = meta;
    return this.db.run(userId, async (tx) => {
      const timeZone = (await knownZone(tx, { userId, ...zone })) ?? "UTC";
      await tx.reminderSettings.createMany({
        data: { userId, timeZone, lookedUntil: new Date() },
        skipDuplicates: true,
      });
      await lockSettings(tx, userId);
      const change = await fn(tx);
      if (change) {
        // The mailer works out when the next one is.
        const emails = await tx.reminder.count({ where: { userId, isOn: true, byEmail: true } });
        const lookAt = emails > 0 ? new Date() : null;
        await tx.reminderSettings.update({ where: { userId }, data: { lookAt } });
        await this.audit.write(
          {
            eventType: `record.${change.what}`,
            subjectId: change.id,
            actorUserId: userId,
            targetUserId: userId,
            fromState: change.what === "created" ? null : "saved",
            toState: change.what === "deleted" ? "removed" : "saved",
            // Never which kind it was, or when: the audit trail is permanent.
            metadata: { kind: "reminder" },
            policyVersion: POLICY_VERSION,
            requestSource: "api",
            clientIp: clientIp ?? null,
          },
          tx,
        );
      }
      return this.#listOf(tx, userId, zone);
    });
  }

  async #listOf(tx: ReadTx, userId: string, zone: Zone): Promise<Reminders> {
    const timeZone = await zoneOf(tx, userId, zone);
    const rows = await tx.reminder.findMany({
      where: { userId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const after = new Date();
    const upTo = new Date(after.getTime() + REMINDER_LOOK_AHEAD_DAYS * MS_PER_DAY);
    const reminders: Reminder[] = [];
    const place = ({ kind }: Row) => AUTOMATIC.indexOf(kind);
    for (const row of rows.sort((a, b) => place(a) - place(b))) {
      const { id, kind, text, isOn, byEmail } = row;
      const times = isOn ? await this.times.timesOf(tx, row, { timeZone, now: after, upTo }) : null;
      reminders.push({
        ...{ id, text, isOn, byEmail, kind: kind as ReminderKind },
        schedule: row.schedule === null ? null : ReminderSchedule.parse(row.schedule),
        next: times?.({ after, upTo })[0] ?? null,
      });
    }
    return { timeZone, reminders };
  }
}

const lockSettings = (tx: Tx, userId: string) =>
  tx.$queryRaw`SELECT 1 FROM "ReminderSettings" WHERE "userId" = ${userId} FOR UPDATE`;

const forgetCheckups = (tx: Tx, userId: string) =>
  tx.reminderSettings.update({ where: { userId }, data: { checkupDays: {} } });

/** What became of which reminder. Null if nothing changed. */
type Change = { what: "created" | "updated" | "deleted"; id: string } | null;

/** Whether everything that `dto` says is what is saved. */
const saysTheSame = (saved: Row, dto: ReminderChangeDto): boolean => {
  const now = new Map<string, unknown>(Object.entries(saved));
  return Object.entries(dto).every(
    ([key, value]) => value === undefined || isDeepStrictEqual(now.get(key), value),
  );
};

/** That of the reminders. Before there is one: what the browser says, or else the account. */
async function zoneOf(tx: ReadTx, userId: string, zone: Zone): Promise<string> {
  const settings = await tx.reminderSettings.findUnique({ where: { userId } });
  return settings?.timeZone ?? (await knownZone(tx, { userId, ...zone })) ?? "UTC";
}
