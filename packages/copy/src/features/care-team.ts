// The care team: the people and places that care for someone.

export const careTeam = {
  "careTeam.title": "Care team",
  "careTeam.one": "Care team member",
  "careTeam.about": "Your doctors, clinics and pharmacy, with their phone numbers",
  "careTeam.intro":
    "The people and places that care for you. You write this list yourself. We don't check it.",
  "careTeam.add": "Add a person or place",
  "careTeam.edit": "Change a person or place",
  "careTeam.none": "Nobody here yet. Add your doctor, dentist or pharmacy to find them fast.",
  "careTeam.all": "All of your care team",
  "careTeam.primary": "Primary care",
  "careTeam.loadFailed": "We couldn't load your care team. Try again in a moment.",
  "careTeam.notFound": "We can't find this person or place.",

  "careTeam.name": "Name of the person or place",
  "careTeam.name.needed": "Write a name.",
  "careTeam.role": "What they do",
  "careTeam.role.hint": "For example: family doctor, dentist, heart doctor or pharmacy.",
  "careTeam.practice": "Clinic or practice",
  "careTeam.phone": "Phone",
  "careTeam.phone.call": "Call {phone}",
  "careTeam.address": "Address",
  "careTeam.portalUrl": "Website where you sign in",
  "careTeam.portalUrl.hint":
    "The address of their patient website, for example portal.example.org. Don't write your password anywhere here.",
  "careTeam.portalUrl.wrong": "This isn't the address of a website. Check it, or leave it empty.",
  "careTeam.portalUrl.open": "Open {site} in a new tab",
  "careTeam.isPrimary": "This is my primary care",
  "careTeam.isPrimary.hint":
    "The doctor or clinic you go to first. Only one can be. If you had chosen another one, this one takes its place.",

  "careTeam.remove.title": "Remove this person or place?",
  "careTeam.remove.about":
    "It's deleted from your care team for good. This can't be undone. Visits and medications that say this name keep it.",
  "careTeam.remove.unsure":
    "We don't know if it was removed. Remove it again to be sure. That does no harm if it's gone.",

  // On the page of one of them
  "careTeam.records": "Records with this name",
  "careTeam.records.about":
    "Visits and medications where you wrote exactly this name. If you change the name here, change it there too.",
  "careTeam.records.none": "There is no visit or medication to show here yet.",
  "careTeam.records.sensitive": "Sensitive records are not listed here.",
  "careTeam.records.failed": "We couldn't load your visits and medications.",

  // In the form of a visit or a medication, and on its page
  "careTeam.pick": "Choose from your care team",
  "careTeam.pick.for": "Choose from your care team: {field}",
  "careTeam.pick.filled": "Filled in from your care team. Check it before you save.",
  "careTeam.onIt": "On your care team",

  "careTeam.tooMany": "Your care team is full. Remove someone you don't need any more first.",

  "activity.careTeamViewed": "Your care team was viewed.",
  "activity.careTeamAdded": "Someone was added to your care team.",
  "activity.careTeamChanged": "Your care team was changed.",
  "activity.careTeamDeleted": "Someone was removed from your care team.",
} as const;
