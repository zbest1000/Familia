import { supportEmail } from "@familia/domain";

/**
 * Where people write for help. For the server only, as in lib/family.ts. Only a server
 * for development starts without it (check-settings.ts), and then there is none.
 */
export const supportAddress = (env: NodeJS.ProcessEnv = process.env) =>
  env.SUPPORT_EMAIL ? supportEmail(env.SUPPORT_EMAIL) : null;
