import { expect, it } from "vitest";

import { changedSince, FamiliaClient, isCycleOff, savedAlready } from "../src/index.js";

it("says that a record is to be deleted for good", async () => {
  const sent: string[] = [];
  const client = new FamiliaClient({
    baseUrl: "http://api.test/v1",
    fetch: async (input) => {
      const { method, url } = input as Request;
      sent.push(`${method} ${url.replace("http://api.test", "")}`);
      return Response.json({ ok: true });
    },
  });
  await client.deleteCondition("a");
  await client.deleteMedication("b");
  await client.deleteAllergy("c");
  await client.deleteImmunization("d");
  await client.deleteVisit("e");
  await client.deleteMeasurement("f");
  await client.deleteInsurancePlan("g");
  await client.deleteLabResult("f");
  expect(sent).toEqual([
    "DELETE /v1/health/conditions/a?permanent=true",
    "DELETE /v1/health/medications/b?permanent=true",
    "DELETE /v1/health/allergies/c?permanent=true",
    "DELETE /v1/health/immunizations/d?permanent=true",
    "DELETE /v1/health/visits/e?permanent=true",
    "DELETE /v1/health/measurements/f?permanent=true",
    "DELETE /v1/health/insurance-plans/g?permanent=true",
    "DELETE /v1/health/lab-results/f?permanent=true",
  ]);
});

it("reads what is saved from a refusal, and only from the right one", async () => {
  let answer = Response.json({});
  const client = new FamiliaClient({
    baseUrl: "http://api.test/v1",
    fetch: async () => answer,
  });
  const refusal = async (status: number, body: unknown) => {
    answer = Response.json(body, { status });
    const err: unknown = await client.addCondition({}).then(
      () => null,
      (failed: unknown) => failed,
    );
    return [await savedAlready(err), await changedSince(err), await isCycleOff(err)];
  };
  const current = { id: "a", notes: "There" };
  expect(await refusal(409, { error: "already_saved", id: "a" })).toEqual(["a", null, false]);
  expect(await refusal(409, { error: "changed_since", current })).toEqual([null, current, false]);
  expect(await refusal(409, { error: "cycle_off" })).toEqual([null, null, true]);
  expect(await refusal(409, { error: "already_saved", id: "a" })).toEqual(["a", null]);
  expect(await refusal(409, { error: "changed_since", current })).toEqual([null, current]);
  // A check-in that was corrected.
  expect(await refusal(409, { error: "already_saved", id: "a", current })).toEqual(["a", current]);
  // The other uses of 409, and an answer that is not from the API.
  expect(await refusal(409, { error: "other_person" })).toEqual([null, null, false]);
  expect(await refusal(409, "Conflict")).toEqual([null, null, false]);
  expect(await refusal(400, { error: "already_saved", id: "a" })).toEqual([null, null, false]);
  expect(await refusal(400, { error: "cycle_off" })).toEqual([null, null, false]);
  expect([await savedAlready(new Error()), await changedSince(null)]).toEqual([null, null]);
});
