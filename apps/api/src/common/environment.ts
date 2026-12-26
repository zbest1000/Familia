import { randomBytes } from "node:crypto";

import type { ConfigService } from "@nestjs/config";

const MIN_SECRET_LENGTH = 32;

/**
 * True if unsafe settings must stop the app. Only NODE_ENV=development and
 * NODE_ENV=test are relaxed: anything else, such as "prod" or no value at all,
 * may be a live system with a mistake in its settings.
 */
export function mustBeSafe(config: ConfigService): boolean {
  return !["development", "test"].includes(config.get<string>("NODE_ENV") ?? "");
}

/**
 * A secret from the settings. Example values are too short to pass. In
 * development, one that is not set is random, and changes with each start.
 */
export function secretSetting(config: ConfigService, name: string): string {
  const secret = config.get<string>(name) ?? "";
  if (mustBeSafe(config) && secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `Refusing to start: ${name} must have at least ${MIN_SECRET_LENGTH} characters`,
    );
  }
  return secret || randomBytes(32).toString("hex");
}
