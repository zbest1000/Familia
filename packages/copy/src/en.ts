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
  // Adding one always makes it a current one
  "health.noConditions": "No conditions yet. Add the ones that you have now.",
  "health.loadFailed": "We couldn't load your records. Try again in a moment.",
  "vault.loadFailed": "We couldn't load your documents. Try again in a moment.",
  "family.loadFailed": "We couldn't load your family. Try again in a moment.",
  "inbox.loadFailed": "We couldn't load your inbox. Try again in a moment.",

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
  "home.alertsOnPhone": "You can see your alerts on the website.",
  "home.noMedicationsOnPhone": "None yet. You can add them on the website.",
  "home.checkInOnPhone": "You can do your check-in on the website.",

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
  "auth.codeNotSent": "We couldn't send your code. Try again.",
  "auth.signedOut": "You've been signed out.",
  "auth.signOutFailed": "We couldn't sign you out. You're still signed in. Try again.",
  "session.loadFailed": "We couldn't load your account right now. Try again in a moment.",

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
  "vault.titleLabel": "Title (optional)",
  "vault.kind.lab_report": "Lab report",
  "vault.kind.imaging_report": "Scan or X-ray report",
  "vault.kind.discharge_summary": "Hospital discharge summary",
  "vault.kind.prescription": "Prescription",
  "vault.kind.insurance": "Insurance",
  "vault.kind.dental": "Dental",
  "vault.kind.vision": "Eye care",
  "vault.kind.mental_health": "Mental health",
  "vault.kind.generic_medical": "Other medical document",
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

  "invite.endLater": "You can end this connection later, on the Family page.",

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

  // Activity log. The keys with "sharing" are for when family features are on.
  "audit.title": "Activity log",
  "audit.intro":
    "Every time someone reads or changes your records or documents, including you. Signing in and out is here too.",
  "audit.introSharing":
    "Every time someone reads, changes or shares your records or documents, including you. Signing in and out is here too.",
  "audit.aboutMe": "Everything about my data",
  "audit.byMe": "What I did",
  "audit.byMeSharing": "What I did with my own data",
  "audit.byMeNoteSharing":
    "Only what you did with your own data. When you do something that involves someone else, like accepting their invite, it's in their log, not here.",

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
  "activity.signedOut": "There was a sign-out from your account.",
  "activity.deviceSignedOut": "A device was signed out.",
  "activity.signedOutEverywhere": "All devices were signed out.",
  "activity.recoveryRequested": "Help with getting into your account was asked for.",
  "activity.accountCreated": "Your account was created.",
  "activity.accountDeleted": "Your account was deleted.",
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
  "activity.accessGiven": "Someone was given access to records.",
  "activity.accessChanged": "Someone's access to records was changed.",
  "activity.accessPaused": "Someone's access to records was paused.",
  "activity.accessResumed": "Someone's access to records was turned on again.",
  "activity.accessEnded": "Someone's access to records was ended.",
  "activity.accessExpired": "Someone's access to records ended on its date.",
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
  "packet.logged": "Each one you make is listed in your activity log.",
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

  // Privacy promise, on the first page and where people sign up. Say only what is
  // true today.
  "promise.title": "What we promise",
  "promise.line1": "You decide who sees your records.",
  "promise.line2": "We will never sell your data, or share it without your consent.",
} as const;
