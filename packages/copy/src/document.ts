import { t } from "./index.js";

/**
 * What was not read of a document, for beside its state. Null if nothing is missing, or
 * if it is not known, as for documents that were read before the pages were counted.
 */
export function missingText(document: {
  /** How many pages were read completely. They are not always the first ones. */
  pagesRead: number | null;
  pageCount: number | null;
  isTextCut: boolean | null;
}): string | null {
  const { pagesRead: read, pageCount: total, isTextCut } = document;
  const parts = [
    read !== null && total !== null && read < total ? pages(read, total) : null,
    isTextCut ? t("en", "vault.tooLong") : null,
  ];
  return parts.filter(Boolean).join(" · ") || null;
}

function pages(read: number, total: number): string {
  if (total === 1) return t("en", "vault.onlyPageNotRead");
  return t("en", read === 0 ? "vault.noPageRead" : "vault.pagesRead", { read, total });
}
