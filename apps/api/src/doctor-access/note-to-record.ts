// Something that a doctor wrote, as a record of the person who accepted it. It says that a
// clinician wrote it, and never that it is confirmed: we don't know who they are.

import { ConflictException } from "@nestjs/common";

import { doseToSave } from "../health-records/dose";
import { NewVisitDto } from "../health-records/dto";
import { type ReqMeta, saveNew } from "../health-records/record-changes";
import {
  ALLERGY_SELECT,
  CONDITION_SELECT,
  ENCOUNTER_SELECT,
  MEDICATION_SELECT,
} from "../health-records/record-rows";
import { offsetOf } from "../health-records/stored-date";
import { MEASUREMENT_SELECT, toColumns, toStoredDay } from "../measurements/measurement-rows";
import { MOST_MEASUREMENTS } from "../measurements/measurements.service";

import type { AuditService } from "../audit/audit.service";
import type { DoctorNoteContent } from "@familia/domain";
import type { Prisma } from "@prisma/client";

const SOURCE = { source: "clinician_reported" };

type Of<K extends DoctorNoteContent["kind"]> = Extract<DoctorNoteContent, { kind: K }>;
type Suggestion = Exclude<DoctorNoteContent, { kind: "note" }>;
type Accepted = { id: string; doctorName: string; content: Suggestion; sensitive: boolean };

/** Saves it once, also if it is accepted twice, and gives the ID of the record. */
export async function addRecord(
  audit: AuditService,
  tx: Prisma.TransactionClient,
  { id: draftId, doctorName, content, sensitive }: Accepted,
  meta: ReqMeta,
): Promise<string> {
  const shared = {
    notes: content.notes,
    sensitivity: sensitive ? "sensitive" : "standard",
    // They saw the switch.
    sensitivityChosen: true,
  };
  const save = async () => {
    switch (content.kind) {
      case "condition": {
        const fields = { name: content.name, status: "active", ...shared };
        return saveNew(
          audit,
          tx,
          {
            ...{ kind: "condition", draftId, fields },
            add: (row) => tx.condition.createMany(once({ ...row, ...fields, ...SOURCE })),
            find: (where) => tx.condition.findFirst({ where, select: CONDITION_SELECT }),
          },
          meta,
        );
      }
      case "medication": {
        const { name, doseText, frequencyText, reason } = content;
        const dose = { doseText: null, ...doseToSave({ doseText }) };
        const fields = { name, ...dose, frequencyText, reason, status: "active", ...shared };
        return saveNew(
          audit,
          tx,
          {
            ...{ kind: "medication", draftId, fields },
            add: (row) => tx.medication.createMany(once({ ...row, ...fields, ...SOURCE })),
            find: (where) => tx.medication.findFirst({ where, select: MEDICATION_SELECT }),
          },
          meta,
        );
      }
      case "allergy": {
        const { allergen, allergyType, reaction, severity } = content;
        const fields = { allergen, allergyType, reaction, severity, status: "active", ...shared };
        return saveNew(
          audit,
          tx,
          {
            ...{ kind: "allergy", draftId, fields },
            add: (row) => tx.allergy.createMany(once({ ...row, ...fields, ...SOURCE })),
            find: (where) => tx.allergy.findFirst({ where, select: ALLERGY_SELECT }),
          },
          meta,
        );
      }
      case "measurement":
        return addMeasurement(audit, tx, draftId, content, meta);
      case "appointment": {
        const fields = { ...visitOf(content, doctorName), ...shared };
        return saveNew(
          audit,
          tx,
          {
            ...{ kind: "encounter", draftId, fields },
            add: (row) => tx.encounter.createMany(once({ ...row, ...fields, ...SOURCE })),
            find: (where) => tx.encounter.findFirst({ where, select: ENCOUNTER_SELECT }),
          },
          meta,
        );
      }
    }
  };
  return (await save()).id;
}

const once = <T>(data: T) => ({ data, skipDuplicates: true });

/** The next appointment, as a visit that is planned. */
function visitOf(content: Of<"appointment">, doctorName: string) {
  const { visitType: type, startTime, startTimePrecision, facilityName, reason } = content;
  const status = "planned" as const;
  // The same check as for one that the person types.
  NewVisitDto.parse({ type, status, startTime, startTimePrecision });
  return {
    ...{ type, status, providerName: doctorName, facilityName, reason },
    ...{ startTime: new Date(startTime), startTimePrecision },
    startOffsetMinutes: startTimePrecision === "time" ? offsetOf(startTime) : null,
  };
}

async function addMeasurement(
  audit: AuditService,
  tx: Prisma.TransactionClient,
  draftId: string,
  { reading, measuredOn, notes }: Of<"measurement">,
  meta: ReqMeta,
) {
  const count = await tx.measurement.count({ where: { userId: meta.actorUserId } });
  if (count >= MOST_MEASUREMENTS) throw new ConflictException({ error: "too_many_entries" });
  const fields = { ...toColumns(reading), measuredOn: toStoredDay(measuredOn), notes };
  return saveNew(
    audit,
    tx,
    {
      ...{ kind: "measurement", draftId, fields },
      add: (row) => tx.measurement.createMany(once({ ...row, ...fields, ...SOURCE })),
      find: (where) => tx.measurement.findFirst({ where, select: MEASUREMENT_SELECT }),
    },
    meta,
  );
}
