// Reminders in the phone app, which the phone shows itself. A notification can be read by anyone
// who sees the phone, so it never says anything about someone's health. Those texts are the ones
// of the emails: see reminders.ts.

import { APP_NAME } from "../app-name.js";

export const mobileReminders = {
  "reminders.phone.intro":
    "This phone reminds you itself, also without a connection. A reminder can come a few minutes late, or not at all. Don't rely on it alone for an important medicine.",
  "reminders.phone.private":
    "Others may see your phone, so a notification never says what is in your records or what you wrote.",

  // Notifications, and their settings on the phone
  "reminders.phone.channel": "Reminders",
  "reminders.phone.own.body": `Open ${APP_NAME} to read it.`,
  "reminders.phone.last.body": `Open ${APP_NAME} so that this phone can go on reminding you.`,

  "reminders.phone.off.title": "This phone doesn't show your reminders yet",
  "reminders.phone.off.ask": "Allow notifications to get them here.",
  "reminders.phone.off.settings":
    "Notifications are turned off for this app, or only the reminders are. You can turn them on in the settings of your phone.",
  "reminders.phone.off.allow": "Allow notifications",
  "reminders.phone.off.open": "Open the settings",
  "reminders.phone.off.notOpened": "We couldn't open the settings. Look for this app in them.",

  "reminders.phone.failed":
    "This phone may still remind you as before your last change. Check your connection and try again.",

  "reminders.phone.now": "You asked to be reminded",
  "reminders.phone.now.gone":
    "This reminder was changed or deleted after the notification was planned.",
  "reminders.phone.and": "{first} and {last}",
  "reminders.phone.byEmail":
    "This one comes by email too. You can change that on the website, under Reminders.",

  "reminders.phone.keeps.title": "How this phone keeps them",
  "reminders.phone.keeps":
    "It plans up to {most} reminders ahead, for {days} days at most. Checkups and visits are planned for up to {onceDays} days. It plans the next ones each time you open the app, so open it now and then. It can't know what you changed on the website until then.",
  "reminders.phone.keeps.zone":
    "Reminders go by the clock of this phone. When you travel to another time zone, they move with it. Open the app once after you arrive, to be sure.",
  "reminders.phone.keeps.signOut": "When you sign out, this phone stops reminding you.",

  "reminders.phone.text.hint":
    "The notification doesn't show this text, because others may see your phone. You read it in the app.",
  "reminders.phone.time.hint": "Such as 8:30 AM or 20:30",
  "reminders.phone.time.wrong": "Write a time, such as 8:30 AM or 20:30.",
  "reminders.phone.time.said": "This says {time}.",
} as const;
