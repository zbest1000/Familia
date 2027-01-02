import { ageGroup } from "@familia/domain";

import type { ReadyMe } from "./signed-in";

/**
 * Whether they are one for sure, by the same rules as the API, which refuses anyone else. Never for
 * someone whose date of birth isn't known.
 */
export const isAdult = ({ dateOfBirth, timezone }: ReadyMe): boolean =>
  Boolean(dateOfBirth) && ageGroup(dateOfBirth.slice(0, 10), timezone) === "adult";
