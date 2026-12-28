// The check-in, the check-ins that are saved, and what they say about a period.
//
// The summary counts and quotes. Never let it say what an answer means, or that one is good
// or bad. "Not answered" is never "none".

export const journal = {
  // The questions. Both ends of each scale say what they mean, wherever it is asked.
  "journal.pain": "Pain",
  "journal.pain.low": "No pain",
  "journal.pain.high": "Worst pain imaginable",
  "journal.mental": "Mood",
  "journal.mental.low": "Very low",
  "journal.mental.high": "Very good",
  "journal.energy": "Energy",
  "journal.energy.low": "Very low",
  "journal.energy.high": "Very high",
  // Asked on the phone and in older check-ins only
  "journal.physical": "Physical",
  "journal.physical.low": "Very bad",
  "journal.physical.high": "Very good",
  "journal.clear": "Clear",
  "journal.clear.about": "Clear your answer about {question}",
  "journal.symptoms": "Symptoms",
  "journal.symptoms.hint": "Tap all that you have.",
  "journal.symptom.headache": "Headache",
  "journal.symptom.nausea": "Nausea",
  "journal.symptom.fatigue": "Fatigue",
  "journal.symptom.anxious": "Anxious",
  "journal.symptom.lowMood": "Low mood",
  "journal.symptom.jointPain": "Joint pain",
  "journal.symptom.backPain": "Back pain",
  "journal.symptom.insomnia": "Insomnia",
  "journal.symptom.dizziness": "Dizziness",
  "journal.symptom.shortBreath": "Shortness of breath",
  "journal.note": "Note",
  "journal.save": "Save check-in",
  "journal.goHome": "Go home",
  "journal.seePast": "See your past check-ins",

  // The list
  "journal.title": "Past check-ins",
  "journal.about": "How you felt on other days",
  "journal.intro":
    "All the check-ins that you saved. Open one to read it, correct it or delete it.",
  "journal.byDay": "By day",
  "journal.none": "You have no check-ins yet.",
  "journal.loadFailed": "We couldn't load your check-ins. Try again in a moment.",
  "journal.older": "Show older check-ins",
  "journal.score": "{value} of 10",
  "journal.answer": "{question} {value} of 10",
  "journal.hasNote": "With a note",
  "journal.new": "Start a check-in",

  // The summary
  "journal.summary": "Summary",
  "journal.summary.intro":
    "This counts what you saved. It doesn't say what it means. Only you see it here. It isn't in your doctor packet.",
  "journal.summary.period": "Which days?",
  "journal.summary.last": "Last {count} days",
  "journal.summary.choose": "Choose dates",
  "journal.summary.first": "First day",
  "journal.summary.end": "Last day",
  "journal.summary.show": "Show summary",
  "journal.summary.needed": "Choose a day.",
  "journal.summary.swapped": "The last day is before the first day. Check both dates.",
  "journal.summary.tooLong": "Choose {most} days or fewer.",
  "journal.summary.range": "{first} to {last}",
  "journal.summary.oneDay": "1 day",
  "journal.summary.days": "{count} days",
  "journal.summary.nothing": "You saved no check-ins in this time.",
  "journal.summary.checkIns": "You did a check-in on {days} of {period}.",
  "journal.summary.pain": "Pain recorded on {days} of {period}, highest {highest} of 10.",
  "journal.summary.noPain": "Pain not recorded in this time.",
  "journal.summary.scale":
    "{question} recorded on {days} of {period}, lowest {lowest} of 10, highest {highest} of 10.",
  "journal.summary.symptom": "{symptom} recorded on {days} of {period}.",
  "journal.summary.notes": "A note on {days} of {period}.",
  "journal.summary.gaps": "Days without an answer are left out. They don't count as 0.",

  // One of them
  "journal.one": "Check-in",
  "journal.one.when": "When",
  "journal.one.loadFailed": "We couldn't load this check-in. Try again in a moment.",
  "journal.one.notFound": "We can't find this check-in.",
  "journal.all": "All past check-ins",
  "journal.correct": "Correct",
  "journal.delete": "Delete",
  "journal.delete.title": "Delete this check-in?",
  "journal.delete.about": "It's deleted for good. This can't be undone.",
  "journal.delete.yes": "Delete it for good",
  "journal.delete.no": "Keep it",
  "journal.delete.failed": "We couldn't delete it. It's still here. Try again.",
  "journal.delete.unsure":
    "We don't know if it was deleted. That can take a moment. Look again to see.",
  "journal.delete.notYet":
    "It was still here when we looked just now, but it may still be deleted. Look again in a moment, or delete it again.",

  // Correcting one
  "journal.edit": "Correct a check-in",
  "journal.edit.intro": "You did this check-in on {when}. That stays as it is.",
  "journal.edit.nothing":
    "Leave at least one answer or a note. To take all of it away, delete the check-in.",
  "journal.edit.gone":
    "This check-in was deleted somewhere else, so your changes weren't saved. They can't be saved any more.",
  "journal.edit.changed":
    "This check-in was changed somewhere else while you had it open. Nothing is saved yet. What you entered is still here. Which one do you want to keep?",
  "journal.edit.changed.there": "Saved now:",
  "journal.edit.changed.mine": "Save what I entered",
  "journal.edit.changed.theirs": "Use what was saved",

  // The form of a new one, when it was saved before and corrected on its own page
  "journal.again":
    "This check-in was already saved, and you corrected it after that. What you entered here isn't saved. Which one do you want to keep?",
  "journal.again.gone":
    "The saved check-in was deleted somewhere else. What you entered is still here. You can save it as a new one.",

  // Above any page, after the page of the form was left. Nothing about health.
  "journal.left.saved": "Your check-in is saved.",
  "journal.left.deleted": "The check-in is deleted.",
  "journal.left.notDeleted": "We couldn't delete the check-in. It's still there.",
  "journal.left.deleteUnsure":
    "We don't know if the check-in was deleted. Look at it again to be sure.",
  "journal.left.changed":
    "Your check-in isn't saved yet, because it was changed or deleted somewhere else. What you entered is still there.",
} as const;
