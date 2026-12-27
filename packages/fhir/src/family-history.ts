// A cancer of a parent, sibling or child. It names no relative and links to none.

import { FamilyHistoryInput } from "@familia/domain";

import { readReason, reasonExtension } from "./answers.js";
import { fromAnswerDate, toAnswerDate } from "./dates.js";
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
import { UNIT_NAMES, reviewOthers } from "./strict.js";
import { tidy } from "./tidy.js";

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
) as Record<string, Relative>;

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
// We don't ask whether two of them are about one person. Two sisters are another risk than one.
const EACH = "Each entry is one cancer. Several entries can be about the same relative.";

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
    date: at ? fromAnswerDate(at) : undefined,
    _date: at ? undefined : unknownValue(),
    relationship: { coding: [{ system: ROLES, code: relative?.code }], text: relative?.text },
    note: [{ text: `${SCOPE} ${EACH}` }],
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

/** Other words for the cancers. */
const CONDITION_NAMES: Record<FamilyCondition, readonly string[]> = {
  breast: [
    ...["breast cancer", "cancer of breast", "malignant neoplasm of breast"],
    ...["malignant tumor of breast", "malignant tumour of breast"],
  ],
  ovarian: [
    ...["ovarian cancer", "cancer of ovary", "malignant neoplasm of ovary"],
    ...["malignant tumor of ovary", "malignant tumour of ovary"],
  ],
  colorectal: [
    ...["colorectal cancer", "malignant neoplasm of colon and/or rectum"],
    ...["malignant tumor of colon and/or rectum", "malignant tumour of colon and/or rectum"],
  ],
};

const SEX: Partial<Record<Relative, string>> = {
  ...{ mother: "female", sister: "female", daughter: "female" },
  ...{ father: "male", brother: "male", son: "male" },
};
/** Whole words, or "Stephanie" and "Godfrey" would be among them. */
const NOT_BY_BIRTH = new RegExp(
  "\\b(step|half|foster|adopt(ed|ive|ion)?|in[- ]law|" +
    "(step|half|foster|god)(mother|mum|mom|father|dad|sister|brother|daughter|son|" +
    "parent|sibling|child))\\b",
  "i",
);

/**
 * What we don't keep about the relative and what doesn't change who had which cancer. Free
 * text isn't among it, apart from the name: names can't be listed, so there we look for words
 * that say how they are related.
 */
function harmlessFields({ name, sex }: FamilyMemberHistory, relative: Relative): string[] {
  const code = codeIn(sex, "http://hl7.org/fhir/administrative-gender");
  const isSexFitting = [code, undefined].includes(fromCode(SEX, relative));
  return [
    ...["identifier", "date", "_date", "meta.security", "condition.contributedToDeath"],
    ...["bornPeriod", "bornDate", "ageAge", "ageRange", "estimatedAge"],
    ...["deceasedBoolean", "deceasedAge", "deceasedRange", "deceasedDate"],
    ...(NOT_BY_BIRTH.test(String(name)) ? [] : ["name"]),
    ...(isSexFitting ? ["sex"] : []),
  ];
}

/**
 * One entry for each of the three cancers that the resource names. The rest is in the losses,
 * and so is what it says about who the relative is, which we don't keep.
 */
export function fromFhirFamilyHistory(
  source: FamilyMemberHistory,
): Imported<{ entries: FamilyHistoryInput[]; at: string | null }> {
  assertResourceType(source, "FamilyMemberHistory");
  const { resource, wrong } = tidy(source);
  const relative = fromCode(RELATIVE_FROM_CODE, codeIn(resource.relationship, ROLES));
  const refused: MappingLoss[] = [];
  const names: Record<string, readonly string[] | undefined> = {
    relationship: relative ? [relative] : undefined,
  };
  const entries = (resource.condition ?? []).flatMap((c, i) => {
    const condition = fromCode(CONDITION_FROM_CODE, codeIn(c.code, SNOMED));
    if (!condition || !relative) return [];
    names[`condition[${i}].code`] = toCode(CONDITION_NAMES, condition, "condition");
    names[`condition[${i}].onsetAge.unit`] = UNIT_NAMES["a"];
    const { value, system, code, comparator } = c.onsetAge ?? {};
    const isInYears = system === UCUM && code === "a" && !comparator;
    const ageAtDiagnosis =
      (isInYears ? value : undefined) ?? readReason(c._onsetString?.extension) ?? null;
    const { success, data } = FamilyHistoryInput.safeParse({ relative, condition, ageAtDiagnosis });
    if (!success) {
      refused.push({ path: `FamilyMemberHistory.condition[${i}]`, kind: "needs_review" });
    }
    return success ? [data] : [];
  });
  const at = toAnswerDate(resource.date);
  // Either says that there is something. Other statuses take it back, or say there is nothing.
  const status = resource.status === "completed" ? "completed" : "partial";
  const rebuilt = entries.length > 0 ? build({ entries, at, status }, REBUILD_REF) : {};
  const losses = findLosses(resource, rebuilt);
  if (relative && entries.length > 0) {
    reviewOthers(losses, resource, { fields: harmlessFields(resource, relative), names });
    refused.push(...wrong.map((path) => ({ path, kind: "needs_review" as const })));
  }
  losses.push(...refused);
  if (!relative) losses.push({ path: "FamilyMemberHistory.relationship", kind: "missing" });
  if (entries.length === 0) losses.push({ path: "FamilyMemberHistory.condition", kind: "missing" });
  if (!at) losses.push({ path: "FamilyMemberHistory.date", kind: "missing" });
  if (resource.status === "entered-in-error") {
    losses.push({ path: "FamilyMemberHistory.status", kind: "entered_in_error" });
  }
  return { entries, at, subjectReference: resource.patient?.reference ?? null, losses };
}
