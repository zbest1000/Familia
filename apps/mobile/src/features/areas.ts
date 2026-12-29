// Every area that the website has, in its order. One without a screen on the phone opens there.

import type { Place } from "./types";
import type { WebsitePage } from "../lib/website";
import type { Kind } from "../ui/Icon";
import type { CopyKey } from "@familia/copy";

export type Area = {
  key: string;
  title: CopyKey;
  about: CopyKey;
  page: WebsitePage;
  kind?: Kind;
};

/** In groups, each in its own frame. */
export const AREAS: Record<Place, Area[][]> = {
  home: [],
  records: [
    [
      area("conditions", "conditions.title", "records.conditions.about", "/records/conditions"),
      area("medications", "medications.title", "records.medications.about", "/records/medications"),
      area("allergies", "allergies.title", "records.allergies.about", "/records/allergies"),
      area("vaccines", "vaccines.title", "records.vaccines.about", "/records/vaccines"),
      area("visits", "visits.title", "records.visits.about", "/records/visits"),
      area("results", "results.title", "records.results.about", "/records/results"),
      area("measurements", "measurements.title", "measurements.about", "/records/measurements"),
      area("checkIns", "journal.title", "journal.about", "/records/check-ins"),
      area("documents", "nav.documents", "records.documents.about", "/records/documents"),
    ],
    [
      area("careTeam", "careTeam.title", "careTeam.about", "/records/care-team"),
      area("insurance", "insurance.title", "insurance.about", "/records/insurance"),
    ],
    [
      plain("timeline", "timeline.title", "timeline.about", "/records/timeline"),
      plain("doses", "doses.title", "doses.about", "/records/doses"),
      plain("connect", "connect.title", "connect.link.about", "/records/connect"),
      plain("packet", "nav.packet", "records.packet.about", "/packet"),
    ],
  ],
  add: [
    [area("checkIns", "add.checkIn", "add.checkIn.about", "/checkin")],
    [
      area("conditions", "add.condition", "add.condition.about", "/records/conditions/new"),
      area("medications", "add.medication", "add.medication.about", "/records/medications/new"),
      area("allergies", "add.allergy", "add.allergy.about", "/records/allergies/new"),
      area("vaccines", "add.vaccine", "add.vaccine.about", "/records/vaccines/new"),
      area("visits", "add.visit", "add.visit.about", "/records/visits/new"),
      area("results", "add.result", "add.result.about", "/records/results/new"),
      area(
        "measurements",
        "measurements.add.short",
        "measurements.add.about",
        "/records/measurements/new",
      ),
      area("documents", "add.document", "add.document.about", "/records/documents"),
      area("insurance", "insurance.add.short", "insurance.add.about", "/records/insurance/new"),
    ],
    [plain("cycle", "cycle.title", "cycle.about", "/cycle")],
  ],
  me: [
    [
      plain("profile", "profile.title", "me.profile.about", "/me/profile"),
      plain("health", "health.title", "me.health.about", "/me/health"),
      plain("checkups", "checkups.title", "checkups.link", "/me/checkups"),
      plain("cycle", "cycle.title", "cycle.about", "/cycle"),
      plain("pregnancy", "pregnancy.title", "pregnancy.link.about", "/me/weeks"),
      plain("emergency", "emergency.title", "emergency.about", "/me/emergency"),
      plain("reminders", "reminders.title", "reminders.about", "/me/reminders"),
    ],
    [
      plain("doctor", "doctor.title", "doctor.about", "/me/doctor"),
      plain("guardian", "teen.mine.title", "teen.mine.about", "/me/guardian"),
    ],
    [
      plain("privacy", "privacy.title", "me.privacy.about", "/me/privacy"),
      plain("security", "me.security", "secondStep.title", "/me/security"),
      plain("devices", "me.devices", "me.devices.about", "/me/sessions"),
      plain("activity", "nav.activity", "me.activity.about", "/audit"),
    ],
  ],
};

/** With the icon of its kind, which is also its name. */
function area(key: Kind, title: CopyKey, about: CopyKey, page: WebsitePage): Area {
  return { key, kind: key, title, about, page };
}

function plain(key: string, title: CopyKey, about: CopyKey, page: WebsitePage): Area {
  return { key, title, about, page };
}
