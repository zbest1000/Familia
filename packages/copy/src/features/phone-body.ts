// The phone app: the period calendar and Week by week. Every key begins with "phone.body.".

export const phoneBody = {
  // The calendar. The warning of `cycle.estimates.warning` always stands directly below an estimate.
  "phone.body.next": "Your next period may start around {date}",
  "phone.body.until": "The next period may last until around {date}.",
  "phone.body.none":
    "There is no estimate yet. It needs two full cycles, so the start of three periods.",
  "phone.body.none.how":
    "You can also enter earlier periods. For each one, enter the first and the last day. If it lasted longer than 8 days, enter the days in between too.",
  "phone.body.goToday": "Go to today",
  // In the room of "Go to today" while they look at this month.
  "phone.body.tapDay": "Tap a day to write down how it was.",
  "phone.body.noDays": "None of these days is here yet. What we estimate is above.",
  "phone.body.cleared":
    "Nothing is chosen. To take this day away, use “Delete this day” at the end of the page.",
  "phone.body.unit.days": "days",
  "phone.body.unit.oneDay": "day",
  "phone.body.period": "Period: {length}",

  // Week by week. The line has 40 marks, and what it shows is said in one sentence.
  "phone.body.week": "Week {week}",
  "phone.body.weekSaid": "You are in week {week} of about 40.",
  "phone.body.weekFirst": "You are at the start of about 40 weeks.",
  "phone.body.weekOver": "You are in week {week}. The line ends at week 40.",
  "phone.body.checkIns.all": "All",
  "phone.body.checkIns.marked": "To tell my doctor",
  "phone.body.checkIns.only": "Show only what I want to tell my doctor",
  "phone.body.end.unsure": "We don't know if it was ended. Look again to see.",
  "phone.body.end.notYet":
    "It had not ended when we looked just now, but it may still end. Look again in a moment, or end it again.",
} as const;
