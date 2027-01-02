import { AlertNewScreen } from "../screens/family/AlertNewScreen";
import { BlockedScreen } from "../screens/family/BlockedScreen";
import { FamilyCodeScreen } from "../screens/family/FamilyCodeScreen";
import { FamilyHandOverScreen } from "../screens/family/FamilyHandOverScreen";
import { FamilyJoinScreen } from "../screens/family/FamilyJoinScreen";
import { FamilyNewScreen } from "../screens/family/FamilyNewScreen";
import { FamilyOneScreen } from "../screens/family/FamilyOneScreen";
import { FamilyPersonScreen } from "../screens/family/FamilyPersonScreen";
import { FamilyRelatedScreen } from "../screens/family/FamilyRelatedScreen";
import { FamilyTreeScreen } from "../screens/family/FamilyTreeScreen";
import { InboxScreen } from "../screens/family/InboxScreen";
import { FamilySharingScreen } from "../screens/family/sharing/FamilySharingScreen";
import {
  FamilySharedScreen,
  SharedFromScreen,
  SharePreviewScreen,
} from "../screens/family/sharing/SharedScreens";
import {
  ShareWithFamilyScreen,
  ShareWithPersonScreen,
} from "../screens/family/sharing/ShareScreens";

import type { Feature } from "./types";

/**
 * All that the Family tab leads to. No list has a row for it, so there is no way to any of it where
 * the server has no families. Never give a link or its secret to one of these in the `params`.
 */
export const family: Feature = {
  key: "family",
  place: [],
  title: "family.new.title",
  route: "FamilyNew",
  screen: FamilyNewScreen,
  more: [
    { route: "FamilyJoin", title: "join.title", screen: FamilyJoinScreen },
    { route: "FamilyOne", title: "family.one.title", screen: FamilyOneScreen },
    { route: "FamilyPerson", title: "phone.family.person", screen: FamilyPersonScreen },
    { route: "FamilyHandOver", title: "family.handOver", screen: FamilyHandOverScreen },
    { route: "FamilyCode", title: "family.link.code", screen: FamilyCodeScreen },
    { route: "FamilySharing", title: "sharing.title", screen: FamilySharingScreen },
    { route: "ShareWithFamily", title: "sharing.families", screen: ShareWithFamilyScreen },
    { route: "ShareWithPerson", title: "sharing.people", screen: ShareWithPersonScreen },
    { route: "SharePreview", title: "phone.family.preview", screen: SharePreviewScreen },
    { route: "FamilyShared", title: "shared.title", screen: FamilySharedScreen },
    { route: "SharedFrom", title: "phone.family.sharedFrom", screen: SharedFromScreen },
    { route: "FamilyRelated", title: "phone.family.related", screen: FamilyRelatedScreen },
    { route: "FamilyTree", title: "familyTree.title", screen: FamilyTreeScreen },
    { route: "Blocked", title: "blocked.title", screen: BlockedScreen },
    { route: "AlertNew", title: "family.alert.open", screen: AlertNewScreen },
    { route: "Inbox", title: "nav.inbox", screen: InboxScreen },
  ],
};
