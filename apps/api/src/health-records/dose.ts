import { statesOtherDose } from "@familia/fhir";
import { ZodError } from "zod";

import { isVisible } from "../common/visible-text";

type StoredDose = { doseText: string | null; doseValue: number | null; doseUnit: string | null };
type SentDose = {
  doseText?: string | null | undefined;
  doseValue?: number | null | undefined;
  doseUnit?: string | null | undefined;
};

const NO_DOSE: StoredDose = { doseText: null, doseValue: null, doseUnit: null };

/**
 * What to save of a dose, for a new medicine and for a change. The packet shows a doctor
 * one of the text and the coded dose, and an export has both. So a medicine never gets
 * - a text and a coded dose that state different amounts,
 * - a number without a unit, or the other way round,
 * - no dose instead of one.
 * What would do so is refused. An import can have brought a dose like that. It stays as
 * it is until somebody changes it.
 *
 * Null takes a part away. Without its number, a unit says nothing, so the two go together.
 */
export function doseToSave(sent: SentDose, stored: StoredDose = NO_DOSE) {
  const text = visible(sent.doseText);
  const isNewText = text !== null && text !== visible(stored.doseText);
  const isCodedCleared = sent.doseValue === null || sent.doseUnit === null;
  // A new text is another dose, so nothing of the old coded one belongs to it.
  const old = isNewText || isCodedCleared ? NO_DOSE : stored;
  const value = sent.doseValue ?? old.doseValue;
  const unit = visible(sent.doseUnit ?? old.doseUnit);
  const isCoded = value !== null && unit !== null;
  const isOtherCoded = value !== stored.doseValue || unit !== visible(stored.doseUnit);

  if ((value === null) !== (unit === null) && (isNewText || isOtherCoded)) {
    throw refused(sent.doseValue === undefined ? "doseUnit" : "doseValue", "needs number and unit");
  }
  const coded = { doseValue: value, doseUnit: unit };

  const cameTogether = typeof sent.doseValue === "number" && visible(sent.doseUnit) !== null;
  if (text !== null && (isNewText || cameTogether)) {
    if (isCoded && statesOtherDose(text, value, unit)) {
      throw refused("doseText", "states another dose than the number and unit");
    }
    return { ...coded, doseText: sent.doseText };
  }
  if (isCoded && isOtherCoded) return { ...coded, doseText: null };
  if (sent.doseText !== undefined && text === null) {
    // Null says that there is no dose any more. Text that nobody can see says nothing.
    const isLast = sent.doseText !== null && visible(stored.doseText) !== null && !isCoded;
    if (isLast) throw refused("doseText", "needs a dose");
    return { ...coded, doseText: null };
  }
  return coded;
}

const visible = (text: string | null | undefined) => (text && isVisible(text) ? text.trim() : null);

const refused = (field: keyof SentDose, message: string) =>
  new ZodError([{ code: "custom", path: [field], message, input: undefined }]);
