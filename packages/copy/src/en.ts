// English copy. Patterns are from docs/04_VOICE_AND_TONE.md §5.
// Keep keys descriptive, kebab-style. Use {var} placeholders. Write the app's name
// only as ${APP_NAME}.

import { APP_NAME } from "./app-name.js";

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

  // Home
  "nav.home": "Home",
  "nav.health": "Health",
  "nav.documents": "Documents",
  "nav.packet": "Doctor packet",
  "nav.activity": "Activity log",
  "nav.family": "Family",
  "nav.inbox": "Inbox",
  "home.hello": "Hello, {name}",
  "home.intro": "Here's your health today.",
  "home.loadFailed": "We couldn't load your data. Try again in a moment.",
  "home.checkIn": "Today's check-in",
  "home.checkInIntro": "Take 30 seconds to log how you feel today.",
  "home.startCheckIn": "Start a check-in",
  "home.medications": "Current medications ({count})",
  "home.noMedications": "None yet.",
  "home.conditions": "Current conditions ({count})",
  "home.noConditions": "None yet.",
  "home.add": "Add one",
  "home.family": "Your family. You decide who sees what.",
  "home.openFamily": "Open Family",
  "home.alerts": "Recent alerts",
  "home.noAlerts": "No alerts in your inbox.",
  "home.noMedicationsOnPhone": "None yet. You can add them on the website.",
  "home.checkInOnPhone": "You can do your check-in on the website.",

  // Phone app: health
  "health.onPhone": "You can see and change your health records on the website.",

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
  "auth.codeNotSent": "We couldn't send your code. Try again.",
  "auth.signedOut": "You've been signed out.",
  "auth.signOutFailed": "We couldn't sign you out. You're still signed in. Try again.",
  "session.loadFailed": "We couldn't load your account right now. Try again in a moment.",

  "vault.intro":
    "Lab reports, prescriptions, discharge summaries, anything you want to keep. Only you can see them.",
  "vault.tooLarge": "That file is too large. Files can be up to {megabytes} MB.",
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
  "sessions.signOutDevice": "Sign out {device}",
  "sessions.signedOut": "{device} is signed out.",
  "sessions.changed": "That sign-in has changed or already ended. This is the current list.",
  "sessions.signOutFailed": "We couldn't sign out that device. Try again.",
  "sessions.loadFailed": "We couldn't load your devices. Try again in a moment.",

  // Emails
  "email.signupCode.subject": `Your ${APP_NAME} sign-up code`,
  "email.signinCode.subject": `Your ${APP_NAME} sign-in code`,
  "email.code.body": `Your code is {code}.\n\nIt expires in 10 minutes. If you didn't request this, you can ignore this message.\n\n— ${APP_NAME}`,
  "email.noAccount.subject": `Signing in to ${APP_NAME}`,
  "email.noAccount.body": `There is no account for this email.\n\nIf you use ${APP_NAME} with another email, sign in with that one. If you're new, you can create an account with this one. If you didn't request this, you can ignore this message.\n\n— ${APP_NAME}`,

  // Family features are off
  "share.notAvailable": "Sharing is not available yet.",
  "share.notAvailableTitle": "Invite",
  "share.inviteIntro": `Someone wants to connect with you on ${APP_NAME}.`,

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

  // Activity log. The keys with "sharing" are for when family features are on.
  "audit.title": "Activity log",
  "audit.intro": "Every time your data is read or changed.",
  "audit.introSharing": "Every read of your data, every share, every change.",
  "audit.aboutMe": "Everything about my data",
  "audit.byMe": "What I did",
  "audit.byMeSharing": "What I did with my own data",
  "audit.byMeNoteSharing":
    "Only what you did with your own data. When you do something that involves someone else, like accepting their invite, it's in their log, not here.",

  "audit.empty": "No activity yet.",
  "audit.loadFailed": "We couldn't load your activity. Try again in a moment.",
  "audit.loadMore": "Load more",
  "audit.when": "When",
  "audit.event": "Event",
  "audit.change": "Change",
  "audit.record": "Record",

  // Check-in
  "checkin.saved": "Your check-in is saved.",

  // Doctor packet
  "packet.documentTitle": `${APP_NAME}: health summary`,
  "packet.madeWith": `Made with ${APP_NAME}. This record is kept by the patient. It is not a clinical document.`,
  "packet.fileName": "health-summary-{date}.pdf",
  // What a section says instead of a list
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
