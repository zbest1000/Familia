import { t } from "@familia/copy";

import { api } from "../../lib/api";
import { useLoad, type Loaded } from "../../lib/use-load";

import type { CycleCalendar } from "@familia/domain";

export const useCycle = (): Loaded<CycleCalendar> =>
  useLoad(() => api.getCycle(), t("en", "cycle.loadFailed"));
