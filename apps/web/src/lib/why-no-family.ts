import { t } from "@familia/copy";
import { WHY_NO_FAMILY } from "@familia/records";
import { familyProblem } from "@familia/sdk";

import { whyNotSaved } from "@/lib/why-failed";

/** Why the API refused something about a family, or else `otherwise`. */
export async function whyNoFamily(err: unknown, otherwise: string): Promise<string> {
  const problem = await familyProblem(err);
  // eslint-disable-next-line security/detect-object-injection -- one of a few names
  return problem ? t("en", WHY_NO_FAMILY[problem]) : whyNotSaved(err, otherwise);
}
