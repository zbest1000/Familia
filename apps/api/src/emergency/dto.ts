import { EmergencyCardInput, EmergencyChoice } from "@familia/domain";
import { z } from "zod";

export const SaveCardDto = EmergencyCardInput;
export const PreviewDto = z.strictObject({ choice: EmergencyChoice });
/** As we make them: 32 random bytes. */
const Token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const OpenDto = z.strictObject({ token: Token });
/** `withName`: whether the person wants their first name on the card. */
export const WalletDto = z.strictObject({ token: Token, withName: z.boolean() });
