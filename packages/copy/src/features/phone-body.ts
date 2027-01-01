// The phone app: the period calendar and Week by week. Every key begins with "phone.body.".

export const phoneBody = {
  // The calendar. The warning of `cycle.estimates.warning` always stands directly below an estimate.
  "phone.body.next": "Your next period may start around {date}",
  "phone.body.none":
    "There is no estimate yet. It needs two full cycles, so the start of three periods.",
  "phone.body.none.how":
    "You can also enter earlier periods. For each one, enter the first and the last day. If it lasted longer than 8 days, enter the days in between too.",
  "phone.body.goToday": "Go to today",
  // In the room of "Go to today" while they look at this month.
  "phone.body.tapDay": "Tap a day to add something.",
  "phone.body.noDays": "None of these days is here yet. What we estimate is above.",
  "phone.body.cleared":
    "Nothing is chosen. To take this day away, use “Delete this day” at the end of the page.",
  // There are only answers to tap for a day, and no field for words of their own.
  "phone.body.addToday": "Add something for today",
  "phone.body.legend.entry": "You added something",
  "phone.body.mark.entry": "you added something",
  "phone.body.unsaved": "{date} isn't saved yet",
  "phone.body.unsaved.open": "Open it to save it.",
  "phone.body.daySaved": "{date} is saved.",
  "phone.body.deleteDay": "Delete what you added for this day?",
  "phone.body.dayDeleted": "What you added for {date} is deleted.",
  "phone.body.turnOff": "Turn off the calendar",
  "phone.body.pain": "Pain {pain} of 10",
  "phone.body.unit.days": "days",
  "phone.body.unit.oneDay": "day",
  "phone.body.period": "Period: {length}",

  // Week by week
  "phone.body.private":
    "Only you can see this page. It isn't in your doctor packet, and it isn't on Home unless you turn that on.",
  "phone.body.loadFailed": "We couldn't load your weeks. Try again in a moment.",
  "phone.body.duePassed":
    "The estimated due date was {date}. We don't count the weeks any more. You can change the date or stop following this below.",
  "phone.body.basis.missing": "Choose the date that you know.",
  // One that they left before it was saved. `phone.body.unsaved.open` stands below it.
  "phone.body.checkIn.unsaved": "Your check-in isn't saved yet",
  // The line has 40 marks, and what it shows is said in one sentence.
  "phone.body.week": "Week {week}",
  "phone.body.weekSaid": "You are in week {week} of about 40.",
  "phone.body.weekFirst": "You are at the start of about 40 weeks.",
  "phone.body.weekOver": "You are in week {week}. The line ends at week 40.",
  "phone.body.checkIns.pain": "Pain: {answer} of 10",
  "phone.body.checkIns.marked": "To tell my doctor",
  "phone.body.checkIns.only": "Show only what I want to tell my doctor",
  // It is the counting that stops here. No word may sound as if it were the pregnancy.
  "phone.body.stop.open": "Stop following this",
  "phone.body.stop.yes": "Stop following",
  "phone.body.stop.done": "The weeks are no longer counted. Your check-ins are still here.",
  "phone.body.stop.failed": "We couldn't change this. Try again in a moment.",
  "phone.body.stop.unsure": "We don't know if this has stopped. Look again to see.",
  "phone.body.stop.notYet":
    "It had not stopped when we looked just now, but it still may. Look again in a moment, or press “Stop following” again.",
  "phone.body.stopped": "Followed until {date}",
  "phone.body.again": "Follow it again",
  "phone.body.again.done": "The weeks are counted again.",
  "phone.body.another": "Follow another pregnancy",
  "phone.body.delete.open": "Delete these weeks and check-ins",
  "phone.body.delete.title": "Delete these weeks and check-ins?",
  "phone.body.delete.done": "The weeks and check-ins are deleted.",
} as const;
