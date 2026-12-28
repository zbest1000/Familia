import { NewCheckup, NewCheckupDate, Uuid } from "@familia/domain";

import type { z } from "zod";

// `draftId`: sent again with the same one, it adds nothing.
export const NewCheckupDto = NewCheckup.extend({ draftId: Uuid });
export type NewCheckupDto = z.infer<typeof NewCheckupDto>;

export const NewCheckupDateDto = NewCheckupDate.extend({ draftId: Uuid });
export type NewCheckupDateDto = z.infer<typeof NewCheckupDateDto>;
