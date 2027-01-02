// What the tests of the care team, insurance, lab results and the timeline share: an API that knows
// nothing yet, and lab results. A test file mocks "../src/lib/api" with it:
// `vi.mock("../src/lib/api", async () => (await import("./me-records")).asModule)`.

import { vi, type Mock } from "vitest";

export const LISTS = [
  ...["listConditions", "listMedications", "listAllergies", "listImmunizations", "listVisits"],
  ...["listLabResults", "listMeasurements", "listCheckIns", "listDocuments"],
];
const OTHER = [
  ...["listCareTeam", "getCareTeamMember", "addCareTeamMember", "updateCareTeamMember"],
  ...["deleteCareTeamMember", "listInsurancePlans", "getInsurancePlan", "addInsurancePlan"],
  ...["updateInsurancePlan", "deleteInsurancePlan", "insurancePhoto", "getLabResult"],
  ...["uploadDocument"],
  ...["getHealthProfile"],
];
const api: Record<string, Mock> = Object.fromEntries(
  [...LISTS, ...OTHER].map((name) => [name, vi.fn()]),
);
export const asModule: { api: typeof api; signOut: Mock } = { api, signOut: vi.fn() };

/** One call of the API, to say what it answers. */
export const on = (name: string): Mock => {
  const call = Reflect.get(api, name) as Mock | undefined;
  if (!call) throw new Error(name);
  return call;
};
export const at = (id: string) => ({ route: { params: { id } } });

/** Before each test: they have nothing yet. */
export function haveNothing(): void {
  for (const name of LISTS) on(name).mockResolvedValue([]);
  on("getHealthProfile").mockResolvedValue({ answers: {}, familyHistory: [] });
}

export const MADE = {
  createdAt: "2026-01-02T12:00:00.000Z",
  updatedAt: "2026-01-02T12:00:00.000Z",
};

export const result = (id: string, some: object = {}) => ({
  ...{ id, userId: "ada", profileId: "p", name: "Cholesterol", codeSystem: null, code: null },
  ...{ status: "final", value: "5.1", unit: "mmol/L", unitCode: null, referenceRange: "0 to 5" },
  ...{ flag: "H", takenOn: { value: "2026-01-02", precision: "day" }, performedBy: null },
  ...{ panel: null, notes: null, source: "manual", sensitivity: "standard", ...MADE },
  ...some,
});
export const SECRET = result("s", {
  name: "Secret test",
  sensitivity: "highly_sensitive",
  value: "777",
});
