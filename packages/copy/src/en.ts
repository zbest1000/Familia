// English copy. Patterns are from docs/04_VOICE_AND_TONE.md §5.
// Keep keys descriptive, kebab-style. Use {var} placeholders. Write the app's name
// only as ${APP_NAME}.

import { APP_NAME, APP_NAME_IN_FILES } from "./app-name.js";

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
  "landing.signUp": "Create an account",
  "landing.signIn": "Sign in",

  // When a page can't be shown
  "page.notFoundTitle": "Page not found",
  "page.notFound": "This page doesn't exist, or it has moved.",
  "page.failedTitle": "Something went wrong",
  "page.failed": "We couldn't show this page. Try again in a moment.",
  "page.tryAgain": "Try again",
  "page.goHome": "Go to the home page",
  // Adding one always makes it a current one
  "health.noConditions": "No conditions yet. Add the ones that you have now.",
  "health.name": "Name",
  "health.dose": "Dose (optional)",
  "health.frequency": "How often (optional)",
  "health.reason": "Why you take it (optional)",
  "health.severity": "How severe it is (optional)",
  "health.severity.choose": "Choose one",
  "health.severity.mild": "Mild",
  "health.severity.moderate": "Moderate",
  "health.severity.severe": "Severe",
  "health.severity.notSure": "Not sure",
  "health.noName": "Write a name.",
  "health.added": "{name} is added.",
  "health.completed": "{name} is marked as completed.",
  "health.loadFailed": "We couldn't load your records. Try again in a moment.",
  "vault.loadFailed": "We couldn't load your documents. Try again in a moment.",
  "family.loadFailed": "We couldn't load your family. Try again in a moment.",
  "inbox.loadFailed": "We couldn't load your inbox. Try again in a moment.",

  // Home
  "nav.main": "Main",
  "nav.skip": "Skip to content",
  "nav.home": "Home",
  "nav.records": "Records",
  "nav.add": "Add",
  "nav.me": "Me",
  "nav.health": "Health",
  "nav.documents": "Documents",
  "nav.packet": "Doctor packet",
  "nav.activity": "Activity log",
  "nav.family": "Family",
  "nav.inbox": "Inbox",
  "home.hello": "Hello, {name}",
  "home.intro": "Here's your health today.",
  "home.loadFailed": "We couldn't load your data. Try again in a moment.",
  "home.myHealth": "My health",
  "home.checkIn": "Today's check-in",
  "home.checkInIntro": "Take 30 seconds to log how you feel today.",
  "home.startCheckIn": "Start a check-in",
  "home.medications": "Current medications ({count})",
  "home.conditions": "Current conditions ({count})",
  "home.family": "Connect with relatives, and send each other family alerts.",
  "home.openFamily": "Open Family",
  "home.alerts": "Family alerts",
  "home.alertsOnPhone": "You can see your alerts on the website.",
  "home.noMedicationsOnPhone": "None yet. You can add them on the website.",
  "home.checkInOnPhone": "You can do your check-in on the website.",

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
  "left.packet.ready": "Your PDF is ready.",
  "left.packet.save": "Save the PDF",
  "left.packet.failed": "We couldn't make your PDF. What you typed is still there.",
  "left.packet.notYet": "Your PDF isn't made yet. We need to check that it's you first.",
  "left.packet.page": "Go to the doctor packet",

  // Records: what there is
  "records.intro": "What you've written down and uploaded.",
  "records.health": "Conditions and medications",
  "records.health.about": "See your lists, and add to them",
  "records.documents.about": "Lab reports, prescriptions and anything else you've uploaded",
  "records.packet.about": "A summary of your records to print for a doctor",

  // Add: one row for each kind
  "add.intro": "What do you want to add?",
  "add.checkIn": "Check-in",
  "add.checkIn.about": "How you feel today",
  "add.condition": "Condition",
  "add.condition.about": "Something you have now",
  "add.medication": "Medication",
  "add.medication.about": "What you take, also without a prescription",
  "add.document": "Document",
  "add.document.about": "A PDF, or a photo of a document",

  // Me
  "me.profile.about": "Your name, date of birth, country and units",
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
    "For measurements such as height and weight. The app doesn't show any yet. Changing this never changes what you've saved.",
  "profile.optionalTitle": "Only if you want to say",
  "profile.optionalUse":
    "We don't use these for anything yet. We only keep them and show them to you.",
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
  "privacy.leftFamilies": "You withdrew it. You left all your families.",
  "privacy.withdraw.unsure": "We don't know if that worked. Try again.",

  // Phone app: family
  "family.onPhone": "You can see your family on the website.",

  // Phone app: health
  "health.onPhone": "You can see your health records, and add to them, on the website.",

  // Phone app: insights
  "insights.notAvailable": "Summaries of your health are not available yet.",

  // Phone app: settings
  "settings.title": "Settings",
  "settings.intro": "There is nothing to set here yet.",

  // Phone app: what the system says when it asks for permission
  "permission.camera": `${APP_NAME} uses your camera to scan medical documents like lab reports.`,
  "permission.faceId": `${APP_NAME} uses Face ID to unlock the app and protect your health data.`,
  "permission.photos": `${APP_NAME} uses your photo library to upload medical document images.`,
  "permission.healthRead": `${APP_NAME} reads health data from Apple Health to give you a complete picture of your health.`,
  "permission.healthWrite": `${APP_NAME} does not write to Apple Health.`,

  // Signing in
  "auth.codeSentTo": "Code sent to {email}",
  "auth.checkEmail": "Check the email address and try again.",
  "auth.codeNotSent": "We couldn't send your code. Try again.",
  "auth.signedOut": "You've been signed out. If you typed something and didn't save it, it's gone.",
  "auth.signOutFailed": "We couldn't sign you out. You're still signed in. Try again.",
  "auth.signedOutHereOnly":
    "You're signed out on this phone, but we couldn't reach our server. This phone stays in \"Signed-in devices\" on our website. You can remove it there from another device.",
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
  "legal.draft": "This is a draft, for testers only.",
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
  "phone.stillNotReady": "This account isn't ready yet.",
  "phone.checkFailed": "We couldn't check your account. Try again in a moment.",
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
  "secondStep.saveFirst": "Save your recovery codes and tick the box above first.",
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
  "vault.uploaded": "{size} {type} · Uploaded {time} · {state}",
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
  "vault.nowUploaded": "Uploaded: {title}",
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
  "family.agree.missing": "Tick this box if you agree. Without it, you can't go on.",

  // What is new, on Home and the Family page
  "nav.new": "{count} new",
  "family.news.title": "New in your families",
  "family.news.open": "Open the family",
  "family.news.read": "Got it",
  "family.news.readFailed": "We couldn't save that you've read it. Try again.",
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
  "family.setup.title": "Your family",
  "family.setup.intro":
    "You can create a family, or join one that someone else has created. You can also do this later.",
  "family.setup.others": "Back to the choices",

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
    "People here see your name and age. Nobody here sees your health records.",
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
    "You no longer see each other in a family, or get alerts from each other. We don't tell {name}.",
  "block.limit.gone": "{name} may notice that you're gone from their list.",
  "block.limit.manager": "If one of you manages a family, you still see each other's name there.",
  "block.limit.others":
    "Others in the family may mention either of you, or work out that someone is missing.",
  "block.limits": "What a block can't hide",
  "block.yes": "Block",
  "block.done": "You blocked {name}. You can undo this under Family.",
  "block.failed": "We couldn't block this person. Try again.",
  "blocked.title": "Blocking people",
  "blocked.nobody":
    "You haven't blocked anyone. You can block a person on the page of a family you're both in.",
  "blocked.intro": "Only you see this list.",
  "blocked.someone": "Someone you blocked on {date}",
  "blocked.on": "Blocked on {date}",
  "blocked.undo": "Undo the block",
  "blocked.undo.title": "Undo this block?",
  "blocked.undo.does":
    "You then see each other again in the families you share. The other person may notice that there was a block. If it ended an old choice about sharing between you, that stays ended.",
  "blocked.keep": "Keep the block",
  "blocked.undo.done": "The block is undone.",
  "blocked.undo.failed": "We couldn't undo it. Try again.",

  "family.alerts": "Alerts",
  "family.inbox": "Alerts that people sent you",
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
    "It goes to their inbox here. We don't send notifications yet, so call them if it's urgent.",
  "family.alert.send": "Send",
  "family.alert.sending": "Sending…",
  "family.alert.sent": "Sent. It's in their inbox.",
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
  "activity.recordEnded": "A record was marked as ended.",
  "activity.medicationEnded": "A medication was marked as completed.",
  "activity.conditionEnded": "A condition was marked as resolved.",
  "activity.recordDeleted": "A record was deleted.",
  "activity.documentsViewed": "Your list of documents was viewed.",
  "activity.documentViewed": "The details of a document were viewed.",
  "activity.documentUploaded": "A document was uploaded.",
  "activity.documentScanned": "The text of a document was read.",
  "activity.documentReviewed": "The text read from a document was checked.",
  "activity.documentDownloaded": "A document was downloaded.",
  "activity.documentShared": "A document was shared.",
  "activity.packetMade": "A doctor packet was made.",
  "activity.packetDownloaded": "A doctor packet was downloaded.",
  "activity.emergencyViewed": "Your emergency profile was viewed.",
  "activity.emergencyChanged": "Your emergency profile was changed.",
  "activity.inviteCreated": "An invite was made.",
  "activity.inviteSent": "An invite was sent.",
  "activity.inviteOpened": "An invite was opened.",
  "activity.inviteAccepted": "An invite was accepted.",
  "activity.inviteDeclined": "An invite was declined.",
  "activity.inviteExpired": "An invite expired.",
  "activity.inviteCancelled": "An invite was cancelled.",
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
  "activity.alertDelivered": "A family alert arrived in your inbox.",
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

  // Doctor packet
  "packet.documentTitle": `${APP_NAME}: health summary`,
  "packet.madeWith": `Made with ${APP_NAME}. This record is kept by the patient. It is not a clinical document.`,
  // Printed before the lists
  "packet.noAllergyInformation":
    "This summary has no information about allergies. Please ask the patient.",
  "packet.madeOn": "Made on {time} UTC.",
  "packet.intro":
    "A short summary that you can print and give to a doctor, made from your records. It has no information about allergies, so tell your doctor about those yourself.",
  "packet.reason": "Reason / specialty (optional)",
  "packet.sections": "Include sections:",
  "packet.failed": "We couldn't make the packet. Try again.",
  "packet.made": "Your PDF is made. Look in your downloads.",
  "packet.logged": "Each one you make is listed in your activity log.",
  "packet.fileName": "health-summary-{date}.pdf",
  // What a section says instead of a list
  "packet.nothingOnFile": "None on file.",
  "packet.nothingCurrent": "No current entries.",
  "packet.notIncluded": "Not included in this packet.",
  // Its lists, which also hold what is paused, in remission or not stated
  "packet.medications": "Current medications",
  "packet.conditions": "Current conditions",
  "packet.doseWithoutUnit": "{value} (unit not stated)",
  // For a name in letters that the file can't show
  "packet.nameByHand":
    "Name: ______________________________ (Please write it here. This file can't show its letters.)",
  // At the foot of every page, so that a loose one still says whose it is
  "packet.dateOfBirth": "Date of birth: {date}",
  "packet.nameByHandShort": "Name: ______________________________",
  "packet.page": "Page {page} of {pages}",
  // Instead of a packet, when a record has letters that the file can't show
  "packet.unprintable":
    "The packet can't show these characters: {characters}. They are in {field}.",
  "packet.unprintableReason":
    "The packet can't show these characters: {characters}. They are in {field}. Write it in Latin, Greek or Cyrillic letters, or leave it empty.",
  // Nobody can change a saved record on the website yet, so say what does work
  "packet.unprintableMedication":
    'The packet can\'t show these characters: {characters}. They are in {field}: "{entry}". To make the packet without it, leave out your medications.',
  "packet.unprintableCondition":
    'The packet can\'t show these characters: {characters}. They are in {field}: "{entry}". To make the packet without it, leave out your conditions.',
  "packet.field.reason": "the reason for this packet",
  "packet.field.user.bloodType": "your blood type",
  "packet.field.medication.name": "the name of a medication",
  "packet.field.medication.doseText": "the dose of a medication",
  "packet.field.medication.doseUnit": "the unit of a dose",
  "packet.field.medication.route": "how you take a medication",
  "packet.field.medication.frequencyText": "how often you take a medication",
  "packet.field.medication.reason": "what a medication is for",
  "packet.field.condition.name": "the name of a condition",

  // Marks beside a name in a list of records
  "record.reportedByPatient": "reported by patient",
  // The same mark on the person's own screens.
  "record.reportedByYou": "added by you",
  "record.notChecked": "read from a document, not checked",
  "record.provisional": "provisional diagnosis",
  "record.differential": "one of several possible diagnoses",
  "record.confirmationNotStated": "confirmation not stated",
  "record.unconfirmed": "unconfirmed",
  "record.statusNotStated": "status not stated",
  "record.refuted": "ruled out",
  "record.enteredInError": "entered by mistake",
  "record.status.inactive": "no longer active",
  "record.status.resolved": "resolved",
  "record.status.in_remission": "in remission",
  "record.status.paused": "paused",
  "record.status.completed": "completed",
  "record.status.stopped": "stopped",
  "record.severity.mild": "mild",
  "record.severity.moderate": "moderate",
  "record.severity.severe": "severe",
  "record.addMedicationFailed": "We couldn't add this medication. Try again.",
  "record.addConditionFailed": "We couldn't add this condition. Try again.",
  "record.changeMedicationFailed": "We couldn't change this medication. Try again.",

  // Above every page while TESTERS_ONLY is set
  "testers.banner": "For testers only. Use made-up data.",

  // Privacy promise, on the first page and where people sign up. Say only what is
  // true today.
  "promise.title": "What we promise",
  "promise.line1": "You decide who sees your records.",
  "promise.line2": "We will never sell your data, or share it without your consent.",
} as const;
