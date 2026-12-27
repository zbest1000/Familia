import { LEGAL } from "@familia/copy";

/**
 * The texts that people agree to on this site. The one about families is not here, because
 * nothing shows it or records an agreement to it yet (see its text in @familia/copy).
 */
export const KINDS = ["terms", "health_data"] as const;
export type Kind = (typeof KINDS)[number];
export type Texts = Record<Kind, { version: string; title: string; body: string[] }>;

const { terms, health_data } = LEGAL;
export const TEXTS = { terms, health_data };

export const isKind = (value: string): value is Kind =>
  (KINDS as readonly string[]).includes(value);
