// The emergency card, the code that opens it, and the copy on a device. The page behind the
// code is read by people who have never heard of the app, so it says as little as it can.

import { APP_NAME } from "../app-name.js";

export const emergency = {
  "emergency.title": "Emergency card",
  "emergency.about": "What helpers should know, also without signing in",
  "emergency.intro":
    "A short card for people who help you in an emergency. You choose what is on it.",
  "emergency.none": "You don't have a card yet.",
  "emergency.make": "Make your card",
  "emergency.change": "Change the card",
  "emergency.loadFailed": "We couldn't load your emergency card.",
  "emergency.asShown": "This is what everyone sees who opens it.",
  "emergency.medicalId":
    "Most phones have their own medical card too. On an iPhone it is called Medical ID, in the Health app. On an Android phone, look for emergency information in the settings. Ambulance crews may look there first, so fill it in as well.",
  "emergency.new.one": "You added one record after you saved your card. It is not on the card.",
  "emergency.new.many":
    "You added {count} records after you saved your card. They are not on the card.",
  "emergency.hidden":
    "Something on your card was marked as sensitive later, so the card doesn't show it now. You can add it again.",

  "emergency.toCheck.one":
    "1 record from another health system can't be on your card until you have checked it.",
  "emergency.toCheck.many":
    "{count} records from another health system can't be on your card until you have checked them.",
  "emergency.toCheck.chosen":
    "Something on your card has changed at the health system that it came from. The card doesn't show it until you have checked it.",

  // The card itself, as everyone sees it
  "emergency.card.title": "Emergency card",
  "emergency.card.noName": "No name on this card",
  "emergency.card.born": "Born {date}",
  "emergency.card.bloodType": "Blood type",
  "emergency.card.allergies": "Allergies",
  "emergency.card.noAllergies": "None on this card. That does not mean there are none.",
  "emergency.card.medications": "Medications",
  "emergency.card.noMedications": "None on this card. That does not mean there are none.",
  "emergency.card.conditions": "Conditions",
  "emergency.card.contacts": "People to call",
  "emergency.card.call": "Call {name}",
  "emergency.card.notVerified": "Entered by the patient, not verified.",
  "emergency.card.incomplete": "Only what the person chose is here. Something may be missing.",
  "emergency.card.updated": "Last updated {time}",

  "emergency.call.title": "Emergency number",
  "emergency.call": "Call {number}",
  "emergency.call.in": "This is the number in {country}.",
  "emergency.call.source": "Source: {source}",
  "emergency.call.notReviewed": "Not yet reviewed by a doctor.",
  "emergency.source.eu": "European Commission",
  "emergency.source.ukForeignOffice": "UK Foreign Office",
  "emergency.source.londonAmbulance": "London Ambulance Service",
  "emergency.call.unknown": "We don't know the emergency number there. Ask someone near you.",
  "emergency.call.noCountry": "Choose the country you are in to see its number.",
  "emergency.call.country": "Country you are in",
  "emergency.call.choose": "Choose a country",
  "emergency.call.limits": "This page tells nobody that you need help. Only a call does that.",

  // Choosing what is on it
  "emergency.edit.title": "What is on your card",
  "emergency.edit.intro":
    "Choose what a stranger may read when they help you. Leave out what you don't want them to know.",
  "emergency.edit.country":
    "The page also shows the country you live in and its emergency number, if we know it. You can't leave out the country.",
  "emergency.edit.about": "About you",
  "emergency.edit.name": "My name",
  "emergency.edit.birthDate": "My date of birth",
  "emergency.edit.bloodType": "Blood type",
  "emergency.edit.bloodType.none": "Not on the card",
  "emergency.edit.bloodType.hint":
    "Only if you know it from a doctor or a blood bank. A hospital tests it again.",
  "emergency.edit.noRecords": "You have none in your records.",
  "emergency.edit.sensitive": "Sensitive records",
  "emergency.edit.sensitive.about":
    "These are not on the card unless you add them, one by one. Open the list only where nobody else can see it.",
  "emergency.edit.sensitive.show": "Show the list",
  "emergency.edit.sensitive.hide": "Hide the list",
  "emergency.edit.sensitive.add": "Add to the card",
  "emergency.edit.sensitive.addOne": "Add {name} to the card",
  "emergency.edit.sensitive.sure": "Put this on your card?",
  "emergency.edit.sensitive.means":
    "It is marked as sensitive. Everyone who opens your card will read it.",
  "emergency.edit.sensitive.leaveOut": "Leave it out",
  "emergency.edit.sensitive.isOn": "On the card",
  "emergency.edit.sensitive.remove": "Take it off",
  "emergency.edit.sensitive.removeOne": "Take {name} off the card",
  "emergency.edit.contacts": "People to call",
  "emergency.edit.contacts.about":
    "Ask them first. Their name and number will be on the card for everyone who opens it.",
  "emergency.edit.contact": "Person {number}",
  "emergency.edit.contact.name": "Name",
  "emergency.edit.contact.relation": "Who they are to you (optional)",
  "emergency.edit.contact.phone": "Phone number",
  "emergency.edit.contact.phoneHint": "With the country code, such as +1, if you travel.",
  "emergency.edit.contact.add": "Add a person",
  "emergency.edit.contact.remove": "Remove person {number}",
  "emergency.edit.contact.noName": "Write their name.",
  "emergency.edit.contact.noPhone": "Write a phone number with digits.",
  "emergency.edit.preview": "See the card",
  "emergency.edit.previewFailed": "We couldn't show the card. Try again.",
  "emergency.edit.changedSince":
    "Your card or your records changed meanwhile. Load the page again and choose once more. Nothing was saved.",
  "emergency.preview.title": "This is what a stranger sees",
  "emergency.preview.intro": "Read it slowly. Nothing is saved yet.",
  "emergency.preview.save": "Save the card",
  "emergency.preview.back": "Change something",
  "emergency.saveFailed": "We couldn't save the card. Try again.",
  "emergency.saved": "Your card is saved.",

  // The code
  "emergency.code.title": "Code for your card",
  "emergency.code.about": "Print it or keep it on your lock screen",
  "emergency.code.intro":
    "Anyone who scans this code can read your card, without signing in. They see the card and nothing else.",
  "emergency.code.off": "The code is off. Nobody can open your card with it.",
  "emergency.code.on": "The code is on since {time}.",
  "emergency.code.turnOn": "Turn the code on",
  "emergency.code.needsCard": "Make your card first. Then you can turn the code on.",
  "emergency.code.turnedOn": "The code is on. Save it now, because we can show it only this once.",
  "emergency.code.once":
    "We can't show the code again. If you lost it, make a new one. The old one then stops working.",
  "emergency.code.label": "Code that opens your emergency card",
  "emergency.code.link": "The same as a link",
  "emergency.code.alsoText": "Write my name, allergies and contacts under the code",
  "emergency.code.alsoText.hint":
    "They can then be read without a phone or a network. They stay as they are now, also when you change the card.",
  "emergency.code.picture": "Save as a picture",
  "emergency.code.pictureFailed": "We couldn't make the picture. Try again.",
  "emergency.code.fileName": "emergency-card.png",
  "emergency.code.pictureText": "In an emergency, scan this code",
  "emergency.code.replace": "Make a new code",
  "emergency.code.replace.sure": "Make a new code?",
  "emergency.code.replace.means":
    "The old code stops working at once. Replace it everywhere you printed or saved it.",
  "emergency.code.keep": "Keep the old one",
  "emergency.code.turnOff": "Switch the code off",
  "emergency.code.turnOff.sure": "Switch the code off?",
  "emergency.code.turnOff.means":
    "It stops working at once, also where it is printed. You can make a new one later.",
  "emergency.code.keepOn": "Leave it on",
  "emergency.code.turnedOff": "The code is off. It opens nothing any more.",
  "emergency.code.failed": "That didn't work. Try again.",
  "emergency.code.openings": "When it was opened",
  "emergency.code.openings.none": "Nobody has opened your card with a code yet.",
  "emergency.code.openings.about":
    "The last 20 times, your own tries too. We don't know who it was. We also email you, but not more than once an hour.",

  // The page behind the code
  "emergency.open.title": "An emergency card",
  "emergency.open.gone": "This code doesn't work",
  "emergency.open.goneWhy":
    "It was switched off or replaced, or a part of the link is missing. We can't tell which.",
  "emergency.open.failed": "We couldn't load the card. Check your connection.",

  // On this device
  "emergency.device.pageTitle": "Emergency card on this device",
  "emergency.device.title": "On this device",
  "emergency.device.about":
    "Keep a copy here, so that the card opens without signing in and without a network.",
  "emergency.device.warning":
    "Anyone who holds this device while it is unlocked can open the card. Don't do this on a device that isn't yours.",
  "emergency.device.keep": "Keep it on this device",
  "emergency.device.kept": "A copy of your card is on this device.",
  "emergency.device.open": "Open it as others would",
  "emergency.device.homeScreen":
    "Add that page to your home screen, so that it opens with one tap.",
  "emergency.device.notHomeScreen":
    "On an iPhone or iPad, open that page in the browser where you kept the copy. If you add it to your home screen, the card may be missing there.",
  "emergency.device.upToDate": "The copy is brought up to date when you use the app here.",
  "emergency.device.mayGo":
    "Your phone or browser may remove the copy without telling you, above all if you don't open it for a week. Open it now and then to check that it is there. Don't rely on it alone. Also fill in the medical card of your phone, or carry the printed code.",
  "emergency.device.remove": "Remove it from this device",
  "emergency.device.removed": "The copy is gone from this device.",
  "emergency.device.failed": "We couldn't keep a copy here. Try again.",
  "emergency.device.noOffline":
    "In this browser the page still needs a network. The copy opens only while you are online.",
  "emergency.device.none": "There is no emergency card on this device",
  "emergency.device.noneWhy":
    "Nobody kept one here, or the phone or browser removed it. To have it here, sign in, open your emergency card and keep a copy.",
  "emergency.device.toCard": "Go to my emergency card",
  "emergency.signOut.title": "Your emergency card is on this device",
  "emergency.signOut.about": "It opens here without signing in. Do you want to leave it here?",
  "emergency.signOut.keep": "Leave it and sign out",
  "emergency.signOut.remove": "Remove it and sign out",

  // Emails
  "email.emergencyOpened.subject": "Your emergency card was opened",
  "email.emergencyOpened.body": `Someone opened your emergency card in ${APP_NAME} with its code or link.\n\nIf you expected that, there's nothing to do. If not, you can switch the code off here:\n{page}\n\nWe send this at most once an hour, also if it is opened more often.\n\n— ${APP_NAME}`,

  // The activity log
  "activity.emergencyCardViewed": "Your emergency card was opened in the app.",
  "activity.emergencyLinkOn": "The code for your emergency card was turned on.",
  "activity.emergencyLinkOff": "The code for your emergency card was switched off.",
  "activity.emergencyOnDevice": "A copy of your emergency card was kept on a device.",
} as const;
