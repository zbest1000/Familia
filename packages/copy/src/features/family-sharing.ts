// Sharing health records inside a family, by choice: "What I share", and what someone else sees.
// Only pages with family features use these. Say what is shared, and never that a list is
// complete: a reader can't know what was left out, and must not find out from us.

export const familySharing = {
  "sharing.title": "What I share",
  "sharing.about": "Choose what people in your families see of your health",
  "sharing.open": "Choose what I share",
  "sharing.intro":
    "Nobody in your families sees your health records until you choose it here. They always see your name and age.",
  "sharing.takeBack":
    "You can take any of it back, and it's gone for them the next time they look. We can't take back what someone has already read or saved.",
  "sharing.never":
    "Your period calendar, a pregnancy, your documents and your health questions can't be shared here.",
  "sharing.loadFailed": "We couldn't load what you share. Try again in a moment.",
  "sharing.noFamily": "You're not in a family yet, so there is nobody to share with.",
  "sharing.toFamily": "Go to Family",

  // The kinds
  "sharing.kind.conditions": "Conditions",
  "sharing.kind.medications": "Medications",
  "sharing.kind.allergies": "Allergies",
  "sharing.kind.vaccines": "Vaccines",
  "sharing.kind.visits": "Visits",
  "sharing.kind.lab_results": "Lab results",
  "sharing.kind.measurements": "Measurements",
  "sharing.kind.check_ins": "Check-ins",
  "sharing.kind.emergency_card": "Emergency card",
  "sharing.kind.conditions.hint": "Those you have now.",
  "sharing.kind.medications.hint": "Those you take now.",
  "sharing.kind.allergies.hint": "Those you have now.",
  "sharing.kind.vaccines.hint": "Those you were given.",
  "sharing.kind.visits.hint": "When it was, what kind, and with whom.",
  "sharing.kind.lab_results.hint": "The values, as the lab wrote them.",
  "sharing.kind.measurements.hint": "Weight, blood pressure and resting heart rate.",
  "sharing.kind.check_ins.hint": "How you felt, with pain, mood and symptoms.",
  "sharing.kind.emergency_card.hint":
    "What you put on it, with your contacts and their phone numbers. Your birth date and sensitive records are left out.",
  /** The end of every list in a sentence. */
  "list.and": "{first} and {last}",
  "sharing.some": "{kind} (only those you chose one by one)",

  // For a whole family
  "sharing.families": "Everyone in a family",
  "sharing.family.nothing": "You share nothing with this family.",
  "sharing.family.sees": "You share with this family: {kinds}.",
  "sharing.withNotes": "Your notes too.",
  "sharing.withoutNotes": "Without your notes.",
  "sharing.someNotes": "Your notes only with: {kinds}.",
  "sharing.family.included": "This is for {names}.",
  "sharing.family.nobody": "Nobody here is included yet.",
  "sharing.family.new":
    "Not included: {names}. Someone who joins, or comes back, sees nothing until you include them.",
  "sharing.family.include": "Include {names}",
  "sharing.family.included.done": "Saved. {names} is included now.",
  /** They take something back on another device, and this page doesn't know it yet. */
  "sharing.family.changedMeanwhile":
    "What you share with this family has changed since you opened this page, so we included nobody. Look at it now, then choose again.",
  "sharing.family.change": "Choose for this family",
  "sharing.family.changeFor": "Choose for {name}",
  "sharing.family.formFor": "For everyone in {name}",
  "sharing.family.who": "This is for {names}. Someone who joins later is not included.",
  "sharing.family.nobodyYet":
    "Nobody else is in this family yet. Once someone is, you can choose here.",
  "sharing.family.exceptions": "What you chose for one person counts instead of this.",

  // For one person
  "sharing.people": "One person",
  "sharing.people.about":
    "What you choose for one person counts instead of what you share with a family, whether it's more or less.",
  "sharing.people.none": "Nobody else is in your families yet.",
  "sharing.person.nothing": "{name} sees none of your records.",
  "sharing.person.sees": "{name} sees: {kinds}.",
  "sharing.person.own": "You chose this for {name}.",
  "sharing.person.family": "This is what you share with a family you're both in.",
  "sharing.person.change": "Choose",
  "sharing.person.changeFor": "Choose for {name}",
  "sharing.person.preview": "See what {name} sees",
  "sharing.person.previewHide": "Close",
  "sharing.person.previewHideFor": "Close what {name} sees",
  "sharing.person.asFamily": "Share the same as with the family",
  "sharing.person.asFamily.title": "Share the same with {name} as with the family?",
  "sharing.person.asFamily.does":
    "What you chose for {name} ends, also single sensitive records. {name} then sees what you share with a family you're both in, if you included them there.",
  "sharing.person.asFamily.yes": "Yes, the same",
  "sharing.person.someNotes":
    "Now {name} sees your notes with only some of these. Here your notes go with all of them or with none, so that box starts empty.",
  "sharing.person.gone": "You no longer share a family with {name}.",

  // The form
  "sharing.form.kinds": "What do you want to share?",
  "sharing.form.none": "Without a check mark, nothing is shared.",
  "sharing.form.notes": "Also share my notes",
  "sharing.form.notes.hint":
    "What you wrote yourself: notes, and the reason for a visit or a medication. They can say more than you remember.",
  "sharing.form.sensitiveNot":
    "Records marked as sensitive are never part of this. You can only share those one by one, with one person.",
  "sharing.form.sensitive": "Sensitive records",
  "sharing.form.sensitive.about":
    "They are never part of a box above. Choose each one that {name} may see.",
  "sharing.form.sensitive.show": "Show my sensitive records",
  "sharing.form.sensitive.hide": "Hide them",
  "sharing.form.sensitive.none": "You have no sensitive records that can be shared.",
  "sharing.form.sensitive.failed": "We couldn't load your sensitive records.",
  "sharing.form.sensitive.count": "Sensitive records chosen: {count}",
  "sharing.form.sensitive.sure":
    "I looked at each sensitive record I chose, and I want {name} to see it",
  "sharing.form.sensitive.sureNeeded": "Check this box if you want {name} to see them.",
  "sharing.form.failed": "We couldn't save this. What you shared before still counts. Try again.",
  // The answer was lost: it may be saved, and it may still arrive. Never say how it is.
  "sharing.form.unsure":
    "We don't know if this was saved. Save it again to be sure, or cancel and look at what you share.",
  "sharing.unsure":
    "We don't know if this was saved. Look at what you share now. It can take a moment to change.",
  "sharing.lookAgain": "Look again",
  "sharing.form.changed":
    "One of the sensitive records changed while you were choosing, so nothing was saved. It isn't chosen any more. Look at them again, then save.",
  "sharing.saved": "Saved. This counts from now on.",

  // Everything at once
  "sharing.stop": "Stop sharing everything",
  "sharing.stop.title": "Stop sharing everything, with everyone?",
  "sharing.stop.does":
    "Nobody in your families sees any of your records from then on. We tell nobody that you did this. To share again, you choose anew.",
  "sharing.stop.yes": "Stop sharing",
  "sharing.stop.failed": "We couldn't stop it. You still share what you did before. Try again.",
  "sharing.stop.unsure":
    "We don't know if the sharing stopped. Look at what you share now. It can take a moment to change. If something is still shared, stop it again.",
  "sharing.stop.done": "You share nothing now.",

  // Who looked
  "sharing.views": "Who looked",
  "sharing.views.none": "Nobody has looked at anything you share.",
  "sharing.views.one": "{name} looked at: {kind}",
  "sharing.views.nobody": "Someone you're not connected with any more",
  "sharing.views.more": "Show older ones",
  "sharing.views.most": "These are the last {count}. Your activity log has all of them.",

  // What someone else shares
  "shared.title": "What others share with you",
  "shared.about": "Records that people in your families chose to show you",
  "shared.intro":
    "People in your families can choose to share some of their health records with you. You can only read them.",
  "shared.none": "Nobody shares any records with you.",
  "shared.loadFailed": "We couldn't load this. Try again in a moment.",
  "shared.from": "What {name} shares with you",
  "shared.from.nothing": "{name} shares no records with you.",
  "shared.from.about":
    "{name} chose this, and can change it at any time. It may not be everything, and nobody has checked it. {name} can find out what you look at, and when.",
  "shared.from.keep": "Please don't pass it on without asking {name}.",
  "shared.show": "Show",
  "shared.hide": "Hide",
  "shared.showKind": "Show {kind}",
  "shared.hideKind": "Hide {kind}",
  "shared.gone": "{name} doesn't share this with you, or not any more.",
  "shared.gonePreview": "You don't share this with {name}, or not any more.",
  "shared.empty": "There is nothing to show here.",
  "shared.more": "Only the newest {count} are here.",
  // Beside a record that the person typed in. The other marks are record.….
  "shared.addedByThem": "added by them",
  "shared.since": "Since {date}",
  "shared.reaction": "Reaction: {reaction}",
  "shared.reason": "Reason: {reason}",
  "shared.note": "Note: {note}",
  "shared.range": "Reference range on the report: {range}",
  "shared.flag": "The lab's mark: {flag}",
  "shared.symptoms": "Symptoms: {symptoms}",
  "shared.contacts": "Emergency contacts",
  "shared.bloodType": "Blood type",

  // In the activity log
  "activity.sharedViewed": "Someone in your family looked at records you share.",
  "activity.sharedConditionsViewed": "Someone in your family looked at your conditions.",
  "activity.sharedMedicationsViewed": "Someone in your family looked at your medications.",
  "activity.sharedAllergiesViewed": "Someone in your family looked at your allergies.",
  "activity.sharedVaccinesViewed": "Someone in your family looked at your vaccines.",
  "activity.sharedVisitsViewed": "Someone in your family looked at your visits.",
  "activity.sharedLabResultsViewed": "Someone in your family looked at your lab results.",
  "activity.sharedMeasurementsViewed": "Someone in your family looked at your measurements.",
  "activity.sharedCheckInsViewed": "Someone in your family looked at your check-ins.",
  "activity.sharedEmergencyCardViewed": "Someone in your family looked at your emergency card.",
  "activity.sharingChanged": "What you share with your family was changed.",
  "activity.sharingEnded": "All sharing with your family was stopped.",
  "activity.sharingChoicesViewed": "Your sensitive records were listed, to choose which to share.",
  "activity.sharingPreviewViewed":
    "You looked at your records as someone in your family sees them.",
} as const;
