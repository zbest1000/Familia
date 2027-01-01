import { z } from "./zod.js";

export const Uuid = z.uuid();
export type Uuid = z.infer<typeof Uuid>;

export const Iso8601 = z.iso.datetime({ offset: true });
export type Iso8601 = z.infer<typeof Iso8601>;

const PARTIAL_DATE_LENGTH = { year: 4, month: 7, day: 10 };

// True for a real calendar year, month or day written in the matching format.
export function isPartialDateValue(value: string, precision: "year" | "month" | "day"): boolean {
  if (value.length !== PARTIAL_DATE_LENGTH[precision] || value.startsWith("0000")) return false;
  // A date that does not exist, or is written another way, comes back different.
  const firstMoment = `${`${value}-01-01`.slice(0, 10)}T00:00:00.000Z`;
  const parsed = new Date(firstMoment);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === firstMoment;
}

// A date known only as far as the user knows it: "2019", "2019-06" or
// "2019-06-14". Null when the date is not known.
export const PartialDate = z
  .object({
    value: z.string().max(PARTIAL_DATE_LENGTH.day),
    precision: z.enum(["year", "month", "day"]),
  })
  .refine((d) => isPartialDateValue(d.value, d.precision), {
    message: "date does not match its precision",
  })
  .nullable();
export type PartialDate = z.infer<typeof PartialDate>;

// Source of a record. Drives provenance labels and AI summary attribution.
export const RecordSource = z.enum([
  "manual",
  "ocr_extracted_reviewed",
  "ocr_extracted_pending",
  "wearable",
  "family_shared",
  "fhir_import",
  "system_generated",
  // From a connected hospital or laboratory. Confirmed by the person, it is "fhir_import".
  "fhir_import_pending",
  // Written by a doctor for a visit share, and accepted by the person. Nobody checked who it was.
  "clinician_reported",
]);
export type RecordSource = z.infer<typeof RecordSource>;

/** The sources of records that nobody has checked yet. No packet or file may hold those. */
export const UNCHECKED_SOURCES = ["ocr_extracted_pending", "fhir_import_pending"] as const;

/** Whether the person has yet to say that the record is right. */
export const isUncheckedSource = (source: string): boolean =>
  (UNCHECKED_SOURCES as readonly string[]).includes(source);

export const SensitivityTier = z.enum(["standard", "sensitive", "highly_sensitive"]);
export type SensitivityTier = z.infer<typeof SensitivityTier>;

/**
 * Whether what a record or a document says is shown only on its own page. Highly sensitive
 * ones, which only come from elsewhere, are hidden in the same way.
 */
export const isSensitive = ({ sensitivity }: { sensitivity: string }): boolean =>
  sensitivity !== "standard";

export const Confidence = z.number().min(0).max(1);
export type Confidence = z.infer<typeof Confidence>;
