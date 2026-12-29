// Visit shares: showing chosen records to a doctor for a short time, and what the doctor writes
// back. The titles, addresses and log entries never say what is shown.
//
// Nothing here says who the doctor is as if we knew: a name is only what somebody typed.

export const doctorAccess = {
  // For the person
  "doctor.title": "Show your doctor",
  "doctor.about": "Let a doctor see what you choose, and write to you",
  "doctor.intro":
    "You choose what a doctor can see. They open it with a link and a code, without an account, until the time is up or you end it.",
  "doctor.new": "Show something to a doctor",
  "doctor.loadFailed": "We couldn't load this page. Try again in a moment.",
  "doctor.inbox": "From your doctor",
  "doctor.inbox.about": "What a doctor wrote for you, to check",
  "doctor.inbox.waiting.one": "1 thing to check",
  "doctor.inbox.waiting.many": "{count} things to check",

  "doctor.shares": "What a doctor can see now",
  "doctor.shares.none": "You show nothing to a doctor now.",
  "doctor.shares.past": "Before",
  "doctor.share.made": "Made {time}",
  "doctor.share.until": "Open until {time}",
  "doctor.share.openings.none": "Nobody has opened it yet.",
  "doctor.share.openings.one": "Opened once, {time}",
  "doctor.share.openings.many": "Opened {count} times, last {time}",
  "doctor.share.expired": "The time was up on {time}.",
  "doctor.share.ended": "You ended it.",
  "doctor.share.locked":
    "It's locked, because someone typed too many wrong codes. Nobody can open it any more. You can make another one.",
  "doctor.share.sensitive.one": "1 sensitive item that you chose",
  "doctor.share.sensitive.many": "{count} sensitive items that you chose",
  "doctor.share.show": "Show the link and the code",
  "doctor.share.showOf": "Show the link and the code of the one made {time}",
  "doctor.share.end": "End it now",
  "doctor.share.endOf": "End the one made {time}",
  "doctor.share.end.sure": "End it now?",
  "doctor.share.end.means":
    "The link and the code stop working at once. What the doctor has seen or written down, they keep. What they wrote to you stays here.",
  "doctor.share.end.no": "Keep it open",
  "doctor.share.end.failed": "We couldn't end it. It's still open. Try again.",
  "doctor.share.end.done": "It's ended. The link and the code open nothing any more.",

  // Choosing
  "doctor.new.title": "What can the doctor see?",
  "doctor.new.intro":
    "Choose at least one part. The doctor sees what your records say when they open it, also if you change them until then.",
  "doctor.new.parts": "Parts",
  "doctor.new.neverIn":
    "Your period calendar, your documents and your insurance are never shown here.",
  "doctor.new.alwaysIn":
    "Your name is always shown, and your date of birth too if you have saved it.",
  "doctor.section.labResults": "Lab results",
  "doctor.section.measurements": "Weight, blood pressure and resting heart rate",
  "doctor.section.checkIns": "A summary of your check-ins of the last 30 days",
  "doctor.section.pregnancy": "Week by week, with the check-ins that you marked for your doctor",
  "doctor.section.notes": "Your notes on all of these",
  "doctor.new.notes.about":
    "Your notes include what you wrote in the pregnancy check-ins that you marked. What you wrote in your other check-ins is never shown.",
  "doctor.new.needed": "Choose at least one part.",
  "doctor.new.sensitive.about":
    "These are left out unless you choose them, one by one. The doctor's page doesn't say what is missing, only that it may not be complete.",
  "doctor.new.sensitive.sectionOff": "Choose its part above first.",
  "doctor.new.sensitive.leftOut.one": "1 sensitive item is left out.",
  "doctor.new.sensitive.leftOut.many": "{count} sensitive items are left out.",
  "doctor.new.unchecked":
    "Some records came from a document or another system, and you haven't checked them yet. They are not shown.",
  "doctor.new.hours": "How long can they see it?",
  "doctor.new.hours.2": "2 hours",
  "doctor.new.hours.24": "1 day",
  "doctor.new.hours.72": "3 days",
  "doctor.new.hours.168": "7 days",
  "doctor.new.warning":
    "Whoever has the link and the code can see this and keep a copy. Give them only to your doctor.",
  "doctor.new.make": "Make the link",
  "doctor.new.making": "Making…",
  "doctor.new.failed": "We couldn't make it. Try again.",
  "doctor.new.changed": "Something in your records has changed. Look at your choice again.",
  "doctor.new.tooMany": "You have 5 open at the same time. End one to make another.",

  // The link and the code
  "doctor.ready.title": "For your doctor",
  "doctor.ready.scan": "Let the doctor scan this, or send them the link.",
  "doctor.ready.qr": "Code to scan that opens the page for your doctor",
  "doctor.ready.link": "The same as a link",
  "doctor.ready.code": "Say this code to them",
  "doctor.ready.code.about":
    "Don't send it together with the link. After 5 wrong codes, the link stops working.",
  "doctor.ready.close": "Done",
  "doctor.ready.failed": "We couldn't show it. Try again.",
  "doctor.ready.gone": "This one isn't open any more.",

  // What came back
  "doctor.inbox.intro":
    "Whoever had your link and code wrote this. We don't check who they are. Nothing here changes your records unless you add it.",
  "doctor.inbox.none": "There's nothing here yet.",
  "doctor.inbox.toCheck": "To check",
  "doctor.inbox.done": "Checked",
  "doctor.inbox.from": "{name}, not verified",
  "doctor.note.note": "Note",
  "doctor.note.condition": "Condition",
  "doctor.note.medication": "Medication",
  "doctor.note.allergy": "Allergy",
  "doctor.note.measurement": "Measurement",
  "doctor.note.appointment": "Next appointment",
  "doctor.note.keep": "Keep it here",
  "doctor.note.add": "Add to my records",
  "doctor.note.dismiss": "Dismiss",
  "doctor.note.remove": "Remove",
  "doctor.note.dismiss.sure": "Dismiss it?",
  "doctor.note.dismiss.means": "It's deleted for good. Your records stay as they are.",
  "doctor.note.remove.sure": "Remove it from this list?",
  "doctor.note.remove.means": "The record stays, but it no longer says the name of who wrote it.",
  "doctor.note.dismiss.no": "Leave it here",
  "doctor.note.failed": "We couldn't save that. Try again.",
  "doctor.note.kept": "It's kept here.",
  "doctor.note.added": "It's in your records now.",
  "doctor.note.dismissed": "It's deleted.",
  "doctor.note.name": "What it is",
  "doctor.note.when": "When",
  "doctor.note.isAdded": "You added this to your records.",
  "doctor.note.see": "See the record",
  "doctor.note.tooManyMeasurements":
    "You have as many measurements as we can keep. Remove one to add this.",
  "doctor.record.by": "Written by",
  "doctor.record.nameGiven": "The name they typed: {name}",

  // In the records and the PDF
  "record.source.clinician_reported": "Written by a clinician, not verified",
  "pdf.source.clinician_reported": "written by a clinician, not verified",

  // For the doctor, signed out
  "doctor.open.title": "From a patient",
  "doctor.open.intro":
    "A patient wants to show you some of their health records. Ask them for the 6 digit code.",
  "doctor.open.code": "Code",
  "doctor.open.open": "Open",
  "doctor.open.opening": "Opening…",
  "doctor.open.codeNeeded": "Type the 6 digits.",
  "doctor.open.gone":
    "This doesn't open anything. Check the code with the patient. If it's right, the time is up or they ended it, and they can make a new link. After 5 wrong codes, a link stops working.",
  "doctor.open.noLink": "This link isn't complete. Ask the patient for it again.",
  "doctor.open.failed": "We couldn't open it. Try again in a moment.",
  "doctor.view.kept":
    "This record is kept by the patient. It is not a clinical document. Every opening is in the patient's activity log.",
  "doctor.view.incomplete": "This may not be complete.",
  "doctor.view.born": "Date of birth: {date}",
  "doctor.view.asOf": "As of {time}",
  "doctor.view.until": "You can open it until {time}.",
  "doctor.view.close": "Close this page",
  "doctor.view.closed": "It's closed. To see it again, type the code.",
  "doctor.view.over.title": "This is closed",
  "doctor.view.over":
    "The time is up or the patient ended it, so their records are no longer shown. If you were writing something, it is still here and you can copy it.",
  "doctor.view.leftOut": "Left out by the patient",
  "doctor.view.noResults": "No lab results recorded.",
  "doctor.view.lab.result": "Result",
  "doctor.view.lab.range": "The lab's range",
  "doctor.view.lab.flag": "The lab's mark",
  "doctor.view.lab.takenOn": "Sample taken",
  "doctor.view.lab.performedBy": "Lab",
  "doctor.view.lab.panel": "Group on the report",
  "doctor.view.lab.noValue": "not recorded",
  "doctor.view.measurements": "Measurements",
  "doctor.view.measurements.none": "No measurements recorded.",
  "doctor.view.measurements.newest": "Only the newest {count} are shown.",
  "doctor.view.checkIns": "Check-ins by the patient, last {count} days",
  "doctor.view.checkIns.none": "No check-ins in this time.",
  "doctor.view.checkIns.days": "Check-ins on {days} of {count} days.",
  "doctor.view.checkIns.question":
    "{question}: answered on {days} days, lowest {lowest} of 10, highest {highest} of 10.",
  "doctor.view.checkIns.symptom": "{symptom}: on {days} days.",
  "doctor.view.checkIns.about":
    "This only counts what the patient answered. On all other days, nothing is known.",
  "doctor.view.pregnancy": "Pregnancy",
  "doctor.view.pregnancy.none": "The patient isn't following a pregnancy here now.",
  "doctor.view.pregnancy.due":
    "Estimated due date: {date}, from what the patient entered. {weeks} today.",
  "doctor.view.pregnancy.dueOnly": "Estimated due date: {date}, from what the patient entered.",
  "doctor.view.pregnancy.marked": "Check-ins that the patient marked for you",
  "doctor.view.pregnancy.noneMarked": "The patient hasn't marked any check-in for you.",

  // What the doctor writes
  "doctor.write.title": "Write to the patient",
  "doctor.write.intro":
    "The patient gets this as something to check. It changes nothing in their records unless they add it. Don't use this for anything urgent.",
  "doctor.write.name": "Your name",
  "doctor.write.name.hint": "The patient sees it as not verified.",
  "doctor.write.name.needed": "Write your name.",
  "doctor.write.kind": "What do you want to write?",
  "doctor.write.text": "Your note",
  "doctor.write.text.needed": "Write something.",
  "doctor.write.notes": "Notes (optional)",
  "doctor.write.optional": "{label} (optional)",
  "doctor.write.name.condition": "Name of the condition",
  "doctor.write.name.medication": "Name of the medication",
  "doctor.write.allergen": "What they are allergic to",
  "doctor.write.allergen.needed": "Write what they are allergic to.",
  "doctor.write.choose": "Choose one",
  "doctor.write.reason": "Why they take it",
  "doctor.write.visitReason": "What it is for",
  "doctor.write.place": "Clinic or hospital",
  "doctor.write.date": "Date",
  "doctor.write.time": "Time (optional)",
  "doctor.write.date.needed": "Add the date.",
  "doctor.write.send": "Send to the patient",
  "doctor.write.sending": "Sending…",
  "doctor.write.sent": "Sent. The patient can see it now. You can write something else.",
  "doctor.write.failed": "We couldn't send it. What you wrote is still here. Try again.",
  "doctor.write.gone":
    "It wasn't sent. The time is up or the patient ended it. What you wrote is still here, so you can copy it.",
  "doctor.write.tooMany": "This link has brought as many notes as it can. It wasn't sent.",

  // The activity log
  "activity.doctorShareMade": "You made a link and a code for a doctor.",
  "activity.doctorShareShown": "The link and the code for a doctor were shown again.",
  "activity.doctorShareEnded": "You ended what you showed a doctor.",
  "activity.doctorShareOpened": "Someone opened what you showed a doctor, with the link and code.",
  "activity.doctorShareLocked":
    "A link for a doctor was locked, because someone typed too many wrong codes.",
  "activity.doctorNoteReceived": "Someone with your link and code for a doctor wrote to you.",
  "activity.doctorNoteAccepted": "You accepted something from your doctor.",
  "activity.doctorNoteDismissed": "You deleted something from your doctor.",
  "activity.doctorNotesViewed": "What your doctor wrote was viewed.",
  "activity.doctorChoicesViewed": "The list of what you can show a doctor was viewed.",
} as const;
