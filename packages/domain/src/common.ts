import { z } from "zod";

export const Uuid = z.uuid();
export type Uuid = z.infer<typeof Uuid>;

export const Iso8601 = z.iso.datetime({ offset: true });
export type Iso8601 = z.infer<typeof Iso8601>;

const PARTIAL_DATE_FORMAT = {
  year: /^\d{4}$/,
  month: /^\d{4}-\d{2}$/,
  day: /^\d{4}-\d{2}-\d{2}$/,
};

// True for a real calendar year, month or day written in the matching format.
export function isPartialDateValue(value: string, precision: "year" | "month" | "day"): boolean {
  if (!PARTIAL_DATE_FORMAT[precision].test(value) || value.startsWith("0000")) return false;
  const firstDay = `${value}-01-01`.slice(0, 10);
  const parsed = new Date(`${firstDay}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(firstDay);
}

// A date known only as far as the user knows it: "2019", "2019-06" or
// "2019-06-14". Null when the date is not known.
export const PartialDate = z
  .object({
    value: z.string(),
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
]);
export type RecordSource = z.infer<typeof RecordSource>;

export const SensitivityTier = z.enum(["standard", "sensitive", "highly_sensitive"]);
export type SensitivityTier = z.infer<typeof SensitivityTier>;

export const Confidence = z.number().min(0).max(1);
export type Confidence = z.infer<typeof Confidence>;
