import { DoctorCode, DoctorNotes, DoctorShareInput, plainDoctorCode } from "@familia/domain";
import { z } from "zod";

import { NewVisitDto } from "../health-records/dto";

export const NewShareDto = DoctorShareInput;
export type NewShareDto = z.output<typeof NewShareDto>;

/** The link's token as we make it, 32 random bytes, and the code as somebody typed it. */
const secret = {
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code: z.string().max(20).transform(plainDoctorCode).pipe(DoctorCode),
};
export type Secret = { token: string; code: string };

export const OpenShareDto = z.strictObject(secret);

/** What can't become a record later is refused now, while the doctor can still correct it. */
export const LeaveNotesDto = DoctorNotes.extend(secret).superRefine(({ items }, ctx) => {
  for (const [place, item] of items.entries()) {
    if (item.kind !== "appointment") continue;
    const { startTime, startTimePrecision } = item;
    const visit = { type: item.visitType, status: "planned", startTime, startTimePrecision };
    if (!NewVisitDto.safeParse(visit).success) {
      ctx.addIssue({
        code: "custom",
        path: ["items", place, "startTime"],
        message: "does not match its precision",
      });
    }
  }
});
export type LeaveNotesDto = z.output<typeof LeaveNotesDto>;

export const AcceptNoteDto = z.strictObject({
  /** The person's own choice for the new record. A note has none. */
  sensitive: z.boolean().default(false),
});
