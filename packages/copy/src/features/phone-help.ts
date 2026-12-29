// The phone app: the emergency card, insurance and the care team. Every key begins with "phone.help.".

export const phoneHelp = {
  // The emergency card
  "phone.help.otherCountry": "Another country",
  /** Not a sentence around the name: some countries need "the", and others don't. */
  "phone.help.numberIn": "Emergency number: {country}",
  "phone.help.noNumber":
    "{country}: we don't know the emergency number there. Ask someone near you.",
  "phone.help.yourCard": "Your card",
  "phone.help.yourCard.about": "Anyone who opens your card sees this.",
  "phone.help.stillLoading": "Still loading your card.",
  "phone.help.check": "Check your card",
  "phone.help.check.about": "A stranger sees exactly this. Nothing is saved yet.",
  "phone.help.onPhone": "On this phone",
  "phone.help.records": "From your records",
  "phone.help.onCard": "{count} of {all} on the card",
  "phone.help.seen": "What they see",
  /** In the preview, in place of the button to call: they only check a form there. */
  "phone.help.check.number":
    "The page also shows your country, {country}, and a button to call {number}.",
  "phone.help.check.noNumber":
    "The page also shows your country, {country}. We don't know the emergency number there.",
  /** The page then asks whoever opens it for the country. */
  "phone.help.check.noCountry":
    "We don't know your country. The page shows no emergency number until the reader chooses a country.",
  "phone.help.code.on": "The code has been on since {time}.",
  "phone.help.code.screenshot": "Take a screenshot now to keep the code.",
  "phone.help.code.linkMeans": "Anyone who gets the link can read your card too.",
  "phone.help.code.turnOff": "Turn the code off",
  "phone.help.code.turnOff.sure": "Turn the code off?",
  "phone.help.code.keepOn": "Keep it on",
  "phone.help.code.unsure":
    "We don't know if that worked. Do it again to be sure. That does no harm.",
  "phone.help.code.missed":
    "The code is on, but it didn't reach this phone. Make a new code to get one that you can save.",
  /** Of a person to call, for the field and the sentence that says what is wrong. */
  "phone.help.contactField": "{person}, {field}",

  // Insurance and the care team
  "phone.help.turn": "Turn the photo",
  "phone.help.photosLater": "You can add photos of the card on the website once the plan is saved.",
  /** On the card, above the day. */
  "phone.help.startedOn": "Started on",
  "phone.help.plan.saved": "The plan is saved.",
  "phone.help.plan.removed": "The plan is removed.",
  "phone.help.member.saved": "Your care team is saved.",
  "phone.help.member.removed": "The person or place is removed.",
  "phone.help.call": "Call {name}, {phone}",
  "phone.help.filled": "{count} filled in",
  "phone.help.added": "Added on {date}.",
} as const;
