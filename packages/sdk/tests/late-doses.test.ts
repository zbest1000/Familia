import { expect, it } from "vitest";

import { FamiliaClient } from "../src/index.js";

import type { LateMark } from "@familia/domain";

it("asks at the right addresses", async () => {
  const sent: string[] = [];
  const client = new FamiliaClient({
    baseUrl: "http://api.test/v1",
    fetch: async (input) => {
      const request = input as Request;
      const body = await request.text();
      sent.push(`${request.method} ${request.url.replace("http://api.test/v1/", "")} ${body}`);
      return Response.json({});
    },
  });
  const timeZone = "Europe/Berlin";
  const mark: LateMark = {
    ...{ id: "a", at: "2027-01-04T08:00", medicationIds: ["m"], state: "taken", timeZone },
  };
  const checkIn = { pain: 0, draftId: "d", answeredAt: "2027-01-04T20:00:00.000Z" };
  await client.getComingDoses(timeZone);
  await client.getComingDoses(timeZone, 1);
  await client.markLateDoses(mark);
  await client.undoLateDoses("a");
  await client.submitCheckIn(checkIn);
  expect(sent).toEqual([
    "GET medication-day/coming?timeZone=Europe%2FBerlin&days=3 ",
    "GET medication-day/coming?timeZone=Europe%2FBerlin&days=1 ",
    `POST medication-day/actions ${JSON.stringify(mark)}`,
    'POST medication-day/actions/undo {"id":"a"}',
    `POST health/check-ins ${JSON.stringify(checkIn)}`,
  ]);
});
