import { expect, it } from "vitest";

import { FamiliaClient, haveItemsChanged } from "../src/index.js";

it("never puts whom or what a request about sharing is about in its address", async () => {
  const sent: string[] = [];
  const client = new FamiliaClient({
    baseUrl: "http://api.test/v1",
    fetch: async (input) => {
      const { method, url } = input as Request;
      sent.push(`${method} ${url.replace("http://api.test", "")}`);
      return Response.json([]);
    },
  });
  await client.sharingChoices();
  await client.shareWithFamily({ familyId: "f", kinds: ["visits"], notes: false, people: ["b"] });
  await client.shareWithPerson("b", { kinds: ["visits"], notes: false, items: [] });
  await client.stopSharing();
  await client.sensitiveToShare();
  await client.previewShared("b", "visits");
  await client.sharingViews();
  await client.sharedWithMe();
  await client.readShared("b", "visits");
  expect(sent).toEqual([
    "GET /v1/sharing",
    "PUT /v1/sharing/family",
    "PUT /v1/sharing/person",
    "POST /v1/sharing/stop",
    "GET /v1/sharing/sensitive",
    "POST /v1/sharing/preview",
    "GET /v1/sharing/views",
    "GET /v1/sharing/with-me",
    "POST /v1/sharing/read",
  ]);
});

it("knows when a chosen sensitive record has changed, and only then", async () => {
  let answer = Response.json({});
  const client = new FamiliaClient({ baseUrl: "http://api.test/v1", fetch: async () => answer });
  const refusal = async (status: number, body: unknown) => {
    answer = Response.json(body, { status });
    return haveItemsChanged(await client.shareWithPerson("b", null).catch((err: unknown) => err));
  };
  expect(await refusal(409, { error: "items_changed" })).toBe(true);
  expect(await refusal(409, { error: "changed_since" })).toBe(false);
  expect(await refusal(404, { error: "not_found" })).toBe(false);
});
