import { expect, it } from "vitest";

import { connectProblem, FamiliaClient } from "../src/index.js";

it("asks for each step of a connection, with nothing of it in an address", async () => {
  const sent: string[] = [];
  const client = new FamiliaClient({
    baseUrl: "http://api.test/v1",
    fetch: async (input) => {
      const request = input as Request;
      const path = request.url.replace("http://api.test/v1", "");
      sent.push(`${request.method} ${path} ${await request.text()}`.trim());
      return Response.json({});
    },
  });
  await client.listConnections();
  await client.startConnection("lab");
  await client.finishConnection({ state: "s", code: "c" });
  await client.confirmConnectionPerson("a");
  await client.importRecords("a");
  await client.listRecordsToCheck();
  await client.getRecordToCheck("visits", "b");
  await client.confirmRecord("visits", "b", "2026-01-01T00:00:00.000Z");
  await client.disconnect("a");
  expect(sent).toEqual([
    "GET /connections",
    'POST /connections/start {"system":"lab"}',
    'POST /connections/finish {"state":"s","code":"c"}',
    "POST /connections/a/person",
    "POST /connections/a/import",
    "GET /connections/to-check",
    "GET /connections/to-check/visits/b",
    'POST /connections/to-check/visits/b {"ifUpdatedAt":"2026-01-01T00:00:00.000Z"}',
    "DELETE /connections/a",
  ]);
});

it("knows why something was refused, and nothing that the API does not say", async () => {
  const problem = async (status: number, body: unknown) => {
    const fetch = async () => Response.json(body, { status });
    const client = new FamiliaClient({ baseUrl: "http://api.test/v1", fetch });
    return client.importRecords("a").then(() => "none", connectProblem);
  };
  expect(await problem(409, { error: "sign_in_again" })).toBe("sign_in_again");
  expect(await problem(502, { error: "system_unreachable" })).toBe("system_unreachable");
  expect(await problem(502, "Bad gateway")).toBeNull();
  expect(await problem(409, { error: "something_else" })).toBeNull();
  expect(await connectProblem(new Error("offline"))).toBeNull();
});
