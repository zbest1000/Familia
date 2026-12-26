import type { ConfigService } from "@nestjs/config";

/**
 * True if unsafe settings must stop the app. Only NODE_ENV=development and
 * NODE_ENV=test are relaxed: anything else, such as "prod" or no value at all,
 * may be a live system with a mistake in its settings.
 */
export function mustBeSafe(config: ConfigService): boolean {
  return !["development", "test"].includes(config.get<string>("NODE_ENV") ?? "");
}
