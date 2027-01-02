import { recordRoutes } from "../records/routes";
import { AskLaterScreen } from "../screens/lock/AskLaterScreen";
import { ChangePinScreen } from "../screens/lock/ChangePinScreen";
import { QuickOpenScreen } from "../screens/lock/QuickOpenScreen";
import { ActivityScreen } from "../screens/me/ActivityScreen";
import { AgreedTextScreen } from "../screens/me/AgreedTextScreen";
import {
  CareTeamEditScreen,
  CareTeamMemberScreen,
  CareTeamScreen,
} from "../screens/me/CareTeamScreens";
import { CheckupsScreen } from "../screens/me/CheckupsScreen";
import { DevicesScreen } from "../screens/me/DevicesScreen";
import { EmergencyCodeScreen } from "../screens/me/EmergencyCodeScreen";
import { EmergencyEditScreen } from "../screens/me/EmergencyEditScreen";
import { EmergencyScreen } from "../screens/me/EmergencyScreen";
import { HealthScreen } from "../screens/me/HealthScreen";
import {
  InsuranceCardScreen,
  InsuranceEditScreen,
  InsuranceScreen,
} from "../screens/me/InsuranceScreens";
import { PrivacyScreen } from "../screens/me/PrivacyScreen";
import { ProfileScreen } from "../screens/me/ProfileScreen";
import { ResultScreen, ResultsScreen } from "../screens/me/ResultsScreens";
import { SecurityScreen } from "../screens/me/SecurityScreen";
import { TimelineScreen } from "../screens/me/TimelineScreen";
import { EditRecordScreen } from "../screens/RecordScreens";
import { GuardianConfirmScreen } from "../screens/teen/GuardianConfirmScreen";
import { GuardianScreen } from "../screens/teen/GuardianScreen";

import type { Feature } from "./types";

// ─── Me ─────────────────────────────────────────

export const profile: Feature = {
  key: "profile",
  place: "me",
  title: "profile.title",
  route: "Profile",
  screen: ProfileScreen,
};
export const health: Feature = {
  key: "health",
  place: "me",
  title: "health.title",
  route: "Health",
  screen: HealthScreen,
};
export const checkups: Feature = {
  key: "checkups",
  place: "me",
  title: "checkups.title",
  route: "Checkups",
  screen: CheckupsScreen,
};
export const emergency: Feature = {
  key: "emergency",
  place: "me",
  title: "emergency.title",
  route: "Emergency",
  screen: EmergencyScreen,
  more: [
    { route: "EmergencyEdit", title: "emergency.edit.title", screen: EmergencyEditScreen },
    { route: "EmergencyCode", title: "emergency.code.title", screen: EmergencyCodeScreen },
  ],
};
export const privacy: Feature = {
  key: "privacy",
  place: "me",
  title: "phone.ui.agreed",
  route: "Privacy",
  screen: PrivacyScreen,
  // It says the name of the text in place of this title.
  more: [{ route: "AgreedText", title: "phone.ui.agreed", screen: AgreedTextScreen }],
};
export const security: Feature = {
  key: "security",
  place: "me",
  title: "me.security",
  about: "phone.lock.me.about",
  route: "Security",
  screen: SecurityScreen,
  more: [
    { route: "ChangePin", title: "phone.lock.me.change", screen: ChangePinScreen },
    { route: "QuickOpen", title: "phone.lock.title", screen: QuickOpenScreen },
    { route: "AskLater", title: "phone.lock.title", screen: AskLaterScreen },
  ],
};
export const devices: Feature = {
  key: "devices",
  place: "me",
  title: "me.devices",
  route: "Devices",
  screen: DevicesScreen,
};
export const activity: Feature = {
  key: "activity",
  place: "me",
  title: "nav.activity",
  route: "Activity",
  screen: ActivityScreen,
};

/** Never give a link of a teen or its secret to one of these in the `params`. */
export const guardian: Feature = {
  key: "guardian",
  place: "me",
  title: "teen.mine.title",
  route: "Guardian",
  screen: GuardianScreen,
  more: [{ route: "GuardianConfirm", title: "teen.confirm.title", screen: GuardianConfirmScreen }],
};

// ─── Records ────────────────────────────────────

export const careTeam: Feature = {
  key: "careTeam",
  place: "records",
  title: "careTeam.title",
  kind: "careTeam",
  route: "CareTeam",
  screen: CareTeamScreen,
  more: [
    { route: "CareTeamMember", title: "careTeam.one", screen: CareTeamMemberScreen },
    { route: "CareTeamEdit", title: "careTeam.title", screen: CareTeamEditScreen },
  ],
};
export const insurance: Feature = {
  key: "insurance",
  place: "records",
  title: "insurance.title",
  kind: "insurance",
  route: "Insurance",
  screen: InsuranceScreen,
  more: [
    { route: "InsuranceCard", title: "insurance.card", screen: InsuranceCardScreen },
    { route: "InsuranceEdit", title: "insurance.title", screen: InsuranceEditScreen },
  ],
};
export const addInsurance: Feature = {
  key: "insurance",
  place: "add",
  title: "insurance.add.short",
  route: "AddInsurance",
  screen: InsuranceEditScreen,
  // So that the screen always has some.
  params: {},
};
export const results: Feature = {
  key: "results",
  place: "records",
  title: "results.title",
  kind: "results",
  // As every other kind of record, so that the forms in records.ts lead here.
  route: recordRoutes("results").list,
  screen: ResultsScreen,
  more: [
    { route: recordRoutes("results").one, title: "results.one", screen: ResultScreen },
    { route: recordRoutes("results").edit, title: "results.edit", screen: EditRecordScreen },
  ],
};
export const timeline: Feature = {
  key: "timeline",
  place: "records",
  title: "timeline.title",
  route: "Timeline",
  screen: TimelineScreen,
};
