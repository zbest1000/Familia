// The rules of connecting that need no database: which systems are offered, and what is made
// of a resource that another system sent.

import { describe, expect, it } from "vitest";

import { IMPORT_KINDS, KIND_NAMES } from "../src/connect/import-kinds";
import { doubtsOf, isSameOriginal, readResource } from "../src/connect/read-resource";
import { authorizeUrl, idInReference, newPkce } from "../src/connect/smart-client";
import { DEFAULT_SCOPES, readSystems } from "../src/connect/systems";

import {
  connectEnv,
  PATIENT_ID,
  sampleLabResults,
  sampleRecords,
} from "./support/fake-health-system";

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
    expect(doubtsOf("conditions", resource)).toMatchObject({
      ...{ isOwnerMissing: true, hasDoubts: true },
    });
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

  describe("that says that there are no allergies", () => {
    const code = { coding: [{ system: "http://snomed.info/sct", code: "716186003" }] };
    const status = (list: string, value: string) => ({
      coding: [{ system: `http://terminology.hl7.org/CodeSystem/${list}`, code: value }],
    });
    const verified = (value: string) => ({
      verificationStatus: status("allergyintolerance-verification", value),
    });
    const outcome = (changes: object) =>
      readResource("allergies", sample("AllergyIntolerance", { code, ...changes }), from).outcome;

    it("is left out if it was entered by mistake", () => {
      expect(outcome(verified("entered-in-error"))).toBe("withdrawn");
      expect(outcome({ verificationStatus: { coding: [{ code: "entered-in-error" }] } })).toBe(
        "withdrawn",
      );
    });

    it.each([
      ["refuted", verified("refuted")],
      ["over", { clinicalStatus: status("allergyintolerance-clinical", "resolved") }],
      ["without a status", { clinicalStatus: undefined }],
      ["about nobody", { patient: undefined }],
      ["under rules that we don't know", { implicitRules: "https://lab.example.org/rules" }],
      ["changed by its text", { text: { status: "additional", div: "<div>Not so</div>" } }],
    ])("is not believed if it is %s", (_, changes) => {
      expect(outcome(changes)).toBe("unreadable");
    });

    it("counts as an allergy if it names one, and has to be looked at", () => {
      const resource = sample("AllergyIntolerance", { code: { ...code, text: "Zebra nuts" } });
      const reading = readResource("allergies", resource, from);
      expect(reading.outcome === "read" && reading.item.columns.allergen).toBe("Zebra nuts");
      expect(doubtsOf("allergies", resource).hasDoubts).toBe(true);
    });

    it("is believed in the words in which systems send it", () => {
      const text = { status: "generated", div: "<div>No Known Allergy</div>" };
      const display = "No Known Allergy (situation)";
      const named = { coding: [{ ...code.coding[0], display }], text: "NKA" };
      expect(outcome({ text, code: named })).toBe("no_allergies");
      expect(outcome(verified("unconfirmed"))).toBe("no_allergies");
    });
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

describe("an observation", () => {
  const observation = (changes: object = {}) =>
    ({ ...sampleLabResults()[0], ...changes }) as Fhir.Observation;
  const reading = (changes: object) => readResource("results", observation(changes), from);
  const CANCELLED = { status: "cancelled", valueQuantity: undefined };
  const coded = (code: string, system?: string) => [{ coding: [{ code, system }] }];

  it("is asked for with a permission of its own", () => {
    expect(DEFAULT_SCOPES.split(" ")).toContain("patient/Observation.read");
  });

  it.each([
    ["is left out if it is of another category", { category: coded("vital-signs") }, "other_kind"],
    ["can't be read without a category", { category: undefined }, "unreadable"],
    [
      "can't be read if the category is from an unknown list",
      { category: coded("laboratory", "https://lab.example.org/kinds") },
      "unreadable",
    ],
    ["can't be read without a value", { valueQuantity: undefined }, "unreadable"],
    ["can't be read with an empty value", { valueQuantity: {} }, "unreadable"],
    ["can't be read without a name", { code: undefined }, "unreadable"],
    ["is read without a value if it was cancelled", CANCELLED, "read"],
    [
      "is someone else's first",
      { subject: { reference: "Patient/x" }, category: 1 },
      "other_person",
    ],
  ])("%s", (_, changes, outcome) => {
    expect(reading(changes).outcome).toBe(outcome);
  });

  it("is private if its words suggest it", () => {
    const one = reading({ code: { text: "HIV antibodies" } });
    expect(one.outcome === "read" && one.item.columns.sensitivity).toBe("sensitive");
  });

  it("asks the person to look if it has parts that we have no place for", () => {
    const component = [{ code: { text: "Part" }, valueString: "Zebra" }];
    expect(doubtsOf("results", observation()).hasDoubts).toBe(false);
    expect(doubtsOf("results", observation({ component })).hasDoubts).toBe(true);
  });

  it("shows the sign of a value also without a unit", () => {
    const { lines } = doubtsOf(
      "results",
      observation({ valueQuantity: { value: 5, comparator: "<" } }),
    );
    expect(lines).toContainEqual({ label: "Value", texts: ["< 5"], isDoubtful: false });
  });
});

describe("the original in words", () => {
  it("shows what a person can read, and no codes or addresses", () => {
    const { lines, ...rest } = doubtsOf("conditions", condition());
    expect(rest).toEqual({ isWithdrawn: false, isOwnerMissing: false, hasDoubts: false });
    expect(lines).toEqual([
      { label: "Clinical status", texts: ["active"], isDoubtful: false },
      { label: "Verification status", texts: ["confirmed"], isDoubtful: false },
      { label: "Name", texts: ["Zebra asthma"], isDoubtful: false },
      { label: "Onset", texts: ["2019-06"], isDoubtful: false },
    ]);
  });

  it("shows the text of the system if it says more than the fields", () => {
    const div =
      '<div xmlns="http://www.w3.org/1999/xhtml"><p>Zebra asthma:<br/> <b>Ruled</b> out</p>' +
      "<table><tr><td>Peak</td><td>&lt; 5 &amp;lt; &#62; &nope;</td></tr></table></div>";
    const words = "Zebra asthma:\nRuled out\nPeak < 5 &lt; > &nope;";
    const { lines, hasDoubts } = doubtsOf(
      "conditions",
      condition({ text: { status: "additional", div } }),
    );
    expect(hasDoubts).toBe(true);
    expect(lines).toContainEqual({ label: "Text", texts: [words], isDoubtful: true });
    // Not if it only repeats the fields.
    const usual = doubtsOf("conditions", condition({ text: { status: "generated", div } }));
    expect(usual.hasDoubts).toBe(false);
    expect(usual.lines.map(({ label }) => label)).not.toContain("Text");
  });

  it("says that something can't be read if it follows rules that we don't know", () => {
    const implicitRules = "https://lab.example.org/rules";
    const { lines, hasDoubts } = doubtsOf("conditions", condition({ implicitRules }));
    expect(hasDoubts).toBe(true);
    expect(lines).toContainEqual({ label: "Implicit rules", texts: [], isDoubtful: true });
  });

  it("marks the medicine that a prescription points to if there is a doubt about it", () => {
    const resource = sample<Fhir.MedicationRequest>("MedicationRequest");
    const medication = sample<Fhir.Medication>("Medication", {
      modifierExtension: [{ url: "https://lab.example.org/not", valueBoolean: true }],
    });
    const reading = readResource("medications", resource, { ...from, medication });
    if (reading.outcome !== "read") throw new Error(reading.outcome);
    const { lines, hasDoubts } = doubtsOf("medications", reading.item.original);
    expect(hasDoubts).toBe(true);
    expect(lines).toContainEqual({
      ...{ label: "Medication", texts: ["Zebramycin 5 mg"], isDoubtful: true },
    });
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
