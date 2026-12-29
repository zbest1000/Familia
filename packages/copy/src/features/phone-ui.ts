// What the shared parts of the phone app say, and its Home and four other places.

export const phoneUi = {
  "phone.ui.add": "Add",
  "phone.ui.now": "Now",
  "phone.ui.loading": "Loading",
  "phone.ui.maybeOld": "This may be out of date.",
  "phone.ui.close": "Close",
  "phone.ui.today": "Today",
  "phone.ui.tomorrow": "Tomorrow",
  "phone.ui.yesterday": "Yesterday",
  // What an iPhone reads for one of the places at the lower edge.
  "phone.ui.tab": "{title}, tab, {at} of {count}",
  "phone.ui.ofTen": "{score} of 10",
  "phone.ui.chart.said":
    "Newest: {newest}, {newestDay}. Lowest: {lowest}, {lowestDay}. Highest: {highest}, {highestDay}.",

  // Each end of a scale, where it stands in a line of its own: "0: No pain".
  "phone.ui.end": "{score}: {words}",
  // Above the button that saves, if the field is a question: "Do you take it? Choose one."
  "phone.ui.fixQuestion": "{field} {problem}",
  // The way back from choosing another one: "Keep Mexico".
  "phone.ui.keep": "Keep {name}",
  // The row in Me and its page: there is nothing to choose there.
  "phone.ui.agreed": "What you agreed to",
  "phone.ui.signedOutHere": "You're signed out on this phone",

  // Home, Records, Add, Family and Me
  "phone.home.emergency": "Emergency card",
  "phone.home.today": "Today",
  "phone.home.marked": "{count} of {all} marked",
  "phone.home.time.marked": "{count} marked",
  "phone.home.time.toMark": "{count} to mark",
  "phone.home.time.later": "{count} later",
  "phone.home.earlier": "{count} earlier times",
  "phone.home.visit": "Visit",
  "phone.home.noTimes": "No dose times today.",
  "phone.home.dosesFailed": "We couldn't load today's medications.",
  "phone.home.listsFailed": "We couldn't load your health records.",
  // In place of "How are you today?" once there is one of today.
  "phone.home.checkIn.done": "You did a check-in today at {time}.",
  "phone.home.checkIn.open": "Open the check-in",
  "phone.home.support": "Write to support",
  "phone.home.noEstimate": "No estimate yet.",
  "phone.home.start": "A good start",
  "phone.home.start.about": "Add what you know. You can stop at any time.",
  "phone.home.start.medication": "Add a medication",
  "phone.home.start.allergy": "Add an allergy",
  "phone.home.start.card": "Make your emergency card",
  "phone.home.setUp": "{count} of 7 answered",
  "phone.home.group.records": "Health records",
  "phone.home.group.daily": "Every day",
  "phone.home.group.people": "People and papers",
  "phone.home.group.health": "Your health",
  "phone.home.group.account": "Account",
  "phone.home.insurance.add": "Your plan and member ID",
  "phone.home.family.open": "Open on the website",
} as const;
