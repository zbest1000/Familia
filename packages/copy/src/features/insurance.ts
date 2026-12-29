// Insurance plans, and the page to show a card at a counter.

import { APP_NAME } from "../app-name.js";

export const insurance = {
  "insurance.title": "Insurance",
  "insurance.about": "Your insurance cards, to show at a counter",
  "insurance.intro": `What you copied from your cards. ${APP_NAME} doesn't ask your insurer, so check that it's still right.`,
  "insurance.add": "Add an insurance plan",
  "insurance.add.short": "Insurance",
  "insurance.add.about": "Your card, with a photo of it",
  "insurance.edit": "Change an insurance plan",
  "insurance.all": "All insurance plans",
  "insurance.none":
    "No insurance plans yet. Add one, and you can show your card without looking for it.",
  "insurance.loadFailed": "We couldn't load your insurance plans. Try again in a moment.",
  "insurance.oneLoadFailed": "We couldn't load this insurance plan. Try again in a moment.",
  "insurance.notFound": "We can't find this insurance plan.",

  "insurance.type": "Kind of plan",
  "insurance.type.choose": "Choose one",
  "insurance.type.needed": "Choose the kind of plan.",
  "insurance.type.medical": "Medical",
  "insurance.type.dental": "Dental",
  "insurance.type.vision": "Eye care",
  "insurance.type.pharmacy": "Pharmacy",
  "insurance.type.other": "Other",

  "insurance.main": "Main plan",
  "insurance.main.label": "This is my main plan of this kind",
  "insurance.main.hint":
    "Check this box if you have several of the same kind and this one is used first. If it's your only one, you don't need to.",
  "insurance.main.is":
    "This is your main plan of this kind. To change that, open another plan and check the box there.",

  // The list.
  "insurance.memberIdEnds": "Member ID ending in {end}",
  "insurance.memberIdSaved": "Your member ID is saved.",
  "insurance.memberIdUnreadable":
    "We couldn't read the member ID that you saved. Press Change, and type it again from your card.",
  "insurance.reveal": "Show the member ID",
  "insurance.hide": "Hide the member ID",
  "insurance.ofPlan": "{action}: {insurer}, {type}",
  "insurance.show": "Show my card",
  "insurance.change": "Change",

  // The card.
  "insurance.card": "Insurance card",
  "insurance.card.noMemberId": "There's no member ID here yet. You can add it with Change.",
  "insurance.card.name": "Name",
  "insurance.card.starts": "Starts on {date}",
  "insurance.card.started": "Started on {date}",
  "insurance.card.ends": "Ends on {date}",
  "insurance.card.ended": "This plan ended on {date}.",
  "insurance.card.notStarted": "This plan starts on {date}.",
  "insurance.card.phones": "Phone numbers",
  "insurance.card.photos": "Photos of the card",
  "insurance.card.larger": "Press a photo to see it on the whole screen.",
  "insurance.card.turn": "Turn your phone on its side to see it larger.",
  "insurance.card.close": "Close",
  "insurance.card.costs": "What you pay",
  "insurance.costs.about": "Entered by you. Check with your insurer.",

  "insurance.photo.front": "Front of the card",
  "insurance.photo.back": "Back of the card",
  "insurance.photo.loading": "Loading the photo…",
  "insurance.photo.failed": "We couldn't load this photo.",

  // The form.
  "insurance.form.needed": "Only the kind of plan and the insurer are needed.",
  "insurance.form.card": "What's on the card",
  "insurance.form.phones": "Phone numbers",
  "insurance.form.pharmacy": "For the pharmacy",
  "insurance.form.dates": "Dates",
  "insurance.form.photos": "Photos of the card",
  "insurance.form.costs": "What you pay",
  "insurance.insurer": "Insurer",
  "insurance.insurer.hint": "The company on the card.",
  "insurance.insurer.needed": "Write the name of the insurer.",
  "insurance.planName": "Name of the plan",
  "insurance.memberId": "Member ID",
  "insurance.memberId.hint":
    "Copy it exactly. A national health number can go here too. Your list of plans shows only the end of it.",
  "insurance.memberId.unreadable":
    "We couldn't read the member ID that you saved. Type it again from your card. You can also leave this empty and save the rest.",
  "insurance.groupNumber": "Group number",
  "insurance.relationToHolder": "Who holds the plan?",
  "insurance.holder.self": "I hold it myself",
  "insurance.holder.spouse": "My husband, wife or partner",
  "insurance.holder.child": "My parent",
  "insurance.holder.other": "Someone else",
  "insurance.holderName": "Name of the plan holder",
  "insurance.rxBin": "BIN",
  "insurance.rxBin.hint": "A number that the pharmacy asks for.",
  "insurance.rxPcn": "PCN",
  "insurance.rxPcn.hint": "Often next to the BIN.",
  "insurance.memberPhone": "Phone number for members",
  "insurance.providerPhone": "Phone number for doctors' offices",
  "insurance.pharmacyPhone": "Phone number for pharmacies",
  "insurance.startsOn": "Starts on",
  "insurance.endsOn": "Ends on",
  "insurance.endsBeforeStart": "It can't end before it starts. Check both dates.",
  "insurance.date.early": "Write a date after 1899.",
  "insurance.deductible": "Deductible",
  "insurance.deductible.hint": "What you pay yourself before the plan starts to pay.",
  "insurance.outOfPocketMax": "Out of pocket maximum",
  "insurance.outOfPocketMax.hint": "The most you pay yourself in a year.",
  "insurance.copays": "Copays",
  "insurance.copays.hint": "What you pay for each visit or prescription.",
  "insurance.photos.hint":
    "We keep the photos with your documents, marked as sensitive. We don't read the numbers on them.",
  "insurance.photo.label.front": "Photo of the front",
  "insurance.photo.label.back": "Photo of the back",
  "insurance.photo.saved": "A photo is saved. Choose another file to replace it.",
  "insurance.photo.takeOff": "Take this photo off the plan",
  "insurance.photo.wrongType": "Choose a photo in the format JPEG, PNG or WebP.",
  "insurance.photo.gone": "One of the photos isn't in your documents any more. Choose it again.",
  "insurance.photo.title.front": "Insurance card, front",
  "insurance.photo.title.back": "Insurance card, back",
  "insurance.photo.notRead": "We don't read its text",

  "insurance.tooMany": "You have as many plans as fit here. Remove one that has ended first.",
  "insurance.savedAlready":
    "This plan was saved before, with other details. If you save again, you add another one. Look at your list first.",
  "insurance.gone":
    "This plan was removed somewhere else. What you typed is still here. You can add it again.",
  "insurance.changedElsewhere":
    "This plan was changed somewhere else. Your own changes are still here, and the rest shows what is saved now. Look at it, then save again.",
  "insurance.changedElsewhere.both": "These were changed in both places. Saved somewhere else:",
  "insurance.nothing": "nothing",
  "insurance.photo.another": "another photo",
  "insurance.said": "{label}: {value}",
  "insurance.removeTitle": "Remove this plan?",
  "insurance.removeAbout":
    "It's deleted for good. You can't undo this. The photos of the card stay in your documents.",

  "activity.insuranceViewed": "Your insurance was viewed.",
  "activity.insurancePhotoViewed": "A photo of your insurance card was viewed.",
  "activity.insuranceAdded": "An insurance plan was added.",
  "activity.insuranceChanged": "An insurance plan was changed.",
  "activity.insuranceDeleted": "An insurance plan was deleted.",
} as const;
