import { EmergencyCardInput, EmergencyChoice } from "@familia/domain";
import { z } from "zod";

export const SaveCardDto = EmergencyCardInput;
export const PreviewDto = z.strictObject({ choice: EmergencyChoice });
/** As we make them: 32 random bytes. */
export const OpenDto = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
