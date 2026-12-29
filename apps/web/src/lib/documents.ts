// What a list and the page of a document say about it. The phone app says the same.

import type { DocumentForm as FormWith } from "@familia/records";
import type { Route } from "next";

export { DOCUMENT_KINDS, documentSwitch, fileOf, kindOf, readingOf } from "@familia/records";

export const DOCUMENTS: Route = "/records/documents";
export const documentPage = (id: string): Route => `/records/documents/${id}`;

export type DocumentForm = FormWith<File>;
