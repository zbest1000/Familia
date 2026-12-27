// A cancer of a parent, sibling or child. It names no relative and links to none.

import { FamilyHistoryInput } from "@familia/domain";

import { readReason, reasonExtension } from "./answers.js";
import { fromTimestamp, toTimestamp } from "./dates.js";
import {
  SNOMED,
  assertResourceType,
  clean,
  codeIn,
  fromCode,
  patientReference,
  toCode,
  toMeta,
  unknownValue,
} from "./elements.js";
import { REBUILD_REF, findLosses } from "./losses.js";
import { UCUM } from "./observation.js";

import type { PatientRef } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { FamilyCondition, FamilyHistoryEntry, Relative } from "@familia/domain";
import type { FamilyMemberHistory, FamilyMemberHistoryCondition } from "fhir/r4";

const ROLES = "http://terminology.hl7.org/CodeSystem/v3-RoleCode";

const RELATIVE: Record<Relative, { code: string; text: string }> = {
  mother: { code: "MTH", text: "Mother" },
  father: { code: "FTH", text: "Father" },
  sister: { code: "SIS", text: "Sister" },
  brother: { code: "BRO", text: "Brother" },
  daughter: { code: "DAUC", text: "Daughter" },
  son: { code: "SONC", text: "Son" },
  parent: { code: "PRN", text: "Parent" },
  sibling: { code: "SIB", text: "Sibling" },
  child: { code: "CHILD", text: "Child" },
};
const RELATIVE_FROM_CODE = Object.fromEntries(
  Object.entries(RELATIVE).map(([relative, { code }]) => [code, relative]),
);

const CONDITION: Record<FamilyCondition, { code: string; text: string }> = {
  breast: { code: "254837009", text: "Breast cancer" },
  ovarian: { code: "363443007", text: "Ovarian cancer" },
  colorectal: { code: "781382000", text: "Colorectal cancer" },
};
const CONDITION_FROM_CODE = Object.fromEntries(
  Object.entries(CONDITION).map(([condition, { code }]) => [code, condition]),
);

// "partial" sends the reader to the notes. A reader could take "completed" to mean that this
// relative had nothing else.
const SCOPE = "Asked only about breast, ovarian and colorectal cancer.";

/** The conditions of one relative, and when it was last changed. */
type History = {
  entries: FamilyHistoryInput[];
  at: string | null;
  status: FamilyMemberHistory["status"];
};

export function toFhirFamilyHistory(
  { id, updatedAt, relative, condition, ageAtDiagnosis }: FamilyHistoryEntry,
  ref: PatientRef,
): FamilyMemberHistory {
  const entries = [{ relative, condition, ageAtDiagnosis }];
  return clean({ ...build({ entries, at: updatedAt, status: "partial" }, ref), id });
}

function build({ entries, at, status }: History, ref: PatientRef): FamilyMemberHistory {
  const [first] = entries;
  const relative = first && toCode(RELATIVE, first.relative, "FamilyHistoryEntry.relative");
  return clean<FamilyMemberHistory>({
    resourceType: "FamilyMemberHistory",
    // Always. US Core 6.1.0 has no profile for it.
    meta: toMeta("sensitive", ref.region),
    status,
    patient: patientReference(ref),
    date: at ? fromTimestamp(at) : undefined,
    _date: at ? undefined : unknownValue(),
    relationship: { coding: [{ system: ROLES, code: relative?.code }], text: relative?.text },
    note: [{ text: SCOPE }],
    condition: entries.map(toCondition),
  });
}

function toCondition(entry: FamilyHistoryInput): FamilyMemberHistoryCondition {
  const { code, text } = toCode(CONDITION, entry.condition, "FamilyHistoryEntry.condition");
  const age = entry.ageAtDiagnosis;
  return {
    code: { coding: [{ system: SNOMED, code }], text },
    ...(typeof age === "number" && {
      onsetAge: { value: age, unit: "years", system: UCUM, code: "a" },
    }),
    ...(typeof age === "string" && { _onsetString: { extension: [reasonExtension(age)] } }),
  };
}

/**
 * One entry for each of the three cancers that the resource names. The rest is in the losses,
 * and so is what it says about who the relative is, which we don't keep.
 */
export function fromFhirFamilyHistory(
  resource: FamilyMemberHistory,
): Imported<{ entries: FamilyHistoryInput[]; at: string | null }> {
  assertResourceType(resource, "FamilyMemberHistory");
  const relative = fromCode(RELATIVE_FROM_CODE, codeIn(resource.relationship, ROLES));
  const losses: MappingLoss[] = [];
  const entries = (resource.condition ?? []).flatMap((c, i) => {
    const condition = fromCode(CONDITION_FROM_CODE, codeIn(c.code, SNOMED));
    if (!condition || !relative) return [];
    const { value, system, code, comparator } = c.onsetAge ?? {};
    const isInYears = system === UCUM && code === "a" && !comparator;
    const ageAtDiagnosis =
      (isInYears ? value : undefined) ?? readReason(c._onsetString?.extension) ?? null;
    const { success, data } = FamilyHistoryInput.safeParse({ relative, condition, ageAtDiagnosis });
    if (!success) {
      losses.push({ path: `FamilyMemberHistory.condition[${i}]`, kind: "needs_review" });
    }
    return success ? [data] : [];
  });
  const at = toTimestamp(resource.date);
  // Either says that there is something. Other statuses take it back, or say there is nothing.
  const status = resource.status === "completed" ? "completed" : "partial";
  const rebuilt = entries.length > 0 ? build({ entries, at, status }, REBUILD_REF) : {};
  losses.push(...findLosses(resource, rebuilt));
  if (!relative) losses.push({ path: "FamilyMemberHistory.relationship", kind: "missing" });
  if (entries.length === 0) losses.push({ path: "FamilyMemberHistory.condition", kind: "missing" });
  if (!at) losses.push({ path: "FamilyMemberHistory.date", kind: "missing" });
  if (resource.status === "entered-in-error") {
    losses.push({ path: "FamilyMemberHistory.status", kind: "entered_in_error" });
  }
  return { entries, at, subjectReference: resource.patient?.reference ?? null, losses };
}
