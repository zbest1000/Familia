import { countingVersions, LEGAL } from "@familia/copy";

import type { AccountConsent } from "@familia/domain";

/**
 * The texts that people agree to on this site. The one about families is not here, because
 * nothing shows it or records an agreement to it yet (see its text in @familia/copy).
 */
export const KINDS = ["terms", "health_data"] as const;
export type Kind = (typeof KINDS)[number];
type Text = {
  version: string;
  title: string;
  body: string[];
  /** The versions that nobody has to replace with this one. */
  counts: string[];
};
export type Texts = Record<Kind, Text>;

const counts = countingVersions();
export const TEXTS = {
  terms: { ...LEGAL.terms, counts: counts.terms },
  health_data: { ...LEGAL.health_data, counts: counts.health_data },
};

/** Versions are days, so they sort as text. */
export const isNewer = (kind: Kind, texts: Texts, than: Texts) =>
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  texts[kind].version > than[kind].version;

/** The newest texts that the server has. Null if there was no answer. */
export async function newestTexts(): Promise<Texts | null> {
  try {
    const res = await fetch("/legal/newest", { cache: "no-store" });
    return res.ok ? ((await res.json()) as Texts) : null;
  } catch {
    return null;
  }
}

/** Which agreements someone with these `consents` still needs, by these texts. */
export const missingFor = (consents: AccountConsent[], texts: Texts): Kind[] =>
  KINDS.filter(
    (kind) =>
      !consents.some(
        (consent) =>
          consent.kind === kind &&
          !consent.withdrawnAt &&
          // eslint-disable-next-line security/detect-object-injection -- one of two names
          texts[kind].counts.includes(consent.version),
      ),
  );

export const isKind = (value: string): value is Kind =>
  (KINDS as readonly string[]).includes(value);
