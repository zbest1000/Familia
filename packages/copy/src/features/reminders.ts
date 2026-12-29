// Reminders: the page to manage them, and their emails. An email never says anything about
// someone's health: not a medication, a checkup or a visit by name, and not what they wrote.

import { APP_NAME } from "../app-name.js";

export const reminders = {
  "activity.remindersViewed": "Your reminders were viewed.",
  "activity.reminderAdded": "A reminder was added.",
  "activity.reminderChanged": "A reminder was changed.",
  "activity.reminderDeleted": "A reminder was deleted.",

  "reminders.title": "Reminders",
  "reminders.about": "To walk, stand up, drink water, and more",
  "reminders.intro":
    "This website reminds you by email, and only where you turn email on. An email can come late, or not at all. Don't rely on it alone for an important medication.",
  "reminders.loadFailed": "We couldn't load your reminders. Try again in a moment.",

  "reminders.zone": "Times are for this time zone: {zone}.",
  "reminders.zone.other": "This device is in another time zone: {zone}.",
  "reminders.zone.change": "Use the time zone of this device",
  "reminders.zone.changed": "The time zone is changed.",

  "reminders.mine": "Your reminders",
  "reminders.none": "You have no reminders yet.",
  "reminders.kind.walk": "Take a walk",
  "reminders.kind.stand": "Stand up",
  "reminders.kind.water": "Drink water",
  "reminders.kind.break": "Take a break",
  "reminders.kind.own": "Something else",
  "reminders.kind.dose": "Time for a dose",
  "reminders.kind.checkup": "A checkup is due",
  "reminders.kind.visit": "A visit is tomorrow",

  "reminders.everyDay": "Every day at {times}",
  "reminders.someDays": "{days} at {times}",
  "reminders.everyDay.every": "Every day, every {minutes} minutes from {from} to {to}",
  "reminders.someDays.every": "{days}, every {minutes} minutes from {from} to {to}",
  "reminders.next": "Next: {when}",
  "reminders.noNext": "Nothing in the next days.",
  "reminders.noEmail": "Email is off for this one, so this website doesn't remind you of it.",
  "reminders.isOff": "This reminder is off.",

  /** Several can be alike but for their times. */
  "reminders.named": "{name}, {schedule}",
  "reminders.on": "On",
  "reminders.on.label": "On: {name}",
  "reminders.email": "Email me",
  "reminders.email.label": "Email me: {name}",
  "reminders.change": "Change",
  "reminders.change.label": "Change: {name}",
  "reminders.delete": "Delete",
  "reminders.delete.label": "Delete: {name}",
  "reminders.delete.title": "Delete this reminder?",
  "reminders.delete.about":
    "It's deleted for good. You can't undo this. You can also turn it off and keep it.",
  "reminders.delete.no": "Keep it",
  "reminders.deleted": "The reminder is deleted.",
  "reminders.saved": "The reminder is saved.",
  "reminders.failed": "We couldn't save this. Please try again.",
  "reminders.unsure":
    "We don't know if this was saved. Look at the list again before you try again.",
  "reminders.left.saved": "Your change to the reminders is saved.",
  "reminders.left.failed": "We couldn't save your change to the reminders.",
  "reminders.left.unsure": "We don't know if your change to the reminders was saved.",
  "reminders.left.page": "Go to your reminders",
  "reminders.gone": "This reminder isn't there any more.",
  "reminders.tooMany": "You have {most} reminders. Delete one before you add another.",
  "reminders.already":
    "Your reminder was saved before, with other answers. Look at the list, and change it there.",

  "reminders.add": "Add a reminder",
  "reminders.form.new": "New reminder",
  "reminders.form.change": "Change this reminder",
  "reminders.form.kind": "What should we remind you of?",
  "reminders.form.kind.needed": "Choose what we should remind you of.",
  "reminders.form.text": "Your text",
  "reminders.form.text.hint":
    "The email doesn't show this text, because others may see your email. It says that you have a reminder.",
  "reminders.form.text.needed": "Write what we should remind you of.",
  "reminders.form.text.hidden": "Leave out characters that nobody can see.",
  "reminders.form.when": "When?",
  "reminders.form.when.times": "At set times",
  "reminders.form.when.every": "Again and again between two times",
  "reminders.form.time": "Time {number}",
  "reminders.form.time.needed": "Enter a time.",
  "reminders.form.addTime": "Add another time",
  "reminders.form.removeTime": "Remove",
  "reminders.form.removeTime.label": "Remove time {number}",
  "reminders.form.minutes": "How many minutes between two reminders?",
  "reminders.form.minutes.wrong": "Enter a whole number from {least} to {most}.",
  "reminders.form.from": "From",
  "reminders.form.to": "To",
  "reminders.form.to.wrong": "This time must be later than the first one, on the same day.",
  "reminders.form.days": "On which days?",
  "reminders.form.days.needed": "Choose at least one day.",
  "reminders.form.email": "Email me this reminder",

  "reminders.automatic": "From your records",
  "reminders.automatic.about":
    "These take their times from what you entered. They are off until you turn them on.",
  "reminders.automatic.dose": "Dose times",
  "reminders.automatic.dose.about":
    "At each dose time of your current medications that you haven't marked yet.",
  "reminders.automatic.checkup": "Checkups",
  "reminders.automatic.checkup.about":
    "Once for each checkup that is due, at 9 in the morning. A checkup is due from 60 days before its date. For those that are due already, the reminder comes on the next morning after you turn this on.",
  "reminders.automatic.visit": "Visits",
  "reminders.automatic.visit.about": "At 9 in the morning of the day before a planned visit.",

  "reminders.stop": "Stop all reminder emails",
  "reminders.stop.about":
    "Your reminders stay as they are. We don't email any of them until you turn email on again.",
  "reminders.stopped": "We won't email you any reminders.",

  "email.reminder.subject": "You have a reminder",
  "email.reminder.body": `{lines}

Your reminders are here:
{page}

You get this email because you turned it on in ${APP_NAME}. To stop it, open the page above. You can turn off one reminder, or all of these emails.

An email can come late, or not at all. Don't rely on it alone for an important medication.`,
  "email.reminder.walk": "Take a walk.",
  "email.reminder.stand": "Stand up for a moment.",
  "email.reminder.water": "Drink some water.",
  "email.reminder.break": "Take a break.",
  "email.reminder.own": "It's time for a reminder that you wrote yourself.",
  "email.reminder.dose": "Time for a dose.",
  "email.reminder.checkup": "You have a checkup to review.",
  "email.reminder.visit": "You have a visit tomorrow.",
} as const;
