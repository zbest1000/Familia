import { Iso8601, MeasuringDay, TEXT_LIMITS, TypedReading, Uuid } from "@familia/domain";
import { z } from "zod";

// A missing key leaves the field as it is, and null empties the note.
const Fields = z.object({
  reading: TypedReading,
  measuredOn: MeasuringDay,
  notes: z.string().max(TEXT_LIMITS.recordNote).nullable().optional(),
});

/** Sent again with the same `draftId`, it is saved only once. */
export const NewMeasurementDto = Fields.extend({ draftId: Uuid.optional() });
export type NewMeasurementDto = z.infer<typeof NewMeasurementDto>;

/** `ifUpdatedAt` is the `updatedAt` of the entry that the change was made from. */
export const UpdateMeasurementDto = Fields.partial().extend({ ifUpdatedAt: Iso8601.optional() });
export type UpdateMeasurementDto = z.infer<typeof UpdateMeasurementDto>;
