import { expect, it } from "vitest";

import { FamiliaClient } from "../src/index.js";

/** A client whose requests all get this status, and the methods that it sent. */
function failing(status: number) {
  const sent: string[] = [];
  const client = new FamiliaClient({
    baseUrl: "http://api.test",
    retry: 1,
    fetch: async (input) => {
      sent.push((input as Request).method);
      return new Response(null, { status });
    },
  });
  return { client, sent };
}

// The API may have done it before the answer was lost. A second try would then say that
// there is nothing to leave or remove.
it.each([500, 502, 503, 504])(
  "sends what changes something once, also after a %i",
  async (status) => {
    const { client, sent } = failing(status);
    await expect(client.leaveFamily("f")).rejects.toThrow();
    await expect(client.createFamilyLink("f")).rejects.toThrow();
    await expect(client.changeAccount({ firstName: "Ada" })).rejects.toThrow();
    expect(sent).toEqual(["DELETE", "POST", "PATCH"]);
  },
);

it("tries again to read", async () => {
  const { client, sent } = failing(502);
  await expect(client.listFamilies()).rejects.toThrow();
  expect(sent).toEqual(["GET", "GET"]);
});

// Safe to repeat, and the phone forgets its tokens whatever the answer: without a second try,
// the session would stay open on the server.
it.each(["signout", "webSignout", "forgetSignup"] as const)("tries %s again", async (method) => {
  const { client, sent } = failing(502);
  await expect(client[method]()).rejects.toThrow();
  expect(sent).toEqual(["DELETE", "DELETE"]);
});
