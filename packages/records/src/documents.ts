// What a list and the page of a document say about it.

import { missingText, t } from "@familia/copy";
import { type DocumentKind, looksSensitive } from "@familia/domain";

import type { CopyKey } from "@familia/copy";
import type { StoredDocument } from "@familia/sdk";

/** What the person can choose. */
export const DOCUMENT_KINDS = [
  "lab_report",
  "imaging_report",
  "discharge_summary",
  "prescription",
  "insurance",
  "dental",
  "vision",
  "mental_health",
  "generic_medical",
] as const;

/** What the API stores when the person chose none, and for "Other, or not sure". */
const NO_KIND = "generic_medical";

/** The API marks every document of this kind as highly sensitive, whatever is sent. */
export const ALWAYS_SENSITIVE = "mental_health";

const STATES: Record<string, CopyKey> = {
  uploaded: "insurance.photo.notRead",
  review_pending: "vault.state.read",
  review_accepted: "vault.state.accepted",
  review_rejected: "vault.state.rejected",
  extraction_unavailable: "vault.state.unreadable",
};

/** The same, when a part of the text was not read. */
const PARTLY: Record<string, CopyKey> = {
  review_pending: "vault.state.partlyRead",
  review_accepted: "vault.state.partlyAccepted",
  review_rejected: "vault.state.partlyRejected",
};

/** What was read, and what is missing if that is known. */
export function readingOf(doc: StoredDocument): { state: string; isPartial: boolean } {
  const missing = missingText(doc);
  const partly = PARTLY[doc.extractionState];
  if (missing && partly) return { state: `${t("en", partly)} · ${missing}`, isPartial: true };
  const state = t("en", STATES[doc.extractionState] ?? "vault.state.unread");
  return { state, isPartial: false };
}

/** How large it is, and what file: "1.2 MB PDF". */
export function fileOf({ sizeBytes, contentType }: StoredDocument): string {
  const kb = Math.round(sizeBytes / 1024);
  const mb = (sizeBytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "");
  const size = kb < 1 ? t("en", "vault.lessThanOneKb") : kb < 1024 ? `${kb} KB` : `${mb} MB`;
  const pdf = contentType === "application/pdf";
  const image = contentType.startsWith("image/");
  return `${size} ${t("en", pdf ? "vault.type.pdf" : image ? "vault.type.image" : "vault.type.file")}`;
}

/** Null if they didn't say. */
export const kindOf = ({ kind }: StoredDocument): string | null =>
  kind === NO_KIND ? null : t("en", `vault.kind.${kind as DocumentKind}`);

export type DocumentForm<F extends { name: string }> = {
  /** On the website a `File`, and on a phone what was picked. */
  file: F | null;
  kind: string;
  title: string;
  sensitive: boolean;
  /** They have used the switch, so the word list has nothing more to say. */
  chosen: boolean;
};

export const NO_DOCUMENT: DocumentForm<never> = {
  file: null,
  kind: "",
  title: "",
  sensitive: false,
  chosen: false,
};

/** Without a title, the name of the file becomes one. */
export function documentSwitch({
  file,
  kind,
  title,
  sensitive,
  chosen,
}: DocumentForm<{ name: string }>): { on: boolean; suggested: boolean; isFixed: boolean } {
  if (kind === ALWAYS_SENSITIVE) return { on: true, suggested: false, isFixed: true };
  if (chosen) return { on: sensitive, suggested: false, isFixed: false };
  const suggested = looksSensitive(title.trim() || file?.name);
  return { on: suggested, suggested, isFixed: false };
}
