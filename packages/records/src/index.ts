// The health records and documents of a person as a list, a page and a form have them: which
// fields there are, what is wrong, what is sent and what it says in words. The website and the
// phone app both use these, so that they never ask or say something else.

export { recordCalls, type RecordCalls } from "./calls.js";
export { questionInWords, scoresInWords, symptomInWords, SYMPTOMS } from "./check-ins.js";
export { importLines, missingLines } from "./connect.js";
export { dateInWords, visitInWords } from "./dates.js";
export {
  doctorSectionInWords,
  isShownToDoctor,
  itemKindInWords,
  type NoteRow,
  noteRowsOf,
  noteTextsOf,
} from "./doctor.js";
export {
  ALWAYS_SENSITIVE,
  DOCUMENT_KINDS,
  documentSwitch,
  type DocumentForm,
  fileOf,
  kindOf,
  NO_DOCUMENT,
  readingOf,
} from "./documents.js";
export {
  readRefill,
  readTimes,
  type RefillForm,
  refillFormOf,
  type TimesForm,
  timesFormOf,
} from "./doses.js";
export {
  familyNews,
  type FamilyNewsItem,
  isAboutFamilies,
  SHOWN_BY_FAMILY,
  shownNamesIn,
  WHY_NO_FAMILY,
} from "./families.js";
export { type Choice, type FieldSpec, RECORD_FIELDS } from "./fields.js";
export {
  carryOver,
  catchUp,
  changedNames,
  clashesOf,
  dateIn,
  doseIn,
  type FieldProblem,
  type Form,
  formOf,
  NEEDED,
  onClock,
  problemOf,
  problemOfText,
  type RecordDraft,
  saysTheSame,
  switchOf,
  textIn,
  toSend,
  withFieldOf,
} from "./form.js";
export { draftKey, isRecordKind, label, type SavedRecord, textOf, valueOf } from "./kinds.js";
export { allOf, marksOf, marksOfMeasurement } from "./marks.js";
export { dayInWords, valueInWords } from "./measurements.js";
export {
  isPacketIncomplete,
  isPrinted,
  itemKey,
  NO_PACKET,
  type PacketDraft,
  packetToSend,
  type UnprintableRecord,
  unprintableRecords,
} from "./packet.js";
export {
  cardInWords,
  type CardPart,
  inOneList,
  kindInWords,
  kindsInWords,
  known,
  notesInWords,
  plain,
  recordsInWords,
  type Shown,
} from "./sharing.js";
export { inWords, nameOf, type Row, rowsOf, summaryOf, testValue } from "./show.js";
