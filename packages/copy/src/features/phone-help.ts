// The phone app: the emergency card, insurance and the care team. Every key begins with "phone.help.".

export const phoneHelp = {
  // The emergency card
  "phone.help.otherCountry": "Another country",
  "phone.help.check": "Check your card",
  "phone.help.check.about": "A stranger sees exactly this. Nothing is saved yet.",
  "phone.help.onPhone": "On this phone",
  "phone.help.records": "From your records",
  "phone.help.onCard": "{count} of {all} on the card",
  "phone.help.seen": "What they see",
  "phone.help.code.unsure":
    "We don't know if that worked. Do it again to be sure. That does no harm.",
  "phone.help.code.missed":
    "The code is on, but it didn't reach this phone. Make a new code to get one that you can save.",
  /** Of a person to call, for the field and the sentence that says what is wrong. */
  "phone.help.contactField": "{person}, {field}",

  // Insurance and the care team
  "phone.help.turn": "Turn the photo",
  "phone.help.call": "Call {name}, {phone}",
  "phone.help.filled": "{count} filled in",
  "phone.help.added": "Added on {date}.",
} as const;
