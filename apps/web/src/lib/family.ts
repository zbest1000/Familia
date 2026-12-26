import { familyEnabled } from "@familia/domain";

/**
 * Whether family features are on. For the server only: the browser has no
 * settings, so a page gets it from its layout, through useSession().
 */
export const familyOn = (env: NodeJS.ProcessEnv = process.env) => familyEnabled(env.FAMILY_ENABLED);
