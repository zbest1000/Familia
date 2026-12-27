import type { CountryCode } from "@familia/domain";
import type { Region } from "@familia/fhir";

/** Which rules the FHIR exports of someone in this country follow. */
export const fhirRegion = (country: CountryCode): Region =>
  country === "US" ? "us" : "international";
