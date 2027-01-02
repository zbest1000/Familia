import { FamilyCodeScreen } from "../screens/family/FamilyCodeScreen";
import { FamilyHandOverScreen } from "../screens/family/FamilyHandOverScreen";
import { FamilyJoinScreen } from "../screens/family/FamilyJoinScreen";
import { FamilyNewScreen } from "../screens/family/FamilyNewScreen";
import { FamilyOneScreen } from "../screens/family/FamilyOneScreen";
import { FamilyPersonScreen } from "../screens/family/FamilyPersonScreen";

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
  ],
};
