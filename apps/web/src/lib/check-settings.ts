import { refuseDrafts } from "@familia/copy";
import { supportEmail, testersOnly } from "@familia/domain";

import { proxySettings } from "@/lib/api-proxy";
import { familyOn } from "@/lib/family";
import { requestProof } from "@/lib/request-proof";

/** The same as in the API, in apps/api/src/common/environment.ts. */
function checkPublicSettings(env: NodeJS.ProcessEnv = process.env): void {
  const mustBeSafe = !["development", "test"].includes(env.NODE_ENV ?? "");
  const testers = testersOnly(env.TESTERS_ONLY);
  if (env.SUPPORT_EMAIL || mustBeSafe) supportEmail(env.SUPPORT_EMAIL);
  if (mustBeSafe) refuseDrafts({ testersOnly: testers });
}

/**
 * Stops the server if a setting is missing or wrong. Next.js only logs an error
 * that is thrown at startup, and would then answer every request with a 500.
 */
export function stopWithoutSettings(): void {
  try {
    proxySettings();
    familyOn();
    checkPublicSettings();
    if (!requestProof()) {
      throw new Error("Refusing to start: run Node.js with --import ./preload.mjs");
    }
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}
