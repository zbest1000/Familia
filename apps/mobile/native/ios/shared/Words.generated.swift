// Made by tools/glance-words.mjs from packages/copy. Don't change it here.

enum Words {
  static let appName = "FAMILIA"
  static let widgetDose = "Next dose"
  static let widgetDoseAbout = "Opens your day. You choose in the app if it shows the time."
  static let widgetDosePrivate = "Open to see your day."
  static let widgetStart = "Open FAMILIA to use this widget."
  static let widgetOld = "Open FAMILIA to bring this up to date."
  static let widgetDoseOne = "1 dose"
  static func widgetDoseMany(count: Int) -> String {
    "\(count) doses"
  }
  static func widgetDoseStill(count: Int) -> String {
    "\(count) still to mark"
  }
  static let widgetDoseDone = "Nothing left today"
  static let widgetCheckIn = "Check-in"
  static let widgetCheckInAbout = "Starts a check-in with one press."
  static let widgetCheckInAsk = "How are you today?"
  static let widgetCheckInStart = "Start"
  static let widgetCheckInSaved = "Saved today"
  static let widgetCardAbout = "Opens your emergency card."
  static let widgetCardOpen = "Open"
  static let widgetCardCountOne = "1 allergy. Open the card to read it."
  static func widgetCardCount(count: Int) -> String {
    "\(count) allergies. Open the card to read them."
  }
  static let widgetCardShort = "Allergies, not verified"
  static func widgetCardUpdated(date: String) -> String {
    "Updated \(date)"
  }
  static let widgetWaiting = "Waiting to be saved"
  static let widgetWaitingShort = "Waiting"
  static let widgetWaitingOne = "1 waiting to be saved"
  static func widgetWaitingMany(count: Int) -> String {
    "\(count) waiting to be saved"
  }
  static func widgetLineNext(time: String) -> String {
    "Next dose \(time)"
  }
  static func widgetLineNow(time: String) -> String {
    "Now: \(time)"
  }
  static func widgetLineTomorrow(time: String) -> String {
    "Tomorrow \(time)"
  }
  static func widgetTomorrowAt(time: String) -> String {
    "Tomorrow, \(time)"
  }
  static let widgetSaidPrivate = "FAMILIA. Open to see your day."
  static let widgetSaidOld = "FAMILIA. Open the app to bring this up to date."
  static func widgetSaidNext(time: String, doses: String) -> String {
    "Next dose at \(time), \(doses)."
  }
  static func widgetSaidNow(time: String, count: Int) -> String {
    "Now: \(time), \(count) to mark."
  }
  static func widgetSaidStill(count: Int) -> String {
    "\(count) still to mark today."
  }
  static func widgetSaidDone(time: String) -> String {
    "Nothing left to mark today. Next dose tomorrow at \(time)."
  }
  static func widgetSaidDay(count: Int, all: Int) -> String {
    "Today, \(count) of \(all) marked."
  }
  static func widgetSaidTime(time: String, words: String) -> String {
    "\(time), \(words)."
  }
  static let widgetSaidIsNow = "Now."
  static func widgetSaidWaiting(time: String) -> String {
    "\(time), waiting to be saved."
  }
  static let widgetSaidCheckIn = "Start a check-in."
  static func widgetSaidCheckInSaved(time: String) -> String {
    "Check-in saved today at \(time). Start another one."
  }
  static let widgetSaidCard = "Open emergency card."
  static func widgetSaidCardNames(names: String, date: String) -> String {
    "Emergency card. Allergies: \(names). Entered by the patient, not verified. Updated \(date)."
  }
  static let watchSignedOut = "Open FAMILIA on your iPhone and sign in there. This watch follows by itself."
  static let watchNotHere = "Not on this watch"
  static let watchNotUpToDate = "Not up to date"
  static func watchNextLine(time: String, doses: String) -> String {
    "\(time), \(doses)"
  }
  static func watchNowLine(count: Int) -> String {
    "Now, \(count) to mark"
  }
  static let watchDoses = "Doses"
  static let watchDosesOff = "Your doses are not on this watch."
  static let watchDosesHow = "To see them here, open FAMILIA on your iPhone: Me, then Widgets, watch and Siri."
  static func watchDosesTookAll(count: Int) -> String {
    "I took all \(count)"
  }
  static func watchDosesSkippedAll(count: Int) -> String {
    "I skipped all \(count)"
  }
  static func watchDosesButton(button: String, time: String) -> String {
    "\(button), \(time)"
  }
  static let watchDosesSome = "Only some? Use your iPhone."
  static let watchDosesOld = "We don't have today's doses yet. Open FAMILIA on your iPhone."
  static let watchDosesAlready = "This was already marked."
  static func watchDosesPartly(time: String) -> String {
    "Some of these were saved. Look at \(time) on your iPhone."
  }
  static let watchDosesNotSent = "This was not saved. Look on your iPhone."
  static func watchDosesAsOf(time: String) -> String {
    "As of \(time)"
  }
  static func watchDosesYesterday(time: String) -> String {
    "Yesterday, \(time)"
  }
  static let watchDosesSetTimes = "No dose times yet. You set them on the website."
  static let watchDosesUnsure = "We don't know if this was saved. Look on your iPhone before you try again."
  static let watchUndoWaiting = "Undo is waiting for your iPhone."
  static func watchUndoUntil(state: String) -> String {
    "Until then, your records may still say \(state)."
  }
  static let watchUndoChanged = "This was changed meanwhile. Look on your iPhone."
  static let watchUndoUnsure = "We don't know if this was undone. Look on your iPhone."
  static let watchWaiting = "Waiting for your iPhone."
  static let watchWaitingKept = "It's kept on this watch until then."
  static func watchCheckInAt(at: Int, all: Int) -> String {
    "\(at) of \(all)"
  }
  static func watchCheckInAnswered(question: String, score: Int) -> String {
    "\(question) \(score) of 10"
  }
  static func watchCheckInNotAnswered(question: String) -> String {
    "\(question) not answered"
  }
  static func watchCheckInCell(question: String, score: Int) -> String {
    "\(question), \(score) of 10"
  }
  static let watchCheckInAlready = "This check-in was saved before. Look on your iPhone."
  static let watchCheckInUnsure = "We don't know if your check-in was saved. Look on your iPhone before you save it again."
  static let watchCheckInSkip = "Skip"
  static let watchCheckInChange = "Change"
  static let watchCheckInNothing = "Answer at least one question."
  static let watchCheckInMore = "Symptoms and a note are on your iPhone."
  static let watchCardNone = "Your card is not on this watch."
  static let watchCardHow = "To keep it here, open FAMILIA on your iPhone: Me, then Widgets, watch and Siri."
  static let watchCardNoCard = "You don't have a card yet. Make it on your iPhone."
  static let watchCardSideButton = "For an emergency call, press and hold the side button."
  static let watchCardIsCopy = "This is the copy on this watch. The card may have changed since it was updated."
  static let watchCardDimmed = "Raise the wrist or tap to read it."
  static let siriDose = "Log a dose"
  static let siriDosePhrase1 = "Log a dose in FAMILIA"
  static let siriDosePhrase2 = "Log my dose in FAMILIA"
  static let siriDosePhrase3 = "I took my dose in FAMILIA"
  static let siriDoseOff = "Turn this on in FAMILIA first."
  static let siriDoseOffHow = "Me, then Widgets, watch and Siri"
  static func siriDoseAsk(time: String) -> String {
    "Did you take your \(time) dose?"
  }
  static func siriDoseAskAll(count: Int, time: String) -> String {
    "Did you take all \(count) doses of \(time)?"
  }
  static func siriDoseAskYesterday(time: String) -> String {
    "Did you take yesterday's \(time) dose?"
  }
  static func siriDoseAskAllYesterday(count: Int, time: String) -> String {
    "Did you take all \(count) of yesterday's \(time) doses?"
  }
  static let siriDoseYes = "Yes"
  static let siriDoseNo = "No"
  static let siriDoseLogged = "Dose logged."
  static let siriDoseLoggedMany = "Doses logged."
  static let siriDoseNotLogged = "Nothing is logged."
  static let siriDoseOneByOne = "You can mark them one by one in FAMILIA."
  static let siriDoseWhich = "Which time?"
  static func siriDoseWhichTimes(times: String, last: String) -> String {
    "\(times), or \(last)?"
  }
  static let siriDoseNotNear = "There's nothing to log now."
  static let siriDoseLater = "You can mark a later dose in FAMILIA."
  static let siriDoseAllMarked = "Nothing left to log today."
  static let siriDoseNoTimes = "There's nothing to log today."
  static let siriDoseWaits = "That one is waiting to be saved."
  static let siriDosePartly = "Some of these were logged. Look in FAMILIA."
  static let siriDoseOld = "I don't have today's doses yet. Open FAMILIA first."
  static let siriDoseSignedOut = "Open FAMILIA and sign in first."
  static let siriDoseOpen = "Open FAMILIA"
  static let siriDoseKept = "It's not logged yet. It's kept on this iPhone and saved as soon as possible."
  static let siriDoseUnsure = "I don't know if that was logged. Look in FAMILIA before you try again."
  static let siriDoseRefused = "That wasn't logged. Please try again."
  static let siriCheckIn = "Start a check-in"
  static let siriCheckInPhrase1 = "Start a check-in in FAMILIA"
  static let siriCheckInPhrase2 = "Check in with FAMILIA"
  static let siriCheckInOpening = "Opening your check-in."
  static let siriCard = "Open my emergency card"
  static let siriCardPhrase1 = "Open my emergency card in FAMILIA"
  static let siriCardPhrase2 = "Show my emergency card in FAMILIA"
  static let siriCardOpening = "Opening your emergency card."
  static let phoneUiNow = "Now"
  static let phoneUiToday = "Today"
  static let phoneUiTomorrow = "Tomorrow"
  static let phoneUiYesterday = "Yesterday"
  static func phoneUiOfTen(score: Int) -> String {
    "\(score) of 10"
  }
  static func phoneUiEnd(score: Int, words: String) -> String {
    "\(score): \(words)"
  }
  static let phoneHomeEmergency = "Emergency card"
  static let phoneHomeToday = "Today"
  static func phoneHomeMarked(count: Int, all: Int) -> String {
    "\(count) of \(all) marked"
  }
  static func phoneHomeEarlier(count: Int) -> String {
    "\(count) earlier times"
  }
  static func phoneHomeTimeMarked(count: Int) -> String {
    "\(count) marked"
  }
  static func phoneHomeTimeToMark(count: Int) -> String {
    "\(count) to mark"
  }
  static func phoneHomeTimeLater(count: Int) -> String {
    "\(count) later"
  }
  static let phoneHomeNoTimes = "No dose times today."
  static let phoneDayTook = "I took it"
  static let phoneDaySkip = "I skipped it"
  static let phoneDayDone = "Done"
  static let dosesTaken = "Taken"
  static let dosesSkipped = "Skipped"
  static let dosesFailed = "We couldn't save this. Please try again."
  static let dosesNoTimes = "No dose times yet."
  static func dosesHomeLeft(count: Int) -> String {
    "\(count) still to mark today."
  }
  static let dosesHomeNone = "Nothing left to mark today."
  static let dosesHomeOpen = "Open today's medications"
  static let actionUndo = "Undo"
  static let actionNotNow = "Not now"
  static let formSaving = "Saving…"
  static let checkinSaved = "Your check-in is saved."
  static let checkinFailed = "We couldn't save it. Try again in a moment."
  static let journalPain = "Pain"
  static let journalPainLow = "No pain"
  static let journalPainHigh = "Worst pain imaginable"
  static let journalSave = "Save check-in"
  static let journalMental = "Mood"
  static let journalMentalLow = "Very low"
  static let journalMentalHigh = "Very good"
  static let journalEnergy = "Energy"
  static let journalEnergyLow = "Very low"
  static let journalEnergyHigh = "Very high"
  static let emergencyNone = "You don't have a card yet."
  static let emergencyMake = "Make your card"
  static let emergencyLoadFailed = "We couldn't load your emergency card."
  static let emergencyCardTitle = "Emergency card"
  static let emergencyCardNoName = "No name on this card"
  static func emergencyCardBorn(date: String) -> String {
    "Born \(date)"
  }
  static let emergencyCardBloodType = "Blood type"
  static let emergencyCardAllergies = "Allergies"
  static let emergencyCardNoAllergies = "None on this card. That does not mean there are none."
  static let emergencyCardMedications = "Medications"
  static let emergencyCardNoMedications = "None on this card. That does not mean there are none."
  static let emergencyCardConditions = "Conditions"
  static let emergencyCardContacts = "People to call"
  static func emergencyCardCall(name: String) -> String {
    "Call \(name)"
  }
  static let emergencyCardNotVerified = "Entered by the patient, not verified."
  static let emergencyCardIncomplete = "Only what the person chose is here. Something may be missing."
  static func emergencyCardUpdated(time: String) -> String {
    "Last updated \(time)"
  }
  static func emergencyCall(number: String) -> String {
    "Call \(number)"
  }
  static let emergencyCallTitle = "Emergency number"
  static func emergencyCallIn(country: String) -> String {
    "This is the number in \(country)."
  }
  static let emergencyCallNotReviewed = "Not yet reviewed by a doctor."
  static let emergencyCallLimits = "This page tells nobody that you need help. Only a call does that."
  static let emergencyCallUnknown = "We don't know the emergency number there. Ask someone near you."
  static func phoneHelpCall(name: String, phone: String) -> String {
    "Call \(name), \(phone)"
  }
}
