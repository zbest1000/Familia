// Every area of the app, in groups and in their order. Each has a feature with its screen, and a test
// says so: one without would have no row.

import type { Place } from "./types";
import type { Kind } from "../ui/Icon";
import type { CopyKey } from "@familia/copy";

export type Area = {
  key: string;
  title: CopyKey;
  about: CopyKey;
  kind: Kind;
  /** Its name alone doesn't say what it is, so `about` stands below it. */
  explains?: boolean;
};

/** Areas that belong together. */
export type Group = { title?: CopyKey; areas: Area[] };

export const AREAS: Record<Place, Group[]> = {
  home: [],
  records: [
    {
      title: "phone.home.group.records",
      areas: [
        area("conditions", "conditions.title", "records.conditions.about"),
        area("medications", "medications.title", "records.medications.about"),
        area("allergies", "allergies.title", "records.allergies.about"),
        area("vaccines", "vaccines.title", "records.vaccines.about"),
        area("visits", "visits.title", "records.visits.about"),
        area("results", "results.title", "records.results.about"),
        area("documents", "nav.documents", "records.documents.about"),
      ],
    },
    {
      title: "phone.home.group.daily",
      areas: [
        { ...area("medications", "doses.title", "doses.about"), key: "doses" },
        area("checkIns", "journal.title", "journal.about"),
        area("measurements", "measurements.title", "measurements.about"),
        { ...area("period", "cycle.title", "cycle.about"), key: "cycle" },
        {
          ...area("weeks", "pregnancy.title", "pregnancy.link.about"),
          key: "pregnancy",
          explains: true,
        },
      ],
    },
    {
      title: "phone.home.group.people",
      areas: [
        area("careTeam", "careTeam.title", "careTeam.about"),
        area("insurance", "insurance.title", "insurance.about"),
        {
          ...area("timeline", "timeline.title", "timeline.about"),
          explains: true,
        },
        area("connect", "connect.title", "connect.link.about"),
        { ...area("packet", "nav.packet", "records.packet.about"), explains: true },
      ],
    },
  ],
  // See AddScreen, which gives the first one and the last ones a look of their own.
  add: [
    { areas: [area("checkIns", "add.checkIn", "add.checkIn.about")] },
    {
      areas: [
        area("conditions", "add.condition", "add.condition.about"),
        {
          ...area("medications", "add.medication", "phone.home.medication.add"),
          explains: true,
        },
        area("allergies", "add.allergy", "add.allergy.about"),
        area("vaccines", "add.vaccine", "add.vaccine.about"),
        area("visits", "add.visit", "add.visit.about"),
        area("results", "add.result", "add.result.about"),
        area("documents", "add.document", "add.document.about"),
        area("insurance", "insurance.add.short", "insurance.add.about"),
      ],
    },
    {
      areas: [
        area("measurements", "measurements.add.short", "measurements.add.about"),
        { ...area("period", "cycle.title", "cycle.about"), key: "cycle" },
      ],
    },
  ],
  me: [
    // See MeScreen: it is a card of its own.
    { areas: [area("emergency", "emergency.title", "emergency.about")] },
    {
      title: "phone.home.group.health",
      areas: [
        { ...area("questions", "health.title", "me.health.about"), key: "health" },
        area("checkups", "checkups.title", "checkups.link"),
        area("reminders", "reminders.title", "reminders.about"),
        // Only on a phone that has them: see glance.ts.
        area("glance", "phone.out.title", "phone.out.about"),
        area("healthApps", "healthApps.title", "healthApps.about"),
        // How it differs from the doctor packet, which its name doesn't say.
        { ...area("doctor", "doctor.title", "doctor.about"), explains: true },
      ],
    },
    {
      title: "phone.home.group.account",
      areas: [
        area("profile", "profile.title", "me.profile.about"),
        // Its name doesn't say that the PIN is there too.
        { ...area("security", "me.security", "secondStep.title"), explains: true },
        area("devices", "me.devices", "me.devices.about"),
        area("privacy", "privacy.title", "me.privacy.about"),
        area("activity", "nav.activity", "me.activity.about"),
        {
          ...area("family", "teen.mine.title", "teen.mine.about"),
          key: "guardian",
        },
      ],
    },
  ],
};

/** With the icon of its kind, which is also its name. */
function area(kind: Kind, title: CopyKey, about: CopyKey): Area {
  return { key: kind, kind, title, about };
}
