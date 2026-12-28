import { randomBytes } from "node:crypto";

import { refuseDrafts } from "@familia/copy";
import { assertFieldKeys } from "@familia/crypto";
import { openCountries, supportEmail, testersOnly } from "@familia/domain";
import { mustBeSafe as envMustBeSafe } from "@familia/observability";

import type { ConfigService } from "@nestjs/config";

const MIN_SECRET_LENGTH = 32;

/** Whoever has one of these must not be able to do what another one allows. */
const SECRETS = ["JWT_SECRET", "OTP_SECRET", "WEB_PROXY_SECRET"];

/** True if unsafe settings must stop the app: see @familia/observability. */
export function mustBeSafe(config: ConfigService): boolean {
  return envMustBeSafe({ NODE_ENV: config.get<string>("NODE_ENV") });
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
  const same = SECRETS.find((other) => other !== name && config.get<string>(other) === secret);
  if (mustBeSafe(config) && same) {
    throw new Error(`Refusing to start: ${name} and ${same} must be different`);
  }
  return secret || randomBytes(32).toString("hex");
}

/** A setting that is a whole number, such as a time in seconds: "15m" is refused. */
export function wholeNumberSetting(
  value: string | undefined,
  name: string,
  { otherwise, min, max }: { otherwise: number; min: number; max: number },
): number {
  if (!value) return otherwise;
  const number = Number(value);
  // Written back, it must be the same: not " 900", "0x10" or "9e2".
  if (!Number.isInteger(number) || String(number) !== value || number < min || number > max) {
    throw new Error(`Refusing to start: ${name} must be a whole number from ${min} to ${max}`);
  }
  return number;
}

const LOG_LEVELS = ["trace", "debug", "info", "warn", "error", "fatal", "silent"];

export function logLevelSetting(value: string | undefined): string {
  if (!value) return "info";
  if (LOG_LEVELS.includes(value)) return value;
  throw new Error(`Refusing to start: LOG_LEVEL must be one of ${LOG_LEVELS.join(", ")}`);
}

/**
 * Checks who may use the app, what they agree to, and where they can write for help.
 * Development needs none of these settings, but a mistake in one stops it too.
 */
export function checkPublicSettings(config: ConfigService): void {
  openCountries(config.get<string>("OPEN_COUNTRIES"));
  const testers = testersOnly(config.get<string>("TESTERS_ONLY"));
  const support = config.get<string>("SUPPORT_EMAIL");
  if (support || mustBeSafe(config)) supportEmail(support);
  if (mustBeSafe(config)) refuseDrafts({ testersOnly: testers });
}

/**
 * Checks FIELD_KEYS, with which @familia/crypto encrypts single values. In
 * development, a key that is not set is random, and what it encrypted is lost
 * when this restarts.
 */
export function checkFieldKeys(config: ConfigService): void {
  if (!process.env.FIELD_KEYS && !mustBeSafe(config)) {
    process.env.FIELD_KEYS = `dev:${randomBytes(32).toString("base64")}`;
  }
  try {
    assertFieldKeys();
  } catch (err) {
    throw new Error(`Refusing to start: ${(err as Error).message}`);
  }
}
