// Where what a doctor wrote is now.

import type { DoctorNote } from "@familia/domain";

/** The page of the record that it became. */
export function recordOf({ kind, recordId }: DoctorNote) {
  if (!recordId) return null;
  switch (kind) {
    case "condition":
      return `/records/conditions/${recordId}` as const;
    case "medication":
      return `/records/medications/${recordId}` as const;
    case "allergy":
      return `/records/allergies/${recordId}` as const;
    case "appointment":
      return `/records/visits/${recordId}` as const;
    default:
      return "/records/measurements" as const;
  }
}
