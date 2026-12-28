// What people call the systems that the codes of records come from. A source gives them as
// addresses or as numbers (OIDs), which tell a reader nothing.

const OID = "2.16.840.1.113883";

/**
 * Without "http://", "www.", "urn:oid:" and a version, in lower case. Only whole addresses:
 * one that merely has "icd-10" in it can be a list of somebody's own, and a code that seems to
 * be from a system it isn't from can mean another illness.
 */
const NAMES = new Map([
  ["snomed.info/sct", "SNOMED CT"],
  [`${OID}.6.96`, "SNOMED CT"],
  ["hl7.org/fhir/sid/icd-10", "ICD-10"],
  [`${OID}.6.3`, "ICD-10"],
  ["hl7.org/fhir/sid/icd-10-cm", "ICD-10-CM"],
  [`${OID}.6.90`, "ICD-10-CM"],
  ["hl7.org/fhir/sid/icd-10-pcs", "ICD-10-PCS"],
  ["cms.gov/medicare/coding/icd10", "ICD-10-PCS"],
  [`${OID}.6.4`, "ICD-10-PCS"],
  ["fhir.de/codesystem/bfarm/icd-10-gm", "ICD-10-GM"],
  ["fhir.de/codesystem/dimdi/icd-10-gm", "ICD-10-GM"],
  ["hl7.org/fhir/sid/icd-9-cm", "ICD-9-CM"],
  [`${OID}.6.103`, "ICD-9-CM"],
  [`${OID}.6.104`, "ICD-9-CM"],
  ["nlm.nih.gov/research/umls/rxnorm", "RxNorm"],
  [`${OID}.6.88`, "RxNorm"],
  ["loinc.org", "LOINC"],
  [`${OID}.6.1`, "LOINC"],
  ["hl7.org/fhir/sid/cvx", "CVX"],
  [`${OID}.12.292`, "CVX"],
  ["hl7.org/fhir/sid/ndc", "NDC"],
  [`${OID}.6.69`, "NDC"],
  ["whocc.no/atc", "ATC"],
  ["ama-assn.org/go/cpt", "CPT"],
]);

/** These have an edition or a date in their address. */
const WITH_EDITIONS: [address: RegExp, name: string][] = [
  [/^snomed\.info\/sct\/\d+(\/version\/\d+)?$/, "SNOMED CT"],
  [/^id\.who\.int\/icd\/release\/11(\/[\d-]+)?(\/mms)?$/, "ICD-11"],
];

/** Whether an address or a number (OID) is in it, unlike in "Clinic list, ed. 2.1". */
const hasAddress = (system: string) =>
  /[/:@]|[\p{L}\p{N}-][.\u3002]\p{L}{2}|\d\.\d+\.\d/u.test(
    // Signs that nobody can see would only hide it here.
    system.normalize("NFKC").replace(/\p{Default_Ignorable_Code_Point}/gu, ""),
  );

/**
 * The name of a code system, or what the source calls it if that has no address in it. Null if
 * nobody can tell: then say so, or leave it out, but never show the address.
 */
export function codeSystemName(system: string | null | undefined): string | null {
  const given = system?.trim() ?? "";
  const address = given
    .toLowerCase()
    .replace(/\|.*$/, "")
    .replace(/^(https?:\/\/(www\.)?|urn:oid:)/, "")
    .replace(/\/$/, "");
  const known = NAMES.get(address) ?? WITH_EDITIONS.find(([pattern]) => pattern.test(address))?.[1];
  return known ?? (hasAddress(given) ? null : given || null);
}
