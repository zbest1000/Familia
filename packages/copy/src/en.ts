// English copy. Patterns are from docs/04_VOICE_AND_TONE.md §5.
// Keep keys descriptive, kebab-style. Use {var} placeholders. Write the app's name
// only as ${APP_NAME}.

import { APP_NAME, APP_NAME_IN_FILES } from "./app-name.js";
import { careTeam } from "./features/care-team.js";
import { checkups } from "./features/checkups.js";
import { connect } from "./features/connect.js";
import { cycle } from "./features/cycle.js";
import { doctorAccess } from "./features/doctor-access.js";
import { emergency } from "./features/emergency.js";
import { familySharing } from "./features/family-sharing.js";
import { familyTreeTexts } from "./features/family-tree.js";
import { glance } from "./features/glance.js";
import { insurance } from "./features/insurance.js";
import { journal } from "./features/journal.js";
import { labResults } from "./features/lab-results.js";
import { measurements } from "./features/measurements.js";
import { medicationDay } from "./features/medication-day.js";
import { mobileCycle } from "./features/mobile-cycle.js";
import { mobileDaily } from "./features/mobile-daily.js";
import { mobileHealth } from "./features/mobile-health.js";
import { mobileMe } from "./features/mobile-me.js";
import { mobileRecords } from "./features/mobile-records.js";
import { mobileReminders } from "./features/mobile-reminders.js";
import { mobileShell } from "./features/mobile-shell.js";
import { phoneAcct } from "./features/phone-acct.js";
import { phoneBody } from "./features/phone-body.js";
import { phoneCare } from "./features/phone-care.js";
import { phoneDay } from "./features/phone-day.js";
import { phoneDoctor } from "./features/phone-doctor.js";
import { phoneFamily } from "./features/phone-family.js";
import { phoneHelp } from "./features/phone-help.js";
import { phoneLock } from "./features/phone-lock.js";
import { phoneNum } from "./features/phone-num.js";
import { phoneRec } from "./features/phone-rec.js";
import { phoneTeen } from "./features/phone-teen.js";
import { phoneUi } from "./features/phone-ui.js";
import { pregnancy } from "./features/pregnancy.js";
import { reminders } from "./features/reminders.js";
import { teenAccounts } from "./features/teen-accounts.js";
import { timeline } from "./features/timeline.js";
import { walletCards } from "./features/wallet-cards.js";

export const en = {
  // Generic
  "action.save": "Save",
  "action.cancel": "Cancel",
  "action.delete": "Delete",
  "action.share": "Share",
  "action.continue": "Continue",
  "action.notNow": "Not now",
  "action.back": "Back",
  "action.confirm": "Confirm",
  "action.undo": "Undo",
  "action.signOut": "Sign out",
  "action.recall": "Recall",
  "action.viewDetails": "View details",
  "action.markAsRead": "Mark as read",

  "state.loading": "Loading…",
  "state.saved": "Saved.",
  "state.upToDate": "Up to date. Last synced {time}.",
  "state.catchingUp": "Catching up…",
  "state.delayed": "Taking a little longer than usual—we'll post it as soon as it's ready.",

  // The first page
  "landing.intro": "One place for your health.",
  "landing.about":
    "Keep your conditions, medications, allergies and visits together, and bring a summary to your doctor.",
  "landing.family":
    "You can also connect with your family. That shares no health records unless you choose to.",
  "landing.signUp": "Create an account",
  "landing.signIn": "Sign in",

  // When a page can't be shown
  "page.notFoundTitle": "Page not found",
  "page.notFound": "This page doesn't exist, or it has moved.",
  "page.failedTitle": "Something went wrong",
  "page.failed": "We couldn't show this page. Try again in a moment.",
  "page.tryAgain": "Try again",
  "page.goHome": "Go to the home page",
  "vault.loadFailed": "We couldn't load your documents. Try again in a moment.",
  "family.loadFailed": "We couldn't load your family. Try again in a moment.",
  "inbox.loadFailed": "We couldn't load your alerts. Try again in a moment.",

  // Home
  "nav.main": "Main",
  "nav.skip": "Skip to content",
  "nav.home": "Home",
  "nav.records": "Records",
  "nav.add": "Add",
  "nav.me": "Me",
  // Phone app only
  "nav.health": "Health",
  "nav.documents": "Documents",
  "nav.packet": "Doctor packet",
  "nav.activity": "Activity log",
  "nav.family": "Family",
  "nav.inbox": "Alerts for you",
  "home.hello": "Hello, {name}",
  // Without families there is nobody to share with, but a doctor can still be shown something.
  "home.intro":
    "Nobody else in the app can see your health records unless you choose to share them. A doctor sees only what you show them, through a link that you make.",
  "home.intro.noFamily":
    "Nobody else in the app can see your health records. A doctor sees only what you show them, through a link that you make.",
  "home.loadFailed": "We couldn't load your data. Try again in a moment.",
  "home.myHealth": "My health",
  "home.checkIn": "How are you today?",
  "home.checkInIntro": "A check-in takes about 30 seconds.",
  "home.startCheckIn": "Start a check-in",
  "home.conditions": "Current conditions ({count})",
  "home.medications": "Current medications ({count})",
  "home.allergies": "Current allergies ({count})",
  // What is in each list, beside its name
  "home.current": "{count} now",
  "home.comingUp": "{count} coming up",
  "home.listed": "{count} on your list",
  "home.notGiven": "{count} not given",
  "home.nothingYet": "Nothing yet",
  "home.noneNow": "None now",
  "home.noneKnown": "None that you know of",
  "home.nextVisit": "Your next visit",
  "home.nextVisit.sensitive":
    "It's marked as sensitive, so this page doesn't show what or when it is.",
  "home.nextVisit.open": "Open the visit",
  "home.nextVisit.packet": "Make a summary for the doctor",
  "home.setUp": "Finish setting up",
  "home.setUp.about":
    "You've answered {count} of 7 short screens about your health. Each question is optional.",
  "home.setUp.go": "Go on",
  "home.setUp.dismiss": "Don't show this again",
  "home.setUp.dismissFailed": "That didn't work. Try again in a moment.",
  "home.setUp.dismissed": "You can answer the questions in Me whenever you like.",
  "home.setUp.dismissedLink": "Your health questions",
  "home.ended":
    "One of your answers about your health has ended, because a record that came in since says something else.",
  "home.endedLink": "Look at your answers",
  "home.family": "Connect with relatives, and send each other family alerts.",
  "home.openFamily": "Open Family",
  "home.alerts": "Family alerts",

  // About a form whose page was left while it was being saved. It is above every page, so it
  // says nothing that they typed and nothing about their health.
  "left.checkIn.failed": "We couldn't save your check-in. What you typed is still there.",
  "left.checkIn.unsure":
    "We don't know if your check-in was saved. What you typed is still there. You can save it again.",
  "left.checkIn.page": "Go to your check-in",
  "left.profile.saved": "Your profile is saved.",
  "left.profile.failed": "We couldn't save your profile. What you typed is still there.",
  "left.profile.unsure":
    "We don't know if your profile was saved. What you typed is still there. Save it again to be sure.",
  "left.profile.page": "Go to your profile",
  "left.record.saved": "Your record is saved.",
  "left.record.ended":
    "Your record is saved. Before, you had told us that you have none of this kind. That answer has ended.",
  "left.health.saved": "Your answers are saved.",
  "left.health.failed": "We couldn't save your answers. What you typed is still there.",
  "left.health.unsure":
    "We don't know if your answers were saved. What you typed is still there. Save it again to be sure.",
  "left.health.page": "Go to your answers",
  "left.record.failed": "We couldn't save your record. What you typed is still there.",
  "left.record.unsure":
    "We don't know if your record was saved. What you typed is still there. You can save it again.",
  "left.record.changed":
    "Your record isn't saved yet, because it was changed or removed somewhere else. What you typed is still there.",
  "left.record.page": "Go to your record",
  "left.record.savedAlready":
    "Your record isn't saved yet. We need to know if it's a change or another one.",
  "left.removal.done": "The record is removed.",
  "left.removal.failed": "We couldn't remove the record. It's still there.",
  "left.removal.unsure": "We don't know if the record was removed. Look at it again to be sure.",
  "left.document.saved": "Your document is uploaded.",
  "left.document.failed": "We couldn't upload your document. What you chose is still there.",
  "left.document.unsure":
    "We don't know if your document was uploaded. Look at your documents before you upload it again.",
  "left.document.page": "Go to your documents",
  "left.packet.ready": "Your PDF is ready.",
  "left.packet.save": "Save the PDF",
  "left.packet.failed": "We couldn't make your PDF. What you typed is still there.",
  "left.packet.notYet": "Your PDF isn't made yet. We need to check that it's you first.",
  "left.packet.page": "Go to the doctor packet",

  // Records: what there is
  "records.intro": "What you've written down and uploaded.",
  "records.conditions.about": "What you have now, and what you had before",
  "records.medications.about": "What you take now, and what you took before",
  "records.allergies.about": "What your body reacts to",
  "records.vaccines.about": "Which ones you had, and when",
  "records.visits.about": "Appointments and hospital stays",
  "records.documents.about": "Lab reports, prescriptions and anything else you've uploaded",
  "records.packet.about": "A summary of your records to print for a doctor",

  // Add: one row for each kind
  "add.intro": "What do you want to add?",
  "add.checkIn": "Check-in",
  "add.checkIn.about": "How you feel today",
  "add.condition": "Condition",
  "add.condition.about": "Something you have now, or had before",
  "add.medication": "Medication",
  "add.medication.about": "What you take, also without a prescription",
  "add.allergy": "Allergy",
  "add.allergy.about": "To a medicine, a food or anything else",
  "add.vaccine": "Vaccine",
  "add.vaccine.about": "One you had, also long ago",
  "add.visit": "Visit",
  "add.visit.about": "An appointment or a hospital stay, past or planned",
  "add.document": "Document",
  "add.document.about": "A PDF, or a photo of a document",

  // Me
  "me.profile.about": "Your name, date of birth, country and units",
  "me.health.about": "What you told us about your body and your health",
  "me.privacy.about": "What you agreed to, and how to withdraw it",
  "me.security": "Sign-in security",
  "me.devices": "Devices",
  "me.devices.about": "Where you're signed in",
  "me.activity.about": "What was done with your data",

  "profile.title": "Profile",
  "profile.units": "Units",
  "profile.units.imperial": "Pounds, feet and inches",
  "profile.units.metric": "Kilograms and centimeters",
  "profile.unitsHint":
    "For your height and weight, when you fill them in. Changing this never changes what you've saved.",
  "profile.optionalTitle": "Only if you want to say",
  "profile.optionalUse":
    "In your health questions, we use your sex at birth to suggest which organs to choose. We don't use your gender for anything yet.",
  "profile.sexAtBirth": "Sex at birth",
  "profile.sexAtBirth.female": "Female",
  "profile.sexAtBirth.male": "Male",
  "profile.sexAtBirth.intersex": "Intersex",
  "profile.sexAtBirth.unknown": "I don't know",
  "profile.notAnswered": "Not answered",
  "profile.ratherNotSay": "I'd rather not say",
  "profile.gender": "Gender",
  "profile.ratherNotSayGender": "I'd rather not say my gender",
  "profile.genderHint": "In your own words.",
  "profile.nothingChanged": "You haven't changed anything.",
  "profile.failed": "We couldn't save your profile. Try again in a moment.",
  "profile.unsure": "We don't know if your profile was saved. Save it again to be sure.",
  "profile.adultsOnly": `${APP_NAME} is for adults for now, so we didn't save this and nothing has changed. If the date of birth is right, write to support.`,

  "privacy.title": "Privacy choices",
  "privacy.intro": "The texts you agreed to.",
  "privacy.agreed": "You agreed on {date}.",
  "privacy.terms.end":
    "You can't withdraw this one in the app, because nobody can use the app without it. If you no longer agree, write to support and ask us to delete your account.",
  "privacy.withdraw": "Withdraw this agreement",
  "privacy.withdraw.title": "Withdraw this agreement?",
  "privacy.withdraw.yes": "Yes, withdraw it",
  "privacy.withdraw.no": "Keep it",
  "privacy.withdraw.proposed":
    "If an invite connected you with someone before there were families, and you two aren't a family yet, that ends for both of you. We then delete what you said about each other. Agreeing again doesn't bring it back.",
  "privacy.leftFamilies": "You withdrew it. You left all your families.",
  "privacy.withdraw.unsure": "We don't know if that worked. Try again.",

  // Phone app: health

  // Phone app: insights
  "insights.notAvailable": "Summaries of your health are not available yet.",

  // Phone app: settings
  "settings.title": "Settings",
  "settings.intro": "There is nothing to set here yet.",

  // Phone app: what the system says when it asks for permission
  "permission.camera": `${APP_NAME} uses your camera to scan medical documents like lab reports, and codes that people show you.`,
  "permission.faceId": `${APP_NAME} uses Face ID to unlock the app and protect your health data.`,
  "permission.photos": `${APP_NAME} uses your photo library to upload medical document images.`,
  "permission.healthRead": `${APP_NAME} reads the kinds you turn on, such as steps, sleep and weight, to show them to you. It changes nothing in Apple Health.`,
  "permission.healthWrite": `${APP_NAME} does not write to Apple Health.`,

  // Signing in
  "auth.codeSentTo": "Code sent to {email}",
  "auth.checkEmail": "Check the email address and try again.",
  "auth.codeNotSent": "We couldn't send your code. Try again.",
  "auth.signedOut": "You've been signed out. If you typed something and didn't save it, it's gone.",
  "auth.signOutFailed": "We couldn't sign you out. You're still signed in. Try again.",
  "auth.signedOutHereOnly":
    "We couldn't reach our server, so this phone may still be in your list of devices. To remove it, sign in on any device and open Devices.",
  "auth.signin.title": "Sign-in",
  "auth.secondStep.label": "Code from your authenticator app",
  "auth.secondStep.hint":
    "Enter the six-digit code that your app shows now. If you don't have the app with you, enter one of your recovery codes.",
  // One for each `error` of the API, and "unknown" if there was no answer.
  "secondStep.problem.wrong_code":
    "That code didn't work. Wait for the next one in your app, then try again.",
  "secondStep.problem.wrong_recovery_code":
    "That recovery code didn't work. Check it for typing mistakes. Each code works only once.",
  "secondStep.problem.two_codes_needed":
    "There have been several wrong codes for this account, so we need two in a row. Enter the code that your app shows now, wait for the next one, and enter that after it. A recovery code works too.",
  "secondStep.problem.sign_in_again": "This sign-in has ended. Enter your email to start again.",
  "secondStep.problem.unknown":
    "We don't know if that code went through. Try again in a moment. If it's refused then, use a new code.",
  "auth.useAnotherEmail": "Use a different email",
  "auth.sendNewCode": "Send a new code",
  "auth.wrongCode": "That code didn't work. Try again, or ask for a new one.",
  "auth.newCodeSent": "We sent a new code to {email}.",
  "auth.refused": "We couldn't use what you entered. Check it and try again.",
  "auth.startFailed": "We couldn't start sign-in. Try again.",
  "signin.title": "Sign in",
  "signup.title": "Create your account",
  "signup.onWebsite": "You can create an account on our website. Then come back here and sign in.",
  "signup.firstName": "First name",
  "signup.lastName": "Last name",
  "signup.optional": "(optional)",
  "signup.birthDate": "Date of birth",
  "signup.noName": "Write your first name.",
  // For the name of a person or a family
  "name.hidden":
    "This name has hidden characters or line breaks in it. Type it in yourself instead of pasting it.",
  "signup.noBirthDate": "Enter your date of birth, with the day, month and year.",
  "signup.birthDateWrong":
    "Check your date of birth. It has to be a real date, from 1900 until today.",
  "signup.startFailed": "We couldn't start sign-up. Try again.",
  "signup.accountExists": "There is already an account for {email}.",
  "signup.signInInstead": "Sign in instead",
  // After the page was loaded again, which forgets the address
  "signup.codeFromEmail": "Code from our email",
  "signup.codeWaiting": "Enter the code from our newest email. No code? Start over.",
  "signup.startOver": "Start over",
  "signup.as": "You're signing up with {email}.",
  "signup.notYou": "Not you? Start over",
  "signup.startOverFailed": "We couldn't end this sign-up. Try again.",
  "signup.loadFailed": "We couldn't load your sign-up. Try again in a moment.",
  "signup.askedAgain":
    "This page was loaded again, so we need your details once more. We don't save them before you agree to our texts.",
  // When it can't go on. After the two refusals, nothing that was typed may stay on the page.
  "signup.over.title": "This sign-up is over",
  "signup.over":
    "After you enter the code, you have 30 minutes to finish. If you've made your account already, sign in. If not, start over with a new code.",
  "signup.signedIn.title": "You're signed in",
  "signup.signedIn":
    "You're signed in with {email}. You can go on from here. If that isn't you, sign out.",
  "signup.signedIn.goOn": "Go on",
  "signup.replaced.title": "This sign-up was replaced",
  "signup.replaced":
    "Another email address was confirmed in another tab, so we can't go on with {email}. We haven't saved what you entered here.",
  "signup.replaced.goOn": "Go on with the other address",
  "signup.exists.title": "You have an account already",
  "signup.exists": "There is already an account for this email address.",
  "signup.adultsOnly.title": `${APP_NAME} is for adults for now`,
  "signup.adultsOnly": "So we can't make an account for you at the moment.",
  "signup.countryClosed.title": "We're not open there yet",
  "signup.countryClosed": `${APP_NAME} isn't open yet in the country you chose, so we can't make an account for you at the moment.`,
  "signup.notSaved":
    "We haven't made an account, and we haven't saved your name, date of birth or country.",
  "signup.orStartOver":
    "If something you entered wasn't right, you can start over with a new code.",

  // Where someone is in a stage of several screens
  "progress.account": "Your account",
  "progress.health": "Your health",
  "progress.step": "{stage}, step {step} of {of}",

  // About the person, at sign-up and for an account from before
  "details.title": "About you",
  "details.intro":
    "This account is for you, so tell us about yourself and not about someone you care for.",
  "details.country": "Country",
  "details.countryHint": "Where you live now.",
  "details.chooseCountry": "Choose your country",
  "details.noCountry": "Choose your country.",
  // The same words for every age.
  "details.dateAndAge": "{date}, you are {age}.",
  "details.isDateRight": "Is {date} right?",
  "details.dateIsRight": "Yes, that's right",
  "details.changeDate": "Change the date",

  // The two agreements
  "agree.title": "Your privacy",
  "agree.noAdvice": `${APP_NAME} doesn't give medical advice. For questions about your health, talk to a doctor.`,
  "agree.makesAccount": "When you continue, we make your account and save your details.",
  "agree.savesDetails": "When you continue, we save your details.",
  "agree.terms": "I agree to the terms",
  "agree.health_data": `I agree that ${APP_NAME} keeps my health data`,
  "agree.terms.missing": "To go on, agree to the terms.",
  "agree.health_data.missing": "To go on, agree that we keep your health data.",
  "agree.read": 'Read "{title}" (opens in a new tab)',
  "agree.changed": "This text has changed. Here is the new one.",
  "agree.notHereYet":
    "One of our texts has just changed, and we can't show you the new one yet. Try again in a few minutes.",
  "agree.failed": "We don't know if that worked. Try again.",

  // The pages with the full texts
  "legal.version": "Version {version}",
  "legal.draft": "This is a draft for the test version. A lawyer hasn't checked it yet.",
  "legal.otherVersion":
    "This isn't the version from the page you came from. To agree to this one, load that page again.",

  // When a text has changed and nobody needs to agree again
  "notice.changed": 'We\'ve changed "{title}".',
  "notice.read": "Read the new text (opens in a new tab)",
  "notice.close": "Close this message",

  "support.title": "Support",
  "support.write": "Write to",

  // An account that can't be used, or not until the person agrees again
  "closed.restricted.title": "You can't use this account right now",
  "closed.restricted": `${APP_NAME} is for adults for now, in the countries where we have opened it. What you told us doesn't fit that yet, so your health pages are closed.`,
  "closed.restricted.kept":
    "We haven't deleted your records, and we haven't kept the date of birth you entered. If something isn't right, or if you want us to delete your data, write to support.",
  "closed.withdrawn.title": "You withdrew your agreement",
  "closed.withdrawn":
    "Your health pages are closed, and we don't save anything new in them. We've kept what was already there.",
  "closed.withdrawn.next":
    "You can agree again to open them, or write to support and ask us to delete your data.",
  "closed.agreeAgain": "Agree again",
  "closed.signIn": "How you sign in",

  // The phone app, which leaves making and finishing an account to the website
  "phone.finish.title": "Finish setting up on the website",
  "phone.finish":
    "There's something left to do before you can use your account here. You can do it on our website. Then come back to this app.",
  "phone.agreeAgain":
    "You can agree again on our website, and then come back to this app. Or write to support and ask us to delete your data.",
  "phone.openWebsite": "Open the website",
  "phone.checkAgain": "Check again",
  "phone.checkFailed": "We couldn't check your account. Try again in a moment.",
  "phone.checkNoAnswer":
    "We couldn't reach our server. Check your internet connection, and try again.",
  "phone.stillFailed": "We tried again, and it didn't work.",
  "phone.signingOut": "Signing out…",
  "phone.notOpened": "That didn't open",
  "phone.noBrowser": "You can go to {address} in your browser.",
  "phone.noEmailApp": "You can write to {email} from your email app.",

  // Confirming that it's you, before something sensitive
  "fresh.title": "Confirm it's you",
  "fresh.why": "It's been a while since you signed in, so we check before this step.",
  "fresh.email.intro": "We'll email a code to {email}.",
  "fresh.email.send": "Email me a code",
  "fresh.email.wrongCode": "That code didn't work. Try again, or ask for a new one.",
  "fresh.email.again": "Send a new code",
  "fresh.email.unknown":
    "We don't know if the email was sent. Send a new code, and use the one from the newest email.",
  "fresh.sending": "Sending…",
  "fresh.checking": "Checking…",

  // The second sign-in step
  "secondStep.title": "Second sign-in step",
  "secondStep.intro":
    "Signing in takes a code from your email. You can add a second step: a code from an authenticator app on your phone. Then, from a week after you turn it on, someone who gets into your email still can't open your health records.",
  "secondStep.loadFailed": "We couldn't load this page. Try again in a moment.",
  "secondStep.failed": "That didn't work. Try again in a moment.",
  "secondStep.changed":
    "This has changed in another tab or on another device. Here's how it is now.",
  "secondStep.unsure": `We can't tell right now if the second step is on. Until you've checked, keep ${APP_NAME} in your authenticator app, and keep your recovery codes.`,
  "secondStep.unsureSetup": `We can't tell right now if the second step is on. Until you've checked, keep the newest ${APP_NAME} entry in your app and the recovery codes you just got.`,
  "secondStep.unsureCodes":
    "We can't tell right now which recovery codes work. Until you've checked, keep both the old ones and the new ones.",
  "secondStep.setupUnused":
    "The second step is off. The app entry and the recovery codes from this setup don't work.",
  "secondStep.off": "The second step is off.",
  "secondStep.need":
    "You need an authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password.",
  "secondStep.lossTitle": "Before you turn it on",
  "secondStep.loss":
    "You'll get ten recovery codes, for when you don't have your phone. If you lose both the app and the codes, you won't be able to sign in, and we have no way to let you back in yet. Keep the codes somewhere safe, away from your phone.",
  "secondStep.othersOut": "Turning it on signs out your other devices.",
  "secondStep.undoNote":
    "When it's on, we'll email you a link that turns it off again, in case it wasn't you. The link works for 7 days. During that time, anyone who can read your email can turn the second step off. After that, it takes your app or a recovery code.",
  "secondStep.setUp": "Set up the second step",
  "secondStep.nothingYet": "Nothing changes until the last step.",
  "secondStep.scanTitle": `1. Add ${APP_NAME} to your app`,
  "secondStep.scan":
    "In your authenticator app, add an account and scan this code. If the app is on this device, open it from here instead.",
  "secondStep.qrLabel": "QR code for your authenticator app",
  "secondStep.openApp": "Open in your authenticator app",
  "secondStep.typeKey": "Can't do either? Type this key into the app:",
  "secondStep.copyKey": "Copy the key",
  "secondStep.keyCopied": "Key copied.",
  "secondStep.keyNotCopied": "We couldn't copy the key. Select it and copy it yourself.",
  "secondStep.saveTitle": "2. Save your recovery codes",
  "secondStep.codeTitle": "3. Enter the code your app shows",
  "secondStep.saveFirst": "Save your recovery codes and check the box above first.",
  "secondStep.codeLabel": "Six-digit code",
  "secondStep.turnOn": "Turn on",
  "secondStep.problem.setup_ended": `This setup has ended, and the second step is still off. The recovery codes from it won't work, even if you saved them. Start again, save the new codes, and use the newest ${APP_NAME} entry in your app.`,
  "secondStep.codesTitle": "Your new recovery codes",
  "secondStep.oldCodesWork":
    "The recovery codes that work now go on working until you choose to use these.",
  "secondStep.nowOn":
    "The second step is on, and your other devices are signed out. The recovery codes you saved work now.",
  "secondStep.onElsewhere": `The second step is on, but not with the recovery codes from this page. It was changed in another tab or on another device. Use the recovery codes from there, and the newest ${APP_NAME} entry in your app.`,
  "secondStep.stillOff":
    "That didn't go through, and the second step is still off. Try again with the code your app shows now.",
  "secondStep.noAnswer":
    "We got no answer, so we don't know yet if that worked. Keep this page open and your codes safe, and try again in a moment.",
  "secondStep.noAnswerCodes":
    "We got no answer, so we don't know yet which recovery codes work. Keep both the old ones and the new ones. Leave this page open, and try again in a moment.",
  "secondStep.codesIntro":
    "Each code works once, in place of your app. We show them only here. Save them somewhere safe, away from your phone.",
  "secondStep.download": "Download the codes",
  "secondStep.savedThese": "I saved these",
  "secondStep.useCodes": "Use these codes",
  "secondStep.keepOldCodes": "Keep the old codes",
  "secondStep.codesChanged": "Your new recovery codes work now. The old ones don't.",
  "secondStep.oldCodesKept": "Your old recovery codes still work. The new ones don't.",
  "secondStep.codesElsewhere":
    "Your recovery codes were replaced in another tab or on another device. Only the newest ones, from there, work now.",
  "secondStep.codesOff":
    "The second step was turned off in another tab or on another device. No recovery codes work now.",
  "secondStep.codesNotChanged":
    "That didn't go through. Your old codes still work, and the new ones don't yet. Try again.",
  "secondStep.codesEnded":
    "These codes can't be used any more. Get new ones. Until then, the codes you had still work.",
  "secondStep.fileName": `${APP_NAME_IN_FILES}-recovery-codes-{time}.txt`,
  "secondStep.file": `${APP_NAME} recovery codes, made {date}\n\nIf you have more than one of these files, only the codes that you chose to use last work.\nEach code works once, in place of your authenticator app.\nKeep them somewhere safe, away from your phone.\n\n{codes}\n`,
  "secondStep.on": "The second step is on, since {date}.",
  "secondStep.onNoDate": "The second step is on.",
  "secondStep.codesLeft": "Recovery codes left: {count} of 10",
  "secondStep.fewCodes": "You're running low. New codes replace the ones you have.",
  "secondStep.newPhone":
    "Getting a new phone? Turn the second step off, then set it up again with the new one.",
  "secondStep.newCodes": "Get new recovery codes",
  "secondStep.turnOff": "Turn off the second step",
  "secondStep.turnOffConfirm":
    "Signing in will take only a code from your email. Your recovery codes will stop working.",
  "secondStep.turnOffYes": "Turn off",
  "secondStep.keepOn": "Keep it on",
  "secondStep.nowOff": `The second step is off. You can remove ${APP_NAME} from your authenticator app.`,
  "secondStep.stillOn":
    "That didn't go through, and the second step is still on. Try again in a moment.",

  // The page behind the link in the email that the second step is on
  "secondStep.stillOnNewCodes":
    "That didn't go through, and the second step is still on. Your recovery codes were replaced in another tab or on another device. Only the newest ones, from there, work now.",
  "undo.title": "Turn off the second step",
  "undo.intro": `Use this if you didn't turn on the second step for signing in to ${APP_NAME}. Someone else may have done it with a code from your email.`,
  "undo.does":
    "The button below turns the second step off and signs out every device, yours too. You can then sign in with a code from your email.",
  "undo.emailFirst":
    "Before you do this, change your email password if you can. Otherwise the same person could sign in again.",
  "undo.wasYou": "If you turned it on yourself, close this page. Nothing has changed.",
  "undo.button": "This wasn't me: turn it off",
  "undo.done": "The second step is off, and every device is signed out.",
  "undo.next":
    "If you haven't changed your email password yet, do that now. Then sign in with a code from your email, and look in your activity log for anything that wasn't you.",
  "undo.signIn": "Sign in",
  "undo.ended": "This link doesn't work any more.",
  "undo.endedCheck":
    "If you just pressed the button, it may have worked. To be sure, sign in and look at where you're signed in. Sign out any device you don't know, and look in your activity log for anything that wasn't you.",
  "undo.endedWhy":
    "A link works once, for 7 days, and only until the second step is turned off or set up again. If you got a newer email from us about the second step, use the link in that one.",
  "undo.noLink":
    "Opening or reloading this page changes nothing. To go on, open the link in our email again.",
  "undo.noLinkWhy":
    "If you don't know if you already pressed the button, open the link and press it again. That does no harm.",
  "undo.failed": "We couldn't tell if that worked. Try again in a moment.",

  // Below a field. `label` is what the field is called on the page.
  "form.tooLong":
    '"{label}" is too long. It can have up to {limit} characters, and yours has {length}.',
  // Above what was typed, when it can't be sent
  "form.offline":
    "You're offline, and this needs a connection. What you typed is still here. Try again when you're back online.",
  // After too many requests in a short time
  "wait.seconds": "That's too many tries in a short time. Try again in {seconds} seconds.",
  // In place of a page that was opened for someone who is not signed in any more.
  "session.otherTitle": "Someone else is signed in on this browser now",
  "session.other":
    "So we closed this page. If something was typed here and not saved yet, it's gone. It wasn't saved for anyone else.",
  "session.formEmptied": "Someone signed in or out in another tab, so we emptied this form.",
  "session.otherSignIn": "Sign in as yourself",
  "session.loadFailed": "We couldn't load your account right now. Try again in a moment.",
  "action.stillNoAnswer": "Still no answer. Try again in a moment.",
  "action.checking": "Checking…",
  "action.checkAgain": "Check again",

  "vault.intro":
    "Lab reports, prescriptions, discharge summaries, anything you want to keep. Other people who use the app can't see them.",
  "vault.tooLarge": "That file is too large. Files can be up to {megabytes} MB.",
  "vault.empty": "No documents yet. Upload a PDF, or a photo of a document.",
  "vault.uploaded": "{file} · Uploaded {time} · {state}",
  "vault.lessThanOneKb": "less than 1 KB",
  "vault.type.pdf": "PDF",
  "vault.type.image": "image",
  "vault.type.file": "file",
  "vault.state.unread": "Text not read yet",
  "vault.state.read": "Text read",
  "vault.state.accepted": "Text read and accepted",
  "vault.state.rejected": "Text read, not accepted",
  "vault.state.unreadable": "We couldn't read its text",
  // Instead of the three above, when a part was not read. What is missing comes after it.
  "vault.state.partlyRead": "Text partly read",
  "vault.state.partlyAccepted": "Text partly read, accepted",
  "vault.state.partlyRejected": "Text partly read, not accepted",
  "vault.pagesRead": "{read} of {total} pages read",
  // Some of their text may have been read.
  "vault.noPageRead": "0 of {total} pages read completely",
  "vault.onlyPageNotRead": "the only page was not read completely",
  "vault.tooLong": "too long to read completely",
  "vault.savedWhole": "The file itself is saved whole.",
  "vault.uploadTitle": "Upload a document",
  "vault.upload": "Upload",
  "vault.uploading": "Uploading…",
  "vault.noFile": "Choose a file.",
  "vault.oneTitle": "Document",
  "vault.all": "All documents",
  "vault.sensitive": "Sensitive document",
  "vault.oneLoadFailed": "We couldn't load this document. Try again in a moment.",
  "vault.gone": "This document isn't here any more.",
  "vault.notFound": "We can't find this document.",
  "vault.linkOver": "The link to the file has ended. Open the file again to get a new one.",
  "vault.hide": "Mark as sensitive",
  "vault.show": "Not sensitive any more",
  "vault.hidden": "It's marked as sensitive. Lists don't show its title.",
  "vault.shown": "It isn't marked as sensitive any more. Lists show its title.",
  "vault.switchFailed": "We couldn't change this. Try again.",
  "vault.switchUnsure": "We don't know if this was changed. Try again.",
  "vault.open": "Open the file",
  "vault.opening": "Opening…",
  "vault.openFailed": "We couldn't open the file. Try again.",
  "vault.openHere": "Didn't it open? Open it here",
  "vault.noStorage": "The file is saved, but it can't be opened here.",
  "vault.kind": "Kind of document",
  "vault.uploadedOn": "Uploaded",
  "vault.size": "File",
  "vault.text": "Its text",
  "vault.uploadUnsure":
    "We don't know if your document was uploaded. Look at the list below before you upload it again.",
  "vault.titleLabel": "Title (optional)",
  "vault.fileLabel": "File (a PDF or a photo)",
  "vault.kindLabel": "Kind of document (optional)",
  "vault.kindChoose": "Choose one",
  "vault.kind.lab_report": "Lab report",
  "vault.kind.imaging_report": "Scan or X-ray report",
  "vault.kind.discharge_summary": "Hospital discharge summary",
  "vault.kind.prescription": "Prescription",
  "vault.kind.insurance": "Insurance",
  "vault.kind.dental": "Dental",
  "vault.kind.vision": "Eye care",
  "vault.kind.mental_health": "Mental health",
  "vault.kind.generic_medical": "Other, or not sure",
  "vault.kind.non_medical": "Not medical",
  "vault.uploadFailed": "We couldn't upload that file. Try again.",

  // Where someone is signed in
  "sessions.title": "Signed-in devices",
  "sessions.intro":
    "Everywhere you're signed in, on the web and in the app. You can sign out any of them from here.",
  "sessions.app": `${APP_NAME} app`,
  "sessions.browser": "Web browser",
  "sessions.deviceOn": "{what} on {system}",
  "sessions.current": "This device",
  "sessions.times": "Last used {lastUsed} · Signed in {signedIn}",
  // What a screen reader says for the button. Two devices can be of the same kind.
  "sessions.signOutThis": "Sign out {device}, this device",
  "sessions.signOutDevice": "Sign out {device}. {times}",
  "sessions.signedOut": "{device} is signed out.",
  "sessions.changed": "That sign-in has changed or already ended. This is the current list.",
  "sessions.signOutFailed": "We couldn't sign out that device. Try again.",
  "sessions.loadFailed": "We couldn't load your devices. Try again in a moment.",

  // Emails
  "email.signupCode.subject": `Your ${APP_NAME} sign-up code`,
  "email.signinCode.subject": `Your ${APP_NAME} sign-in code`,
  "email.code.body": `Your code is {code}.\n\nIt expires in 10 minutes. If you didn't request this, you can ignore this message.\n\n— ${APP_NAME}`,
  "email.freshCode.subject": `Your ${APP_NAME} confirmation code`,
  "email.freshCode.body": `Your code is {code}.\n\nIt confirms that it's you. It expires in 10 minutes.\n\nIf you didn't request this, someone may be using your account. Don't share the code. You can see where you're signed in, and sign out any device, here:\n{link}\n\n— ${APP_NAME}`,
  "email.newDevice.subject": "Sign-in from a new device",
  "email.newDevice.body": `Your ${APP_NAME} account was signed in to on a device that we don't recognize.\n\nWhen: {time}\nDevice: {device}\n\nIf this was you, there's nothing to do. If it wasn't, you can sign out that device here:\n{link}\n\n— ${APP_NAME}`,
  "email.secondStepOn.subject": "Your second step is on",
  "email.secondStepOn.body": `The second step for signing in to ${APP_NAME} is now on, and your other devices are signed out. If you did this, there's nothing to do.\n\nThis wasn't me:\n{undoLink}\n\nThat link opens a page where you can turn the second step off and sign out every device. It works for 7 days.\n\nIf this wasn't you, someone may be able to read your email. Change your email password first. If you're still signed in to ${APP_NAME} anywhere, you can also sign out the other devices here:\n{link}\n\n— ${APP_NAME}`,
  "email.secondStepOff.subject": "Your second step is off",
  "email.secondStepOff.body": `The second step for signing in to ${APP_NAME} is now off. An email code is enough to sign in.\n\nIf this wasn't you, you can see where you're signed in, and sign out any device, here:\n{link}\n\n— ${APP_NAME}`,
  "email.recoveryCodes.subject": "New recovery codes for your second step",
  "email.recoveryCodes.body": `Your ${APP_NAME} account has new recovery codes. The old ones no longer work.\n\nIf this wasn't you, you can see where you're signed in, and sign out any device, here:\n{link}\n\n— ${APP_NAME}`,
  "email.secondStepUndone.subject": "Your second step was undone",
  "email.secondStepUndone.body": `Someone used the link in our email "Your second step is on". The second step for signing in to ${APP_NAME} is now off, its recovery codes no longer work, and every device is signed out. An email code is enough to sign in.\n\nWhoever turned it on may be able to read your email. Change your email password if you haven't yet.\n\nIf you didn't use the link, someone else who can read your email did. Change your email password first, then sign in and set up the second step again.\n\n— ${APP_NAME}`,
  "email.secondStepGuessed.subject": "Wrong codes for your second step",
  "email.secondStepGuessed.body": `There have been 10 wrong codes for the second step of signing in to ${APP_NAME}.\n\nIf that was you, there's nothing to do. We'll ask for two codes in a row from your app for a while.\n\nIf it wasn't, someone may be able to read your email, or is using a device where you're signed in. Once the second step has been on for a week, an email code alone is not enough to sign in. Change your email password first. Then you can see where you're signed in, and sign out any device, here:\n{link}\n\n— ${APP_NAME}`,
  "email.noAccount.subject": `Signing in to ${APP_NAME}`,
  "email.noAccount.body": `There is no account for this email.\n\nIf you use ${APP_NAME} with another email, sign in with that one. If you're new, you can create an account with this one. If you didn't request this, you can ignore this message.\n\n— ${APP_NAME}`,
  // To the creator when someone asks to join, and to someone who has just joined. The same
  // words for both, so that neither says what happened to whoever else sees the email.
  "email.review.subject": "You have something to review",
  "email.review.body": `There is something new for you in ${APP_NAME}. Sign in to see it:\n{home}\n\n— ${APP_NAME}`,

  // Family features are off
  "share.notAvailable": "Sharing is not available yet.",
  "share.notAvailableTitle": "Invite",

  // Family
  "family.intro":
    "A family is a group of people who see each other's name and age, and can send each other alerts. Being in one shares no health records.",
  "family.yours": "Your families",
  "family.empty": "You're not in a family yet",
  "family.managedBy": "{name} manages this family.",
  "family.choose": "Choose one",
  "family.tooMany":
    "You're in 10 families, which is the most you can be in. Leave one before you go on.",
  "family.full": "This family can't take anyone else right now.",
  // Creating one again, when the first answer was lost and it is over by now
  "family.alreadyEnded":
    "You've already created this family, but it's closed or you've left it. Start again to create a new one.",
  "family.agree": "I agree that this family sees my name and age",
  "family.agree.missing": "Check this box if you agree. Without it, you can't go on.",

  // What is new, on Home and the Family page
  "nav.new": "{count} new",
  "family.news.title": "New in your families",
  "family.news.open": "Open the family",
  "family.news.read": "Got it",
  "family.news.readFailed": "We couldn't save that you've read it. Try again.",
  "family.news.alert": "You have a new alert.",
  "family.news.alerts": "You have {count} new alerts.",
  "family.news.toInbox": "See your alerts",
  /** On Home, in place of news that says whom this person blocked. */
  "family.news.somethingNew": "There is news about one of your families.",
  "family.news.request": "Someone asked to join {name}.",
  "family.news.requests": "{count} people asked to join {name}.",
  "family.news.offer": "{creator} asks you to take over {name}.",
  "family.news.joined": "You're now in {name}.",
  "family.news.nowCreator": "You now manage {name}, because the person who did has left.",
  // Also for someone who has just joined, and has blocked a person who is in it.
  "family.news.blockedJoined":
    "Someone you blocked is in {name}. You don't see each other there, unless one of you manages it.",
  "family.news.offerDeclined":
    "The person you asked to take over {name} said no. You still manage it.",
  "family.news.blockedCreator":
    "Someone you blocked now manages {name}. You see each other's name there, but no age.",
  "family.news.notAccepted": "Your request to join a family was not accepted.",
  "family.news.closed": "A family you were in was closed.",

  // Creating one
  "family.new.title": "Create a family",
  "family.new.intro": "You then get a link and a code, so that others can ask to join.",
  "family.new.name": "Name of the family",
  "family.new.noName": "Write a name for the family.",
  "family.new.whoSees":
    "People in the family see your name and your age in years. So do people who join later. Anyone who has the link sees your first name, the family's name and how many people are in it.",
  "family.new.create": "Create the family",
  "family.new.failed": "We couldn't create the family. Try again.",
  "family.new.unsure":
    "We don't know if your family was created. Look under Family first, before you try again.",
  "family.setup.unsure":
    "We don't know if your family was created. If it was, you'll find it under Family once you're done here.",
  "left.family.created": "Your family is created.",

  // The step after signing up
  "family.setup.created": "Your family is created",
  "family.setup.createdNext":
    "Next come a few questions about your health. You can skip them. After that, you can invite people to your family.",
  "family.setup.title": "Your family",
  "family.setup.intro":
    "You can create a family, or join one that someone else has created. You can also do this later.",
  "family.setup.others": "Back to the choices",
  "family.setup.asked": "You asked to join {name}.",
  "family.setup.joined": "You're in {name} now.",
  "family.setup.joinedNext":
    "Next come a few questions about your health. You can skip them. After that, you can look around under Family.",
  "family.setup.loadFailed":
    "We couldn't check whether you have created or asked to join a family already. Try again in a moment.",

  // Joining one
  "join.title": "Join a family",
  "join.notAvailable": "Families are not available yet.",
  "join.how":
    "Ask someone in the family for its link or code. You can scan the code here, or paste the link.",
  "join.scan": "Scan a code",
  "join.scanning": "Point the camera at the code.",
  "join.cameraStarting": "Starting the camera. Your browser may ask if this page can use it.",
  "join.picture": "What the camera sees. It stays on this page.",
  "join.closeCamera": "Stop the camera",
  "join.cameraRefused":
    "This page isn't allowed to use the camera. You can allow it in your browser's settings, or paste the link.",
  "join.noCamera": "We found no camera. Paste the link instead.",
  "join.cameraFailed": "The camera doesn't work here. Paste the link instead.",
  "join.cameraStopped": "The camera has stopped. You can scan again.",
  "join.paste": "Link to the family",
  "join.openLink": "Open the link",
  "join.noLink": "Paste the link first.",
  "join.notALink": "This isn't a link. Use the link or code of a family.",
  "join.otherSite":
    "This belongs to another site, so we didn't open it. Use the link or code of a family.",
  "join.notAFamilyLink": "This isn't a link to join a family. Ask for the family's link.",
  "join.cutOff": "Part of this link is missing. Ask for it again, or scan the code.",
  "join.notWorking": "This link doesn't work, or not any more. Ask for a new one.",
  "join.loadFailed": "We couldn't open the link.",
  "join.managedBy": "{name} manages this family.",
  "join.onePerson": "One person is in it.",
  "join.people": "{members} people are in it.",
  "join.accountFirst":
    "To join, you need an account. If you go on, we open this link again once you have one.",
  "join.whoSees":
    "{name} sees your name and age, and then decides. If you're let in, people in the family see your name and your age in years. So do people who join later. Joining shares no health records.",
  "join.someoneYouBlocked": "Someone you blocked is in this family.",
  "join.someoneYouBlocked.still":
    "You can still ask to join. You don't see each other there, unless that person manages the family. Then you see each other's name.",
  "join.ask": "Ask to join",
  "join.failed": "We couldn't send your request. Try again.",
  "join.unsure":
    "We don't know if your request was sent. Ask again to be sure. They won't get it twice.",
  "join.sameName":
    "You're already in a family called {name} that {creator} manages. If it's this one, you don't need to ask.",
  "join.waiting": "We asked {name}.",
  "join.waiting.next":
    "You'll get an email if you're let in. You can take your request back under Family.",
  "join.member": "You're already in this family.",
  "join.openFamily": "Open the family",
  "join.declined": "Your request was not accepted. You can't ask again with this link.",

  // Waiting to be let in
  "family.asked.title": "Families you asked to join",
  "family.asked.until": "Waiting for an answer until {date}.",
  "family.asked.cancel": "Take back",
  "family.asked.cancel.title": "Take back your request?",
  "family.asked.cancel.does": "You can ask again as long as the link works.",
  "family.asked.keep": "Keep it",
  "family.asked.cancelled": "Your request is taken back.",
  "family.asked.cancelFailed": "We couldn't take it back. Try again.",

  // One family
  "family.one.title": "One of your families",
  "family.one.gone": "You're not in this family, or not any more.",
  "family.one.notAnyMore": "You're not in this family any more.",
  "family.one.notManager": "You don't manage this family any more.",
  "family.one.back": "Go to Family",
  "family.one.youManage": "You manage this family.",
  "family.one.whatTheySee":
    "People here see your name and age, and nothing of your health records unless you choose it.",
  "family.people": "People",
  "family.people.none": "Nobody else is here yet.",
  "family.person.age": "{age} years old",
  "family.person.oneYear": "1 year old",
  "family.person.left": "{name} is no longer in this family.",
  "family.person.blocked": "You blocked this person.",
  "family.person.more": "More",
  "family.person.less": "Less",
  "family.person.moreAbout": "More about {name}",
  "family.person.gone": "You no longer share a family with {name}.",
  "family.person.failed": "We couldn't save it. Try again.",

  // How two people are related
  "family.related": "What is {name} to you?",
  "family.related.none": "No answer",
  "family.related.whoSees": "Only {name} can see this answer.",
  "family.related.theySaid": "{name} said what you are to them: {theirs}.",
  "family.related.confirm": "{name} is to me: {mine}",
  "family.blood": "Are you related by blood? (optional)",
  "family.blood.yes": "Yes",
  "family.blood.no": "No",
  "family.blood.notSaid": "No answer",
  "family.blood.hint":
    "We don't show this to the other person. But if you both say yes, an alert about something that can run in families says so, and then they can tell what you answered.",
  "family.mute.on": "Turn off alerts from {name}",
  "family.mute.off": "Turn on alerts from {name}",
  "family.mute.isOn": "You get no more alerts from {name}. We don't tell them.",
  "family.mute.isOff": "You get alerts from {name} again.",

  // The link and the code
  "family.link.title": "Invite people",
  "family.link.intro":
    "Whoever opens the link or scans the code can ask to join. You decide each time. A link works for 7 days.",
  "family.link.make": "Make a link",
  "family.link.made": "The link is ready.",
  "family.link.makeFailed": "We couldn't make a link. Try again.",
  "family.link.code": "Code to join the family",
  "family.link.until": "It works until {date}.",
  "family.link.label": "Link",
  /** What the phone app sends. The app also takes the whole of it, if someone pastes it there. */
  "family.link.message": `Join my family on ${APP_NAME}. Open this link, or paste it in the app under Family, Join a family: {url}`,
  "family.link.copy": "Copy the link",
  "family.link.copied": "Copied.",
  "family.link.copyFailed": "We couldn't copy it. Select the link and copy it.",
  "family.link.shareFailed": "We couldn't share it. Copy the link instead.",
  "family.link.big": "Show the code large",
  "family.link.close": "Close",
  "family.link.replace": "Replace the link",
  "family.link.replace.title": "Replace this link?",
  "family.link.replaced": "This is the new link. The old one has stopped working.",
  "family.link.end": "Switch the link off",
  "family.link.end.title": "Switch this link off?",
  "family.link.ended": "The link is off.",
  "family.link.endFailed": "We couldn't switch it off, so it may still work. Try again.",
  "family.link.stops":
    "This link and its code stop working at once. People who have asked already still wait for your answer.",
  "family.link.keep": "Keep it",

  // Letting people in
  "family.requests.title": "Asking to join",
  "family.requests.intro":
    "Let in only people you know. They'll see the names and ages of people here.",
  "family.requests.youBlocked": "You blocked this person.",
  "family.requests.approve": "Approve",
  "family.requests.decline": "Decline",
  "family.requests.decline.title": "Decline {name}?",
  "family.requests.decline.does":
    "We tell {name} that it was not accepted. They can't ask again with this link.",
  "family.requests.approved": "{name} is now in the family.",
  "family.requests.declined": "You declined. {name} is told that it was not accepted.",
  "family.requests.ended": "This request has ended.",
  "family.requests.failed": "We couldn't save your answer. Try again.",

  // Handing over, leaving, removing and closing
  "family.manage": "Manage the family",
  "family.offer.title": "{name} asks you to take over",
  "family.offer.does":
    "You would then manage this family: you decide who joins, and can remove people. Anyone who has the family's link would see your first name.",
  "family.offer.accept": "Take over",
  "family.offer.decline": "No, thanks",
  "family.offer.accepted": "You now manage this family.",
  "family.offer.declined": "You declined. Nothing has changed.",
  "family.offer.ended": "You can't take over any more.",
  "family.offer.failed": "We couldn't save your answer. Try again.",
  "family.handOver": "Hand over",
  "family.handOver.who": "Who should take over?",
  "family.handOver.title": "Ask {name} to take over?",
  "family.handOver.does":
    "{name} has to accept. Until then, you still manage the family. Afterwards you're a member and can leave.",
  "family.handOver.yes": "Ask",
  "family.handOver.done": "We asked {name}. You manage the family until they accept.",
  "family.handOver.waiting": "You've asked {name} to take over. They haven't answered yet.",
  "family.handOver.instead": "If you ask someone else, {name} can't take over any more.",
  "family.handOver.failed": "We couldn't ask. Try again.",
  "family.takeBack": "Take it back",
  "family.takeBack.title": "Take back what you asked {name}?",
  "family.takeBack.does":
    "{name} can't take over then. We don't tell them, but they may have seen that you asked.",
  "family.takeBack.done":
    "You took it back. {name} can't take over, and you still manage the family.",
  "family.takeBack.failed": "We couldn't take it back. Try again.",
  "family.leave.section": "Leaving",
  "family.leave": "Leave this family",
  "family.leave.title": "Leave {name}?",
  "family.leave.does":
    "You leave at once. The others see for {days} days that you're no longer in this family, but not why. What you and people here said about each other is deleted, unless you share another family.",
  "family.leave.yes": "Leave",
  "family.leave.no": "Stay",
  "family.leave.done": "You left the family.",
  "family.leave.failed": "We couldn't do that, so you're still in the family. Try again.",
  "family.leave.handOverFirst":
    "You manage this family. To leave it, first hand it over to someone here, or close it.",
  "family.remove": "Remove",
  "family.removeFor": "Remove {name}",
  /** On a page that is about one person. */
  "family.removeFrom": "Remove {name} from this family",
  "family.remove.title": "Remove {name}?",
  "family.remove.does":
    "{name} leaves at once. The others see that they're no longer in this family, but not why. If there is a link, a new one replaces it.",
  "family.remove.done": "{name} is no longer in this family.",
  "family.remove.doneNewLink":
    "{name} is no longer in this family. The link is a new one, and the old one has stopped working.",
  "family.remove.hasLeft": "{name} has already left.",
  "family.remove.failed": "We couldn't remove them. Try again.",
  "family.close": "Close this family",
  "family.close.title": "Close {name}?",
  "family.close.does":
    "It ends at once for everyone, with its link and all requests to join. You can't undo this.",
  "family.close.yes": "Close it",
  "family.close.done": "The family is closed.",
  "family.close.failed": "We couldn't close it. Try again.",

  // Blocking. Whoever reads this may be in distress, so keep it short. The limits in full are
  // in legal.ts.
  "block.open": "Block",
  "block.openFor": "Block {name}",
  "block.title": "Block {name}?",
  "block.does":
    "You no longer see each other in a family, or get alerts from each other. Anything you chose to share with each other ends. We don't tell {name}.",
  "block.limit.gone": "{name} may notice that you're gone from their list.",
  "block.limit.manager": "If one of you manages a family, you still see each other's name there.",
  "block.limit.others":
    "Others in the family may mention either of you, or work out that someone is missing.",
  "block.limits": "What a block can't hide",
  "block.yes": "Block",
  "block.done": "You blocked {name}. You can undo this under Family.",
  "block.failed": "We couldn't block this person. Try again.",
  // The same line for everyone, so that it gives nothing away: never "People you blocked".
  "blocked.title": "Blocking people",
  "blocked.nobody":
    "You haven't blocked anyone. You can block a person on the page of a family you're both in.",
  "blocked.intro": "Only you see this list.",
  "blocked.someone": "Someone you blocked on {date}",
  "blocked.on": "Blocked on {date}",
  "blocked.undo": "Undo the block",
  "blocked.undo.title": "Undo this block?",
  "blocked.undo.does":
    "You then see each other again in the families you share. The other person may notice that there was a block. If it ended an old choice about sharing between you, or anything you shared since, that stays ended.",
  "blocked.keep": "Keep the block",
  "blocked.undo.done": "The block is undone.",
  "blocked.undo.failed": "We couldn't undo it. Try again.",

  "family.alerts": "Alerts",
  "family.inbox": "Alerts for you",
  "family.alerts.nobody": "You can send alerts once other people are in your families.",
  // Said before there were families, or by an old invite
  "family.youSaidByBlood": "You said that you are related by blood. Only you see this.",
  "family.proposed.title": "People an invite connected you with",
  "family.proposed.intro":
    "Families have replaced these connections. If you both agree, the two of you become a family and see each other's name and age. Until then, you can't send each other alerts. It shares no health records.",
  "family.proposed.name": "Name of the family: {name}",
  "family.proposed.agree": "Agree",
  "family.proposed.decline": "Decline",
  "family.proposed.waiting": "You agreed. We're waiting for {name}'s answer.",
  "family.proposed.declineTitle": "Decline the family with {name}?",
  "family.proposed.declineDoes":
    "If you share no other family, this also deletes what you two said about each other. We don't tell {name}, but the family is gone for both of you.",
  "family.proposed.opened": "You and {name} are now a family.",
  "family.proposed.openedFirst":
    "You can't decline any more. {name} has just agreed too, so you're now a family. You can leave it.",
  "family.proposed.declined": "Declined.",
  "family.proposed.gone": "This family can't be started any more.",
  "family.proposed.textChanged":
    "The text about your name and age has changed. Reload this page and read it before you agree.",
  "family.proposed.failed": "We couldn't save your answer. Try again.",
  "family.notes.title": "Your private notes",
  "family.notes.intro":
    "You said this about people before there were families. Only you see it. We don't show who it was about, because no name was saved with it.",
  "family.notes.date": "Saved on {date}",
  "family.notes.delete": "Delete",
  "family.notes.deleteTitle": "Delete this note?",
  "family.notes.deleteDoes": "You can't undo this.",
  "family.notes.keep": "Keep it",
  "family.notes.deleted": "The note is deleted.",
  "family.notes.deleteFailed": "We couldn't delete the note. Try again.",

  // What one person is to another. After "They are my…", and in lists.
  "relationship.parent": "Parent",
  "relationship.child": "Child",
  "relationship.sibling": "Sibling",
  "relationship.half_sibling": "Half sibling",
  "relationship.cousin": "Cousin",
  "relationship.aunt_uncle": "Aunt or uncle",
  "relationship.niece_nephew": "Niece or nephew",
  "relationship.grandparent": "Grandparent",
  "relationship.grandchild": "Grandchild",
  "relationship.spouse": "Spouse",
  "relationship.partner": "Partner",
  "relationship.adoptive_parent": "Adoptive parent",
  "relationship.adopted_child": "Adopted child",
  "relationship.step_parent": "Step-parent",
  "relationship.step_child": "Stepchild",
  "relationship.foster_parent": "Foster parent",
  "relationship.foster_child": "Foster child",
  "relationship.guardian": "Guardian",
  "relationship.legal_dependent": "Dependent",
  "relationship.caregiver": "Caregiver",
  "relationship.care_recipient": "Person I care for",
  "relationship.custom": "Other",
  "relationship.not_said": "Rather not say",
  "relationship.not_sure": "Not sure",

  // The page of a link from before there were families
  "invite.title": "Invite",
  "invite.ended": "This kind of invite has ended. Ask for a family link.",

  // Writing a family alert
  "family.alert.open": "Send an alert",
  "family.alert.kind": "What kind of alert?",
  "family.alert.topic": "What is it about?",
  "family.alert.whatTheySee":
    "They will see your name, the topic that you write here, and a short message from us that fits the kind of alert.",
  // The same for everyone, so that it does not give away what the other person said.
  "family.alert.hereditary":
    "Our message only says that it can run in families if you both said you're related by blood. If it matters, tell them yourself.",
  "family.alert.howItArrives":
    "They find it under Family, Alerts for you. We don't send notifications yet, so call them if it's urgent.",
  "family.alert.send": "Send",
  "family.alert.sending": "Sending…",
  "family.alert.sent": "Sent. They find it under Alerts for you.",
  "family.alert.to": "Who should get it?",
  "family.alert.noKind": "Choose what kind of alert it is.",
  "family.alert.nobody": "Choose at least one person.",
  "family.alert.sentToSome":
    "Sent to {count} of the {all} people you chose. The others can't get your alerts any more.",
  "family.alert.noTopic": "Write what it's about.",
  "family.alert.notConnected":
    "We didn't send it. The people you chose can't get your alerts any more.",
  "family.alert.failed": "We couldn't send the alert. Try again.",
  "family.alert.unsure":
    "We don't know if your alert was sent. If you send it again now and change nothing, we'll say if it was already sent.",
  "family.alert.alreadySent": "This alert was already sent at {time}.",
  "family.alert.sendAnew": "Send it again as a new one",
  // After the text about too many alerts
  "family.alert.leaveOut": "To send it now, leave out: {names}.",
  // After a text that an emergency wasn't sent, or may not have been, except notConnected
  "family.alert.phoneInstead":
    "If it's urgent, phone them now. If someone is in danger, call your local emergency number.",
  // From the API, when someone has sent as many as they can: see ALERT_LIMITS in @familia/domain
  "alert.tooMany":
    "You've sent as many alerts of this kind as you can for now. You can send this one {when}.",
  "alert.tooManyTo":
    "Someone you chose has had as many alerts of this kind from you as they can get for now. You can send this one {when}, or leave them out.",
  "alert.tooManyToAll":
    "Everyone you chose has had as many alerts of this kind from you as they can get for now. You can send this one {when}.",
  "alert.when.hour": "in about 1 hour",
  "alert.when.hours": "in about {hours} hours",
  "alertKind.general_health_update": "Health update",
  "alertKind.hereditary_risk": "Something that can run in families",
  "alertKind.wellness_trend": "How I'm doing lately",
  "alertKind.emergency": "Emergency",

  // Inbox
  "inbox.intro": "Family alerts sent to you. Take what's useful, leave what isn't.",
  "inbox.empty": "No alerts yet",
  "inbox.emptyIntro":
    "When someone you're connected with sends you a family alert, you'll find it here.",
  "inbox.markRead": "Mark as read",
  "inbox.markedRead": "Marked as read.",
  "inbox.markReadFailed": "We couldn't mark it as read. Try again.",
  // Not that it can run in families: only the message says so, to those it is for.
  "inbox.kind.update": "Health update",
  "inbox.kind.emergency": "Marked as urgent",

  // Hereditary alerts
  "alert.hereditary.biological":
    "{sender} shared something that can run in families: {marker}. This may be relevant for your own screening decisions. This is not a diagnosis. Consider a conversation with a genetic counselor or your doctor.",
  "alert.spouse":
    "{sender} shared a health update that may be useful for care, planning, or follow-up.",
  "alert.caregiver":
    "{sender} shared a health update that may need follow-up, monitoring, or care coordination.",
  "alert.adultChild": "Your {parentRel} shared a health update they'd like you to know about.",
  "alert.minorChild":
    "Someone in your family shared a health update for you to know about. Talk to a parent or guardian if you have questions.",
  "alert.clinician":
    "{sender} shared a structured summary of recent health updates for clinical review. Source documents are attached.",
  "alert.generalFamily": "{sender} shared a health update they'd like you to know about.",
  "alert.emergency": "{sender} marked this as urgent.",

  // Push payloads — never include medical content
  "push.alertReceived": "{sender} sent you a family health update.",
  "push.twoKeyApproval": "{otherGuardian} needs your approval on a change to {profile}.",
  "push.documentReady": "Your scan is ready to review.",
  "push.weeklySummary": "Your week is ready.",
  "push.securityEvent": "Sign-in from a new device. Review now.",

  // Activity log. The keys with "family" are for when family features are on.
  "audit.title": "Activity log",
  "audit.intro":
    "Every time someone reads or changes your records or documents, including you. Signing in and out, and changes to how you sign in, are here too.",
  "audit.introFamily":
    "Every time someone reads or changes your records or documents, including you. Signing in and out, changes to how you sign in, and what you do with families and family alerts are here too.",
  "audit.aboutMe": "Everything about my data",
  "audit.byMe": "What I did",
  "audit.byMeFamily": "What I did with my own data",
  "audit.byMeNoteFamily":
    "Only what you did: with your own data, and with your families and family alerts.",

  "audit.empty": "No activity yet.",
  "audit.loadFailed": "We couldn't load your activity. Try again in a moment.",
  "audit.loadMore": "Load more",
  "audit.when": "When",
  "audit.what": "What happened",

  // One for each name in packages/domain/src/activity.ts
  "activity.other": "Something else happened in your account.",
  "activity.featureOff": "A feature that is now turned off was used.",
  "activity.signedIn": "There was a sign-in to your account.",
  "activity.signedInNewDevice": "There was a sign-in from a new device.",
  "activity.signInFailed": "There was a failed sign-in to your account.",
  "activity.signInChanged": "The way you sign in was changed.",
  "activity.identityConfirmed": "A code was used to confirm that it's you.",
  "activity.secondStepOn": "The second sign-in step was turned on.",
  "activity.secondStepOff": "The second sign-in step was turned off.",
  "activity.secondStepUndone":
    "The second sign-in step was turned off with the link from our email.",
  "activity.secondStepGuessed": "There were many wrong codes for your second sign-in step.",
  "activity.recoveryCodeUsed": "A recovery code was used.",
  "activity.recoveryCodesReplaced": "Your recovery codes were replaced with new ones.",
  "activity.signedOut": "There was a sign-out from your account.",
  "activity.deviceSignedOut": "A device was signed out.",
  "activity.signedOutEverywhere": "All devices were signed out.",
  "activity.recoveryRequested": "Help with getting into your account was asked for.",
  "activity.accountCreated": "Your account was created.",
  "activity.accountDeleted": "Your account was deleted.",
  "activity.accountRestricted": "Your account was restricted.",
  "activity.textAgreed": "You agreed to one of our texts.",
  "activity.agreementWithdrawn": "You withdrew your agreement.",
  "activity.profileChanged": "Your details were changed.",
  "activity.recordsViewed": "Your records were viewed.",
  "activity.medicationsViewed": "Your medications were viewed.",
  "activity.conditionsViewed": "Your conditions were viewed.",
  "activity.checkInsViewed": "Your check-ins were viewed.",
  // Doesn't say that there are any: a list without sensitive items is read too.
  "activity.packetChoicesViewed": "The choices for a doctor packet were opened.",
  "activity.healthAnswersViewed": "Your health answers were viewed.",
  "activity.measurementsViewed": "Your measurements were viewed.",
  "activity.viewRefused": "Someone tried to view your records, and was not allowed to.",
  "activity.recordAdded": "A record was added.",
  "activity.medicationAdded": "A medication was added.",
  "activity.conditionAdded": "A condition was added.",
  "activity.checkInAdded": "A check-in was saved.",
  "activity.measurementsAdded": "Measurements were added.",
  "activity.recordChanged": "A record was changed.",
  "activity.medicationChanged": "A medication was changed.",
  "activity.conditionChanged": "A condition was changed.",
  "activity.healthAnswersChanged": "Your health answers were changed.",
  "activity.recordEnded": "A record was marked as ended.",
  "activity.medicationEnded": "A medication was marked as completed.",
  "activity.conditionEnded": "A condition was marked as resolved.",
  "activity.recordDeleted": "A record was deleted.",
  "activity.documentsViewed": "Your list of documents was viewed.",
  "activity.documentViewed": "The details of a document were viewed.",
  "activity.documentUploaded": "A document was uploaded.",
  "activity.documentChanged": "A document was marked as sensitive, or no longer.",
  "activity.documentScanned": "The text of a document was read.",
  "activity.documentReviewed": "The text read from a document was checked.",
  "activity.documentDownloaded": "A document was downloaded.",
  "activity.documentShared": "A document was shared.",
  "activity.packetMade": "A doctor packet was made.",
  "activity.packetDownloaded": "A doctor packet was downloaded.",
  "activity.emergencyViewed": "Your emergency card was opened with its code or link.",
  "activity.emergencyChanged": "Your emergency card was changed.",
  "activity.inviteCreated": "An invite was made.",
  "activity.inviteSent": "An invite was sent.",
  "activity.inviteOpened": "An invite was opened.",
  "activity.inviteAccepted": "An invite was accepted.",
  "activity.inviteDeclined": "An invite was declined.",
  "activity.inviteExpired": "An invite expired.",
  "activity.inviteCancelled": "An invite was canceled.",
  "activity.accessGiven": "A choice about sharing was saved.",
  "activity.accessChanged": "A choice about sharing was changed.",
  "activity.accessPaused": "A choice about sharing was paused.",
  "activity.accessResumed": "A choice about sharing was turned on again.",
  "activity.accessEnded": "An old choice about sharing was ended. It never let anyone see records.",
  "activity.accessExpired": "A choice about sharing ended on its date.",
  "activity.familyCreated": "You created a family.",
  "activity.familyAgreed":
    "You agreed to be in a family with someone an invite had connected you with.",
  "activity.familyNotAgreed":
    "You declined to be in a family with someone an invite had connected you with.",
  "activity.familyLinkMade": "A link to join your family was made.",
  "activity.familyLinkEnded": "The link to join your family was switched off.",
  "activity.familyJoinAsked": "You asked to join a family.",
  "activity.familyJoinCancelled": "You took back your request to join a family.",
  "activity.familyApproved": "You approved a request to join your family.",
  "activity.familyDeclined": "You declined a request to join your family.",
  "activity.familyLeft": "You left a family.",
  "activity.familyMemberRemoved": "You removed someone from your family.",
  "activity.familyClosed": "You closed a family.",
  "activity.familyHandoverOffered": "You asked someone to take over your family.",
  "activity.familyHandoverTakenBack":
    "You took back your question to someone about taking over your family.",
  "activity.familyHandoverAccepted": "You took over a family.",
  "activity.familyHandoverDeclined": "You chose not to take over a family.",
  "activity.familyRelationshipChanged": "You changed how someone in your family is related to you.",
  "activity.familyAlertsSettingChanged": "You changed whether you get alerts from someone.",
  "activity.familyBlocked": "You blocked someone.",
  "activity.familyUnblocked": "You unblocked someone.",
  "activity.familyNoteDeleted":
    "You deleted a private note about someone you aren't connected with.",
  "activity.alertWritten": "A family alert was written.",
  "activity.alertPreviewed": "A family alert was checked before sending.",
  "activity.alertApproved": "A family alert was approved for sending.",
  "activity.alertQueued": "A family alert was waiting to be sent.",
  "activity.alertSent": "A family alert was sent.",
  "activity.alertRecalled": "A family alert was taken back.",
  "activity.alertDelivered": "A family alert arrived for you.",
  "activity.alertRead": "A family alert was read.",
  "activity.relativeChanged": "Something changed about who helps with your account.",
  "activity.relativeRemoved": "A family connection was removed.",

  // Check-in
  "checkin.intro": "30 seconds. How are you today? Leave out what you don't want to answer.",
  "checkin.notAnswered": "Not answered",
  "checkin.nothing": "Answer at least one question, or write a note.",
  "checkin.pain.none": "0 – No pain",
  "checkin.pain.worst": "10 – Worst pain imaginable",
  "checkin.pain.scale": "0 means no pain. 10 means the worst pain imaginable.",
  "checkin.title": "Today's check-in",
  "checkin.note": "Anything else (optional)",
  "checkin.failed": "We couldn't save it. Try again in a moment.",
  "checkin.unsure": "We don't know if your check-in was saved. You can save it again.",
  "checkin.savedTitle": "Saved",
  "checkin.saved": "Your check-in is saved.",

  // Doctor packet: its page
  "packet.intro":
    "A summary of your records and health answers, to print or send to a doctor. You choose what goes in.",
  "packet.neverIn":
    "It never has your check-ins, your lab results, your uploaded documents, or your gender. It has who prescribed something or saw you, if your records do.",
  "packet.reason": "Reason / specialty (optional)",
  "packet.reason.hint": "It's printed at the top. Such as: heart check, first visit",
  "packet.sections": "What goes in",
  "packet.sections.hint": "If you leave something out, the PDF says that it may not be complete.",
  "packet.section.allergies": "Allergies",
  "packet.section.medications": "Medications",
  "packet.section.conditions": "Conditions",
  "packet.section.vaccines": "Vaccines",
  "packet.section.visits": "Visits",
  "packet.section.smoking": "Smoking",
  "packet.section.familyHistory": "Cancer in close relatives",
  "packet.section.basics": "Sex at birth, organs, height, weight and blood type",
  "packet.section.notes": "Your notes on all of these",
  "packet.noAllergies":
    "Without your allergies, a doctor could give you something you're allergic to. The PDF tells them to ask you.",
  "packet.unchecked":
    "Some of your records came from a document or another health system, and nobody has checked them. They're left out, and the PDF says that it may not be complete.",
  "packet.nameByHand":
    "Your name has letters that the PDF can't show. It has a line where you can write your name by hand.",
  "packet.sensitive": "Sensitive items",
  "packet.sensitive.none": "You have no sensitive items.",
  "packet.sensitive.about":
    "These are left out unless you choose them, one by one. The PDF doesn't say what is missing, only that it may not be complete.",
  "packet.sensitive.show": "Show them and choose",
  "packet.sensitive.hide": "Hide them",
  "packet.sensitive.sectionOff": "Not printed, because you left out this part above.",
  "packet.sensitive.leftOut.one":
    "1 sensitive item is left out. The PDF will say that it may not be complete.",
  "packet.sensitive.leftOut.many":
    "{count} sensitive items are left out. The PDF will say that it may not be complete.",
  "packet.sensitive.allergyLeftOut":
    "An allergy is among them. A doctor may need to know about it before giving you anything.",
  "packet.item.allergy": "Allergy",
  "packet.item.medication": "Medication",
  "packet.item.condition": "Condition",
  "packet.item.immunization": "Vaccine",
  "packet.item.encounter": "Visit",
  "packet.item.answer": "Health question",
  "packet.loadFailed": "We couldn't load what you can choose. Try again in a moment.",
  "packet.failed": "We couldn't make the packet. Try again.",
  "packet.make": "Generate PDF",
  "packet.making": "Generating…",
  "packet.made": "Your PDF is made. Look in your downloads.",
  "packet.madeIncomplete":
    "Your PDF is made. Look in your downloads. It says that it may not be complete.",
  "packet.logged": "Each one you make is listed in your activity log.",
  "packet.fileName": "health-summary-{date}.pdf",
  "packet.choiceChanged":
    "Something changed after you opened this page, so no PDF was made. Look again at what is left out and at what you chose. Then make the PDF once more.",
  "packet.tooMany":
    "You've made many PDFs in a short time. Try again in {minutes} minutes. The last ones are in your downloads.",
  "packet.oneAtATime": "One PDF is being made already. Try again in a moment.",
  "packet.tooLarge":
    "This is more than one PDF can hold. Leave out a part, such as your visits, and make another PDF for it.",
  // Instead of a packet, when something has letters that the file can't show. It never says
  // what is written there, and of a sensitive record only its kind.
  "packet.unprintable":
    "No PDF was made, because it can't show some of the letters. It can show Latin, Greek and Cyrillic letters. Change these, and make it again:",
  "packet.unprintable.reason":
    "The PDF can't show some of these letters. Write it in Latin, Greek or Cyrillic letters, or leave it empty.",
  "packet.unprintable.place": "{kind}: {field}",
  "packet.unprintable.sensitive": "Of the sensitive ones, you can also leave out what you chose.",
  "packet.unprintable.answer": "What you wrote in your health questions",

  // Doctor packet: the file. A doctor may decide by it, so nothing may read as "no" that the
  // patient did not say.
  "packet.documentTitle": `${APP_NAME}: health summary`,
  "pdf.title": "Patient health summary",
  "pdf.madeWith": `Made with ${APP_NAME}. This record is kept by the patient. It is not a clinical document.`,
  "pdf.holds":
    "It has only what the patient keeps in the app and chose to print. It never has uploaded documents or lab results. Please ask about anything that matters.",
  "pdf.madeOn": "Made on {time}",
  "pdf.incomplete": "This summary may not be complete.",
  "pdf.name": "Name: {name}",
  // For a name in letters that the file can't show
  "pdf.nameByHand":
    "Name: ______________________________ (Please write it here. This file can't show its letters.)",
  "pdf.nameByHandShort": "Name: ______________________________",
  "pdf.dateOfBirth": "Date of birth: {date}",
  "pdf.reason": "For: {reason}",
  "pdf.page": "Page {page} of {pages}",
  "pdf.continued": "{title}, continued",
  "pdf.emoji": "[emoji]",
  // For something from elsewhere that the person can't write differently
  "pdf.cannotShow": "[text that this file can't show]",

  "pdf.allergies": "Allergies",
  "pdf.medications": "Medications",
  "pdf.conditions": "Conditions",
  "pdf.vaccines": "Vaccines",
  "pdf.visits": "Visits",
  "pdf.smoking": "Smoking",
  "pdf.familyHistory": "Cancer in close relatives",
  "pdf.basics": "About the patient",
  "pdf.hadCancer": "Cancer",
  "pdf.riskGene": "Gene changes that raise the risk of cancer",
  "pdf.past.allergies": "Past allergies",
  "pdf.past.medications": "Past medications",
  "pdf.past.conditions": "Past conditions",
  "pdf.past.vaccines": "Vaccines not given",
  "pdf.past.visits": "Past visits",
  "pdf.coming.visits": "Visits now or coming up",
  "pdf.unsure.vaccines": "Vaccines: not known if given",
  "pdf.unsure.visits": "Visits: not known if or when",

  // What takes the place of a list or an answer. All of these are different things.
  "pdf.leftOut": "{what}: left out of this summary",
  "pdf.leftOut.about": "Please ask the patient.",
  "pdf.leftOut.notes": "The notes on these records are left out of this summary.",
  "pdf.notRecorded": "{what}: not recorded",
  "pdf.nothingNow": "{what}: nothing recorded as current",
  "pdf.nothingNow.vaccines": "Vaccines: none recorded as given",
  "pdf.notRecorded.about": "This doesn't mean that there are none. Please ask the patient.",
  "pdf.unknown": "{what}: the patient doesn't know",
  "pdf.declined": "{what}: the patient prefers not to say",
  "pdf.answeredOn": "{what} (answered on {date})",
  "pdf.saidOn": "{what}, said by the patient on {date}",
  "pdf.said": "{what}, said by the patient",
  "pdf.none.noAllergies": "No known allergies",
  "pdf.none.noMedications": "Takes no medications",
  "pdf.none.noConditions": "No known conditions",
  "pdf.pastBelow.allergies": "Past allergies are listed below.",
  "pdf.pastBelow.medications": "Past medications are listed below.",
  "pdf.pastBelow.conditions": "Past conditions are listed below.",
  "pdf.none.familyHistoryNone": "None of them had one of these, as far as the patient knows",

  "pdf.familyHistory.about":
    "The patient was asked about breast, ovarian and colorectal cancer in a parent, sibling or child.",
  // Two sisters look the same as one who had two.
  "pdf.familyHistory.eachLine":
    "Each line is one cancer. Several lines can be about the same relative.",
  "pdf.familyHistory.others": "Relatives who are not listed",
  "pdf.relative.mother": "Mother",
  "pdf.relative.father": "Father",
  "pdf.relative.sister": "Sister",
  "pdf.relative.brother": "Brother",
  "pdf.relative.daughter": "Daughter",
  "pdf.relative.son": "Son",
  "pdf.relative.parent": "Parent",
  "pdf.relative.sibling": "Sibling",
  "pdf.relative.child": "Child",
  "pdf.cancer.breast": "breast cancer",
  "pdf.cancer.ovarian": "ovarian cancer",
  "pdf.cancer.colorectal": "colorectal cancer",
  "pdf.ageAtDiagnosis": "Age when it was found",

  "pdf.smoking.never": "Never smoked",
  "pdf.smoking.former": "Used to smoke",
  "pdf.smoking.current": "Smokes now",
  "pdf.smoking.perDay": "Cigarettes a day",
  "pdf.smoking.years": "Years of smoking",
  "pdf.smoking.stopped": "Stopped",

  "pdf.hadCancer.no": "Has not had cancer",
  "pdf.hadCancer.yes": "Has or had cancer",
  "pdf.riskGene.no": "A test found no such gene change",
  "pdf.riskGene.yes": "A test found such a gene change",
  "pdf.which": "Which",

  "pdf.sexAtBirth": "Sex at birth",
  "pdf.sexAtBirth.female": "female",
  "pdf.sexAtBirth.male": "male",
  "pdf.sexAtBirth.intersex": "intersex",
  "pdf.organs": "Organs",
  "pdf.organs.has": "has {organs}",
  "pdf.organs.none": "has none of those asked about",
  "pdf.organs.about":
    "The patient was asked about cervix, uterus, ovaries, breasts and prostate only.",
  "pdf.organ.cervix": "cervix",
  "pdf.organ.uterus": "uterus",
  "pdf.organ.ovaries": "ovaries",
  "pdf.organ.breasts": "breasts",
  "pdf.organ.prostate": "prostate",
  "pdf.heightCm": "Height",
  "pdf.weightKg": "Weight",
  "pdf.bmi": "BMI, worked out from this height and weight",
  "pdf.feet": "{feet} ft {inches} in",
  "pdf.bloodType": "Blood type",

  // One record: what is known of it
  "pdf.labelled": "{label}: {value}",
  "pdf.field.type": "Type",
  "pdf.type.drug": "medicine",
  "pdf.type.food": "food",
  "pdf.type.environment": "environment",
  "pdf.type.other": "other",
  "pdf.field.severity": "Severity",
  "pdf.severity.mild": "mild",
  "pdf.severity.moderate": "moderate",
  "pdf.severity.severe": "severe",
  "pdf.severity.anaphylaxis": "life-threatening (anaphylaxis)",
  "pdf.field.reaction": "Reaction",
  "pdf.field.firstObserved": "First noticed",
  "pdf.field.genericName": "Generic name",
  "pdf.field.dose": "Dose",
  "pdf.field.route": "Taken",
  "pdf.field.frequency": "How often",
  "pdf.field.reason": "For",
  "pdf.field.startDate": "Started",
  "pdf.field.stopDate": "End date",
  "pdf.field.prescriber": "Prescribed by",
  "pdf.field.pharmacy": "Pharmacy",
  "pdf.field.onset": "Began",
  "pdf.field.resolved": "Ended",
  "pdf.field.date": "Date",
  "pdf.field.lotNumber": "Lot number",
  "pdf.field.providerName": "Clinician",
  "pdf.field.facilityName": "Clinic or hospital",
  "pdf.field.location": "Where",
  "pdf.field.setting": "Kind of place",
  "pdf.setting.clinic": "clinic or practice",
  "pdf.setting.emergency": "emergency department",
  "pdf.setting.hospital": "hospital",
  "pdf.setting.virtual": "not in person",
  "pdf.field.visitReason": "Reason",
  "pdf.field.code": "Code",
  "pdf.code.systemNotKnown": "of a system that isn't known",
  "pdf.field.notes": "Notes",
  "pdf.visit.primary_care": "Primary care",
  "pdf.visit.specialist": "Specialist",
  "pdf.visit.urgent_care": "Urgent care",
  "pdf.visit.emergency": "Emergency room",
  "pdf.visit.telehealth": "Video or phone visit",
  "pdf.visit.hospital_admission": "Hospital stay",
  "pdf.visit.dental": "Dentist",
  "pdf.visit.vision": "Eye care",
  "pdf.visit.psychiatric": "Psychiatrist",
  "pdf.visit.therapy": "Therapy",
  "pdf.visit.other": "Other visit",
  "pdf.value.notRecorded": "not recorded",
  "pdf.value.unknown": "the patient doesn't know",
  "pdf.value.declined": "the patient prefers not to say",
  // Also of a record from elsewhere, where nobody asked the patient
  "pdf.value.notKnown": "not known",

  // Where it comes from, and what to know before relying on it
  "pdf.source.manual": "said by the patient",
  "pdf.source.ocr_extracted_reviewed": "read from a document, checked by the patient",
  "pdf.source.wearable": "from a device",
  "pdf.source.fhir_import": "from another health system",
  "pdf.source.other": "from another source",
  "pdf.changed": "changed by the patient",
  "pdf.confirmed": "confirmed by a clinician",
  "pdf.notKnown.allergies": "not known if the patient has it now",
  "pdf.notKnown.medications": "not known if the patient takes it now",
  "pdf.notKnown.conditions": "not known if the patient has it now",
  "pdf.notKnown.vaccines": "not known if the patient had it",
  "pdf.notKnown.visits": "not known if it took place",

  // The dose of a medicine, here and on its own page
  "packet.doseWithoutUnit": "{value} (unit not stated)",

  // One kind of record: its lists, and the titles of its pages
  "conditions.title": "Conditions",
  "conditions.one": "Condition",
  "conditions.add": "Add a condition",
  "conditions.edit": "Change a condition",
  "conditions.current": "Now",
  "conditions.past": "Past",
  "conditions.none": "No conditions yet.",
  "conditions.noCurrent": "None that you have now.",
  "conditions.sensitive": "Sensitive condition",
  "conditions.all": "All conditions",
  "medications.title": "Medications",
  "medications.one": "Medication",
  "medications.add": "Add a medication",
  "medications.edit": "Change a medication",
  "medications.current": "Now",
  "medications.past": "Past",
  "medications.none":
    "No medications yet. You can add supplements and what you buy without a prescription, too.",
  "medications.noCurrent": "None that are current.",
  "medications.sensitive": "Sensitive medication",
  "medications.all": "All medications",
  "allergies.title": "Allergies",
  "allergies.one": "Allergy",
  "allergies.add": "Add an allergy",
  "allergies.edit": "Change an allergy",
  "allergies.current": "Now",
  "allergies.past": "Past",
  // Never "you have no allergies": nobody said that.
  "allergies.none": "No allergies added yet. This doesn't mean that you have none.",
  "allergies.noCurrent": "None that you have now.",
  "allergies.sensitive": "Sensitive allergy",
  "allergies.all": "All allergies",
  "vaccines.title": "Vaccines",
  "vaccines.one": "Vaccine",
  "vaccines.add": "Add a vaccine",
  "vaccines.edit": "Change a vaccine",
  "vaccines.current": "Vaccines you had",
  "vaccines.past": "Vaccines you didn't have",
  "vaccines.none": "No vaccines yet.",
  "vaccines.noCurrent": "None that you had.",
  "vaccines.unsure": "Not sure",
  "vaccines.sensitive": "Sensitive vaccine",
  "vaccines.all": "All vaccines",
  "visits.title": "Visits",
  "visits.one": "Visit",
  "visits.add": "Add a visit",
  "visits.edit": "Change a visit",
  "visits.current": "Coming up",
  "visits.past": "Past",
  "visits.none": "No visits yet.",
  "visits.noCurrent": "None coming up.",
  "visits.unsure": "Not sure",
  "visits.sensitive": "Sensitive visit",
  "visits.all": "All visits",

  "records.loadFailed": "We couldn't load your records. Try again in a moment.",
  "records.oneLoadFailed": "We couldn't load this record. Try again in a moment.",
  // In a list, below the name of a sensitive one, to tell them apart
  "records.addedOn": "Added {date}",
  "records.sensitiveHint": "The names of sensitive records show when you open them.",

  // The page of one record
  "record.source": "Where it comes from",
  "record.source.manual": "You added it",
  "record.source.ocr_extracted_reviewed": "Read from a document, and checked",
  "record.source.ocr_extracted_pending": "Read from a document, and not checked",
  "record.source.wearable": "From a device you wear",
  "record.source.family_shared": "Shared by someone in your family",
  "record.source.fhir_import": "From another health system",
  "record.source.system_generated": "Made by the app",
  "record.confirmed": "Confirmed by a clinician",
  "record.changedByYou": "changed by you",
  "record.original": "Before you changed it: {value}",
  "record.originalEmpty": "Before you changed it: nothing",
  "record.emptyNow": "Nothing now",
  "record.added": "Added",
  "record.sourceUpdated": "Last changed there",
  "record.genericName": "Generic name",
  "record.code": "Code",
  "record.isSensitive": "Sensitive",
  "record.isSensitive.yes": "Yes. Lists don't show its name.",
  "record.change": "Change",
  "record.remove": "Remove",
  "record.removeTitle": "Remove this record?",
  "record.removeAbout": "It's deleted for good. You can't undo this.",
  "record.removeYes": "Remove it for good",
  "record.removeNo": "Keep it",
  "record.removeFailed": "We couldn't remove it. It's still here. Try again.",
  "record.removeUnsure":
    "We don't know if it was removed. That can take a moment. Look again to see.",
  "record.removeNotYet":
    "It was still here when we looked just now, but it may still be removed. Look again in a moment, or remove it again.",
  "record.lookAgain": "Look again",
  "record.offline":
    "You're offline, and this needs a connection. Nothing is changed. Try again when you're back online.",
  "record.complete": "Mark as completed",
  "record.completed": "It's marked as completed.",
  "record.completeFailed": "We couldn't mark it as completed. Try again.",
  "record.completeUnsure":
    "We don't know if it was marked as completed. That can take a moment. Look again to see.",
  "record.completeNotYet":
    "It wasn't marked as completed when we looked just now, but it may still be. Look again in a moment, or save it again.",
  "record.completeChanged":
    "This record was changed somewhere else, so it isn't marked as completed yet. The page now shows what it says there.",
  "record.completeTitle": "When did you stop taking it?",
  "record.stopped": "When you stopped",
  "record.completeAbout.today": "We filled in today. Change it if it was another day.",
  "record.completeAbout.saved":
    "We filled in the date that you have here already. Change it if it was another day.",
  "record.completeThere":
    "This record was already marked as completed somewhere else. The page now shows what it says there.",
  "record.gone": "This record isn't here any more. It was removed.",
  "record.notFound": "We can't find this record.",
  "record.visitReason": "Reason: {reason}",

  // The health questions, after signing up and in Me
  "health.title": "Your health questions",
  "health.intro":
    "Answer what you like, change it, or take it back at any time. You've answered {count} of 7 parts.",
  "health.loadFailed": "We couldn't load your answers. Try again in a moment.",
  "health.onlyYou": "In the app, only you can see your answers. People in your families can't.",
  "health.onlyYou.noFamily": "In the app, only you can see your answers.",
  "health.optional": "Every question is optional.",
  "health.skip": "Skip",
  "health.finishLater": "Finish later",
  "health.unsaved": "What you changed isn't saved yet:",
  "health.saveAndLeave": "Save and finish later",
  "health.leaveUnsaved": "Leave without saving",
  "health.saveAndGoOn": "Save and go on",
  "health.goOnUnsaved": "Go on without saving",
  "health.finishBegun": "Finish what I began",
  "health.stay": "Stay here",
  "health.dontKnow": "I don't know",
  "health.ratherNot": "I'd rather not say",
  "health.notAnswered": "Not answered",
  "health.clear": "Take my answer back",
  "health.answer": "Answer",
  "health.change": "Change",
  "health.hidden": "Hidden, so that nobody next to you can read it.",
  "health.show": "Show",
  "health.hide": "Hide",
  "health.hasRecords":
    "You have something like this in your records now, so we didn't save your answer. Your records are shown here.",
  "health.changedSince":
    "Your saved answers have changed since this page was loaded, so nothing was saved just now. Check what's here now, and save it again if it's right.",
  // Beside an answer that they changed here, if another one was saved elsewhere since
  "health.savedNow": "Saved now: {value}",
  "health.savedNow.nothing": "Saved now: nothing",
  "health.savedNow.these": "Saved now:",
  "health.ended":
    'You had answered "{answer}". That answer has ended, because a record that came in since says something else.',
  "health.endedNow": 'Before, you had answered "{answer}". That answer has ended.',
  "health.endedHidden": "Something changed here. Show it to see what.",
  "health.endedOpen": "An answer here has ended. Open it to see what changed.",
  "health.endedOk": "OK, I've seen it",
  "health.endedFailed": "That didn't work. Try again in a moment.",
  "health.answeredOn": "Answered on {date}",

  "health.basics": "The basics",
  "health.basics.why":
    "Which checkups matter for someone depends on their body, so doctors ask about this first.",
  "health.sex.hint": "What was written down when you were born.",
  "health.organs": "Which of these do you have?",
  "health.organs.hint":
    "Whatever your gender. If you've had surgery, answer for your body as it is today.",
  "health.organs.suggested":
    "We checked what fits your sex at birth. It's only a suggestion and isn't saved yet, so change what isn't right for you.",
  "health.organs.kept":
    "We left this as it was before you changed your answer above. Is it still right?",
  "health.organs.offer":
    "Nothing is chosen yet. If you like, we can choose what usually fits your sex at birth, and you change what isn't right for you.",
  "health.organs.fit": "Choose what usually fits",
  "health.organs.useSaved": "Use my saved answer",
  "health.organ.cervix": "Cervix",
  "health.organ.uterus": "Uterus",
  "health.organ.ovaries": "Ovaries",
  "health.organ.breasts": "Breasts",
  "health.organ.prostate": "Prostate",
  "health.organs.none": "None of these",
  "health.height": "Height",
  "health.weight": "Weight",
  "health.height.cm": "Centimeters",
  "health.height.ft": "Feet",
  "health.height.in": "Inches",
  "health.weight.kg": "Kilograms",
  "health.weight.lb": "Pounds",
  "health.height.toCm": "Use centimeters",
  "health.height.toIn": "Use feet and inches",
  "health.weight.toKg": "Use kilograms",
  "health.weight.toLb": "Use pounds",
  "health.height.cmValue": "{value} cm",
  "health.height.inValue": "{feet} ft {inches} in",
  "health.weight.kgValue": "{value} kg",
  "health.weight.lbValue": "{value} lb",
  "health.bmi": "Body mass index (BMI)",
  "health.bmi.about":
    "Worked out from your height and weight. We don't say what it means. Your doctor can tell you that.",
  "health.measure.number": "Write a number, with at most two decimals.",
  "health.height.cmRange": "Write a height from {min} to {max} centimeters.",
  "health.height.inRange": "Write a height from {min} to {max}.",
  "health.weight.kgRange": "Write a weight from {min} to {max} kilograms.",
  "health.weight.lbRange": "Write a weight from {min} to {max} pounds.",

  "health.allergies.why":
    "A doctor or pharmacist needs to know this before they give you anything.",
  "health.allergies.question": "Do you have any allergies?",
  "health.allergies.yes": "Yes, I'll add my allergies",
  "health.allergies.addOne": "Add an allergy, or choose another answer.",
  "health.allergies.none": "I have no known allergies",
  "health.medications.why":
    "Some medications don't go well together, so doctors ask what you take.",
  "health.medications.question": "Do you take any medications?",
  "health.medications.yes": "Yes, I'll add what I take",
  "health.medications.addOne": "Add a medication, or choose another answer.",
  "health.medications.none": "I take none",
  "health.conditions.why": "What you have now can change which care suits you.",
  "health.conditions.question": "Do you have any conditions?",
  "health.conditions.yes": "Yes, I'll add my conditions",
  "health.conditions.addOne": "Add a condition, or choose another answer.",
  "health.conditions.none": "None that I know of",
  "health.records.now": "In your records now",
  // Beside a question about what they have now
  "health.records.past": "In your records, but not as something current",
  "health.records.onlyPast": "Your records have something from the past, and nothing current.",
  "health.records.changeThere": "You can change them under Records.",
  "health.records.added": "It's in your records now.",

  "health.smoking": "Smoking",
  "health.smoking.why":
    "How much and how long someone has smoked changes which checkups doctors suggest.",
  "health.smoking.question": "Do you smoke, or did you?",
  "health.smoking.never": "Never",
  "health.smoking.former": "I used to",
  "health.smoking.current": "I do now",
  "health.smoking.perDay": "About how many cigarettes a day?",
  "health.smoking.years": "For about how many years?",
  "health.smoking.stopped": "When did you stop?",
  "health.smoking.yearsImpossible": "That's more years than your age. Check the number.",
  "health.smoking.stoppedImpossible": "That's before you were born. Check the year.",
  "health.number.range": "Write a whole number from {min} to {max}.",
  "health.smoking.perDayValue": "About {count} a day",
  "health.smoking.yearsValue": "About {count} years",

  "health.cancer": "Cancer and genes",
  "health.cancer.why":
    "Having had cancer, or some gene changes, can mean other checkups, or earlier ones.",
  "health.cancer.question": "Have you ever had cancer?",
  "health.cancer.yes": "Yes, now or in the past",
  "health.cancer.no": "No",
  "health.cancer.which": "Which kind?",
  "health.cancer.whichHint": "In your own words, such as thyroid cancer.",
  "health.cancer.another": "Another kind",
  "health.cancer.addAnother": "Add another kind",
  "health.cancer.toConditions": 'Add "{name}" to your conditions too',
  "health.cancer.toConditionsAbout":
    "This opens the form for a condition. Nothing is added until you save it.",
  "health.cancer.inConditions": '"{name}" is in your conditions.',
  "health.gene.question":
    "Has a test found a gene change that raises your risk of cancer, such as BRCA or Lynch syndrome?",
  "health.gene.yes": "Yes",
  "health.gene.no": "No, a test found none",
  "health.gene.unknown": "I don't know, or I had no test",
  "health.gene.which": "Which one?",
  "health.gene.whichHint": "As it's written in the result, such as BRCA2.",

  "health.relatives": "Parents, siblings and children",
  "health.relatives.why":
    "The risk of some cancers can be passed on through genes, so doctors ask who else had one, and at what age.",
  "health.relatives.question":
    "Has a parent, sibling or child of yours had breast, ovarian or colorectal cancer?",
  "health.relatives.hint":
    "Only those related to you by blood. We don't ask for names, and we don't tell anyone.",
  "health.relatives.none": "None that I know of",
  "health.relatives.others": "And the others?",
  "health.relatives.othersUnknown": "I don't know about the others",
  "health.relatives.othersDeclined": "I'd rather not say about the others",
  "health.relatives.add": "Add someone",
  "health.relatives.edit": "Change this entry",
  "health.relatives.who": "Who had it?",
  "health.relatives.who.needed": "Choose who had it.",
  "health.relatives.which": "Which cancer?",
  "health.relatives.which.needed": "Choose which cancer it was.",
  "health.relatives.age": "How old were they when it was found?",
  "health.relatives.ageHint": "About is fine. Leave it empty if you like.",
  "health.relatives.choose": "Choose",
  "health.relatives.ageValue": "Found at age {age}",
  "health.relatives.ageUnknown": "Age: I don't know",
  "health.relatives.ageDeclined": "Age: I'd rather not say",
  "health.relatives.added": "It's saved.",
  "health.relatives.removed": "It's removed.",
  // When the first one is added, and when the last one is removed
  "health.relatives.notForOthers":
    'Your earlier "{answer}" was about all of them, so we don\'t keep it for the others.',
  "health.relatives.notForAll":
    'Your earlier "{answer}" was only about the others, so we don\'t keep it for all of them.',
  "health.relatives.remove": "Remove",
  "health.relatives.removeOne": "Remove {entry}",
  "health.relatives.changeOne": "Change {entry}",
  "health.relatives.removeSure": "Remove this entry? You can't undo this.",
  "health.relatives.gone":
    "This entry isn't here any more. It was removed in another tab or on another device.",
  "health.relatives.usedDraft":
    "This was saved before and removed since, so we didn't add it again. To add it after all, save it once more.",
  "health.relatives.tooMany": "You can add up to 50, and you have that many.",
  "health.relatives.removeFailed": "We couldn't remove it. It's still here. Try again.",
  "health.relatives.removeUnsure": "We don't know if it was removed. Try again to be sure.",
  "health.relative.mother": "Mother",
  "health.relative.father": "Father",
  "health.relative.sister": "Sister",
  "health.relative.brother": "Brother",
  "health.relative.daughter": "Daughter",
  "health.relative.son": "Son",
  "health.relative.parent": "A parent",
  "health.relative.sibling": "A sibling",
  "health.relative.child": "A child",
  "health.relative.breast": "Breast cancer",
  "health.relative.ovarian": "Ovarian cancer",
  "health.relative.colorectal": "Colorectal cancer",

  "health.done.title": "That's it for now",
  "health.done.about":
    "You've answered {count} of 7 parts. You can answer the rest or change anything in Me whenever you like.",
  "health.done.all":
    "You've answered all 7 parts. You can change anything in Me whenever you like.",
  "health.done.skipped": "Go through the ones you skipped",
  "health.done.home": "Go to Home",
  "health.done.next": "Go on",

  // The form for a record. It says at the top that only the name is needed, so the fields
  // don't each say "optional".
  "form.onlyName": "Only the name is needed. Leave empty what you don't know or don't want to say.",
  "form.onlyNameAndType":
    "Only the name and the type are needed. Leave empty what you don't know or don't want to say.",
  "form.onlyType":
    "Only the kind of visit is needed. Leave empty what you don't know or don't want to say.",
  "form.notAnswered": "Not answered",
  "form.notAnsweredOrNotSure": "Not answered, or not sure",
  "form.notSure": "Not sure",
  "form.failed": "We couldn't save this. What you typed is still here. Try again.",
  "form.unsure":
    "We don't know if this was saved. What you typed is still here. Save it again to be sure.",
  "form.saving": "Saving…",
  "form.savedMeanwhile": "It's saved",
  "form.savedMeanwhile.about":
    "What you sent before is saved now. You don't need to enter it again.",
  "form.changedElsewhere":
    "This record was changed somewhere else while you had it open. Nothing is saved yet. Your changes are still here, and the rest now shows what it says there. Look at it again, then save.",
  "form.clash":
    "This record was changed somewhere else while you had it open. Nothing is saved yet. Where the same thing was changed in both places, choose which one to keep.",
  "form.clash.there": "Saved somewhere else: {value}",
  "form.clash.nothing": "Saved somewhere else: nothing",
  "form.clash.mine": "Keep what's in the form",
  "form.clash.theirs": "Use what was saved",
  "form.clash.choose": "Choose which one to keep.",
  "form.savedAlready.title": "The first one is saved already",
  "form.savedAlready":
    "We saved a record from this form before, and it says something else than the form does now. Is this a change of that one, or another one? What you typed is kept.",
  "form.savedAlready.change": "Change that one",
  "form.savedAlready.another": "Add as another",
  // If that one has changes of its own that aren't saved
  "form.twoDrafts.title": "You have earlier changes to that one",
  "form.twoDrafts":
    "They aren't saved yet. If you use what you typed here, it takes their place. If you go to them, what you typed here stays in this form.",
  "form.twoDrafts.here": "Use what I typed here",
  "form.twoDrafts.earlier": "Go to the earlier changes",
  "form.savedAlready.failed": "We couldn't load the saved one. Try again in a moment.",
  "form.savedAlready.gone":
    "The first one was removed. What you typed is still here. Save it to add it.",
  "form.gone":
    "This record was removed somewhere else, so your changes weren't saved. What you typed is still here. You can add it as a new record, or let it go.",
  "form.addAsNew": "Add it as a new record",
  "form.letGo": "Let it go",
  "form.discard": "Throw away what I typed",

  "field.name": "Name",
  "field.name.needed": "Write a name.",
  "field.allergen": "What you're allergic to",
  "field.allergen.needed": "Write what you're allergic to.",
  "field.notes": "Notes",
  "field.severity": "How severe it is",
  "field.severity.mild": "Mild",
  "field.severity.moderate": "Moderate",
  "field.severity.severe": "Severe",
  "field.severity.anaphylaxis": "Life-threatening (anaphylaxis)",
  "field.conditionStatus": "Do you have this now?",
  "field.conditionStatus.active": "Yes",
  "field.conditionStatus.in_remission": "No, it's in remission",
  "field.conditionStatus.inactive": "No, it isn't active now",
  "field.conditionStatus.resolved": "No, it's over",
  "field.onset": "When it began",
  "field.resolved": "When it ended",
  "field.medicationStatus": "Do you take this now?",
  "field.medicationStatus.active": "Yes",
  "field.medicationStatus.paused": "Not at the moment, I paused it",
  "field.medicationStatus.completed": "No, I finished it",
  "field.medicationStatus.stopped": "No, I stopped early",
  "field.dose": "Dose",
  "field.dose.hint": "With its unit, such as 50 mcg or 2 tablets",
  "field.route": "How you take it",
  "field.route.hint": "Such as by mouth, or as an injection",
  "field.frequency": "How often",
  "field.reason": "Why you take it",
  "field.startDate": "When you started",
  "field.stopDate": "When you stopped, or will stop",
  "field.prescriber": "Who prescribed it",
  "field.pharmacy": "Pharmacy",
  "field.allergyType": "Type",
  "field.allergyType.choose": "Choose one",
  "field.allergyType.needed": "Choose a type.",
  "field.allergyType.drug": "Medicine",
  "field.allergyType.food": "Food",
  "field.allergyType.environment": "Something around you, such as pollen",
  "field.allergyType.other": "Something else",
  "field.reaction": "What happens",
  "field.reaction.hint": "Such as a rash, or trouble breathing",
  "field.firstObserved": "When you first noticed it",
  "field.vaccineStatus": "Did you have it?",
  "field.vaccineStatus.completed": "Yes",
  "field.vaccineStatus.not_done": "No",
  "field.administeredAt": "When you had it, or will have it",
  "field.lotNumber": "Lot number",
  "field.lotNumber.hint": "It can be on your vaccine card",
  "field.visitType": "Kind of visit",
  "field.visitType.choose": "Choose one",
  "field.visitType.needed": "Choose a kind of visit.",
  "field.visitType.primary_care": "Your regular doctor",
  "field.visitType.specialist": "Specialist",
  "field.visitType.urgent_care": "Urgent care",
  "field.visitType.emergency": "Emergency room",
  "field.visitType.telehealth": "By video or phone",
  "field.visitType.hospital_admission": "Hospital stay",
  "field.visitType.dental": "Dentist",
  "field.visitType.vision": "Eye care",
  "field.visitType.psychiatric": "Psychiatrist",
  "field.visitType.therapy": "Therapy",
  "field.visitType.other": "Something else",
  "field.visitStatus": "Has this visit taken place?",
  "field.visitStatus.finished": "Yes",
  "field.visitStatus.planned": "Not yet, it's planned",
  "field.visitStatus.in_progress": "It's going on now",
  "field.visitStatus.cancelled": "No, it was canceled",
  "field.visitStatus.arrived": "I've arrived",
  "field.visitStatus.triaged": "I've been seen first, and I'm waiting",
  "field.visitStatus.on_leave": "I'm away from the hospital for a while",
  "field.enteredInError": "Entered by mistake",
  "field.startTime": "When it is, or when it began",
  "field.endTime": "When it ended",
  "field.providerName": "Who you saw",
  "field.facilityName": "Clinic or hospital",
  "field.location": "Where",
  "field.setting": "Kind of place",
  "field.setting.clinic": "Clinic or practice",
  "field.setting.emergency": "Emergency department",
  "field.setting.hospital": "Hospital",
  "field.setting.virtual": "Not in person",
  "field.visitReason": "Why you went, or will go",

  // A date of which the person may know only a part
  "date.hint": "The year alone is fine.",
  "date.year": "Year",
  "date.month": "Month",
  "date.day": "Day",
  "date.hour": "Hour",
  "date.minute": "Minute",
  "date.half": "AM or PM",
  "date.am": "AM",
  "date.pm": "PM",
  "date.dontKnow": "I don't know",
  "date.yearNeeded": "Add the year, or leave the date empty.",
  "date.yearWrong": "Write the year with four digits, such as 2019.",
  // Four digits, and still no year of anyone's life.
  "date.yearCantBe": "This year can't be right. Check it.",
  "date.monthNeeded": "Add the month, or take out the day.",
  "date.dayNeeded": "Add the day, or take out the time.",
  "date.noSuchDay": "That day doesn't exist. Check the day and the month.",
  "date.future": "This date is still to come. Check the year.",
  "date.beforeStart": "It can't end before it began. Check both dates.",
  "date.overButCurrent":
    "You said that it goes on now, and this date is in the past. Change one of the two.",
  "date.notOverYet":
    "You said that it's over, and this date is still to come. Change one of the two.",
  "date.at": "{date} at {time}",
  // Where the clock shows another time than here
  "date.localThere": "{date} (local time there)",
  "date.timeWrong": "That isn't a time. Check the hour and the minutes.",
  "date.notWhole": "This isn't filled in completely. Fill in all of it, or empty it.",

  // The switch in every form for a record or a document. Say only what it does today.
  "sensitive.label": "Sensitive",
  "sensitive.about": "Lists don't show its name. You see it only on its own page.",
  "sensitive.suggested": "We turned this on because of what you wrote. You can turn it off.",
  "sensitive.always": "Documents about mental health are always sensitive.",
  // Above every page, once. It is on the screen for anyone who looks, so it names nothing.
  "sensitive.notice":
    "We marked some of your records as sensitive. Lists don't show their names until you open them. You can turn this off for each record.",
  "sensitive.noticeLink": "Go to your records",

  // Marks beside a name in a list of records
  "record.reportedByPatient": "reported by patient",
  // The same mark on the person's own screens.
  "record.reportedByYou": "added by you",
  // A doctor wrote it through a visit share. Never "confirmed": we don't know who they are.
  "record.fromClinician": "written by a clinician, not verified",
  "record.notChecked": "read from a document, not checked",
  "record.provisional": "provisional diagnosis",
  "record.differential": "one of several possible diagnoses",
  "record.confirmationNotStated": "confirmation not stated",
  // The same, on the page of a record only
  "record.confirmationNotKnown": "we don't know if a doctor confirmed this",
  "record.unconfirmed": "unconfirmed",
  "record.statusNotStated": "status not stated",
  // The same mark on the person's own screens. They may have said "not sure", or nothing.
  "record.notKnown.conditions": "not known if you have it now",
  "record.notKnown.medications": "not known if you take it now",
  "record.notKnown.allergies": "not known if you have it now",
  "record.notKnown.vaccines": "not known if you had it",
  "record.notKnown.visits": "not known if it took place",
  "record.refuted": "ruled out",
  "record.enteredInError": "entered by mistake",
  "record.status.inactive": "no longer active",
  "record.status.resolved": "resolved",
  "record.status.in_remission": "in remission",
  "record.status.paused": "paused",
  "record.status.completed": "completed",
  "record.status.stopped": "stopped",
  "record.status.planned": "planned",
  "record.status.arrived": "arrived",
  "record.status.triaged": "waiting to be seen",
  "record.status.in_progress": "going on now",
  "record.status.on_leave": "away for a while",
  "record.status.cancelled": "canceled",
  "record.status.not_done": "not given",

  // Above every page while TESTERS_ONLY is set
  "testers.banner": "This is a test version. Some things are still being checked.",

  // Privacy promise, on the first page and where people sign up. Say only what is
  // true today, and in the words that people then agree to (legal.ts).
  "promise.title": "What we promise",
  "promise.line1": "You decide who sees your records.",
  "promise.line2": "We don't sell your health data, and we don't use it for ads.",

  // Each of these features has its own file
  ...cycle,
  ...measurements,
  ...journal,
  ...medicationDay,
  ...careTeam,
  ...insurance,
  ...labResults,
  ...checkups,
  ...pregnancy,
  ...emergency,
  ...familyTreeTexts,
  ...timeline,
  ...connect,
  ...mobileShell,
  ...reminders,
  ...familySharing,
  ...teenAccounts,
  ...doctorAccess,
  ...walletCards,
  ...mobileRecords,
  ...mobileDaily,
  ...mobileCycle,
  ...mobileMe,
  ...mobileHealth,
  ...mobileReminders,
  ...phoneUi,
  ...phoneRec,
  ...phoneDay,
  ...phoneNum,
  ...phoneBody,
  ...phoneFamily,
  ...phoneTeen,
  ...phoneDoctor,
  ...phoneHelp,
  ...phoneLock,
  ...phoneCare,
  ...phoneAcct,
  ...glance,
} as const;
