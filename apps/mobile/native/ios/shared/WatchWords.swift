// What the pages of the watch say: section 5.4 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md. The views only draw it.
//
// "Taken" is said only once it is saved. Nothing here calls a dose late.

import Foundation

/// What was marked here for one time: the last mark, and the undo of it.
private struct Pressed {
  let mark: WatchActions.One
  let state: GlanceAction.State
  let ids: [GlanceID]
  let undo: WatchActions.One?

  /// Nil if nothing was marked here, or if it was undone.
  init?(_ at: WallTime, in all: [WatchActions.One]) {
    let inOrder = all.sorted { $0.action.n < $1.action.n }
    let ofTime = inOrder.last { one in
      if case .mark(let time, _, _) = one.action.what { return time == at }
      return false
    }
    guard let mark = ofTime, case .mark(_, let ids, let state) = mark.action.what else {
      return nil
    }
    undo = inOrder.last { one in
      if case .undo(let of) = one.action.what { return of == mark.action.id }
      return false
    }
    if undo?.went == .saved { return nil }
    self.mark = mark
    self.state = state
    self.ids = ids
  }

  var isWaiting: Bool { undo.map { $0.went == nil } ?? (mark.went == nil) }
  var word: String { state == .taken ? Words.dosesTaken : Words.dosesSkipped }
}

/// One time of the day, as a row and as the block with its buttons.
struct DoseBlock: Equatable, Identifiable {
  struct Press: Equatable {
    /// "I took all 2"
    let label: String
    /// "I took all 2, 1:00 PM"
    let said: String
    let what: GlanceAction.What
  }

  let at: WallTime
  var id: WallTime { at }
  /// "1:00 PM", or "Yesterday, 11:00 PM"
  let name: String
  let clock: ClockTime
  /// "Yesterday". Nil for today.
  let day: String?
  /// Its time came within the last hour. It stands above the others, also after it was marked.
  let isOfThisHour: Bool
  /// And something of it can be marked. Then the sun stands beside it, and "Now" is said.
  let isNow: Bool
  /// Beside the time in a row: "2 doses", "Taken".
  let note: String
  let took: Press?
  let skip: Press?
  /// Where one of several can be marked.
  let some: String?
  /// What became of a press, and all that has to be said about it.
  let lines: [String]
  /// A tick stands beside the first line: it is saved.
  let isSaved: Bool
  let undo: Press?
  /// Of what isn't for sure yet.
  let isWaiting: Bool
  /// How many can be marked.
  let open: Int

  var said: String { "\(isNow ? "\(Words.phoneUiNow), " : "")\(name), \(note)" }

  fileprivate init(
    _ time: GlanceDoses.DoseTime, _ pressed: Pressed?, writtenAt: Date, sending: Set<GlanceID>,
    now: WallTime, clock: ClockWords
  ) {
    at = time.at
    self.clock = clock.time(time.at)
    let text = self.clock.text
    day = time.at.day < now.day ? Words.phoneUiYesterday : nil
    name = time.at.day < now.day ? Words.watchDosesYesterday(time: text) : text
    isOfThisHour = time.at <= now && now.minutes - time.at.minutes < GlanceLimits.nowMinutes

    // The list can be older than the press. Then what was pressed is not open any more, unless it
    // surely wasn't saved.
    let isOlder = pressed.map { writtenAt <= $0.mark.action.tappedAt.date } ?? false
    let isOpenAgain = pressed?.mark.went == .refused
    let open =
      isOlder && !isOpenAgain
      ? time.open.filter { pressed?.ids.contains($0) != true } : time.open

    var lines: [String] = []
    var canMark = !open.isEmpty
    var canUndo = false
    var isSaved = false
    if let pressed {
      let isSending = { (one: WatchActions.One) in sending.contains(one.action.id) }
      switch (pressed.undo, pressed.undo?.went) {
      case (.some(let undo), .none):
        canMark = false
        lines =
          isSending(undo)
          ? [Words.formSaving]
          : [Words.watchUndoWaiting, Words.watchUndoUntil(state: pressed.word)]
      case (.some, .already), (.some, .partly): lines = [Words.watchUndoChanged]
      case (.some, .unknown): lines = [Words.watchUndoUnsure]
      case (.some, .refused):
        lines = [Words.dosesFailed]
        canUndo = pressed.mark.canUndo
      default:
        switch pressed.mark.went {
        case nil:
          canMark = false
          canUndo = true
          lines =
            isSending(pressed.mark)
            ? [Words.formSaving] : [Words.watchWaiting, Words.watchWaitingKept]
        case .saved:
          isSaved = true
          canUndo = pressed.mark.canUndo
          lines = [pressed.word]
        case .already:
          lines = [Words.watchDosesAlready]
          if !isOlder, let said = Self.word(for: time) { lines.append(said) }
        case .partly:
          canUndo = pressed.mark.canUndo
          lines = [Words.watchDosesPartly(time: text)]
        case .refused: lines = [Words.dosesFailed]
        case .unknown: lines = [Words.watchDosesUnsure]
        }
      }
    }
    let isWaiting = pressed?.isWaiting ?? false
    isNow = isOfThisHour && !open.isEmpty && !isWaiting
    if lines.isEmpty, open.isEmpty { lines = [Self.word(for: time) ?? Self.marked(time)] }

    self.lines = lines
    self.isSaved = isSaved || (pressed == nil && open.isEmpty)
    self.isWaiting = isWaiting
    self.open = canMark ? open.count : 0
    if isWaiting {
      note = Words.widgetWaitingShort
    } else if !open.isEmpty {
      note =
        time.at <= now
        ? Words.phoneHomeTimeToMark(count: open.count) : DoseWords.doses(in: open.count)
    } else if let pressed, pressed.mark.went == .saved, isOlder {
      note = pressed.word
    } else {
      note = Self.word(for: time) ?? Self.marked(time)
    }

    let count = open.count
    let press = { (label: String, state: GlanceAction.State) in
      Press(
        label: label, said: Words.watchDosesButton(button: label, time: text),
        what: .mark(at: time.at, medicationIds: open, state: state))
    }
    took =
      canMark
      ? press(count == 1 ? Words.phoneDayTook : Words.watchDosesTookAll(count: count), .taken)
      : nil
    skip =
      canMark
      ? press(count == 1 ? Words.phoneDaySkip : Words.watchDosesSkippedAll(count: count), .skipped)
      : nil
    some = canMark && count > 1 ? Words.watchDosesSome : nil
    undo =
      canUndo
      ? pressed.map {
        Press(
          label: Words.actionUndo,
          said: Words.watchDosesButton(button: Words.actionUndo, time: text),
          what: .undo(of: $0.mark.action.id))
      } : nil
  }

  /// Nil if they don't all say the same, or nobody knows what they say.
  private static func word(for time: GlanceDoses.DoseTime) -> String? {
    switch time.said {
    case .taken: return Words.dosesTaken
    case .skipped: return Words.dosesSkipped
    case .mixed, nil: return nil
    }
  }
  private static func marked(_ time: GlanceDoses.DoseTime) -> String {
    Words.phoneHomeTimeMarked(count: time.all)
  }
}

/// Something that wasn't saved, of a time that isn't in the list any more.
struct WatchNews: Equatable, Identifiable {
  let id: GlanceID
  let words: String
}

struct DosesPage: Equatable {
  /// Above everything else: why there is no list, or that nothing is left.
  let lines: [String]
  /// The time that is now.
  let top: DoseBlock?
  let rows: [DoseBlock]
  /// "As of 9:10 AM"
  let asOf: String?
  let news: [WatchNews]
  /// Of the first page.
  let brief: WatchBrief

  var all: [DoseBlock] { (top.map { [$0] } ?? []) + rows }

  private init(
    lines: [String], top: DoseBlock? = nil, rows: [DoseBlock] = [], asOf: String? = nil,
    news: [WatchNews], brief: WatchBrief
  ) {
    self.lines = lines
    self.top = top
    self.rows = rows
    self.asOf = asOf
    self.news = news
    self.brief = brief
  }

  /// `sending`: what is on its way to the phone this moment.
  init(_ watch: WatchNow, sending: Set<GlanceID> = [], _ here: Here) {
    guard watch.kept.hasDoses else {
      self.init(
        lines: [Words.watchDosesOff, Words.watchDosesHow],
        news: Self.news(of: watch, shown: [], here.clock), brief: WatchBrief(Words.watchNotHere))
      return
    }
    guard case .file(let doses) = watch.doses, doses.isUpToDate(here.now, in: here.zone) else {
      self.init(
        lines: [Words.watchDosesOld], news: Self.news(of: watch, shown: [], here.clock),
        brief: WatchBrief(Words.watchNotUpToDate))
      return
    }
    let now = WallTime(here.now, in: here.zone)
    let blocks = Self.times(of: doses, watch.actions, now).map { time in
      DoseBlock(
        time, Pressed(time.at, in: watch.actions), writtenAt: doses.writtenAt.date,
        sending: sending, now: now, clock: here.clock)
    }
    // One that is open comes before one that was just marked.
    let ofNow = blocks.filter(\.isOfThisHour)
    let top = ofNow.first { $0.open > 0 } ?? ofNow.last
    let waiting = blocks.filter(\.isWaiting).count
    let open = blocks.reduce(0) { $0 + $1.open }
    var lines: [String] = []
    if blocks.allSatisfy({ $0.day != nil }) {
      lines = [doses.hasTimes ? Words.phoneHomeNoTimes : Words.watchDosesSetTimes]
    } else if open == 0 && waiting == 0 {
      lines = [Words.dosesHomeNone]
    }
    self.init(
      lines: lines, top: top, rows: blocks.filter { $0.at != top?.at },
      asOf: Words.watchDosesAsOf(
        time: here.clock.time(WallTime(doses.writtenAt.date, in: here.zone)).text),
      news: Self.news(of: watch, shown: Set(blocks.map(\.at)), here.clock),
      brief: WatchBrief(blocks, now: now))
  }

  /// What is still open of yesterday until 4:00 AM, all of today, and what was marked here since.
  private static func times(
    of doses: GlanceDoses, _ actions: [WatchActions.One], _ now: WallTime
  ) -> [GlanceDoses.DoseTime] {
    var times = doses.toShow(now)
    for one in actions {
      guard case .mark(let at, let ids, _) = one.action.what, at.day >= now.firstOpenDay,
        at.day <= now.day, !times.contains(where: { $0.at == at }), Pressed(at, in: actions) != nil
      else { continue }
      times.append(
        doses.times.first { $0.at == at }
          ?? GlanceDoses.DoseTime(at: at, all: ids.count, open: [], said: nil))
    }
    return times.sorted { $0.at < $1.at }
  }

  private static func news(
    of watch: WatchNow, shown: Set<WallTime>, _ clock: ClockWords
  ) -> [WatchNews] {
    let all = watch.actions
    var times: [GlanceID: WallTime] = [:]
    for one in all {
      if case .mark(let at, _, _) = one.action.what { times[one.action.id] = at }
    }
    let old = watch.old.compactMap { one -> WatchNews? in
      let words: String
      switch one.kind {
      case .checkIn: return nil
      case .undo: words = one.went == .unknown ? Words.watchUndoUnsure : Words.watchUndoChanged
      case .mark:
        switch one.went {
        // Nobody knows any more here which time it was.
        case .unknown, .partly: words = Words.watchDosesUnsure
        case .already: words = Words.watchDosesAlready
        case .refused, .saved: words = Words.watchDosesNotSent
        }
      }
      return WatchNews(id: one.id, words: words)
    }
    return old
      + all.compactMap { one in
        guard let went = one.went, went != .saved, !one.isSeen else { return nil }
        let words: String
        switch one.action.what {
        case .checkIn: return nil
        case .mark(let at, _, _):
          if shown.contains(at) { return nil }
          switch went {
          case .unknown: words = Words.watchDosesUnsure
          case .already: words = Words.watchDosesAlready
          case .partly: words = Words.watchDosesPartly(time: clock.time(at).text)
          // There is nothing left here to try again.
          case .refused, .saved: words = Words.watchDosesNotSent
          }
        case .undo(let of):
          if let at = times[of], shown.contains(at) { return nil }
          words = went == .unknown ? Words.watchUndoUnsure : Words.watchUndoChanged
        }
        return WatchNews(id: one.action.id, words: words)
      }
  }
}

/// The second line of "Doses" on the first page.
struct WatchBrief: Equatable {
  let words: String
  /// The sun stands beside it, and it begins with "Now".
  let isNow: Bool

  init(_ words: String, isNow: Bool = false) {
    self.words = words
    self.isNow = isNow
  }

  fileprivate init(_ blocks: [DoseBlock], now: WallTime) {
    let waiting = blocks.filter(\.isWaiting).count
    let open = blocks.filter { $0.open > 0 }
    if let one = open.first(where: \.isNow) {
      self.init(Words.watchNowLine(count: one.open), isNow: true)
    } else if waiting > 0 {
      self.init(
        waiting == 1 ? Words.widgetWaitingOne : Words.widgetWaitingMany(count: waiting))
    } else if let next = open.first(where: { $0.at > now }) {
      self.init(
        Words.watchNextLine(time: next.clock.text, doses: DoseWords.doses(in: next.open)))
    } else if !open.isEmpty {
      self.init(Words.phoneHomeTimeToMark(count: open.reduce(0) { $0 + $1.open }))
    } else {
      let hasToday = blocks.contains { $0.day == nil }
      self.init(hasToday ? Words.dosesHomeNone : Words.phoneHomeNoTimes)
    }
  }
}

// ---- Check-in ----

/// The three questions, in the order of the phone.
enum CheckInQuestion: Int, CaseIterable {
  case pain, mental, energy

  var title: String {
    switch self {
    case .pain: return Words.journalPain
    case .mental: return Words.journalMental
    case .energy: return Words.journalEnergy
    }
  }
  /// There is no 0 for mood and energy.
  var scores: ClosedRange<Int> { self == .pain ? 0...10 : 1...10 }

  /// "0: No pain" and "10: Worst pain imaginable"
  var ends: [String] {
    let words: [String]
    switch self {
    case .pain: words = [Words.journalPainLow, Words.journalPainHigh]
    case .mental: words = [Words.journalMentalLow, Words.journalMentalHigh]
    case .energy: words = [Words.journalEnergyLow, Words.journalEnergyHigh]
    }
    return zip([scores.lowerBound, scores.upperBound], words).map {
      Words.phoneUiEnd(score: $0, words: $1)
    }
  }
  /// "1 of 3"
  var place: String { Words.watchCheckInAt(at: rawValue + 1, all: Self.allCases.count) }

  /// "Pain, 3 of 10". The first and the last one say what they mean too.
  func said(_ score: Int) -> String {
    let cell = Words.watchCheckInCell(question: title, score: score)
    if score == scores.lowerBound { return "\(cell). \(ends[0])" }
    return score == scores.upperBound ? "\(cell). \(ends[1])" : cell
  }
}

extension WatchAnswers {
  init(turn: GlanceID, _ here: Here) {
    self.init(
      v: VersionOne(), turn: turn, startedAt: WallTime(here.now, in: here.zone), pain: nil,
      mental: nil, energy: nil, step: 0)
  }

  /// Nil once all three were asked.
  var question: CheckInQuestion? { CheckInQuestion(rawValue: step) }

  subscript(_ question: CheckInQuestion) -> Int? {
    get {
      switch question {
      case .pain: return pain
      case .mental: return mental
      case .energy: return energy
      }
    }
    set {
      switch question {
      case .pain: pain = newValue
      case .mental: mental = newValue
      case .energy: energy = newValue
      }
    }
  }

  /// A press marks it and goes on. Nil skips the question.
  mutating func answer(_ score: Int?) {
    guard let question else { return }
    self[question] = score
    step += 1
  }
  mutating func back() { step = max(0, step - 1) }

  /// Nil as long as nothing is answered: then it can't be saved.
  var what: GlanceAction.What? {
    guard pain != nil || mental != nil || energy != nil else { return nil }
    return .checkIn(pain: pain, mental: mental, energy: energy)
  }

  var summary: [String] {
    CheckInQuestion.allCases.map { question in
      self[question].map {
        Words.watchCheckInAnswered(question: question.title, score: $0)
      } ?? Words.watchCheckInNotAnswered(question: question.title)
    }
  }
}

/// What became of the last check-in of this watch, until they have read it.
struct CheckInResult: Equatable {
  let id: GlanceID
  let lines: [String]
  let isSaved: Bool
  /// Its answers, if it can be saved again.
  let again: GlanceAction.What?

  /// Nil: a new one can begin. One that waits, and that they have seen, stands in the way of nothing.
  /// Of one that is older than 7 days, the answers are gone.
  init?(
    _ all: [WatchActions.One], old: [WatchActions.Old] = [], sending: Set<GlanceID> = []
  ) {
    let last = all.filter { one in
      if case .checkIn = one.action.what { return !one.isSeen }
      return false
    }.max { $0.action.n < $1.action.n }
    guard let last else {
      guard let one = old.last(where: { $0.kind == .checkIn }) else { return nil }
      id = one.id
      isSaved = false
      again = nil
      switch one.went {
      case .already: lines = [Words.watchCheckInAlready]
      case .refused, .saved: lines = [Words.watchDosesNotSent]
      case .partly, .unknown: lines = [Words.watchCheckInUnsure]
      }
      return
    }
    id = last.action.id
    isSaved = last.went == .saved
    again = last.went == .refused ? last.action.what : nil
    switch last.went {
    case nil:
      lines =
        sending.contains(last.action.id)
        ? [Words.formSaving] : [Words.watchWaiting, Words.watchWaitingKept]
    case .saved: lines = [Words.checkinSaved]
    case .already: lines = [Words.watchCheckInAlready]
    case .refused: lines = [Words.checkinFailed]
    case .partly, .unknown: lines = [Words.watchCheckInUnsure]
    }
  }
}

// ---- Emergency card ----

enum CardPage: Equatable {
  /// Why it isn't here, and what to do.
  case words([String])
  /// `isCopy`: the card may have changed since.
  case card(WatchCard, isCopy: Bool)

  init(_ watch: WatchNow, now: Date) {
    if case .file(let file) = watch.card {
      let age = now.timeIntervalSince(watch.kept.takenAt.date)
      self = .card(
        file.card,
        isCopy: watch.kept.newestCard != file.card.updatedAt || age < 0
          || age > WatchStore.freshHours * 3600)
      return
    }
    self = .words(
      watch.kept.card == .none
        ? [Words.watchCardNoCard, Words.watchCardSideButton]
        : [Words.watchCardNone, Words.watchCardHow, Words.watchCardSideButton])
  }

  /// The address that calls. Nil if there is nothing to dial in it.
  static func call(_ phone: String) -> URL? {
    let digits = phone.unicodeScalars.filter { ("0"..."9").contains($0) || $0 == "+" }
    return digits.isEmpty ? nil : URL(string: "tel:\(String(String.UnicodeScalarView(digits)))")
  }
}

// ---- Watch face ----

extension DoseWords {
  /// A face shows a time, or only whose it is. A sentence about the day has no room there.
  var onFace: DoseWords {
    if case .words = lead { return .hiddenOutside }
    return self
  }
}

extension KeptForWidgets {
  /// The face has the same words as the widget of the iPhone, and knows nothing of what waits.
  init(face: Found<ForWatch.Face>) {
    switch face {
    case .nothing: self.init(glance: .nothing)
    case .unreadable: self.init(glance: .unreadable)
    case .file(let face):
      self.init(
        glance: .file(
          Glance(
            v: VersionOne(), turn: face.turn, writtenAt: face.writtenAt,
            freshUntil: face.freshUntil, timeZone: face.timeZone,
            nextDose: GlanceTimes(hasTimes: face.hasTimes, times: face.times), checkIn: nil,
            allergies: nil)))
    }
  }

  init(faceIn folder: URL?) { self.init(face: GlanceFolder.find("face", in: folder)) }
}
