// What is outside the app: widgets, the Apple Watch and Siri, and the page in the phone app where a
// person turns them on. See docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// Other people see and hear these. So no text here has the name of a medicine, calls a dose missed,
// late or overdue, praises anyone, or says that something is saved before it is.

import { APP_NAME } from "../app-name.js";

const PAGE = "Widgets, watch and Siri";

export const glance = {
  // The page. An Android phone has only widgets
  "phone.out.title": PAGE,
  "phone.out.title.android": "Widgets",
  // Below its name, in Me
  "phone.out.about": "What shows outside the app",
  "phone.out.intro": `Small parts of ${APP_NAME} outside the app. They show nothing about your health until you turn it on.`,

  "phone.out.home": "On your home and lock screen",
  "phone.out.home.android": "On your home screen",
  "phone.out.dose.about": "Shows the time and how many. Never the name.",
  "phone.out.checkIn.about": "Shows if you saved one today.",
  "phone.out.checkIn.about.iphone":
    "Shows if you saved one today. It can also be seen beside your home screen while the phone is locked.",
  "phone.out.card.about": "Shows the allergies on your card.",
  "phone.out.card.makeFirst": "Make your emergency card first.",
  "phone.out.whoSees":
    "Anyone who sees your phone can read what you turn on, also while it is locked.",
  "phone.out.whoSees.android": "Anyone who sees your home screen can read what you turn on.",
  "phone.out.stays.android":
    "A widget keeps its last picture if you stop the app in your phone's settings, or if the phone puts it to sleep, until you open the app again.",
  "phone.out.needsNewer": "Widgets need iOS 17 or newer.",
  "phone.out.loadFailed": "We couldn't load what is turned on.",
  "phone.out.notOn": "We couldn't turn this on. Try again.",
  "phone.out.notOff": "We couldn't turn this off, so it may still show. Try again.",
  "phone.out.notYet": `It's on, but we couldn't load what it shows. It comes when you open ${APP_NAME} with a connection.`,

  "phone.out.add": "How to add a widget",
  "phone.out.add.iphone": `Press and hold an empty place on your home screen. Press Edit, then Add Widget. Look for ${APP_NAME}.`,
  "phone.out.add.android": `Press and hold an empty place on your home screen. Press Widgets. Look for ${APP_NAME}.`,

  "phone.out.watch": "On your Apple Watch",
  "phone.out.watch.face": "Next dose on the watch face",
  "phone.out.watch.doses": "Doses in the watch app",
  "phone.out.watch.doses.about":
    "Shows the times and how many, and lets you mark them. Never the name.",
  "phone.out.watch.goes": `What you turn off goes the next time ${APP_NAME} opens on your watch.`,
  "phone.out.watch.coming": "Goes to your watch when it is near.",
  "phone.out.watch.still": `Still on your watch. It goes the next time ${APP_NAME} opens there.`,
  "phone.out.watch.install": `Install ${APP_NAME} from the Watch app on your iPhone.`,

  "phone.out.watchCard.none": "Your card is not on your watch.",
  "phone.out.watchCard.code":
    "Without a passcode on your watch, anyone who holds it can read your card. With one, anyone who can unlock it.",
  "phone.out.watchCard.signOut": `When you sign out, the card goes the next time ${APP_NAME} opens on the watch.`,
  "phone.out.watchCard.keep": "Keep it on my watch",
  "phone.out.watchCard.noCode":
    "Your watch has no passcode, so we don't put your card on it. Set one on your watch first.",
  "phone.out.watchCard.codeGone":
    "Your watch has no passcode now. Anyone who holds it can read your card.",
  "phone.out.watchCard.kept": "Your card is on your watch. Updated {date}.",
  "phone.out.watchCard.coming": "Your card goes to your watch when it is near.",
  "phone.out.watchCard.failed": "We couldn't put the card on your watch. Try again.",
  "phone.out.watchCard.remove": "Remove it from my watch",
  "phone.out.watchCard.removing": `The card goes the next time ${APP_NAME} opens on your watch.`,
  "phone.out.watchCard.gone": "The card is gone from your watch.",

  "phone.out.siri": "Siri",
  "phone.out.siri.log": "Log doses with Siri",
  "phone.out.siri.log.about":
    "Siri says the time of a dose aloud, and asks before it logs anything. Never the name.",
  "phone.out.siri.say.dose": `"Log a dose in ${APP_NAME}"`,
  "phone.out.siri.say.checkIn": `"Start a check-in in ${APP_NAME}"`,
  "phone.out.siri.say.card": `"Open my emergency card in ${APP_NAME}"`,

  "phone.out.lost": "If you lose your phone or watch",
  "phone.out.lost.about":
    "Signing it out from another device doesn't empty its widgets or your watch at once. Use Find My to erase it.",
  "phone.out.lost.android": "If you lose your phone",
  "phone.out.lost.about.android":
    "Signing it out from another device doesn't empty its widgets at once. Use Find Hub to erase it.",

  "phone.out.emergency": "In an emergency",
  "phone.out.emergency.about":
    "Nobody can open the card on a locked phone. Fill in the medical card of your phone too: it opens without a code.",
  "phone.out.emergency.about.android":
    "Nobody can open the card on a locked phone. Fill in the emergency information of your phone too.",

  // The way to the page, once, on Today's medications
  "phone.out.offer": "Your widget can show the time of your next dose. Others may see it.",
  "phone.out.offer.choose": "Choose what it shows",

  // What came from a watch or Siri, on the pages of the phone
  "phone.out.sent.waiting": "{count} from your watch or Siri waiting to be saved.",
  "phone.out.sent.refused": "A dose from your watch or Siri wasn't saved. Look at the times below.",
  "phone.out.sent.partly":
    "Some doses of {time} from your watch or Siri were saved, others not. Look at them below.",
  // More than a week later, when the time is not kept any more
  "phone.out.sent.partly.before":
    "Some doses from your watch or Siri were saved, others not. Look at your past doses.",
  "phone.out.sent.already":
    "A dose from your watch or Siri was already marked. Nothing was changed.",
  "phone.out.sent.unsure":
    "We don't know if a dose from your watch or Siri was saved. Look at its day in your past doses.",
  "phone.out.sent.checkIn": "A check-in from your watch wasn't saved.",
  "phone.out.sent.checkIn.unsure":
    "We don't know if a check-in from your watch was saved. Look at your past check-ins before you do it again.",
  "phone.out.sent.undo":
    "An undo from your watch changed nothing. Look at what is saved for that dose.",
  "phone.out.sent.undo.unsure":
    "We don't know if an undo from your watch worked. Look at its day in your past doses.",

  // Signing out, and in again
  "phone.out.signOut.lost":
    "{count} from your watch or Siri not saved yet. If you sign out now, they are lost.",
  "phone.out.signOut.unsure":
    "We can't tell if everything from your watch or Siri is saved. If you sign out now, what isn't saved is lost.",
  "phone.out.signOut.unread":
    "Something from your watch or Siri may not be saved. To read about it, open Today's medications or your check-in first. If you sign out now, that is gone.",
  "phone.out.signOut.watch": "Doses still on your watch are lost too.",
  "phone.out.signIn.card": `Your emergency card may still be on your watch. To remove it, open ${APP_NAME} on the watch while it is near this iPhone.`,
  "phone.out.signIn.other": `Something from an earlier sign-in may still be on the watch. Open ${APP_NAME} on the watch while it is near this iPhone.`,

  // On the website, below the list of devices
  "sessions.widgets":
    "If you lost a phone, its widgets and a watch may still show what was turned on there. Use Find My, or Find Hub on Android, to erase it.",

  // Widgets
  "widget.dose": "Next dose",
  "widget.dose.about": "Opens your day. You choose in the app if it shows the time.",
  "widget.dose.private": "Open to see your day.",
  "widget.start": `Open ${APP_NAME} to use this widget.`,
  "widget.old": `Open ${APP_NAME} to bring this up to date.`,
  "widget.dose.one": "1 dose",
  "widget.dose.many": "{count} doses",
  "widget.dose.still": "{count} still to mark",
  "widget.dose.done": "Nothing left today",
  "widget.checkIn": "Check-in",
  "widget.checkIn.about": "Starts a check-in with one press.",
  "widget.checkIn.ask": "How are you today?",
  "widget.checkIn.start": "Start",
  "widget.checkIn.saved": "Saved today",
  "widget.card.about": "Opens your emergency card.",
  "widget.card.open": "Open",
  "widget.card.count.one": "1 allergy. Open the card to read it.",
  "widget.card.count": "{count} allergies. Open the card to read them.",
  "widget.card.short": "Allergies, not verified",
  "widget.card.updated": "Updated {date}",
  "widget.waiting": "Waiting to be saved",
  "widget.waiting.short": "Waiting",
  "widget.waiting.one": "1 waiting to be saved",
  "widget.waiting.many": "{count} waiting to be saved",
  // One line above the clock of an iPhone, or on a watch face
  "widget.line.next": "Next dose {time}",
  "widget.line.now": "Now: {time}",
  "widget.line.tomorrow": "Tomorrow {time}",
  "widget.tomorrowAt": "Tomorrow, {time}",
  // Android can leave an old picture for hours, so there the day has its name: "Monday, 2 doses"
  "widget.day": "{day}, {words}",
  "widget.day.noTimes": "No dose times on {day}.",
  "widget.day.saved": "Saved {day}, {time}",
  "widget.day.later": "{count} later times",
  // Below the next time: these came before it, and are not part of it
  "widget.day.earlier": "{count} earlier to mark",

  // The same for a screen reader: a widget has one name that says all of it
  "widget.said.private": `${APP_NAME}. Open to see your day.`,
  "widget.said.old": `${APP_NAME}. Open the app to bring this up to date.`,
  "widget.said.next": "Next dose at {time}, {doses}.",
  "widget.said.now": "Now: {time}, {count} to mark.",
  "widget.said.still": "{count} still to mark today.",
  "widget.said.done": "Nothing left to mark today. Next dose tomorrow at {time}.",
  "widget.said.day": "Today, {count} of {all} marked.",
  "widget.said.time": "{time}, {words}.",
  "widget.said.isNow": "Now.",
  "widget.said.waiting": "{time}, waiting to be saved.",
  "widget.said.checkIn": "Start a check-in.",
  "widget.said.checkIn.saved": "Check-in saved today at {time}. Start another one.",
  "widget.said.card": "Open emergency card.",
  "widget.said.card.names":
    "Emergency card. Allergies: {names}. Entered by the patient, not verified. Updated {date}.",

  // The same on Android, where the day has its name here too
  "widget.said.on.next": "Next dose on {day} at {time}, {doses}.",
  "widget.said.on.now": "Now: {day} at {time}, {count} to mark.",
  "widget.said.on.still": "{count} still to mark on {day}.",
  "widget.said.on.all": "{day}, {count} of {all} marked.",
  "widget.said.on.saved": "Check-in saved on {day} at {time}. Start another one.",

  // The watch
  "watch.signedOut": `Open ${APP_NAME} on your iPhone and sign in there. This watch follows by itself.`,
  "watch.notHere": "Not on this watch",
  "watch.notUpToDate": "Not up to date",
  "watch.nextLine": "{time}, {doses}",
  "watch.nowLine": "Now, {count} to mark",
  "watch.doses": "Doses",
  "watch.doses.off": "Your doses are not on this watch.",
  "watch.doses.how": `To see them here, open ${APP_NAME} on your iPhone: Me, then ${PAGE}.`,
  "watch.doses.tookAll": "I took all {count}",
  "watch.doses.skippedAll": "I skipped all {count}",
  "watch.doses.button": "{button}, {time}",
  "watch.doses.some": "Only some? Use your iPhone.",
  "watch.doses.old": `We don't have today's doses yet. Open ${APP_NAME} on your iPhone.`,
  "watch.doses.already": "This was already marked.",
  "watch.doses.partly": "Some of these were saved. Look at {time} on your iPhone.",
  "watch.doses.notSent": "This was not saved. Look on your iPhone.",
  "watch.doses.asOf": "As of {time}",
  "watch.doses.yesterday": "Yesterday, {time}",
  "watch.doses.setTimes": "No dose times yet. You set them on the website.",
  "watch.doses.unsure":
    "We don't know if this was saved. Look on your iPhone before you try again.",
  "watch.undo.waiting": "Undo is waiting for your iPhone.",
  "watch.undo.until": "Until then, your records may still say {state}.",
  "watch.undo.changed": "This was changed meanwhile. Look on your iPhone.",
  "watch.undo.unsure": "We don't know if this was undone. Look on your iPhone.",
  "watch.waiting": "Waiting for your iPhone.",
  "watch.waiting.kept": "It's kept on this watch until then.",
  "watch.checkIn.at": "{at} of {all}",
  "watch.checkIn.answered": "{question} {score} of 10",
  "watch.checkIn.notAnswered": "{question} not answered",
  "watch.checkIn.cell": "{question}, {score} of 10",
  "watch.checkIn.already": "This check-in was saved before. Look on your iPhone.",
  "watch.checkIn.unsure":
    "We don't know if your check-in was saved. Look on your iPhone before you save it again.",
  "watch.checkIn.skip": "Skip",
  "watch.checkIn.change": "Change",
  "watch.checkIn.nothing": "Answer at least one question.",
  "watch.checkIn.more": "Symptoms and a note are on your iPhone.",
  "watch.card.none": "Your card is not on this watch.",
  "watch.card.how": `To keep it here, open ${APP_NAME} on your iPhone: Me, then ${PAGE}.`,
  "watch.card.noCard": "You don't have a card yet. Make it on your iPhone.",
  "watch.card.sideButton": "For an emergency call, press and hold the side button.",
  "watch.card.isCopy":
    "This is the copy on this watch. The card may have changed since it was updated.",
  "watch.card.dimmed": "Raise the wrist or tap to read it.",

  // Siri. What it says aloud names no medicine, and "logged" only comes once it is saved
  "siri.dose": "Log a dose",
  "siri.dose.phrase.1": `Log a dose in ${APP_NAME}`,
  "siri.dose.phrase.2": `Log my dose in ${APP_NAME}`,
  "siri.dose.phrase.3": `I took my dose in ${APP_NAME}`,
  "siri.dose.off": `Turn this on in ${APP_NAME} first.`,
  "siri.dose.off.how": `Me, then ${PAGE}`,
  "siri.dose.ask": "Did you take your {time} dose?",
  "siri.dose.askAll": "Did you take all {count} doses of {time}?",
  "siri.dose.askYesterday": "Did you take yesterday's {time} dose?",
  "siri.dose.askAllYesterday": "Did you take all {count} of yesterday's {time} doses?",
  "siri.dose.yes": "Yes",
  "siri.dose.no": "No",
  "siri.dose.logged": "Dose logged.",
  "siri.dose.logged.many": "Doses logged.",
  "siri.dose.notLogged": "Nothing is logged.",
  "siri.dose.oneByOne": `You can mark them one by one in ${APP_NAME}.`,
  "siri.dose.which": "Which time?",
  "siri.dose.which.times": "{times}, or {last}?",
  "siri.dose.notNear": "There's nothing to log now.",
  "siri.dose.later": `You can mark a later dose in ${APP_NAME}.`,
  "siri.dose.allMarked": "Nothing left to log today.",
  "siri.dose.noTimes": "There's nothing to log today.",
  "siri.dose.waits": "That one is waiting to be saved.",
  "siri.dose.partly": `Some of these were logged. Look in ${APP_NAME}.`,
  "siri.dose.old": `I don't have today's doses yet. Open ${APP_NAME} first.`,
  "siri.dose.signedOut": `Open ${APP_NAME} and sign in first.`,
  "siri.dose.open": `Open ${APP_NAME}`,
  "siri.dose.kept": "It's not logged yet. It's kept on this iPhone and saved as soon as possible.",
  "siri.dose.unsure": `I don't know if that was logged. Look in ${APP_NAME} before you try again.`,
  "siri.dose.refused": "That wasn't logged. Please try again.",
  "siri.checkIn": "Start a check-in",
  "siri.checkIn.phrase.1": `Start a check-in in ${APP_NAME}`,
  "siri.checkIn.phrase.2": `Check in with ${APP_NAME}`,
  "siri.checkIn.opening": "Opening your check-in.",
  "siri.card": "Open my emergency card",
  "siri.card.phrase.1": `Open my emergency card in ${APP_NAME}`,
  "siri.card.phrase.2": `Show my emergency card in ${APP_NAME}`,
  "siri.card.opening": "Opening your emergency card.",
} as const;
