// The phone app: records and documents. Every key begins with "phone.rec.".

export const phoneRec = {
  // A record
  "phone.rec.addedByYou": "You added this on {date}.",
  "phone.rec.planned": "Planned",
  "phone.rec.lifeThreatening": "Life-threatening",
  "phone.rec.call": "Call {phone}",
  // With very large text the number stands above the button
  "phone.rec.callAlone": "Call",
  "phone.rec.notCalled": "Your phone couldn't start the call. The number is {phone}.",

  // The title of the question, in place of "Remove this record?" or "Delete this check-in?", while
  // nobody knows whether it was. It fits both words.
  "phone.rec.isItGone": "Is it gone?",

  // Above the conditions that they have now, if one of them is in remission
  "phone.rec.nowOrRemission": "Now or in remission",
  // Lists and records that didn't load. The button below says "Try again".
  "phone.rec.failed.conditions": "We couldn't load your conditions.",
  "phone.rec.failed.medications": "We couldn't load your medications.",
  "phone.rec.failed.allergies": "We couldn't load your allergies.",
  "phone.rec.failed.vaccines": "We couldn't load your vaccines.",
  "phone.rec.failed.visits": "We couldn't load your visits.",
  "phone.rec.failed.results": "We couldn't load your lab results.",
  "phone.rec.failed.documents": "We couldn't load your documents.",
  "phone.rec.failed.record": "We couldn't load this record.",
  "phone.rec.failed.document": "We couldn't load this document.",

  // What is known, on the page of a record. The form asks, and these only say.
  "phone.rec.fact.stopped": "When you stopped",
  "phone.rec.fact.willStop": "When you will stop",
  "phone.rec.fact.had": "When you had it",
  "phone.rec.fact.whyWent": "Why you went",
  "phone.rec.fact.whyGoing": "Why you're going",
  "phone.rec.fact.why": "Reason for the visit",
  "phone.rec.fact.seeing": "Who you're seeing",
  "phone.rec.fact.who": "Doctor or other person",
  "phone.rec.fact.is": "When it is",
  "phone.rec.fact.began": "When it began",
  "phone.rec.fact.around": "Something around you",

  // The parts of a form that can be folded, and what is in them
  "phone.rec.more": "More details",
  "phone.rec.since": "Since when",
  "phone.rec.how": "How, why and who",
  "phone.rec.where": "Where and who",
  "phone.rec.notes": "Notes",
  "phone.rec.filled": "{count} filled in",
  "phone.rec.until": "Until {date}",
  // In place of a date that isn't finished or can't be right
  "phone.rec.checkDate": "Check the date",

  // Documents
  "phone.rec.document.add": "Add a document",
  // Lets go of the one that they chose
  "phone.rec.document.dontUse": "Don't use this file",
  "phone.rec.document.isSensitive": "Yes. Lists don't show its title.",
  "phone.rec.document.sensitive": "Lists don't show its title. You see it only on its own page.",
  "phone.rec.document.marked": "It's marked as sensitive.",
} as const;
