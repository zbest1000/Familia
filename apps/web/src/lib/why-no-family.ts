import { type CopyKey, t } from "@familia/copy";
import { familyProblem, type FamilyProblem } from "@familia/sdk";

import { whyNotSaved } from "@/lib/why-failed";

const WHY: Record<FamilyProblem, CopyKey> = {
  text_changed: "family.proposed.textChanged",
  too_many_families: "family.tooMany",
  family_ended: "family.alreadyEnded",
  family_full: "family.full",
  request_declined: "join.declined",
  request_ended: "family.requests.ended",
  creator_must_hand_over: "family.leave.handOverFirst",
  link_not_working: "join.notWorking",
};

/** Why the API refused something about a family, or else `otherwise`. */
export async function whyNoFamily(err: unknown, otherwise: string): Promise<string> {
  const problem = await familyProblem(err);
  // eslint-disable-next-line security/detect-object-injection -- one of a few names
  return problem ? t("en", WHY[problem]) : whyNotSaved(err, otherwise);
}
