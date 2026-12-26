import { mustBeSafe } from "./environment";

import type { ConfigService } from "@nestjs/config";

const LOCAL = "http://localhost:3001,http://127.0.0.1:3001";

/**
 * Where the web app is served, from WEB_ORIGINS: a comma-separated list. Used for
 * CORS and for the check on requests that carry the session cookie.
 */
export function webOrigins(config: ConfigService): string[] {
  const setting = config.get<string>("WEB_ORIGINS") || (mustBeSafe(config) ? "" : LOCAL);
  const origins = setting
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (origins.length === 0) {
    throw new Error("Refusing to start: WEB_ORIGINS must name the web app's address");
  }
  for (const origin of origins) {
    // Browsers send exactly this form. Anything else would never match.
    if (!URL.canParse(origin) || new URL(origin).origin !== origin) {
      throw new Error(
        "Refusing to start: WEB_ORIGINS must list addresses like https://app.example.com, " +
          "with no path or final slash",
      );
    }
  }
  return origins;
}
