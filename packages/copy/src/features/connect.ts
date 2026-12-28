// Connecting to a hospital or a laboratory, and checking what came from there.

export const connect = {
  "connect.title": "Connect a health system",
  "connect.link.about": "Bring in records from a hospital or a laboratory",
  "connect.intro":
    "Some hospitals and laboratories can send your records here. You sign in on their page, so we never see your password for it.",
  "connect.kinds":
    "We can bring in allergies, medications, conditions, vaccines and visits. Lab results can't come in yet.",
  "connect.none": "No system can be connected yet.",
  "connect.none.about": "You can add your records yourself, or upload a document.",
  "connect.none.add": "Add a record",
  "connect.loadFailed": "We couldn't load your connections. Try again in a moment.",

  "connect.available": "What you can connect",
  "connect.start": "Connect",
  "connect.startLabel": "Connect {name}",
  "connect.startAgain": "Sign in there again",
  "connect.starting": "Opening their page.",
  "connect.startFailed": "We couldn't open their page. Try again in a moment.",

  "connect.yours": "Your connections",
  "connect.unknownSystem": "A system that is no longer offered here",
  "connect.unknownSystem.about":
    "We can't bring in more records from it. The ones that came in stay here.",
  "connect.person.title": "Is this you?",
  "connect.person.about": "{name} says that these records belong to:",
  "connect.person.noName": "No name was given",
  "connect.person.birthDate": "Born on {date}",
  "connect.person.why":
    "If you look after someone else there, you may have picked their records. Bring in only your own.",
  "connect.person.yes": "Yes, this is me",
  "connect.person.failed": "We couldn't save your answer. Try again in a moment.",
  "connect.person.otherBirthDate":
    "The birth date there is not the same as in your account. So we can't bring in these records. If the date in your account is wrong, change it under Me.",
  "connect.ended": "Our permission there has ended. Sign in there again to look for new records.",

  "connect.import": "Bring in my records",
  "connect.importAgain": "Look for new records",
  "connect.importing": "We're bringing in your records. This can take a minute.",
  "connect.importFailed": "We couldn't bring in your records. Try again in a moment.",
  "connect.importUnsure":
    "We didn't get an answer. Some of your records may have come in. Try again in a minute.",
  "connect.importRunning": "Your records are already coming in. Look again in a minute.",
  "connect.importUnreachable": "{name} didn't answer. Try again later.",
  "connect.lastImport": "Last looked on {date}",

  "connect.result.title": "What came in",
  "connect.result.nothingNew": "Nothing new came in.",
  "connect.result.added.one": "1 record came in.",
  "connect.result.added.many": "{count} records came in.",
  "connect.result.changed.one": "1 record has changed there. Please check it again.",
  "connect.result.changed.many": "{count} records have changed there. Please check them again.",
  "connect.result.removedBefore.one": "1 record was left out, because you removed it before.",
  "connect.result.removedBefore.many":
    "{count} records were left out, because you removed them before.",
  "connect.result.withdrawn.one": "1 record was left out. They say it was entered by mistake.",
  "connect.result.withdrawn.many":
    "{count} records were left out. They say those were entered by mistake.",
  "connect.result.otherPerson.one": "1 record was left out, because it belongs to someone else.",
  "connect.result.otherPerson.many":
    "{count} records were left out, because they belong to someone else.",
  "connect.result.unreadable.one":
    "We couldn't read 1 record. Ask them for a copy, and add it yourself.",
  "connect.result.unreadable.many":
    "We couldn't read {count} records. Ask them for a copy, and add them yourself.",
  "connect.result.notRead":
    "We couldn't get these: {kinds}. There may be some that you don't see here.",
  "connect.result.cutOff": "There are more of these than we can bring in: {kinds}.",
  "connect.result.saysNoAllergies":
    "They have noted that you have no known allergies. We didn't save that. You can say it yourself in the health questions.",
  "connect.result.endedAnswers":
    "You said before that you have none of something that came in now. We took that answer back.",

  "connect.disconnect": "Disconnect",
  "connect.disconnectLabel": "Disconnect {name}",
  "connect.disconnect.title": "Disconnect {name}?",
  "connect.disconnect.about":
    "We delete our permission to read your records there. The records that came in stay here until you remove them.",
  "connect.disconnect.no": "Stay connected",
  "connect.disconnect.failed": "We couldn't disconnect it. Try again in a moment.",
  "connect.disconnected": "It's disconnected.",

  // The page to which the other system sends people back
  "connect.return.title": "Connecting",
  "connect.return.working": "We're finishing the connection. This takes a moment.",
  "connect.return.refused": "The connection was not made. Nothing was saved.",
  "connect.return.over": "This took too long, or was done before. Please start again.",
  "connect.return.failed": "We couldn't finish the connection. Please start again.",
  "connect.return.noPatient":
    "They didn't say whose records to read. Please start again, and choose your own name there.",
  "connect.return.back": "Back to connections",

  "connect.check.title": "Records to check",
  "connect.check.intro":
    "These came from another system. Look at each one and say if it is right. Until then, they are left out of your doctor packet.",
  "connect.check.none": "You have nothing to check.",
  "connect.check.count.one": "1 record waits for you to check it.",
  "connect.check.count.many": "{count} records wait for you to check them.",
  "connect.check.go": "Check them",
  "connect.check.goOne": "Check this record",
  "connect.check.more": "The others show when you have checked some of these.",
  "connect.check.from": "From {name}",
  "connect.check.needsLook": "please look closely",
  "connect.check.back": "All records to check",
  "connect.check.gone": "This record doesn't wait to be checked any more.",

  "connect.one.title": "Is this right?",
  "connect.one.loadFailed": "We couldn't load this record. Try again in a moment.",
  "connect.one.understood": "What we understood",
  "connect.one.original": "What they sent",
  "connect.one.originalAbout": "In their own words. We couldn't be sure about the marked parts.",
  "connect.one.originalPlain": "In their own words.",
  "connect.one.doubt": "Please look at this",
  "connect.one.nothingReadable": "There is something here that we couldn't read.",
  "connect.one.noOwner": "They didn't say whose record this is. Make sure that it is yours.",
  "connect.one.withdrawn":
    "They say now that this was entered by mistake. You can remove it. If you think that it is right, ask them.",
  "connect.one.changedHere": "You changed this record. Your changes are still in it.",
  "connect.one.yes": "This is right",
  "connect.one.change": "Change it",
  "connect.one.remove": "Remove it",
  "connect.one.removeLabel": "Remove this record",
  "connect.one.failed": "We couldn't save that. Try again in a moment.",
  "connect.one.changed": "This record has changed since you opened it. Please look at it again.",
  "connect.one.done": "Saved. Here is the next one.",
  "connect.one.removed": "Removed. Here is the next one.",
  "connect.one.allDone": "You have checked everything.",
  "connect.originalName": "Name",

  // Beside the name of a record in a list
  "connect.notChecked": "from another health system, not checked",
  "record.source.fhir_import_pending": "From another health system, and not checked",

  "activity.importedViewed": "Records from another health system were viewed.",
  "activity.connectionMade": "A health system was connected.",
  "activity.connectionImported": "Records were asked for from a health system.",
  "activity.connectionEnded": "A health system was disconnected.",
} as const;
