import { decryptField, encryptField } from "@familia/crypto";
import { endOfMemberId, type InsurancePlan, type ListedPlan } from "@familia/domain";
import { Logger } from "@nestjs/common";

import { firstMoment } from "../health-records/stored-date";

import type { Prisma } from "@prisma/client";

export const PLAN_SELECT = {
  ...{ id: true, userId: true, profileId: true, type: true, isPrimary: true, insurer: true },
  ...{
    planName: true,
    relationToHolder: true,
    holderName: true,
    memberIdEnc: true,
    groupNumber: true,
  },
  ...{ rxBin: true, rxPcn: true, memberPhone: true, providerPhone: true, pharmacyPhone: true },
  ...{ startsOn: true, endsOn: true, deductible: true, outOfPocketMax: true, copays: true },
  ...{ frontPhotoId: true, backPhotoId: true, source: true, createdAt: true, updatedAt: true },
} satisfies Prisma.InsurancePlanSelect;
type Row = Prisma.InsurancePlanGetPayload<{ select: typeof PLAN_SELECT }>;

const log = new Logger("InsurancePlans");

type Place = { id: string; userId: string };

/** The column, the owner and the plan, so that a value copied to another one can't be read. */
const contextOf = ({ id, userId }: Place) => `InsurancePlan.memberIdEnc:${userId}:${id}`;

export const encryptMemberId = (memberId: string | null, place: Place): string | null =>
  memberId === null ? null : encryptField(memberId, contextOf(place));

/** One that can't be read, such as after its key was lost, must not take the rest with it. */
function decryptMemberId(row: Row): Pick<InsurancePlan, "memberId" | "memberIdUnreadable"> {
  if (row.memberIdEnc === null) return { memberId: null, memberIdUnreadable: false };
  try {
    const memberId = decryptField(row.memberIdEnc, contextOf(row));
    return { memberId, memberIdUnreadable: false };
  } catch {
    // Fixed text: the error could hold part of the value.
    log.error("could not decrypt a member ID: check FIELD_KEYS");
    return { memberId: null, memberIdUnreadable: true };
  }
}

/** A day as the database has it. */
export const toStoredDay = (day: string | null | undefined) => (day ? firstMoment(day) : day);
export const fromStoredDay = (day: Date | null) => day?.toISOString().slice(0, 10) ?? null;

export function toPlan(row: Row): InsurancePlan {
  const { userId: _, memberIdEnc: __, ...said } = row;
  return {
    ...said,
    type: row.type as InsurancePlan["type"],
    relationToHolder: row.relationToHolder as InsurancePlan["relationToHolder"],
    source: row.source as InsurancePlan["source"],
    ...decryptMemberId(row),
    startsOn: fromStoredDay(row.startsOn),
    endsOn: fromStoredDay(row.endsOn),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Without the member ID, except for its end. */
export function toListedPlan(row: Row): ListedPlan {
  const { memberId, ...plan } = toPlan(row);
  return { ...plan, memberIdEnd: endOfMemberId(memberId) };
}
