import { APP_NAME } from "../app-name.js";

/**
 * The PIN and the quick way (a face or a fingerprint) that open the phone app. Others may look at the
 * phone while it is locked, so nothing here says who it belongs to or what is in it.
 */
export const phoneLock = {
  // Make a PIN, right after signing in
  "phone.lock.make": "Make a PIN",
  "phone.lock.make.about": `You'll enter it each time you open ${APP_NAME} on this phone.`,
  "phone.lock.make.hint": "Six digits. Don't use your birthday.",
  "phone.lock.again": "Enter it once more",
  "phone.lock.startAgain": "Start again",
  "phone.lock.different": "Those two were different. Start again.",
  "phone.lock.saving": "Saving your PIN…",
  "phone.lock.notKept": "This phone couldn't keep your PIN. Try again.",
  "phone.lock.weak.same": "All the same digit is easy to guess. Try another one.",
  "phone.lock.weak.run": "Digits in a row are easy to guess. Try another one.",
  "phone.lock.weak.repeat": "A pattern that repeats is easy to guess. Try another one.",
  "phone.lock.weak.common": "Many people use this one. Try another one.",
  // Offer the quick way. Each kind has its own words: two names, and Android, which doesn't say what it has
  "phone.lock.offer.faceId": "Open with Face ID?",
  "phone.lock.offer.touchId": "Open with Touch ID?",
  "phone.lock.offer.android": "Open with your fingerprint or face?",
  "phone.lock.offer.about": "It's faster. Your PIN still works whenever you want.",
  "phone.lock.who.faceId": `Anyone whose face is saved on this phone can open ${APP_NAME} with it.`,
  "phone.lock.who.touchId": `Anyone whose fingerprint is saved on this phone can open ${APP_NAME} with it.`,
  "phone.lock.who.android": `Anyone whose fingerprint or face is saved on this phone can open ${APP_NAME} with it.`,
  "phone.lock.use.faceId": "Use Face ID",
  "phone.lock.use.touchId": "Use Touch ID",
  "phone.lock.use.android": "Use fingerprint or face",
  "phone.lock.offer.failed": "It isn't turned on. You can try again, or turn it on later in Me.",
  "phone.lock.cardOpens":
    "Your emergency card opens without the PIN, because you keep a copy on this phone. You can change that on the page of the card.",
  // The lock page
  "phone.lock.title": "Enter your PIN",
  "phone.lock.prompt": `Open ${APP_NAME}`,
  "phone.lock.checking": "Checking…",
  "phone.lock.wrong": "That's not your PIN. Try again.",
  "phone.lock.wrong.only": "That's not your PIN.",
  "phone.lock.left": "After {count} more wrong ones, you're signed out on this phone.",
  "phone.lock.left.one": "After 1 more wrong one, you're signed out on this phone.",
  "phone.lock.wait.seconds": "Try again in {count} seconds.",
  "phone.lock.wait.second": "Try again in 1 second.",
  "phone.lock.wait.minutes": "Try again in {count} minutes.",
  "phone.lock.wait.minute": "Try again in 1 minute.",
  "phone.lock.wait.hour": "Try again in 1 hour.",
  "phone.lock.wait.over": "You can try again now.",
  "phone.lock.changed.faceId":
    "Face ID changed on this phone, so enter your PIN. You can turn it on again in Me.",
  "phone.lock.changed.touchId":
    "The fingerprints on this phone changed, so enter your PIN. You can turn Touch ID on again in Me.",
  "phone.lock.changed.android":
    "The fingerprints or faces on this phone changed, so enter your PIN. You can turn this on again in Me.",
  "phone.lock.cantRead": "We can't check your PIN right now",
  "phone.lock.cantRead.about": `This phone didn't give ${APP_NAME} what it keeps. Try again in a moment.`,
  "phone.lock.cantCheck": "We couldn't check that. Try again.",
  // Signing out because of it
  "phone.lock.forgot": "Forgot your PIN?",
  "phone.lock.forgot.title": "Sign out and start again?",
  "phone.lock.forgot.about":
    "We can't show you your PIN. Sign out here, sign in with a code from your email, and make a new one. Your records are safe. What you typed and didn't save is lost.",
  "phone.lock.forgot.no": "Keep trying",
  "phone.lock.out": "You're signed out on this phone",
  "phone.lock.out.tries":
    "There were 10 wrong PINs. Your records are safe. Sign in to make a new PIN.",
  "phone.lock.out.lost":
    "This phone doesn't have your PIN any more, such as after moving to a new phone. Sign in to make a new one.",
  // The pad. `entered` is read aloud, and never says which digits
  "phone.lock.erase": "Erase",
  "phone.lock.entered": "{count} of 6 entered",
  // In Me, under signing in
  "phone.lock.me.about": "Your PIN, and a second step for signing in",
  "phone.lock.me.title": `Opening ${APP_NAME}`,
  "phone.lock.me.change": "Change your PIN",
  "phone.lock.me.faceId": "Open with Face ID",
  "phone.lock.me.touchId": "Open with Touch ID",
  "phone.lock.me.android": "Open with fingerprint or face",
  "phone.lock.me.noQuick": `To open ${APP_NAME} with your face or fingerprint, set that up in the settings of your phone, and allow ${APP_NAME} to use it.`,
  "phone.lock.me.grace": "Ask again",
  "phone.lock.me.grace.now": "At once",
  "phone.lock.me.grace.one": "After 1 minute",
  "phone.lock.me.grace.five": "After 5 minutes",
  "phone.lock.me.grace.about": `When you come back to ${APP_NAME}. It always asks after it was closed.`,
  "phone.lock.me.failed": "We couldn't change this. Try again.",
  "phone.lock.change.old": "Enter your PIN now",
  "phone.lock.change.new": "Choose a new PIN",
  "phone.lock.change.same": "That's the PIN you have. Choose another one.",
  "phone.lock.change.done": "Your PIN is changed.",
  // On the page of the emergency card
  "phone.lock.card.noPin":
    "The copy also opens without your PIN. Anyone who can unlock this phone can read it.",
} as const;
