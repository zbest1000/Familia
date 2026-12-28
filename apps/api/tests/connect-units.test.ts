// The rules of connecting that need no database: which systems are offered, and what is made
// of a resource that another system sent.

import { describe, expect, it } from "vitest";

import { IMPORT_KINDS, KIND_NAMES } from "../src/connect/import-kinds";
import { doubtsOf, hasDoubts, isSameOriginal, readResource } from "../src/connect/read-resource";
import { authorizeUrl, idInReference, newPkce } from "../src/connect/smart-client";
import { DEFAULT_SCOPES, readSystems } from "../src/connect/systems";

import { connectEnv, PATIENT_ID, sampleRecords } from "./support/fake-health-system";

import type { Fhir } from "@familia/fhir";

const HTTPS = connectEnv("https://lab.example.org");
const read = (env: Record<string, string | undefined>, allowLocal = false) =>
  readSystems((name) => new Map(Object.entries(env)).get(name), { allowLocal });

describe("the systems in the settings", () => {
  it("are none if nothing is set", () => {
    expect(read({})).toEqual({ systems: [], problems: [] });
  });

  it("are offered when all is there", () => {
    const { systems, problems } = read(HTTPS);
    expect(problems).toEqual([]);
    expect(systems).toEqual([
      expect.objectContaining({
        id: "test-lab",
        fhirUrl: "https://lab.example.org/fhir",
        scopes: DEFAULT_SCOPES,
      }),
    ]);
  });

  it.each(["NAME", "FHIR_URL", "AUTHORIZE_URL", "TOKEN_URL", "CLIENT_ID"])(
    "are not offered without %s, and the setting is named",
    (name) => {
      const setting = `CONNECT_TEST_LAB_${name}`;
      expect(read({ ...HTTPS, [setting]: "" })).toEqual({ systems: [], problems: [setting] });
    },
  );

  it.each([
    "http://lab.example.org/fhir",
    "http://localhost:9/fhir",
    "http://127.0.0.1:9/fhir",
    "https://user:pass@lab.example.org/fhir",
    "https://lab.example.org/fhir?x=1",
    "file:///etc/passwd",
    "lab.example.org",
  ])("are not offered at %s in production", (address) => {
    const { systems } = read({ ...HTTPS, CONNECT_TEST_LAB_FHIR_URL: address });
    expect(systems).toEqual([]);
  });

  it("may be on this computer in development, and nowhere else without https", () => {
    const at = (origin: string) => read(connectEnv(origin), true).systems.length;
    expect(at("http://127.0.0.1:9")).toBe(1);
    expect(at("http://10.0.0.1")).toBe(0);
    expect(at("http://localhost.example.org")).toBe(0);
  });

  it("never say what is in a wrong setting", () => {
    const { problems } = read({ ...HTTPS, CONNECT_SYSTEMS: "Zebra secret!,test-lab" });
    expect(problems).toEqual(["CONNECT_SYSTEMS"]);
  });
});

it("asks for a sign-in with PKCE, a state and the address of the FHIR server", () => {
  const [system] = read(HTTPS).systems;
  if (!system) throw new Error("no system");
  const { verifier, challenge } = newPkce();
  expect(verifier.length).toBeGreaterThanOrEqual(43);
  const redirectUri = "https://app.example.org/records/connect/return";
  const url = new URL(authorizeUrl(system, { redirectUri, state: "st", challenge }));
  expect(url.origin + url.pathname).toBe("https://lab.example.org/authorize");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    response_type: "code",
    client_id: "familia-test",
    redirect_uri: redirectUri,
    scope: DEFAULT_SCOPES,
    state: "st",
    aud: "https://lab.example.org/fhir",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  expect(url.toString()).not.toContain(verifier);
});

it.each([
  ["Patient/12", "12"],
  ["Patient/12/_history/3", "12"],
  ["https://lab.example.org/fhir/Patient/12", "12"],
  ["https://other.example.org/fhir/Patient/12", null],
  ["https://lab.example.org/fhirx/Patient/12", null],
  ["Practitioner/12", null],
  ["Patient/12/extra", null],
  ["Patient/../Condition", null],
  ["#p", null],
  ["", null],
])("reads the reference %s as %s", (reference, id) => {
  const system = { fhirUrl: "https://lab.example.org/fhir" };
  expect(idInReference(system, "Patient", reference)).toBe(id);
});

const from = { fhirUrl: "https://lab.example.org/fhir", patientId: PATIENT_ID };
const sample = <T extends Fhir.FhirResource>(type: T["resourceType"], changes: object = {}): T => ({
  ...(sampleRecords().find((one) => one.resourceType === type) as T),
  ...changes,
});
const condition = (changes: object = {}) => sample<Fhir.Condition>("Condition", changes);
const readCondition = (changes: object) => readResource("conditions", condition(changes), from);

describe("a resource from another system", () => {
  it("has an importer for each kind", () => {
    expect(Object.keys(IMPORT_KINDS).sort()).toEqual([...KIND_NAMES].sort());
  });

  it("becomes a record, and stays beside it as it came", () => {
    const resource = condition({ meta: { lastUpdated: "2024-01-02T03:04:05Z" } });
    expect(readResource("conditions", resource, from)).toEqual({
      outcome: "read",
      item: {
        recordId: "Condition/co-1",
        columns: expect.objectContaining({
          name: "Zebra asthma",
          status: "active",
          verificationStatus: "confirmed",
          onsetDate: new Date("2019-06-01"),
          onsetDatePrecision: "month",
          sensitivity: "standard",
        }),
        original: resource,
        changedThereAt: new Date("2024-01-02T03:04:05Z"),
        isWithdrawn: false,
      },
    });
  });

  it("is refused if it is about someone else, before anything else is read", () => {
    for (const reference of ["Patient/pat-2", "https://other.example.org/fhir/Patient/pat-1"]) {
      expect(readCondition({ subject: { reference }, code: 7 })).toEqual({
        outcome: "other_person",
      });
    }
  });

  it("is doubtful if it does not say whom it is about", () => {
    const resource = condition({ subject: { display: "Someone" } });
    expect(readResource("conditions", resource, from).outcome).toBe("read");
    expect(doubtsOf("conditions", resource).isOwnerMissing).toBe(true);
    expect(hasDoubts(doubtsOf("conditions", resource))).toBe(true);
  });

  it.each([
    ["no name", { code: undefined }],
    ["no ID", { id: undefined }],
    ["an ID that is none", { id: "../secret" }],
    ["a name that is no text", { code: { text: { a: 1 } } }],
    ["a character that can't be saved", { note: [{ text: "a\0b" }] }],
    ["half a character", { note: [{ text: "\ud800" }] }],
    ["too much text", { note: [{ text: "a".repeat(70_000) }] }],
  ])("is counted as unreadable with %s", (_, changes) => {
    expect(readCondition(changes)).toEqual({ outcome: "unreadable" });
  });

  it("is private if its words suggest it, and never less so than the system says", () => {
    const tierOf = (changes: object) => {
      const reading = readCondition(changes);
      return reading.outcome === "read" && reading.item.columns.sensitivity;
    };
    expect(tierOf({ code: { text: "Major depression" } })).toBe("sensitive");
    const system = "http://terminology.hl7.org/CodeSystem/v3-Confidentiality";
    expect(tierOf({ meta: { security: [{ system, code: "V" }] } })).toBe("highly_sensitive");
  });

  it("is marked if the system says that it was a mistake", () => {
    const system = "http://terminology.hl7.org/CodeSystem/condition-ver-status";
    const verificationStatus = { coding: [{ system, code: "entered-in-error" }] };
    const reading = readCondition({ verificationStatus });
    expect(reading.outcome === "read" && reading.item.isWithdrawn).toBe(true);
  });

  it("is no allergy if it says that there are none", () => {
    const code = { coding: [{ system: "http://snomed.info/sct", code: "716186003" }] };
    const none = sample("AllergyIntolerance", { code });
    expect(readResource("allergies", none, from)).toEqual({ outcome: "no_allergies" });
  });

  it("keeps a prescription together with the medicine that it points to", () => {
    const resource = sample<Fhir.MedicationRequest>("MedicationRequest");
    expect(readResource("medications", resource, from)).toEqual({ outcome: "unreadable" });
    const medication = sample<Fhir.Medication>("Medication");
    const reading = readResource("medications", resource, { ...from, medication });
    if (reading.outcome !== "read") throw new Error(reading.outcome);
    expect(reading.item.columns.name).toBe("Zebramycin 5 mg");
    expect(reading.item.original).toEqual({
      resourceType: "Bundle",
      type: "collection",
      entry: [{ resource }, { resource: medication }],
    });
    const { lines } = doubtsOf("medications", reading.item.original);
    expect(lines).toContainEqual({
      label: "Medication",
      texts: ["Zebramycin 5 mg"],
      isDoubtful: false,
    });
  });

  it("is the same as before if only its version is new", () => {
    const before = condition({ meta: { versionId: "1", lastUpdated: "2024-01-01T00:00:00Z" } });
    expect(isSameOriginal(before, condition({ meta: { versionId: "2" } }))).toBe(true);
    expect(isSameOriginal(before, condition())).toBe(true);
    expect(isSameOriginal(before, condition({ code: { text: "Other" } }))).toBe(false);
    expect(isSameOriginal(null, condition())).toBe(false);
  });
});

describe("the original in words", () => {
  it("shows what a person can read, and no codes or addresses", () => {
    const { lines, ...rest } = doubtsOf("conditions", condition());
    expect(rest).toEqual({ isWithdrawn: false, isOwnerMissing: false });
    expect(lines).toEqual([
      { label: "Clinical status", texts: ["active"], isDoubtful: false },
      { label: "Verification status", texts: ["confirmed"], isDoubtful: false },
      { label: "Name", texts: ["Zebra asthma"], isDoubtful: false },
      { label: "Onset", texts: ["2019-06"], isDoubtful: false },
    ]);
  });

  it("marks the field that may change what the record means", () => {
    const resource = sample<Fhir.MedicationRequest>("MedicationRequest", {
      medicationReference: undefined,
      medicationCodeableConcept: { text: "Zebramycin" },
      dosageInstruction: [
        {
          text: "5 mg",
          asNeededBoolean: true,
          doseAndRate: [{ doseQuantity: { value: 5, unit: "mg" } }],
        },
      ],
    });
    const { lines } = doubtsOf("medications", resource);
    expect(lines.filter(({ isDoubtful }) => isDoubtful)).toEqual([
      {
        label: "Dosage instruction",
        texts: ["5 mg", "As needed: yes"],
        isDoubtful: true,
      },
    ]);
  });
});
