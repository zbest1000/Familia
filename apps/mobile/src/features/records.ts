// The health records and the documents: a list, one of them, and the forms.

import { recordRoutes, DOCUMENTS } from "../records/routes";
import { AddDocumentScreen, DocumentListScreen, DocumentScreen } from "../screens/DocumentScreens";
import {
  AddRecordScreen,
  EditRecordScreen,
  RecordListScreen,
  RecordScreen,
} from "../screens/RecordScreens";

import type { Feature } from "./types";
import type { CopyKey } from "@familia/copy";
import type { RecordKind } from "@familia/domain";

/** The list of lab results is in me.ts. */
type Listed = Exclude<RecordKind, "results">;

/** Opened with the kind, and `more` with `{ kind, id }`. See `recordRoutes`. */
const listOf = (kind: Listed): Feature => {
  const { list, one, edit } = recordRoutes(kind);
  return {
    ...{ key: kind, place: "records", title: `${kind}.title`, params: { kind } },
    ...{ route: list, screen: RecordListScreen },
    more: [
      { route: one, title: `${kind}.one`, screen: RecordScreen },
      { route: edit, title: `${kind}.edit`, screen: EditRecordScreen },
    ],
  };
};

const addTo = (kind: RecordKind, title: CopyKey, about: CopyKey): Feature => ({
  ...{ key: kind, place: "add", title, about, params: { kind } },
  ...{ route: recordRoutes(kind).add, screen: AddRecordScreen },
});

export const conditions = listOf("conditions");
export const medications = listOf("medications");
export const allergies = listOf("allergies");
export const vaccines = listOf("vaccines");
export const visits = listOf("visits");

export const addCondition = addTo("conditions", "add.condition", "add.condition.about");
// The website has room for a longer line.
export const addMedication = addTo("medications", "add.medication", "phone.home.medication.add");
export const addAllergy = addTo("allergies", "add.allergy", "add.allergy.about");
export const addVaccine = addTo("vaccines", "add.vaccine", "add.vaccine.about");
export const addVisit = addTo("visits", "add.visit", "add.visit.about");
export const addResult = addTo("results", "add.result", "add.result.about");

export const documents: Feature = {
  ...{ key: "documents", place: "records", title: "nav.documents" },
  ...{ route: DOCUMENTS.list, screen: DocumentListScreen },
  more: [{ route: DOCUMENTS.one, title: "vault.oneTitle", screen: DocumentScreen }],
};

export const addDocument: Feature = {
  ...{ key: "documents", place: "add", title: "add.document", about: "add.document.about" },
  ...{ route: DOCUMENTS.add, screen: AddDocumentScreen },
};
