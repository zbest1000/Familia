// How much text fits into each field. The API refuses more, and the forms say so
// before they send anything.

/** The most characters in each field that a person fills in, after trimming. */
export const TEXT_LIMITS = {
  /** A first or last name. */
  personName: 100,
  familyName: 40,
  genderIdentity: 100,
  medicationName: 200,
  dose: 200,
  frequency: 120,
  medicationReason: 300,
  medicationRoute: 40,
  /** Who prescribed it, or the pharmacy. */
  medicationSupplier: 120,
  conditionName: 200,
  allergen: 200,
  reaction: 300,
  vaccineName: 200,
  lotNumber: 60,
  visitProvider: 120,
  visitFacility: 200,
  visitLocation: 200,
  visitReason: 300,
  /** The notes of a condition, medicine, allergy, vaccine or visit. */
  recordNote: 2000,
  checkInNote: 2000,
  documentTitle: 200,
  packetReason: 200,
  alertTopic: 300,
  /** One kind of cancer that the person had. */
  cancerName: 100,
  /** A gene that raises the risk of cancer. */
  geneName: 200,
} as const;

/** The most text that is kept of what was read from one document. */
export const DOCUMENT_TEXT_LIMIT = 50_000;

/** False for text that nobody can see, such as only spaces. The API refuses it as a name. */
export const canBeSeen = (text: string): boolean =>
  /[^\p{White_Space}\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(text);
