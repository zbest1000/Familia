import { expect, it } from "vitest";

import { FamiliaClient } from "../src/index.js";

it("sends health answers in the body, and never in the address", async () => {
  const sent: string[] = [];
  const client = new FamiliaClient({
    baseUrl: "http://api.test/v1",
    fetch: async (input) => {
      const request = input as Request;
      const path = request.url.replace("http://api.test", "");
      sent.push([request.method, path, await request.text()].join(" ").trim());
      return Response.json({ ok: true });
    },
  });
  await client.getHealthProfile();
  await client.changeHealthProfile({ answers: { smoking: { state: "declined" } }, seen: 5 });
  await client.changeHealthProfile({ endedSeen: ["noAllergies"] });
  await client.addFamilyHistory({ relative: "mother", condition: "breast", draftId: "d" });
  await client.updateFamilyHistory("a", { ageAtDiagnosis: "unknown" });
  await client.deleteFamilyHistory("a");
  expect(sent).toEqual([
    "GET /v1/health-profile",
    'PATCH /v1/health-profile {"answers":{"smoking":{"state":"declined"}},"seen":5}',
    'PATCH /v1/health-profile {"endedSeen":["noAllergies"]}',
    'POST /v1/family-history {"relative":"mother","condition":"breast","draftId":"d"}',
    'PATCH /v1/family-history/a {"ageAtDiagnosis":"unknown"}',
    "DELETE /v1/family-history/a",
  ]);
});
