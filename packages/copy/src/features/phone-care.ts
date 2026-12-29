// The phone app: health questions, checkups, reminders and health apps. Every key begins with "phone.care.".

export const phoneCare = {
  // Checkups
  "phone.care.later": "Later",
  "phone.care.feelsWrong": "If something feels wrong, don't wait. Call your doctor.",
  "phone.care.noCheckups": "You haven't added a checkup yet.",
  "phone.care.dueNone.others":
    "Nothing here is due now. This doesn't count what is sensitive or hidden below.",
  "phone.care.hidden.sensitive":
    "It is hidden now. You find it below, with your sensitive checkups.",

  // Reminders
  "phone.care.reminders.intro":
    "This phone reminds you itself, also without a connection. A reminder can come a few minutes late, or not at all.",
  "phone.care.dontRely": "Don't rely on it alone for an important medicine.",
  "phone.care.everyMinutes": "Every {minutes} minutes",
  "phone.care.between": "{from} to {to}, {days}",
  "phone.care.everyDay": "every day",
  "phone.care.everyDay.alone": "Every day",
  "phone.care.next": "Next: {day} at {time}",

  // Health apps: the phone said no before
  "phone.care.allowAgain": "Allow again",

  // What was brought in. The name stands at the left, and this at the right.
  "phone.care.asleep": "Asleep",
  "phone.care.asleep.value": "{hours} h {minutes} min",
  "phone.care.heartRate": "{low} to {high} a minute",
  "phone.care.heartRate.one": "{value} a minute",
  "phone.care.oxygen": "{low} to {high} %",
  "phone.care.oxygen.one": "{value} %",
} as const;
