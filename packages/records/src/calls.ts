// The requests about the kinds of health record, under one set of names.

import type { SavedRecord } from "./kinds.js";
import type { EndsAnswers, RecordKind } from "@familia/domain";
import type { FamiliaClient, Listed, NewRecord, Opened, RecordChange } from "@familia/sdk";

export type RecordCalls = {
  list: () => Promise<SavedRecord[]>;
  get: (id: string) => Promise<SavedRecord>;
  add: (fields: NewRecord<object>) => Promise<SavedRecord & EndsAnswers>;
  /** Give the `updatedAt` of the record that they looked at as `ifUpdatedAt`, always. */
  update: (id: string, fields: RecordChange<object>) => Promise<SavedRecord & EndsAnswers>;
  /** For good. */
  remove: (id: string) => Promise<unknown>;
};

const calls = <T extends Omit<SavedRecord, "changedByUser">>(some: {
  list: () => Promise<Listed<T>[]>;
  get: (id: string) => Promise<Opened<T>>;
  add: (fields: NewRecord<T>) => Promise<Listed<T> & EndsAnswers>;
  update: (id: string, fields: RecordChange<T>) => Promise<Listed<T> & EndsAnswers>;
  remove: (id: string) => Promise<unknown>;
}): RecordCalls => some;

/** Where the person is now, for what they stop taking "today". */
const zoneHere = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const recordCalls = (api: FamiliaClient): Record<RecordKind, RecordCalls> => ({
  conditions: calls({
    list: () => api.listConditions(),
    get: (id) => api.getCondition(id),
    add: (fields) => api.addCondition(fields),
    update: (id, fields) => api.updateCondition(id, fields),
    remove: (id) => api.deleteCondition(id),
  }),
  medications: calls({
    list: () => api.listMedications(),
    get: (id) => api.getMedication(id),
    add: (fields) => api.addMedication(fields),
    update: (id, fields) => api.updateMedication(id, { ...fields, timeZone: zoneHere() }),
    remove: (id) => api.deleteMedication(id),
  }),
  allergies: calls({
    list: () => api.listAllergies(),
    get: (id) => api.getAllergy(id),
    add: (fields) => api.addAllergy(fields),
    update: (id, fields) => api.updateAllergy(id, fields),
    remove: (id) => api.deleteAllergy(id),
  }),
  vaccines: calls({
    list: () => api.listImmunizations(),
    get: (id) => api.getImmunization(id),
    add: (fields) => api.addImmunization(fields),
    update: (id, fields) => api.updateImmunization(id, fields),
    remove: (id) => api.deleteImmunization(id),
  }),
  visits: calls({
    list: () => api.listVisits(),
    get: (id) => api.getVisit(id),
    add: (fields) => api.addVisit(fields),
    update: (id, fields) => api.updateVisit(id, fields),
    remove: (id) => api.deleteVisit(id),
  }),
  results: calls({
    list: () => api.listLabResults(),
    get: (id) => api.getLabResult(id),
    add: (fields) => api.addLabResult(fields),
    update: (id, fields) => api.updateLabResult(id, fields),
    remove: (id) => api.deleteLabResult(id),
  }),
});
