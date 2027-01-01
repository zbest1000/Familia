// Every area that the website has, in groups. One without a screen on the phone opens there, and
// stands at the end of its group.

import type { Place } from "./types";
import type { WebsitePage } from "../lib/website";
import type { Kind } from "../ui/Icon";
import type { CopyKey } from "@familia/copy";

export type Area = {
  key: string;
  title: CopyKey;
  about: CopyKey;
  /** Where the website has it. Null for what is only on the phone: then it needs a feature. */
  page: WebsitePage | null;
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
        area("conditions", "conditions.title", "records.conditions.about", "/records/conditions"),
        area(
          "medications",
          "medications.title",
          "records.medications.about",
          "/records/medications",
        ),
        area("allergies", "allergies.title", "records.allergies.about", "/records/allergies"),
        area("vaccines", "vaccines.title", "records.vaccines.about", "/records/vaccines"),
        area("visits", "visits.title", "records.visits.about", "/records/visits"),
        area("results", "results.title", "records.results.about", "/records/results"),
        area("documents", "nav.documents", "records.documents.about", "/records/documents"),
      ],
    },
    {
      title: "phone.home.group.daily",
      areas: [
        { ...area("medications", "doses.title", "doses.about", "/records/doses"), key: "doses" },
        area("checkIns", "journal.title", "journal.about", "/records/check-ins"),
        area("measurements", "measurements.title", "measurements.about", "/records/measurements"),
        { ...area("period", "cycle.title", "cycle.about", "/cycle"), key: "cycle" },
        {
          ...area("weeks", "pregnancy.title", "pregnancy.link.about", "/me/weeks"),
          key: "pregnancy",
          explains: true,
        },
      ],
    },
    {
      title: "phone.home.group.people",
      areas: [
        area("careTeam", "careTeam.title", "careTeam.about", "/records/care-team"),
        area("insurance", "insurance.title", "insurance.about", "/records/insurance"),
        {
          ...area("timeline", "timeline.title", "timeline.about", "/records/timeline"),
          explains: true,
        },
        area("connect", "connect.title", "connect.link.about", "/records/connect"),
        { ...area("packet", "nav.packet", "records.packet.about", "/packet"), explains: true },
      ],
    },
  ],
  // See AddScreen, which gives the first one and the last ones a look of their own.
  add: [
    { areas: [area("checkIns", "add.checkIn", "add.checkIn.about", "/checkin")] },
    {
      areas: [
        area("conditions", "add.condition", "add.condition.about", "/records/conditions/new"),
        {
          ...area(
            "medications",
            "add.medication",
            "phone.home.medication.add",
            "/records/medications/new",
          ),
          explains: true,
        },
        area("allergies", "add.allergy", "add.allergy.about", "/records/allergies/new"),
        area("vaccines", "add.vaccine", "add.vaccine.about", "/records/vaccines/new"),
        area("visits", "add.visit", "add.visit.about", "/records/visits/new"),
        area("results", "add.result", "add.result.about", "/records/results/new"),
        area("documents", "add.document", "add.document.about", "/records/documents"),
        area(
          "insurance",
          "insurance.add.short",
          // Not the photo of the card, which is only on the website.
          "phone.home.insurance.add",
          "/records/insurance/new",
        ),
      ],
    },
    {
      areas: [
        area(
          "measurements",
          "measurements.add.short",
          "measurements.add.about",
          "/records/measurements/new",
        ),
        { ...area("period", "cycle.title", "cycle.about", "/cycle"), key: "cycle" },
      ],
    },
  ],
  me: [
    // See MeScreen: it is a card of its own.
    { areas: [area("emergency", "emergency.title", "emergency.about", "/me/emergency")] },
    {
      title: "phone.home.group.health",
      areas: [
        { ...area("questions", "health.title", "me.health.about", "/me/health"), key: "health" },
        area("checkups", "checkups.title", "checkups.link", "/me/checkups"),
        area("reminders", "reminders.title", "reminders.about", "/me/reminders"),
        // Only on a phone that has them: see glance.ts.
        area("glance", "phone.out.title", "phone.out.about", null),
        area("healthApps", "healthApps.title", "healthApps.about", null),
        // How it differs from the doctor packet, which its name doesn't say.
        { ...area("doctor", "doctor.title", "doctor.about", "/me/doctor"), explains: true },
      ],
    },
    {
      title: "phone.home.group.account",
      areas: [
        area("profile", "profile.title", "me.profile.about", "/me/profile"),
        // Its name doesn't say that the PIN is there too.
        { ...area("security", "me.security", "secondStep.title", "/me/security"), explains: true },
        area("devices", "me.devices", "me.devices.about", "/me/sessions"),
        area("privacy", "privacy.title", "me.privacy.about", "/me/privacy"),
        area("activity", "nav.activity", "me.activity.about", "/audit"),
        {
          ...area("family", "teen.mine.title", "teen.mine.about", "/me/guardian"),
          key: "guardian",
        },
      ],
    },
  ],
};

/** With the icon of its kind, which is also its name. */
function area(kind: Kind, title: CopyKey, about: CopyKey, page: WebsitePage | null): Area {
  return { key: kind, kind, title, about, page };
}
