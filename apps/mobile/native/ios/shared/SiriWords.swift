// What Siri asks, says and shows for "Log a dose": section 5.6 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md. FamiliaShortcuts.swift only says it.
//
// Other people can hear it. So there is a time and how many, and never a name. Siri always asks first,
// and says "logged" only once it is saved.

import Foundation

/// One time that Siri can ask about.
struct SiriChoice: Equatable {
  let at: WallTime
  /// The medicines that were open when it asked. A "yes" means these, and none that came since.
  let open: [GlanceID]
  let isYesterday: Bool
  /// "1:00 PM", with a space that anyone can say or type.
  let clock: String

  /// "1:00 PM", or "Yesterday, 11:00 PM".
  var name: String { isYesterday ? Words.watchDosesYesterday(time: clock) : clock }

  var question: String {
    if open.count == 1 {
      return isYesterday
        ? Words.siriDoseAskYesterday(time: clock) : Words.siriDoseAsk(time: clock)
    }
    return isYesterday
      ? Words.siriDoseAskAllYesterday(count: open.count, time: clock)
      : Words.siriDoseAskAll(count: open.count, time: clock)
  }

  /// "Which time? 8:00 AM, or 9:00 PM?" Only for two or more.
  static func which(_ choices: [SiriChoice]) -> String {
    let names = choices.map(\.name)
    guard names.count > 1, let last = names.last else { return Words.siriDoseWhich }
    let times = names.dropLast().joined(separator: ", ")
    return "\(Words.siriDoseWhich) \(Words.siriDoseWhichTimes(times: times, last: last))"
  }
}

/// What Siri does when someone says "Log a dose".
enum SiriStart: Equatable {
  /// Of one, whether they took it. Of several, first which one. `owner`: see `GlanceWhose`.
  case ask([SiriChoice], owner: String)
  case say(SiriAnswer)

  /// `whose` and `doses`: the files as they are, nil for one that isn't there. One that is there and
  /// can't be read, as on a locked iPhone, is a failure: nobody may say then that it isn't there.
  /// `waiting`: the times with something that isn't saved yet.
  init(
    whose: Result<Data?, Error>, doses: Result<Data?, Error>, waiting: [String], _ here: Here
  ) {
    guard case .success(let whose) = whose, case .success(let doses) = doses else {
      self = .say(.old)
      return
    }
    guard let whose = GlanceWhose.read(whose) else {
      self = .say(.signedOut)
      return
    }
    // It is only there while the switch is on.
    guard let file = doses else {
      self = .say(.off)
      return
    }
    guard let doses = GlanceDoses.read(file), doses.turn == whose.turn,
      doses.isUpToDate(here.now, in: here.zone)
    else {
      self = .say(.old)
      return
    }
    let now = WallTime(here.now, in: here.zone)
    func choice(_ at: WallTime, _ open: [GlanceID] = []) -> SiriChoice {
      let time = here.clock.time(at)
      let clock = [time.digits, time.period].compactMap { $0 }.joined(separator: " ")
      return SiriChoice(at: at, open: open, isYesterday: at.day < now.day, clock: clock)
    }
    switch doses.forSiri(now, waiting: waiting.compactMap { WallTime($0) }) {
    case .ask(let times): self = .ask(times.map { choice($0.at, $0.open) }, owner: whose.owner)
    case .waits(let at): self = .say(.waits(choice(at).name))
    case .later: self = .say(.notNear)
    case .allMarked: self = .say(.allMarked)
    case .noTimes: self = .say(.noTimes)
    }
  }
}

/// The last thing that Siri says. After a "yes", what became of it.
enum SiriAnswer: Equatable {
  case off, signedOut, old
  /// Something is open today, but not near.
  case notNear
  case allMarked, noTimes
  /// The time, as `SiriChoice.name`.
  case waits(String)
  /// They said no.
  case no
  case logged(SiriChoice)
  case already
  case partly(SiriChoice)
  /// It is kept, and surely not saved yet.
  case kept(SiriChoice)
  case unsure
  case refused

  /// `went`: what the phone app says became of it, nil if it said nothing in time. `isUnsent`: it is
  /// still there and never reached the API.
  init(_ choice: SiriChoice, went: String?, isUnsent: Bool) {
    guard let went else {
      self = isUnsent ? .kept(choice) : .unsure
      return
    }
    switch Went(rawValue: went) {
    case .saved: self = .logged(choice)
    case .already: self = .already
    case .partly: self = .partly(choice)
    case .refused: self = .refused
    case .unknown, nil: self = .unsure
    }
  }

  var said: String {
    switch self {
    case .off: return Words.siriDoseOff
    case .signedOut: return Words.siriDoseSignedOut
    case .old: return Words.siriDoseOld
    case .notNear: return Words.siriDoseNotNear
    case .allMarked: return Words.siriDoseAllMarked
    case .noTimes: return Words.siriDoseNoTimes
    case .waits: return Words.siriDoseWaits
    case .no: return Words.siriDoseNotLogged
    case .logged(let choice): return Self.doneWords(choice)
    case .already: return Words.watchDosesAlready
    case .partly: return Words.siriDosePartly
    case .kept: return Words.siriDoseKept
    case .unsure: return Words.siriDoseUnsure
    case .refused: return Words.siriDoseRefused
    }
  }

  private static func doneWords(_ choice: SiriChoice) -> String {
    choice.open.count == 1 ? Words.siriDoseLogged : Words.siriDoseLoggedMany
  }

  /// The small card below Siri.
  var shown: Shown {
    switch self {
    case .off: return Shown(note: Words.siriDoseOffHow)
    case .signedOut, .old: return Shown(way: .app)
    case .notNear: return Shown(note: Words.siriDoseLater)
    case .allMarked: return Shown(note: Words.dosesHomeNone)
    case .noTimes: return Shown(note: Words.phoneHomeNoTimes)
    case .waits(let time): return Shown(time: time, note: Words.widgetWaiting)
    case .no: return Shown(note: Words.siriDoseOneByOne)
    case .logged(let choice):
      return Shown(done: Self.doneWords(choice), time: choice.name, way: .today)
    case .already, .unsure: return Shown(way: .today)
    case .partly(let choice): return Shown(time: choice.name, way: .today)
    case .kept(let choice):
      return Shown(time: choice.name, note: Words.widgetWaiting, way: .today)
    case .refused: return Shown(note: Words.dosesFailed)
    }
  }

  /// From top to bottom.
  struct Shown: Equatable {
    /// Beside a tick. Only once it is saved.
    var done: String?
    var time: String?
    var note: String?
    var way: Way?
  }
  /// What its button opens.
  enum Way: Equatable {
    case today, app
    var name: String { self == .today ? Words.dosesHomeOpen : Words.siriDoseOpen }
  }
}
