import { describe, expect, it } from "vitest";

import { FamiliaClient, packetProblem } from "../src/index.js";

const answering = (status: number, body: object, headers: Record<string, string> = {}) => {
  const waits: number[] = [];
  const client = new FamiliaClient({
    baseUrl: "http://api.test",
    fetch: () => Promise.resolve(Response.json(body, { status, headers })),
    onTooMany: (seconds) => waits.push(seconds),
  });
  return { client, waits };
};

describe("packetProblem", () => {
  const place = { kind: "condition", id: "1", field: "name", sensitive: true };
  it.each([
    [
      ...[422, { error: "packet_unprintable_text", places: [place] }],
      { is: "unprintable", places: [place] },
    ],
    [409, { error: "packet_choice_changed" }, { is: "choiceChanged" }],
    [422, { error: "packet_too_large" }, { is: "tooLarge" }],
    [413, { error: "too_large" }, { is: "tooLarge" }],
    [429, { error: "too_many_packets" }, { is: "tooMany", seconds: 120 }],
    [429, { message: "ThrottlerException" }, null],
    [500, { error: "internal_error" }, null],
  ] as [number, object, unknown][])("knows %i %j", async (status, body, problem) => {
    const { client } = answering(status, body, { "Retry-After": "120" });
    const err = await client.generateDoctorPacket().catch((e: unknown) => e);
    expect(await packetProblem(err)).toEqual(problem);
  });

  it("is nothing without an answer", async () => {
    expect(await packetProblem(new TypeError("Failed to fetch"))).toBeNull();
  });
});

it("doesn't tell the rest of the app to wait when there were only too many PDFs", async () => {
  const headers = { "Retry-After": "1800" };
  const packets = answering(429, { error: "too_many_packets" }, headers);
  await packets.client.generateDoctorPacket().catch(() => null);
  expect(packets.waits).toEqual([]);
  const requests = answering(429, { message: "ThrottlerException" }, headers);
  await requests.client.generateDoctorPacket().catch(() => null);
  expect(requests.waits).toEqual([1800]);
});
