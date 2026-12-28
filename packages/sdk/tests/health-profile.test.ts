import { expect, it } from "vitest";

import { FamiliaClient, healthProfileProblem } from "../src/index.js";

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

it.each([
  [409, { error: "changed_since" }, "changed_since"],
  [422, { error: "impossible" }, "impossible"],
  // As the API refuses a date that is still to come.
  [...[400, { issues: [{ path: ["answers", "smoking", "value", "stopped"] }] }], "not_yet"],
  [400, { issues: [{ path: ["answers", "smoking", "value", "years"] }] }, null],
  [400, { error: "invalid_body" }, null],
  [500, { error: "impossible" }, null],
] as [number, object, unknown][])(
  "knows why an answer is refused: %i %j",
  async (status, body, why) => {
    const client = new FamiliaClient({
      baseUrl: "http://api.test",
      fetch: () => Promise.resolve(Response.json(body, { status })),
    });
    const err = await client.changeHealthProfile({ seen: 1 }).catch((e: unknown) => e);
    expect(await healthProfileProblem(err)).toBe(why);
  },
);
