import { Iso8601 } from "@familia/domain";
import { z } from "zod";

import { KIND_NAMES } from "./import-kinds";

export const StartDto = z.object({ system: z.string().min(1).max(40) });

/** What the system gave the browser when it sent the person back. */
export const FinishDto = z.object({
  state: z.string().min(1).max(200),
  code: z.string().min(1).max(4000),
});

export const KindParam = z.enum(KIND_NAMES);

/** Always: a record that changed since it was shown was not checked. */
export const ConfirmDto = z.object({ ifUpdatedAt: Iso8601 });
