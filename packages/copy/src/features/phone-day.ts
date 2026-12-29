// The phone app: check-ins and doses. Every key begins with "phone.day.".

export const phoneDay = {
  "phone.day.leaveOut": "Leave out what you don't want to answer.",
  "phone.day.done": "Done",
  "phone.day.correct": "Correct it",

  // The button says what they did, and the tag after it what is saved: never the same word.
  "phone.day.took": "I took it",
  "phone.day.took.label": "I took it: {name}, {time}",
  "phone.day.skip": "I skipped it",
  "phone.day.skip.label": "I skipped it: {name}, {time}",
  "phone.day.marked": "{count} of {all} marked",
  "phone.day.noTimes": "Your medications have no dose times yet.",

  // The summary of past check-ins. It counts and quotes, and never says what a number means.
  "phone.day.ownDates": "Choose the dates",
  "phone.day.checkInDays": "Days with a check-in",
  "phone.day.ofDays": "of {period}",
  "phone.day.onDays": "{days} of {period}",
  "phone.day.highest": "Highest {highest} of 10",
  "phone.day.between": "{lowest} to {highest} of 10",
} as const;
