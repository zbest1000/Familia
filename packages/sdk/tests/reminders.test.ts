import { expect, it } from "vitest";

import { FamiliaClient, reminderProblem } from "../src/index.js";

import type { ReminderInput } from "@familia/domain";

const walk: ReminderInput = {
  kind: "walk",
  text: null,
  schedule: { kind: "times", times: ["08:00"], weekdays: [1] },
  isOn: true,
  byEmail: false,
};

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
  await client.getReminders();
  await client.getReminders(timeZone);
  await client.getReminderPlan({ timeZone, days: 3, onceDays: 365 });
  await client.addReminder({ draftId: "d", timeZone, reminder: walk });
  await client.changeReminder("a", { isOn: false });
  await client.deleteReminder("a");
  await client.switchAutomaticReminder({ kind: "dose", timeZone, isOn: true });
  await client.changeReminderSettings({ emails: false });
  expect(sent).toEqual([
    "GET reminders ",
    "GET reminders?timeZone=Europe%2FBerlin ",
    "GET reminders/plan?timeZone=Europe%2FBerlin&days=3&onceDays=365 ",
    `POST reminders ${JSON.stringify({ draftId: "d", timeZone, reminder: walk })}`,
    'PATCH reminders/a {"isOn":false}',
    "DELETE reminders/a ",
    'PATCH reminders/automatic {"kind":"dose","timeZone":"Europe/Berlin","isOn":true}',
    'PATCH reminders/settings {"emails":false}',
  ]);
});

it("says why one was not added", async () => {
  const why = async (status: number, error: string) => {
    const client = new FamiliaClient({
      baseUrl: "http://api.test/v1",
      fetch: async () => Response.json({ error }, { status }),
    });
    const input = { draftId: "d", timeZone: "UTC", reminder: walk };
    return client.addReminder(input).then(() => "added", reminderProblem);
  };
  expect(await why(409, "too_many")).toBe("too_many");
  expect(await why(409, "already_saved")).toBe("already_saved");
  expect(await why(409, "zebra")).toBeNull();
  expect(await why(400, "too_many")).toBeNull();
});
