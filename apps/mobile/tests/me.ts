// What the tests of the Me area share: an account with all its details, and an API that says no.

import { FamiliaClient } from "@familia/sdk";

import type { ReadyMe } from "../src/lib/signed-in";

export const DETAILS = {
  dateOfBirth: "1985-05-01T00:00:00.000Z",
  preferredUnits: "metric",
  sexAtBirth: null,
  genderIdentity: null,
  genderDeclined: false,
  consents: [],
} as unknown as Partial<ReadyMe>;

/** Fails as the client of the API does when it gets this answer. */
export async function refuse(status: number, body: object = {}): Promise<never> {
  await new FamiliaClient({
    baseUrl: "http://api.example.com",
    retry: 0,
    fetch: async () => Response.json(body, { status }),
  }).me();
  throw new Error("it should have failed");
}
export const offline = async (): Promise<never> => {
  throw new TypeError("Network request failed");
};
