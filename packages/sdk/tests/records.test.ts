import { expect, it } from "vitest";

import { FamiliaClient } from "../src/index.js";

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
  expect(sent).toEqual([
    "DELETE /v1/health/conditions/a?permanent=true",
    "DELETE /v1/health/medications/b?permanent=true",
    "DELETE /v1/health/allergies/c?permanent=true",
    "DELETE /v1/health/immunizations/d?permanent=true",
    "DELETE /v1/health/visits/e?permanent=true",
  ]);
});
