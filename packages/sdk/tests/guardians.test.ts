import { expect, it } from "vitest";

import { FamiliaClient, guardianProblem, isTeen, type Me } from "../src/index.js";

const client = (sent: string[], status = 200, body: unknown = { link: null }) =>
  new FamiliaClient({
    baseUrl: "http://api.test/v1",
    fetch: async (input) => {
      const request = input as Request;
      const path = request.url.replace("http://api.test/v1", "");
      sent.push(`${request.method} ${path} ${await request.text()}`.trim());
      return status === 204 ? new Response(null, { status }) : Response.json(body, { status });
    },
  });

it("has the secret of a teen's link in no address", async () => {
  const sent: string[] = [];
  const api = client(sent);
  await api.guardians();
  await api.createGuardianLink();
  expect(await api.guardianLink()).toBeNull();
  await api.previewTeen("secret");
  await api.confirmTeen({ token: "secret", relationship: "parent", statement: "1" });
  await api.teenEmergencyCard("a");
  const ends = client(sent, 204);
  await ends.endGuardianLink();
  await ends.seeGuardianNotices();
  await ends.stopBeingGuardian("a");
  expect(sent).toEqual([
    "GET /guardians",
    "POST /guardians/invite",
    "GET /guardians/invite",
    'POST /guardians/preview {"token":"secret"}',
    'POST /guardians/confirm {"token":"secret","relationship":"parent","statement":"1"}',
    "GET /guardians/a/emergency-card",
    "DELETE /guardians/invite",
    "DELETE /guardians/notices",
    "DELETE /guardians/a",
  ]);
});

it("knows why a confirmation was refused, and nothing that the API does not say", async () => {
  const problem = (status: number, error: string) =>
    client([], status, { error })
      .previewTeen("secret")
      .then(() => null, guardianProblem);
  expect(await problem(404, "link_over")).toBe("link_over");
  expect(await problem(409, "too_many_teens")).toBe("too_many_teens");
  expect(await problem(409, "something_else")).toBeNull();
  expect(await problem(400, "link_over")).toBeNull();
});

it("knows a teen by the date of birth, in every state of the account", () => {
  const born = (years: number) =>
    new Date(Date.now() - (years * 365.25 + 30) * 86_400_000).toISOString();
  const person = (dateOfBirth: string | null, accountState = "ready") =>
    ({ dateOfBirth, accountState, timezone: "America/New_York" }) as Me;
  expect(isTeen(person(born(15)))).toBe(true);
  expect(isTeen(person(born(15), "needs_guardian"))).toBe(true);
  expect(isTeen(person(born(12)))).toBe(false);
  expect(isTeen(person(born(18)))).toBe(false);
  expect(isTeen(person(null, "needs_details"))).toBe(false);
});
