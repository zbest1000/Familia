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
  "auth.secondStep.label": "Code from your authenticator app",
  "auth.secondStep.hint":
    "Enter the six-digit code that your app shows now. If you don't have the app with you, enter one of your recovery codes.",
  // One for each `error` of the API, and "unknown" if there was no answer.
  "secondStep.problem.wrong_code":
    "That code didn't work. Wait for the next one in your app, then try again.",
  "secondStep.problem.two_codes_needed":
    "There have been several wrong codes for this account, so we need two in a row. Enter the code that your app shows now, wait for the next one, and enter that after it. A recovery code works too.",
  "secondStep.problem.sign_in_again": "This sign-in has ended. Enter your email to start again.",
  "secondStep.problem.unknown": "We couldn't check that code. Try again in a moment.",
  "auth.useAnotherEmail": "Use a different email",

  // Confirming that it's you, before something sensitive
  "fresh.title": "Confirm it's you",
  "fresh.why": "It's been a while since you signed in, so we check before this step.",
  "fresh.email.intro": "We'll email a code to {email}.",
  "fresh.email.send": "Email me a code",
  "fresh.email.wrongCode": "That code didn't work. Try again, or ask for a new one.",
  "fresh.email.again": "Send a new code",
  "fresh.sending": "Sending…",
  "fresh.checking": "Checking…",

  // The second sign-in step
  "secondStep.title": "Second sign-in step",
  "secondStep.intro":
    "Signing in takes a code from your email. You can add a second step: a code from an authenticator app on your phone. Then someone who gets into your email still can't open your health records.",
  "secondStep.loadFailed": "We couldn't load this page. Try again in a moment.",
  "secondStep.failed": "That didn't work. Try again in a moment.",
  "secondStep.changed": "This has changed on another device. Here's how it is now.",
  "secondStep.off": "The second step is off.",
  "secondStep.need":
    "You need an authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password.",
  "secondStep.lossTitle": "Before you turn it on",
  "secondStep.loss":
    "You'll get ten recovery codes, for when you don't have your phone. If you lose both the app and the codes, you won't be able to sign in, and we have no way to let you back in yet. Keep the codes somewhere safe, away from your phone.",
  "secondStep.othersOut": "Turning it on signs out your other devices.",
  "secondStep.setUp": "Set up the second step",
  "secondStep.scanTitle": "1. Add FAMILIA to your app",
  "secondStep.scan": "In your authenticator app, add an account and scan this code.",
  "secondStep.qrLabel": "QR code for your authenticator app",
  "secondStep.typeKey": "Can't scan it? Type this key into the app instead:",
  "secondStep.codeTitle": "2. Enter the code it shows",
  "secondStep.codeLabel": "Six-digit code",
  "secondStep.turnOn": "Turn on",
  "secondStep.problem.setup_ended":
    "This setup has ended. Start again, and remove the earlier FAMILIA entry from your app.",
  "secondStep.codesTitle": "Your recovery codes",
  "secondStep.nowOn": "The second step is on. Your other devices are signed out.",
  "secondStep.codesIntro":
    "Each code works once, in place of your app. We show them only now. Save them somewhere safe, away from your phone.",
  "secondStep.oldCodesEnded": "Your earlier codes no longer work.",
  "secondStep.download": "Download the codes",
  "secondStep.savedThese": "I saved these",
  "secondStep.done": "Done",
  "secondStep.fileName": "familia-recovery-codes.txt",
  "secondStep.file":
    "FAMILIA recovery codes, {date}\n\nEach code works once, in place of your authenticator app.\nKeep them somewhere safe, away from your phone.\n\n{codes}\n",
  "secondStep.on": "The second step is on, since {date}.",
  "secondStep.codesLeft": "Recovery codes left: {count} of 10",
  "secondStep.fewCodes": "You're running low. New codes replace the ones you have.",
  "secondStep.newCodes": "Get new recovery codes",
  "secondStep.turnOff": "Turn off the second step",
  "secondStep.turnOffConfirm":
    "Signing in will take only a code from your email. Your recovery codes will stop working.",
  "secondStep.turnOffYes": "Turn off",
  "secondStep.keepOn": "Keep it on",
  "secondStep.nowOff":
    "The second step is off. You can remove FAMILIA from your authenticator app.",

  "session.loadFailed": "We couldn't load your account right now. Try again in a moment.",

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
    "The second step for signing in to FAMILIA is now on. We signed out your other devices.\n\nIf this wasn't you, you can see where you're signed in, and sign out any device, here:\n{link}\n\n— FAMILIA",
  "email.secondStepOff.subject": "Your second step is off",
  "email.secondStepOff.body":
    "The second step for signing in to FAMILIA is now off. An email code is enough to sign in.\n\nIf this wasn't you, you can see where you're signed in, and sign out any device, here:\n{link}\n\n— FAMILIA",
  "email.recoveryCodes.subject": "New recovery codes for your second step",
  "email.recoveryCodes.body":
    "Your FAMILIA account has new recovery codes. The old ones no longer work.\n\nIf this wasn't you, you can see where you're signed in, and sign out any device, here:\n{link}\n\n— FAMILIA",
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
