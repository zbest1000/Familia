// Typed copy library. All user-facing strings live here.
// Translations live in src/<locale>.ts. The default locale is en.
// See docs/04_VOICE_AND_TONE.md for principles.

import { APP_NAME, APP_NAME_IN_FILES } from "./app-name.js";
import { en } from "./en.js";

export type Locale = "en";
export type CopyKey = keyof typeof en;
export type CopyDict = typeof en;

const DICTIONARIES: Record<Locale, CopyDict> = { en };

export function getCopy(locale: Locale = "en"): CopyDict {
  return DICTIONARIES[locale];
}

export function t(locale: Locale, key: CopyKey, vars?: Record<string, string | number>): string {
  const dict = DICTIONARIES[locale];
  const tmpl: string = dict[key];
  if (!vars) return tmpl;
  return Object.entries(vars).reduce<string>(
    (acc, [k, v]) => acc.replace(new RegExp(`\\{${k}\\}`, "g"), () => String(v)),
    tmpl,
  );
}

export { APP_NAME, APP_NAME_IN_FILES, en };
export { missingText } from "./document.js";
export { doseOf } from "./dose.js";
export {
  BLOCK_LIMITS,
  type ConsentKind,
  countingVersions,
  currentConsents,
  hasDrafts,
  LEGAL,
  refuseDrafts,
  WAS_MEMBER_NOTE,
  VERSIONS,
  WITHDRAWING,
  WITHDRAWING_ENDS_FAMILIES,
  WITHDRAWING_NAME_AND_AGE,
} from "./legal.js";
