import type { RecordKind } from "@familia/domain";

const ONE: Record<RecordKind, string> = {
  conditions: "Condition",
  medications: "Medication",
  allergies: "Allergy",
  vaccines: "Vaccine",
  visits: "Visit",
  results: "Result",
};

/**
 * The names of the screens about one kind. `one` and `edit` need `{ kind, id }`, and the other
 * two get their `{ kind }` from the feature.
 */
export function recordRoutes(kind: RecordKind) {
  // eslint-disable-next-line security/detect-object-injection -- one of six names
  const one = ONE[kind];
  const list = kind.charAt(0).toUpperCase() + kind.slice(1);
  return { list, one, edit: `${one}Edit`, add: `Add${one}` };
}

export const DOCUMENTS = { list: "Documents", one: "Document", add: "AddDocument" };
