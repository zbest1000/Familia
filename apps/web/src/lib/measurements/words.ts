import type { MeasurementKind } from "@familia/domain";

export { dayInWords, plain, valueInWords } from "@familia/records";

export const KINDS: MeasurementKind[] = ["weight", "blood_pressure", "heart_rate"];

export const LIST = "/records/measurements" as const;
export const NEW = "/records/measurements/new" as const;
export const editPage = (id: string) => `/records/measurements/${id}/edit` as const;
