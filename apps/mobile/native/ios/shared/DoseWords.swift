// What the next dose says on a widget of the iPhone and on a watch face: section 5.2, 5.4 and 5.8 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md. The views only draw it.
//
// Which time it is comes from `ShownDose`. Nothing here calls a dose late, and a sun stands only beside
// the word "Now".

import Foundation

/// What a widget has to know of the device, asked anew for each drawing.
struct Here {
  let now: Date
  let zone: TimeZone
  let clock: ClockWords

  init(now: Date = Date(), zone: TimeZone = .current, clock: ClockWords = ClockWords()) {
    self.now = now
    self.zone = zone
    self.clock = clock
  }
}

/// A time as people there write it: "1:00 PM", or "13:00".
struct ClockTime: Equatable {
  /// It never breaks between the digits and "PM".
  let text: String
  /// "1:00"
  let digits: String
  /// "PM". Nil where a day has 24 hours.
  let period: String?

  init(_ text: String) {
    // Some systems put a narrow space there, which not every font has.
    let parts = text.split(whereSeparator: \.isWhitespace).map(String.init)
    self.text = parts.joined(separator: "\u{a0}")
    digits = parts.first ?? text
    period = parts.count > 1 ? parts.dropFirst().joined(separator: "\u{a0}") : nil
  }
}

/// Writes times in English as in the country that the device is set to. As `here` in
/// src/widgets/here.ts and `localeOf` in packages/domain.
struct ClockWords {
  private let writer: DateFormatter

  init(region: String? = Locale.current.region?.identifier) {
    let wanted = region.map { "en_\($0)" }
    let known = Locale.availableIdentifiers.first { $0 == wanted }
    writer = DateFormatter()
    // A country without an English of its own: 24 hours.
    writer.locale = Locale(identifier: known ?? "en_GB")
    writer.timeZone = TimeZone(secondsFromGMT: 0)
    writer.dateStyle = .none
    writer.timeStyle = .short
  }

  func time(_ at: WallTime) -> ClockTime {
    ClockTime(writer.string(from: Date(timeIntervalSince1970: Double(at.minuteOfDay) * 60)))
  }
}

/// What a widget shows when it has little room or large letters. The time is always in it.
struct DoseLayout: Equatable {
  enum Above: Equatable { case label, waiting, nothing }
  enum Below: Equatable { case note, waiting, nothing }
  let above: Above
  let below: Below
  /// How large all of it is, compared with the letters that the person wants.
  let scale: Double
}

struct DoseWords: Equatable {
  enum Lead: Equatable {
    case words(String)
    case time(ClockTime)
  }

  /// Above: "Next dose", or the name of a day.
  let label: String
  /// The sun stands beside the label, which is then "Now".
  let isNow: Bool
  let lead: Lead
  /// Below the time. Nil if there is nothing to say there.
  let note: String?
  /// For a screen reader. It always has everything, also what has no room.
  let said: String
  /// The one line above the clock of the iPhone.
  let line: String
  /// For the wide one. Nil if there is nothing of today to show.
  let day: DayLine?
  /// The time is pressed already, and not saved. It never stands without a word for that, or it would
  /// ask for it again.
  let isWaiting: Bool
  /// The time is not one of today. It never stands without its day.
  let isOfAnotherDay: Bool

  private init(
    label: String, isNow: Bool = false, lead: Lead, note: String? = nil, said: String,
    line: String = Words.appName, day: DayLine? = nil,
    isWaiting: Bool = false, isOfAnotherDay: Bool = false
  ) {
    self.label = label
    self.isNow = isNow
    self.lead = lead
    self.note = note
    self.said = said
    self.line = line
    self.day = day
    self.isWaiting = isWaiting
    self.isOfAnotherDay = isOfAnotherDay
  }

  private static func sentence(_ words: String, said: String, day: DayLine? = nil) -> DoseWords {
    DoseWords(label: Words.phoneUiToday, lead: .words(words), said: said, day: day)
  }

  /// From all of it down to the least that still says the truth. A view takes the first that has room.
  /// The last one is drawn in any case, as small as it has to be.
  var layouts: [DoseLayout] {
    let smaller = [1, 0.8, 0.6, 0.45]
    func all(
      _ above: DoseLayout.Above, _ below: DoseLayout.Below, _ scales: [Double]
    ) -> [DoseLayout] {
      scales.map { DoseLayout(above: above, below: below, scale: $0) }
    }
    guard case .time = lead else {
      // The sentence says all of it.
      return all(.label, .nothing, [1]) + all(.nothing, .nothing, smaller)
    }
    if isWaiting {
      return all(.label, .note, [1, 0.8, 0.6])
        + (isOfAnotherDay ? all(.label, .waiting, smaller) : all(.waiting, .nothing, smaller))
    }
    return all(.label, .note, [1]) + all(.label, .nothing, smaller)
      + (isOfAnotherDay ? [] : all(.nothing, .nothing, smaller))
  }

  /// Nobody is signed in, or the app was never opened.
  static let start = sentence(Words.widgetStart, said: Words.widgetStart)
  /// Says nothing about health, not even that the person takes something.
  static let hidden = sentence(Words.widgetDosePrivate, said: Words.widgetSaidPrivate)
  static let old = sentence(Words.widgetOld, said: Words.widgetSaidOld)
  /// The same on a lock screen and a watch face, which say whose widget it is.
  static let hiddenOutside = DoseWords(
    label: Words.appName, lead: .words(Words.widgetDosePrivate), said: Words.widgetSaidPrivate)

  /// On a lock screen and a watch face there is no room to explain, so these all look the same.
  var outside: DoseWords {
    self == .start || self == .hidden || self == .old ? .hiddenOutside : self
  }

  init(_ kept: KeptForWidgets, _ here: Here) {
    switch kept.glance {
    case .nothing: self = .start
    case .unreadable: self = .hidden
    case .file(let glance):
      guard let doses = glance.nextDose, let waiting = kept.waitingTimes(of: glance.turn) else {
        self = .hidden
        return
      }
      guard glance.isUpToDate(here.now, in: here.zone) else {
        self = .old
        return
      }
      self = DoseWords.of(doses, waiting: waiting, here)
    }
  }

  /// For times that are up to date.
  static func of(_ kept: GlanceTimes, waiting: [WallTime], _ here: Here) -> DoseWords {
    guard kept.hasTimes else { return sentence(Words.dosesNoTimes, said: Words.dosesNoTimes) }
    let now = WallTime(here.now, in: here.zone)
    let shown = ShownDose(kept.times, now: now, waiting: waiting)
    let day = DayLine(kept.times, now: now, shown: shown, waiting: waiting, clock: here.clock)
    let others = shown.waiting > 0 ? waitingOnes(shown.waiting) : nil
    let still = shown.still > 0 ? shown.still : nil

    guard let time = shown.time else {
      if let others { return sentence(others, said: "\(others).", day: day) }
      let words: String
      if let still {
        words = Words.dosesHomeLeft(count: still)
      } else {
        // If there was something today, "No dose times" would be wrong.
        words = shown.today.all == 0 ? Words.phoneHomeNoTimes : Words.dosesHomeNone
      }
      return sentence(words, said: words, day: day)
    }

    let clock = here.clock.time(time.at)
    let count = doses(in: time.open > 0 ? time.open : time.all)
    let saidOthers = others.map { "\($0)." }
    let saidStill = still.map { Words.widgetSaidStill(count: $0) }
    let noteStill = still.map { Words.widgetDoseStill(count: $0) }
    func make(
      _ label: String, _ isNow: Bool, _ note: String, _ said: [String?], _ line: String
    ) -> DoseWords {
      DoseWords(
        label: label, isNow: isNow, lead: .time(clock), note: note,
        said: said.compactMap { $0 }.joined(separator: " "), line: line, day: day,
        isWaiting: time.isWaiting, isOfAnotherDay: time.at.day != now.day)
    }

    if time.isWaiting {
      return make(
        nameOfDay(time.at.day - now.day), false, Words.widgetWaiting,
        [Words.widgetSaidWaiting(time: clock.text), saidOthers], Words.appName)
    }
    switch shown.kind {
    case .now:
      return make(
        Words.phoneUiNow, true, others ?? Words.phoneHomeTimeToMark(count: time.open),
        [Words.widgetSaidNow(time: clock.text, count: time.open), saidOthers],
        Words.widgetLineNow(time: clock.text))
    case .tomorrow:
      let isDone = others == nil && still == nil
      let said =
        isDone
        ? Words.widgetSaidDone(time: clock.text)
        : Words.widgetSaidTime(time: Words.widgetTomorrowAt(time: clock.text), words: count)
      return make(
        Words.phoneUiTomorrow, false,
        others ?? noteStill ?? Words.widgetDoseDone,
        [said, saidStill, saidOthers], Words.widgetLineTomorrow(time: clock.text))
    case .next, .nothing:
      return make(
        Words.widgetDose, false, others ?? noteStill ?? count,
        [Words.widgetSaidNext(time: clock.text, doses: count), saidStill, saidOthers],
        Words.widgetLineNext(time: clock.text))
    }
  }

  static func doses(in count: Int) -> String {
    count == 1 ? Words.widgetDoseOne : Words.widgetDoseMany(count: count)
  }
  private static func waitingOnes(_ count: Int) -> String {
    count == 1 ? Words.widgetWaitingOne : Words.widgetWaitingMany(count: count)
  }
  /// Just after midnight, a time that waits can be one of yesterday.
  private static func nameOfDay(_ fromToday: Int) -> String {
    if fromToday < 0 { return Words.phoneUiYesterday }
    return fromToday > 0 ? Words.phoneUiTomorrow : Words.phoneUiToday
  }
}

/// All of today from left to right, as on Home.
struct DayLine: Equatable {
  enum When: Equatable { case past, now, next }
  struct Place: Equatable {
    /// A time, or how many that have no place of their own.
    let name: String
    /// True for a name that may take two lines. A time never does.
    let isSeveral: Bool
    /// "2 marked". Nil for several.
    let words: String?
    /// A filled point.
    let isMarked: Bool
    let when: When
  }

  /// "2 of 4 marked"
  let marked: String
  let places: [Place]
  /// The first time of tomorrow, once nothing of today is ahead. It ends the line.
  let tomorrow: Place?
  let said: String

  /// Nil if there is nothing today, or if the time that is shown is still one of yesterday.
  init?(
    _ times: [GlanceTime], now: WallTime, shown: ShownDose, waiting: [WallTime], clock: ClockWords
  ) {
    let ofToday = times.filter { $0.at.day == now.day }.sorted { $0.at < $1.at }
    if ofToday.isEmpty { return nil }
    if let time = shown.time, time.at.day < now.day { return nil }

    var said = [Words.widgetSaidDay(count: shown.today.marked, all: shown.today.all)]
    var places: [Place] = []
    var hasSun = false
    for time in ofToday {
      let isWaiting = waiting.contains(time.at)
      // One that waits is not for sure, so the sun doesn't stand on it.
      let isNow = shown.kind == .now && time.at == shown.time?.at && !isWaiting
      let when: When = isNow ? .now : time.at <= now ? .past : .next
      let isMarked = time.open == 0 && !isWaiting
      let name = clock.time(time.at).text
      let words = Self.words(for: time, isWaiting: isWaiting, when: when)
      places.append(
        Place(name: name, isSeveral: false, words: words, isMarked: isMarked, when: when))
      if when != .past && !hasSun {
        hasSun = true
        said.append(Words.widgetSaidIsNow)
      }
      said.append(
        isWaiting
          ? Words.widgetSaidWaiting(time: name) : Words.widgetSaidTime(time: name, words: words))
    }

    var tomorrow: Place?
    if shown.kind == .tomorrow, let time = shown.time {
      let name = clock.time(time.at).text
      let at = Words.widgetTomorrowAt(time: name)
      let count = DoseWords.doses(in: time.open > 0 ? time.open : time.all)
      said.append(Words.widgetSaidTime(time: at, words: count))
      tomorrow = Place(
        name: name, isSeveral: false, words: Words.phoneUiTomorrow, isMarked: false, when: .next)
    }
    self.tomorrow = tomorrow
    marked = Words.phoneHomeMarked(count: shown.today.marked, all: shown.today.all)
    self.places = places
    self.said = said.joined(separator: " ")
  }

  private static func words(for time: GlanceTime, isWaiting: Bool, when: When) -> String {
    if isWaiting { return Words.widgetWaitingShort }
    if time.open == 0 { return Words.phoneHomeTimeMarked(count: time.all) }
    return when == .next
      ? DoseWords.doses(in: time.open) : Words.phoneHomeTimeToMark(count: time.open)
  }

  /// With at most so many places, from 3 on, and one of them for tomorrow. The first ones that are over become one, and so do the
  /// last ones if there are still too many. As `placesIn` in src/widgets/dose.ts.
  func places(atMost most: Int) -> [Place] {
    guard let tomorrow else { return ofToday(atMost: most) }
    return ofToday(atMost: most - 1) + [tomorrow]
  }
  /// The sun stands before this one. Nil if it stands on a time, or if today has nothing ahead.
  func sun(in places: [Place]) -> Int? {
    guard tomorrow == nil, let next = places.firstIndex(where: { $0.when != .past }) else {
      return nil
    }
    return places[next].when == .next ? next : nil
  }
  private func ofToday(atMost most: Int) -> [Place] {
    if places.count <= most { return places }
    let over = places.firstIndex { $0.when != .past } ?? places.count
    let early = over < 2 ? 0 : min(over, places.count - (most - 1))
    let rest = places.dropFirst(early)
    let room = most - (early > 0 ? 1 : 0)
    let own = rest.count <= room ? rest : rest.prefix(room - 1)
    let late = rest.dropFirst(own.count)
    var all = Array(own)
    if early > 0 {
      let name = Words.phoneHomeEarlier(count: early)
      all.insert(Self.several(places.prefix(early), name, .past), at: 0)
    }
    if !late.isEmpty {
      all.append(Self.several(late, Words.phoneHomeTimeLater(count: late.count), .next))
    }
    return all
  }

  private static func several(_ some: ArraySlice<Place>, _ name: String, _ when: When) -> Place {
    Place(
      name: name, isSeveral: true, words: nil, isMarked: some.allSatisfy(\.isMarked), when: when)
  }
}
