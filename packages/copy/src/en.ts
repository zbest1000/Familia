// English copy. Patterns are from docs/04_VOICE_AND_TONE.md §5.
// Keep keys descriptive, kebab-style. Use {var} placeholders.

export const en = {
  "app.name": "FAMILIA",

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

  // Signing in
  "auth.codeSentTo": "Code sent to {email}",
  "auth.codeNotSent": "We couldn't send your code. Try again.",
  "auth.signedOut": "You've been signed out.",
  "auth.signOutFailed": "We couldn't sign you out. You're still signed in. Try again.",
  "nav.home": "Home",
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
    "Signing in takes a code from your email. You can add a second step: a code from an authenticator app on your phone. Then someone who gets into your email still can't open your health records.",
  "secondStep.loadFailed": "We couldn't load this page. Try again in a moment.",
  "secondStep.failed": "That didn't work. Try again in a moment.",
  "secondStep.changed":
    "This has changed in another tab or on another device. Here's how it is now.",
  "secondStep.unsure":
    "We can't tell right now if the second step is on. Until you've checked, keep FAMILIA in your authenticator app, and keep your recovery codes.",
  "secondStep.unsureSetup":
    "We can't tell right now if the second step is on. Until you've checked, keep the newest FAMILIA entry in your app and the recovery codes you just got.",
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
  "secondStep.scanTitle": "1. Add FAMILIA to your app",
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
  "secondStep.problem.setup_ended":
    "This setup has ended, and the second step is still off. The recovery codes from it won't work, even if you saved them. Start again, save the new codes, and use the newest FAMILIA entry in your app.",
  "secondStep.codesTitle": "Your new recovery codes",
  "secondStep.oldCodesWork":
    "The recovery codes that work now go on working until you choose to use these.",
  "secondStep.nowOn":
    "The second step is on, and your other devices are signed out. The recovery codes you saved work now.",
  "secondStep.onElsewhere":
    "The second step is on, but not with the recovery codes from this page. It was changed in another tab or on another device. Use the recovery codes from there, and the newest FAMILIA entry in your app.",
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
  "secondStep.fileName": "familia-recovery-codes-{time}.txt",
  "secondStep.file":
    "FAMILIA recovery codes, made {date}\n\nIf you have more than one of these files, only the codes that you chose to use last work.\nEach code works once, in place of your authenticator app.\nKeep them somewhere safe, away from your phone.\n\n{codes}\n",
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
  "secondStep.nowOff":
    "The second step is off. You can remove FAMILIA from your authenticator app.",
  "secondStep.stillOn":
    "That didn't go through, and the second step is still on. Try again in a moment.",

  // The page behind the link in the email that the second step is on
  "secondStep.stillOnNewCodes":
    "That didn't go through, and the second step is still on. Your recovery codes were replaced in another tab or on another device. Only the newest ones, from there, work now.",
  "undo.title": "Turn off the second step",
  "undo.intro":
    "Use this if you didn't turn on the second step for signing in to FAMILIA. Someone else may have done it with a code from your email.",
  "undo.does":
    "The button below turns the second step off and signs out every device, yours too. You can then sign in with a code from your email.",
  "undo.emailFirst":
    "Before you do this, change your email password if you can. Otherwise the same person could sign in again.",
  "undo.wasYou": "If you turned it on yourself, close this page. Nothing has changed.",
  "undo.button": "This wasn't me: turn it off",
  "undo.done": "The second step is off, and every device is signed out.",
  "undo.next":
    "If you haven't changed your email password yet, do that now. Then sign in with a code from your email, and check if anything was changed or shared in the meantime.",
  "undo.signIn": "Sign in",
  "undo.ended": "This link doesn't work any more.",
  "undo.endedCheck":
    "If you just pressed the button, it may have worked. To be sure, sign in and look at where you're signed in. Sign out any device you don't know, and check if anything was changed or shared.",
  "undo.endedWhy":
    "A link works once, for 7 days, and only until the second step is turned off or set up again. If you got a newer email from us about the second step, use the link in that one.",
  "undo.noLink":
    "Opening or reloading this page changes nothing. To go on, open the link in our email again.",
  "undo.noLinkWhy":
    "If you don't know if you already pressed the button, open the link and press it again. That does no harm.",
  "undo.failed": "We couldn't tell if that worked. Try again in a moment.",

  "session.loadFailed": "We couldn't load your account right now. Try again in a moment.",
  "action.stillNoAnswer": "Still no answer. Try again in a moment.",
  "action.checking": "Checking…",
  "action.checkAgain": "Check again",
  "action.tryAgain": "Try again",

  "vault.tooLarge": "That file is too large. Files can be up to {megabytes} MB.",
  "vault.uploadFailed": "We couldn't upload that file. Try again.",

  // Where someone is signed in
  "sessions.title": "Signed-in devices",
  "sessions.intro":
    "Everywhere you're signed in, on the web and in the app. You can sign out any of them from here.",
  "sessions.app": "FAMILIA app",
  "sessions.browser": "Web browser",
  "sessions.deviceOn": "{what} on {system}",
  "sessions.current": "This device",
  "sessions.times": "Last used {lastUsed} · Signed in {signedIn}",
  "sessions.signOutDevice": "Sign out {device}",
  "sessions.signedOut": "{device} is signed out.",
  "sessions.changed": "That sign-in has changed or already ended. This is the current list.",
  "sessions.signOutFailed": "We couldn't sign out that device. Try again.",
  "sessions.loadFailed": "We couldn't load your devices. Try again in a moment.",

  // Emails
  "email.signupCode.subject": "Your FAMILIA sign-up code",
  "email.signinCode.subject": "Your FAMILIA sign-in code",
  "email.code.body":
    "Your code is {code}.\n\nIt expires in 10 minutes. If you didn't request this, you can ignore this message.\n\n— FAMILIA",
  "email.freshCode.subject": "Your FAMILIA confirmation code",
  "email.freshCode.body":
    "Your code is {code}.\n\nIt confirms that it's you. It expires in 10 minutes.\n\nIf you didn't request this, someone may be using your account. Don't share the code. You can see where you're signed in, and sign out any device, here:\n{link}\n\n— FAMILIA",
  "email.newDevice.subject": "Sign-in from a new device",
  "email.newDevice.body":
    "Your FAMILIA account was signed in to on a device we haven't seen before.\n\nWhen: {time}\nDevice: {device}\n\nIf this was you, there's nothing to do. If it wasn't, you can sign out that device here:\n{link}\n\n— FAMILIA",
  "email.secondStepOn.subject": "Your second step is on",
  "email.secondStepOn.body":
    "The second step for signing in to FAMILIA is now on, and your other devices are signed out. If you did this, there's nothing to do.\n\nThis wasn't me:\n{undoLink}\n\nThat link opens a page where you can turn the second step off and sign out every device. It works for 7 days.\n\nIf this wasn't you, someone may be able to read your email. Change your email password first. If you're still signed in to FAMILIA anywhere, you can also sign out the other devices here:\n{link}\n\n— FAMILIA",
  "email.secondStepOff.subject": "Your second step is off",
  "email.secondStepOff.body":
    "The second step for signing in to FAMILIA is now off. An email code is enough to sign in.\n\nIf this wasn't you, you can see where you're signed in, and sign out any device, here:\n{link}\n\n— FAMILIA",
  "email.recoveryCodes.subject": "New recovery codes for your second step",
  "email.recoveryCodes.body":
    "Your FAMILIA account has new recovery codes. The old ones no longer work.\n\nIf this wasn't you, you can see where you're signed in, and sign out any device, here:\n{link}\n\n— FAMILIA",
  "email.secondStepUndone.subject": "Your second step was undone",
  "email.secondStepUndone.body":
    "Someone used the link in our email \"Your second step is on\". The second step for signing in to FAMILIA is now off, its recovery codes no longer work, and every device is signed out. An email code is enough to sign in.\n\nWhoever turned it on may be able to read your email. Change your email password if you haven't yet.\n\nIf you didn't use the link, someone else who can read your email did. Change your email password first, then sign in and set up the second step again.\n\n— FAMILIA",
  "email.secondStepGuessed.subject": "Wrong codes for your second step",
  "email.secondStepGuessed.body":
    "There have been 10 wrong codes for the second step of signing in to FAMILIA.\n\nIf that was you, there's nothing to do. We'll ask for two codes in a row from your app for a while.\n\nIf it wasn't, someone may be able to read your email, or is using a device where you're signed in. Your second step still protects your account. Change your email password first. Then you can see where you're signed in, and sign out any device, here:\n{link}\n\n— FAMILIA",
  "email.noAccount.subject": "Signing in to FAMILIA",
  "email.noAccount.body":
    "There is no account for this email.\n\nIf you use FAMILIA with another email, sign in with that one. If you're new, you can create an account with this one. If you didn't request this, you can ignore this message.\n\n— FAMILIA",

  // Sharing — see Voice & Tone §5
  "share.firstShare":
    "Sharing means {person} will be able to see what's listed below — and only that — until you change it. Updates you make stay current. You can revoke any time.",
  "share.emergency":
    "{person} will be able to see your allergies, current medications, major conditions, blood type, and emergency contacts. They won't see anything else. This stays accurate as you update — you don't need to re-share.",
  "share.mentalHealth":
    "Mental health entries are private by default. Sharing them is a separate decision, made one entry at a time. {person} will see the entries you select — nothing more, nothing later. We'll ask again if you choose to share more.",
  "share.hrt":
    "Hormone-related entries are private by default. Sharing them is a separate decision. {person} will see only what you select. We won't surface this in shared summaries unless you tell us to.",

  // Hereditary alerts
  "alert.hereditary.biological":
    "{sender} has shared that they have been confirmed {marker}. This may be relevant for your own screening decisions. This is not a diagnosis. Consider a conversation with a genetic counselor or your doctor.",
  "alert.hereditary.nonBiological":
    "{sender} has shared a health concern they'd like you to know about. They asked us to share this with family for awareness and support — they are not suggesting you may be affected.",
  "alert.spouse":
    "{sender} shared a health update that may be useful for care, planning, or follow-up. They've included specifics below.",
  "alert.caregiver":
    "{sender} shared a health update that may need follow-up, monitoring, or care coordination.",
  "alert.adultChild":
    "Your {parentRel} shared a health update they'd like you to know about. Read more if you'd like.",
  "alert.minorChild":
    "Someone in your family shared a health update for you to know about. Talk to a parent or guardian if you have questions.",
  "alert.clinician":
    "{sender} shared a structured summary of recent health updates for clinical review. Source documents are attached.",
  "alert.generalFamily": "{sender} shared a health update they'd like you to know about.",
  "alert.emergency": "{sender} marked this as urgent. They asked us to let you know immediately.",

  // Quiet revocation
  "revocation.recipientNotice": "{user}'s access settings changed.",

  // Push payloads — never include medical content
  "push.alertReceived": "{sender} sent you a family health update.",
  "push.twoKeyApproval": "{otherGuardian} needs your approval on a change to {profile}.",
  "push.documentReady": "Your scan is ready to review.",
  "push.weeklySummary": "Your week is ready.",
  "push.consentExpiring": "An access grant to {person} expires in 7 days.",
  "push.securityEvent": "Sign-in from a new device. Review now.",

  // Empty states
  "empty.home":
    "Welcome. Here's where today shows up. Start with a check-in or add something to your profile.",
  "empty.conditions":
    "No conditions yet. Add anything you've been diagnosed with — past or present.",
  "empty.medications":
    "No medications yet. Add what you take — including supplements and over-the-counter.",
  "empty.vault": "No documents yet. Snap a lab report or upload a PDF to start your record.",
  "empty.family":
    "No relatives in your tree yet. You can add anyone — biological, adopted, step, chosen — and decide who sees what.",
  "empty.insights":
    "Not enough data yet. After about a week of check-ins, summaries will appear here.",
  "empty.audit": "No activity yet. We'll log everything — every read, every share, every change.",
  "empty.wearables":
    "No connected devices yet. We can pull data from Apple Health, Google Health Connect, and more.",

  // Audit log
  "audit.intro": "Every read of your data, every share, every change.",
  "audit.aboutMe": "Everything about my data",
  "audit.byMe": "What I did with my own data",
  "audit.byMeNote":
    "Only what you did with your own data. When you do something that involves someone else, like accepting their invite, it's in their log, not here.",

  // Doctor packet: what a section says instead of a list
  "packet.nothingOnFile": "None on file.",
  "packet.nothingCurrent": "No current entries.",
  "packet.notIncluded": "Not included in this packet.",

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
  "record.markedInactive": "marked inactive",
  "record.markedResolved": "marked resolved",
  "record.refuted": "ruled out",
  "record.enteredInError": "entered by mistake",

  // Privacy promise
  "promise.title": "Three things we promise.",
  "promise.line1": "Your data is encrypted and only you decide who sees it.",
  "promise.line2": "We will never sell or share without your consent.",
  "promise.line3": "You can export or delete everything, anytime.",

  // Account deletion
  "delete.confirm":
    "We'll remove all your data within 30 days. Audit logs required by law are kept for 7 years and contain only access events, not content. Anything you've shared with family stays with them only as a copy if they saved it — we'll show you exactly what.",
} as const;
