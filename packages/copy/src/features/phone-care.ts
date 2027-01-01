// The phone app: health questions, checkups, reminders and health apps. Every key begins with "phone.care.".

import { APP_NAME } from "../app-name.js";

export const phoneCare = {
  // Health questions
  "phone.care.add.allergies":
    "If you have allergies, add them to your records. That answers this question.",
  "phone.care.add.medications":
    "If you take any, add them to your records. That answers this question.",
  "phone.care.add.conditions":
    "If you have any, add them to your records. That answers this question.",
  "phone.care.inRecords": "{count} in your records",
  "phone.care.organs": "Organs you have",
  "phone.care.others.optional": "You can leave this out.",
  "phone.care.answer.needed": "Choose an answer.",
  "phone.care.measure.needed": "Write a number, or choose one of the answers below.",
  "phone.care.relative.remove": "Remove this entry?",

  // Checkups
  "phone.care.later": "Later",
  "phone.care.feelsWrong": "If something feels wrong, don't wait. Call your doctor.",
  "phone.care.noCheckups": "You haven't added a checkup yet.",
  "phone.care.dueNone.others":
    "Nothing here is due now. This doesn't count what is sensitive or hidden below.",
  "phone.care.dueNone.known": "Nothing that we know of is due now.",
  "phone.care.dueNone.uncounted": "This doesn't count what is sensitive or hidden below.",
  "phone.care.needsInfo": "We need an answer first",
  "phone.care.needsInfo.about": "We don't know yet if these are due.",
  "phone.care.cantTell": "We can't tell if these are due",
  "phone.care.cantTell.about":
    "You don't know an answer, or chose not to give it. That is fine. Ask your doctor about these.",
  "phone.care.answerNow": "Answer now",
  "phone.care.checkup.more": "Dates and changes",
  "phone.care.checkup.delete": "It's deleted for good, with all its dates. You can't undo this.",
  "phone.care.clearAnswer": "Take back my answer",
  "phone.care.clearAnswer.for": "Take back my answer: {question}",
  "phone.care.hidden.sensitive":
    "It is hidden now. You find it below, with your sensitive checkups.",

  // Reminders
  "phone.care.reminders.intro":
    "This phone reminds you itself. A reminder can come a few minutes late, or not at all.",
  "phone.care.dontRely": "Don't rely on it alone for an important medication.",
  "phone.care.everyMinutes": "Every {minutes} minutes",
  "phone.care.everyHour": "Every hour",
  "phone.care.everyHours": "Every {hours} hours",
  "phone.care.between": "{from} to {to}, {days}",
  "phone.care.everyDay": "every day",
  "phone.care.everyDay.alone": "Every day",
  "phone.care.weekdays": "Monday to Friday",
  /** For a screen reader, after the name. */
  "phone.care.schedule.every": "{days}, {every}, {from} to {to}",
  "phone.care.next": "Next: {day} at {time}",
  "phone.care.notShown": "Won't show until you allow notifications.",
  "phone.care.notShown.unknown": "We don't know if this phone shows it.",
  "phone.care.notShown.maybe": "This phone may not have this one yet.",
  "phone.care.notShown.sheet": "This phone doesn't show this reminder",
  "phone.care.turnOff": "Turn it off",
  "phone.care.automatic.dose": "At each dose time that you haven't marked yet.",
  "phone.care.automatic.checkup": "At 9 in the morning when a checkup is due.",
  "phone.care.automatic.visit": "At 9 in the morning of the day before a visit.",
  "phone.care.keeps.offline": "It also works without a connection.",
  "phone.care.keeps.checkups":
    "A checkup is due from 60 days before its date, and you are reminded of it once. If it is due already, the reminder comes on the next morning after you turn this on.",
  "phone.care.when.every": "Every so often, between two times",
  "phone.care.time": "Time",
  "phone.care.time.hint": "Such as {time}",
  "phone.care.time.wrong": "Write a time, such as {time}.",

  "phone.care.reminder.delete":
    "It's deleted for good. You can't undo this. You can also turn it off and keep it.",

  // Health apps: the phone said no before
  "phone.care.notAllowed.some": `Your phone doesn't let ${APP_NAME} read these: {kinds}. You can allow them in {app}.`,
  "phone.care.allowAgain": "Allow again",
  "phone.care.leaveOff": "Leave it off",

  // The numbers from the phone. The name stands at the left, and this at the right.
  "phone.care.from": "From {app}",
  "phone.care.asleep": "Asleep",
  "phone.care.asleep.value": "{hours} h {minutes} min",
  "phone.care.heartRate": "{low} to {high} beats a minute",
  "phone.care.heartRate.one": "{value} beats a minute",
  "phone.care.oxygen": "{low} to {high} %",
  "phone.care.oxygen.one": "{value} %",
} as const;
