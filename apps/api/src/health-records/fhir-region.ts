import type { Region } from "@familia/fhir";

/**
 * Which rules FHIR exports follow. Every call to `@familia/fhir` takes it from
 * here, until people can choose their country.
 */
export const FHIR_REGION: Region = "us";
