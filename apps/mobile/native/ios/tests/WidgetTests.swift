// What the widgets of the iPhone say, and when they change. The cases are those of
// apps/mobile/tests/glance-widgets.test.tsx, with the words that an iPhone has.

import Foundation
import XCTest

@testable import GlanceCore

/// Made-up files, as the app would write them. All are for Madrid, on Monday, 4 January 2027.
private enum Made {
  static let zone = TimeZone(identifier: "Europe/Madrid")!
  static let turn = GlanceID("5f0c1c9e-7a53-4c0e-9d0b-0d6a3f1b2c11")!

  static func wall(_ text: String) -> WallTime {
    // "08:00" is one of that Monday.
    WallTime(text.count == 5 ? "2027-01-04T\(text)" : text)!
  }
  static func here(_ clock: String, _ region: String? = "US", zone: TimeZone = Made.zone) -> Here {
    Here(now: wall(clock).moment(in: Made.zone), zone: zone, clock: ClockWords(region: region))
  }
  static func glance(
    _ times: GlanceTimes? = nil, checkIn: Glance.CheckIn? = nil,
    allergies: Glance.Allergies? = nil
  ) -> Glance {
    Glance(
      v: VersionOne(), turn: turn, writtenAt: Moment("2027-01-04T06:30:00.000Z")!,
      freshUntil: Moment("2027-01-05T06:30:00.000Z")!, timeZone: ZoneName("Europe/Madrid")!,
      nextDose: times, checkIn: checkIn, allergies: allergies)
  }
  static func times(_ all: [(String, Int, Int)]) -> GlanceTimes {
    GlanceTimes(
      hasTimes: true, times: all.map { GlanceTime(at: wall($0.0), all: $0.1, open: $0.2) })
  }
  static func waiting(_ times: [String], of turn: GlanceID = turn) -> Found<GlanceWaiting> {
    .file(
      GlanceWaiting(
        v: VersionOne(), turn: turn,
        times: times.map { GlanceWaiting.Waiting(at: wall($0), actionId: GlanceID()) }))
  }
  static func allergies(_ names: [String]?, _ count: Int) -> Glance.Allergies {
    Glance.Allergies(
      names: names, count: count, updatedInWords: "28 December 2026",
      updatedShort: "28 Dec 2026", until: Moment("2027-02-03T06:30:00.000Z")!)
  }

  static func says(
    _ all: [(String, Int, Int)], at clock: String, waiting waits: [String] = [],
    region: String? = "US"
  ) -> DoseWords {
    DoseWords(
      KeptForWidgets(glance: .file(glance(times(all))), waiting: waiting(waits)),
      here(clock, region))
  }
}

extension DoseWords {
  /// What can be seen on the small one, line by line.
  fileprivate var seen: [String] {
    let middle: String
    switch lead {
    case .words(let words): middle = words
    case .time(let time): middle = time.text
    }
    return [isNow ? "(o) \(label)" : label, middle] + (note.map { [$0] } ?? [])
  }
}

private let one = "1:00\u{a0}PM"
private let eight = "8:00\u{a0}AM"
private let nine = "9:00\u{a0}PM"

final class TheNextDose: XCTestCase {
  private let day = [
    ("08:00", 2, 0), ("13:00", 2, 2), ("21:00", 1, 1), ("2027-01-05T08:00", 2, 2),
  ]

  func testTheNextOneOfToday() {
    let says = Made.says(day, at: "10:00")
    XCTAssertEqual(says.seen, ["Next dose", one, "2 doses"])
    XCTAssertEqual(says.said, "Next dose at \(one), 2 doses.")
    XCTAssertEqual(says.line, "Next dose \(one)")
  }

  func testNowHasItsSunForAnHour() {
    for clock in ["13:00", "13:59"] {
      let says = Made.says(day, at: clock)
      XCTAssertEqual(says.seen, ["(o) Now", one, "2 to mark"])
      XCTAssertEqual(says.said, "Now: \(one), 2 to mark.")
      XCTAssertEqual(says.line, "Now: \(one)")
    }
    let later = Made.says(day, at: "14:00")
    XCTAssertEqual(later.seen, ["Next dose", nine, "2 still to mark"])
    XCTAssertEqual(later.said, "Next dose at \(nine), 1 dose. 2 still to mark today.")
  }

  func testDoneForTodayIsNoPraise() {
    let done = [("08:00", 2, 0), ("2027-01-05T08:00", 2, 2)]
    let says = Made.says(done, at: "10:00")
    XCTAssertEqual(says.seen, ["Tomorrow", eight, "Nothing left today"])
    XCTAssertEqual(says.said, "Nothing left to mark today. Next dose tomorrow at \(eight).")
    XCTAssertEqual(says.line, "Tomorrow \(eight)")
  }

  func testOnlyTomorrowIsLeftAndSomethingIsUnmarked() {
    let says = Made.says([("08:00", 2, 1), ("2027-01-05T08:00", 2, 2)], at: "10:00")
    XCTAssertEqual(says.seen, ["Tomorrow", eight, "1 still to mark"])
    XCTAssertEqual(says.said, "Tomorrow, \(eight), 2 doses. 1 still to mark today.")
    XCTAssertFalse(says.said.contains("Nothing left"))
  }

  func testNothingTodayOrTomorrow() {
    XCTAssertEqual(
      Made.says([("2027-01-06T08:00", 1, 1)], at: "10:00").seen, ["Today", "No dose times today."])
    // There were some, so "No dose times" would be wrong.
    XCTAssertEqual(
      Made.says([("08:00", 1, 0)], at: "10:00").seen, ["Today", "Nothing left to mark today."])
    XCTAssertEqual(
      Made.says([("08:00", 1, 1)], at: "10:00").seen, ["Today", "1 still to mark today."])
  }

  func testNoDoseTimesInTheRecords() {
    let kept = KeptForWidgets(glance: .file(Made.glance(GlanceTimes(hasTimes: false, times: []))))
    XCTAssertEqual(DoseWords(kept, Made.here("10:00")).seen, ["Today", "No dose times yet."])
  }

  func testOneThatWaitsIsNeitherOpenNorMarked() {
    let shown = Made.says(day, at: "13:10", waiting: ["13:00"])
    XCTAssertEqual(shown.seen, ["Today", one, "Waiting to be saved"])
    XCTAssertEqual(shown.said, "\(one), waiting to be saved.")
    XCTAssertEqual(shown.line, Words.appName)

    let other = Made.says(day, at: "14:10", waiting: ["13:00"])
    XCTAssertEqual(other.seen, ["Next dose", nine, "1 waiting to be saved"])
    XCTAssertEqual(other.said, "Next dose at \(nine), 1 dose. 1 waiting to be saved.")
    let two = Made.says(day, at: "14:10", waiting: ["08:00", "13:00"])
    XCTAssertEqual(two.seen.last, "2 waiting to be saved")
  }

  func testWhatWaitsIsNotDone() {
    let day = [("08:00", 1, 1), ("2027-01-05T08:00", 1, 1)]
    let says = Made.says(day, at: "10:00", waiting: ["08:00"])
    XCTAssertEqual(says.seen, ["Tomorrow", eight, "1 waiting to be saved"])
    XCTAssertEqual(says.said, "Tomorrow, \(eight), 1 dose. 1 waiting to be saved.")
    XCTAssertEqual(
      Made.says([("08:00", 1, 1)], at: "10:00", waiting: ["08:00"]).seen,
      ["Today", "1 waiting to be saved"])
  }

  func testJustAfterMidnightItCanBeOneOfYesterday() {
    let late = [("23:30", 1, 1), ("2027-01-05T08:00", 1, 1)]
    let says = Made.says(late, at: "2027-01-05T00:10")
    XCTAssertEqual(says.seen, ["(o) Now", "11:30\u{a0}PM", "1 to mark"])
    XCTAssertNil(says.day)
    let waits = Made.says(late, at: "2027-01-05T00:10", waiting: ["23:30"])
    XCTAssertEqual(waits.seen, ["Yesterday", "11:30\u{a0}PM", "Waiting to be saved"])
  }

  func testTheClockIsThatOfTheCountry() {
    XCTAssertEqual(Made.says(day, at: "10:00", region: "GB").seen[1], "13:00")
    // No English of its own, or no country at all: 24 hours, as in the app.
    XCTAssertEqual(Made.says(day, at: "10:00", region: "ES").seen[1], "13:00")
    XCTAssertEqual(Made.says(day, at: "10:00", region: nil).seen[1], "13:00")
    let american = ClockTime("1:00\u{202f}PM")
    XCTAssertEqual([american.text, american.digits, american.period], [one, "1:00", "PM"])
    XCTAssertNil(ClockTime("13:00").period)
  }
}

final class WhatABystanderSees: XCTestCase {
  private let times = Made.times([("13:00", 2, 2)])

  /// Turned off, all of these look the same, whatever is in the records.
  func testWithTheSwitchOffNothingIsSaid() {
    let card = Made.allergies(["Example allergy"], 1)
    let checkIn = Glance.CheckIn(savedAt: Made.wall("07:10"))
    for glance in [Made.glance(), Made.glance(checkIn: checkIn, allergies: card)] {
      let says = DoseWords(KeptForWidgets(glance: .file(glance)), Made.here("10:00"))
      XCTAssertEqual(says, .hidden)
    }
    XCTAssertEqual(DoseWords.hidden.seen, ["Today", "Open to see your day."])
    for words in [DoseWords.start, .hidden, .old, .hiddenOutside] {
      XCTAssertFalse((words.seen + [words.said, words.line]).joined().contains("dose"))
      XCTAssertNil(words.day)
    }
  }

  func testAFileThatCanNotBeReadIsNotANewPhone() {
    let here = Made.here("10:00")
    XCTAssertEqual(DoseWords(KeptForWidgets(glance: .nothing), here), .start)
    XCTAssertEqual(DoseWords(KeptForWidgets(glance: .unreadable), here), .hidden)
    // Then one that waits could look like an open one.
    let kept = KeptForWidgets(glance: .file(Made.glance(times)), waiting: .unreadable)
    XCTAssertEqual(DoseWords(kept, here), .hidden)
  }

  func testWhatWaitsForSomebodyElseIsNotSaid() {
    let kept = KeptForWidgets(
      glance: .file(Made.glance(times)), waiting: Made.waiting(["13:00"], of: GlanceID()))
    XCTAssertEqual(DoseWords(kept, Made.here("13:10")).note, "2 to mark")
  }

  func testTimesGoWhenTheyAreOldOrInAnotherPlace() {
    let kept = KeptForWidgets(glance: .file(Made.glance(times)))
    XCTAssertEqual(DoseWords(kept, Made.here("2027-01-05T07:31")), .old)
    XCTAssertEqual(
      DoseWords(kept, Made.here("10:00", zone: TimeZone(identifier: "America/New_York")!)), .old)
    XCTAssertEqual(DoseWords(kept, Made.here("07:20")), .old)
    XCTAssertEqual(DoseWords.old.seen, ["Today", Words.widgetOld])
  }

  /// With any letters: what is left must still be true.
  func testWithoutRoomItNeverSaysLessThanTheTruth() throws {
    let layoutDay = [("08:00", 2, 0), ("13:00", 2, 2), ("2027-01-05T08:00", 2, 2)]
    let all = { (one: DoseWords) in one.layouts.map { ($0.above, $0.below) } }
    let today = Made.says(layoutDay, at: "10:00")
    let waiting = Made.says(layoutDay, at: "13:10", waiting: ["13:00"])
    let tomorrow = Made.says(layoutDay, at: "23:30")

    XCTAssertFalse(today.isWaiting || today.isOfAnotherDay)
    XCTAssertTrue(all(today).contains { $0 == (.nothing, .nothing) })
    XCTAssertTrue(waiting.isWaiting)
    XCTAssertTrue(all(waiting).allSatisfy { $0 == (.label, .note) || $0 == (.waiting, .nothing) })
    XCTAssertEqual(waiting.note, Words.widgetWaiting)
    XCTAssertTrue(tomorrow.isOfAnotherDay)
    XCTAssertEqual(tomorrow.label, Words.phoneUiTomorrow)
    XCTAssertTrue(all(tomorrow).allSatisfy { $0.0 == .label })
    for words in [today, waiting, tomorrow, .hidden, .old] {
      // All of it comes first, and a label in smaller letters before none at all.
      XCTAssertEqual(words.layouts.first?.above, .label)
      XCTAssertEqual(words.layouts.first?.scale, 1)
      let without = words.layouts.firstIndex { $0.above == .nothing } ?? words.layouts.count
      XCTAssertTrue(words.layouts.dropFirst(without).allSatisfy { $0.above == .nothing })
    }
  }

  /// Just after midnight it is one of yesterday: both words stay.
  func testOneOfYesterdayThatWaits() {
    let late = GlanceTime(at: Made.wall("23:45"), all: 1, open: 1)
    let words = DoseWords.of(
      GlanceTimes(hasTimes: true, times: [late]), waiting: [late.at], Made.here("2027-01-05T00:10"))
    XCTAssertEqual(words.label, Words.phoneUiYesterday)
    XCTAssertTrue(words.layouts.allSatisfy { $0.above == .label && $0.below != .nothing })
  }

  func testOnALockScreenOldLooksLikeTurnedOff() {
    for words in [DoseWords.start, .hidden, .old] {
      XCTAssertEqual(words.outside.seen, [Words.appName, "Open to see your day."])
      XCTAssertEqual(words.outside.said, Words.widgetSaidPrivate)
      XCTAssertEqual(words.outside.line, Words.appName)
    }
    let next = Made.says([("13:00", 2, 2)], at: "10:00")
    XCTAssertEqual(next.outside, next)
  }
}

final class TheLineOfTheDay: XCTestCase {
  private let day = [
    ("08:00", 2, 0), ("13:00", 1, 1), ("21:00", 1, 1), ("2027-01-05T08:00", 1, 1),
  ]
  private func seen(_ places: [DayLine.Place]) -> [String] {
    places.map { place in
      [
        place.isMarked ? "*" : "o", place.when == .now ? "(Now)" : nil, place.name, place.words,
      ].compactMap { $0 }.joined(separator: " ")
    }
  }

  func testBetweenTwoTimes() throws {
    let line = try XCTUnwrap(Made.says(day, at: "10:00").day)
    XCTAssertEqual(line.marked, "2 of 4 marked")
    XCTAssertEqual(
      seen(line.places), ["* \(eight) 2 marked", "o \(one) 1 dose", "o \(nine) 1 dose"])
    XCTAssertEqual(line.places.map(\.when), [.past, .next, .next])
    XCTAssertNil(line.tomorrow)
    XCTAssertEqual(line.sun(in: line.places(atMost: 4)), 1)
    XCTAssertEqual(
      line.said,
      "Today, 2 of 4 marked. \(eight), 2 marked. Now. \(one), 1 dose. \(nine), 1 dose.")
  }

  func testTheSunStandsOnATimeThatIsNow() throws {
    let line = try XCTUnwrap(Made.says(day, at: "13:20").day)
    XCTAssertEqual(
      seen(line.places), ["* \(eight) 2 marked", "o (Now) \(one) 1 to mark", "o \(nine) 1 dose"])
  }

  func testButNotOnOneThatWaits() throws {
    let line = try XCTUnwrap(Made.says(day, at: "13:20", waiting: ["13:00"]).day)
    XCTAssertEqual(seen(line.places)[1], "o \(one) Waiting")
    XCTAssertEqual(line.places.map(\.when), [.past, .past, .next])
    XCTAssertEqual(
      line.said,
      "Today, 2 of 4 marked. \(eight), 2 marked. \(one), waiting to be saved. Now. \(nine), 1 dose."
    )
  }

  func testDoneForTodayEndsWithTomorrow() throws {
    let all = [("08:00", 2, 0), ("13:00", 2, 0), ("2027-01-05T08:00", 1, 1)]
    let line = try XCTUnwrap(Made.says(all, at: "14:30").day)
    XCTAssertEqual(line.marked, "4 of 4 marked")
    XCTAssertEqual(
      seen(line.places(atMost: 4)),
      ["* \(eight) 2 marked", "* \(one) 2 marked", "o \(eight) Tomorrow"])
    XCTAssertNil(line.sun(in: line.places(atMost: 4)))
    XCTAssertTrue(line.said.hasSuffix("Tomorrow, \(eight), 1 dose."))
    XCTAssertFalse(line.said.contains("Now."))
  }

  func testTimesWithoutRoomBecomeOnePlace() throws {
    let many = (6..<14).map { (String(format: "%02d:00", $0), 1, $0 < 10 ? 0 : 1) }
    let line = try XCTUnwrap(Made.says(many, at: "10:30").day)
    XCTAssertEqual(line.places.count, 8)
    XCTAssertEqual(
      seen(line.places(atMost: 4)),
      [
        "* 4 earlier times", "o (Now) 10:00\u{a0}AM 1 to mark", "o 11:00\u{a0}AM 1 dose",
        "o 2 later",
      ])
    XCTAssertEqual(
      seen(line.places(atMost: 3)),
      ["* 4 earlier times", "o (Now) 10:00\u{a0}AM 1 to mark", "o 3 later"])
    let evening = try XCTUnwrap(Made.says(many, at: "20:00").day)
    XCTAssertEqual(
      seen(evening.places(atMost: 4)),
      [
        "o 5 earlier times", "o 11:00\u{a0}AM 1 to mark", "o 12:00\u{a0}PM 1 to mark",
        "o \(one) 1 to mark",
      ])
    XCTAssertEqual(line.places(atMost: 8), line.places)
    let over = (6..<14).map { (String(format: "%02d:00", $0), 1, 0) } + [("2027-01-05T08:00", 1, 1)]
    let done = try XCTUnwrap(Made.says(over, at: "20:00").day)
    XCTAssertEqual(
      seen(done.places(atMost: 3)),
      ["* 7 earlier times", "* \(one) 1 marked", "o \(eight) Tomorrow"])
  }

  func testADayWithoutTimesHasNone() {
    XCTAssertNil(Made.says([("2027-01-05T08:00", 1, 1)], at: "10:00").day)
  }
}

final class TheCheckIn: XCTestCase {
  private func says(_ glance: Found<Glance>, _ clock: String) -> CheckInWords {
    .of(KeptForWidgets(glance: glance), Made.here(clock))
  }
  private let saved = Found.file(
    Made.glance(checkIn: Glance.CheckIn(savedAt: Made.wall("08:10"))))

  func testItOnlyAsks() {
    let none = Found.file(Made.glance(checkIn: Glance.CheckIn(savedAt: nil)))
    let all: [Found<Glance>] = [.nothing, .unreadable, .file(Made.glance()), none]
    for glance in all {
      let says = self.says(glance, "10:00")
      XCTAssertEqual(says.words, "How are you today?")
      XCTAssertNil(says.time)
      XCTAssertEqual(says.said, "Start a check-in.")
    }
  }

  func testOneOfTodayIsSaid() {
    let says = self.says(saved, "10:00")
    XCTAssertEqual([says.words, says.time], ["Saved today", "8:10\u{a0}AM"])
    XCTAssertEqual(says.said, "Check-in saved today at 8:10\u{a0}AM. Start another one.")
    XCTAssertEqual(says.hidden, self.says(.nothing, "10:00"))
  }

  func testAtMidnightItAsksAgain() {
    XCTAssertNotNil(says(saved, "23:59").time)
    XCTAssertNil(says(saved, "2027-01-05T00:00").time)
  }

  func testItHasTheSkyOfTheHour() {
    let skies = ["04:59", "05:00", "10:00", "17:00", "21:00"].map { says(.nothing, $0).sky }
    XCTAssertEqual(skies, [.night, .morning, .day, .evening, .night])
  }
}

final class TheEmergencyCard: XCTestCase {
  private func says(_ allergies: Glance.Allergies?, _ now: String = "2027-01-04T10:00:00.000Z")
    -> CardWords?
  {
    CardWords(
      KeptForWidgets(glance: .file(Made.glance(allergies: allergies))), now: Moment(now)!.date)
  }

  func testAllOfThemOrOnlyHowMany() throws {
    let two = try XCTUnwrap(says(Made.allergies(["Example A", "Example\nB"], 2)))
    XCTAssertEqual(two.names, "Example A, Example B")
    XCTAssertEqual(two.count, "2 allergies. Open the card to read them.")
    XCTAssertEqual([two.updated, two.updatedShort], ["Updated 28 December 2026", "28 Dec 2026"])
    XCTAssertEqual(
      two.saidNames,
      "Emergency card. Allergies: Example A, Example B. Entered by the patient, not verified. "
        + "Updated 28 December 2026.")

    let one = try XCTUnwrap(says(Made.allergies(nil, 1)))
    XCTAssertNil(one.names)
    XCTAssertEqual(
      one.saidCount,
      "Emergency card. Allergies: 1 allergy. Open the card to read it. Updated 28 December 2026.")
  }

  func testNoneOnTheCardIsNotNone() throws {
    let none = try XCTUnwrap(says(Made.allergies([], 0)))
    XCTAssertTrue(none.hasNone)
    XCTAssertNil(none.names)
    XCTAssertEqual(none.count, "None on this card. That does not mean there are none.")
  }

  func testTurnedOffOrAfterAMonthOnlyTheWayToTheCard() {
    XCTAssertNil(says(nil))
    XCTAssertNotNil(says(Made.allergies(nil, 1), "2027-02-03T06:30:00.000Z"))
    XCTAssertNil(says(Made.allergies(nil, 1), "2027-02-03T06:30:01.000Z"))
    XCTAssertNil(CardWords(KeptForWidgets(glance: .nothing), now: Date()))
    XCTAssertNil(CardWords(KeptForWidgets(glance: .unreadable), now: Date()))
  }
}

final class WhenAWidgetChanges: XCTestCase {
  private struct Case: Decodable {
    let says: String
    let now: Moment
    let timeZone: ZoneName
    let glance: Glance
    let expect: [Moment]
  }

  func testEachCase() throws {
    let cases = try Examples.cases("rules/changes.json", as: [Case].self)
    XCTAssertGreaterThan(cases.count, 8)
    for one in cases {
      let found = one.glance.changes(
        of: [.nextDose, .checkIn, .allergies], after: one.now.date, in: one.timeZone.zone)
      XCTAssertEqual(found.map { Moment($0).text }, one.expect.map(\.text), one.says)
    }
  }

  private let now = Made.wall("10:00").moment(in: Made.zone)
  private func hours(_ plan: WidgetPlan) -> [Double] {
    plan.moments.map { ($0.timeIntervalSince(now) / 360).rounded() / 10 }
  }

  func testTheNextDoseLooksAgainWhileItHasTimes() {
    let kept = KeptForWidgets(glance: .file(Made.glance(Made.times([("13:00", 1, 1)]))))
    let plan = WidgetPlan.doses(kept, now: now, zone: Made.zone)
    XCTAssertEqual(hours(plan), [0, 3, 4, 14, 21.5])
    XCTAssertEqual(plan.again, now.addingTimeInterval(6 * 3600))
    // In another place, only until the times are too old.
    let away = TimeZone(identifier: "Asia/Tokyo")!
    XCTAssertEqual(WidgetPlan.doses(kept, now: now, zone: away).moments, [now])
    XCTAssertNotNil(WidgetPlan.doses(kept, now: now, zone: away).again)
    let later = now.addingTimeInterval(24 * 3600)
    XCTAssertEqual(
      WidgetPlan.doses(kept, now: later, zone: Made.zone), WidgetPlan(moments: [later], again: nil))
  }

  func testWithNothingToShowItWaitsForTheApp() {
    let all: [Found<Glance>] = [.nothing, .file(Made.glance())]
    for glance in all {
      let kept = KeptForWidgets(glance: glance)
      let only = WidgetPlan(moments: [now], again: nil)
      XCTAssertEqual(WidgetPlan.doses(kept, now: now, zone: Made.zone), only)
      XCTAssertEqual(WidgetPlan.card(kept, now: now), only)
    }
    // For example before the iPhone is unlocked for the first time.
    let locked = KeptForWidgets(glance: .unreadable)
    XCTAssertNotNil(WidgetPlan.doses(locked, now: now, zone: Made.zone).again)
    XCTAssertNotNil(WidgetPlan.card(locked, now: now).again)
  }

  func testTheCheckInFollowsTheSky() {
    let plan = WidgetPlan.checkIn(KeptForWidgets(glance: .nothing), now: now, zone: Made.zone)
    XCTAssertEqual(hours(plan), [0, 7, 11, 19, 24])
    let saved = Made.glance(checkIn: Glance.CheckIn(savedAt: Made.wall("08:10")))
    let kept = KeptForWidgets(glance: .file(saved))
    XCTAssertEqual(
      hours(WidgetPlan.checkIn(kept, now: now, zone: Made.zone)), [0, 7, 11, 14, 19, 21.5, 24])
  }

  func testTheAllergiesGoByThemselves() {
    let glance = Made.glance(allergies: Made.allergies(nil, 1))
    let plan = WidgetPlan.card(KeptForWidgets(glance: .file(glance)), now: now)
    let end = glance.allergies!.until.date.addingTimeInterval(1)
    XCTAssertEqual(plan, WidgetPlan(moments: [now, end], again: end))
  }
}

final class TheSky: XCTestCase {
  private struct File: Decodable {
    let hours: [SkyTime]
    let scenes: [Scene]
  }
  private struct Scene: Decodable {
    let sky: SkyTime
    let width: Double
    let height: Double
    let expect: Expected
  }
  private struct Expected: Decodable {
    let hills: Hills
    let sun: Sun
    struct Hills: Decodable { let left, top, across, up: Double }
    struct Sun: Decodable { let x, y, size: Double }
  }

  func testEachHourAndEachPlace() throws {
    let file = try Examples.cases("rules/sky.json", as: File.self)
    XCTAssertEqual((0..<24).map { SkyTime(hour: $0) }, file.hours)
    for hour in 1..<24 where file.hours[hour] != file.hours[hour - 1] {
      XCTAssertTrue(SkyTime.changes.contains(hour))
    }
    XCTAssertGreaterThan(file.scenes.count, 4)
    for one in file.scenes {
      let scene = SkyScene(one.sky.colors, width: one.width, height: one.height)
      let found = [
        scene.hillsLeft, scene.hillsTop, scene.across, scene.up, scene.sunX, scene.sunY,
        scene.sunSize,
      ]
      let (hills, sun) = (one.expect.hills, one.expect.sun)
      let wanted = [
        hills.left, hills.top, hills.across, hills.up, sun.x, sun.y, sun.size,
      ]
      for (a, b) in zip(found, wanted) { XCTAssertEqual(a, b, accuracy: 0.01) }
    }
  }

  func testEachLineIsRead() {
    for line in [
      IconLines.clock, IconLines.checkIn, IconLines.card, IconLines.phone, IconLines.tick,
      HillLines.far, HillLines.middle, HillLines.near,
    ] {
      let steps = LineStep.read(line)
      XCTAssertEqual(steps.count, line.filter(\.isLetter).count)
      guard case .move = steps.first else { return XCTFail(line) }
    }
    XCTAssertEqual(
      LineStep.read("M 1 2 L 3.5 -4 Z"), [.move(x: 1, y: 2), .line(x: 3.5, y: -4), .close])
    for broken in ["M 1", "Q 1 2", "M 1 x", "1 2"] { XCTAssertEqual(LineStep.read(broken), []) }
  }
}

final class AMomentOfTheClock: XCTestCase {
  func testItIsThereAgain() {
    for zone in ["Europe/Madrid", "America/New_York", "Asia/Kolkata", "Pacific/Kiritimati"] {
      let zone = TimeZone(identifier: zone)!
      for hour in 0..<48 {
        let wall = WallTime(day: 20_457 + hour / 24, minute: hour % 24 * 60)
        XCTAssertEqual(WallTime(wall.moment(in: zone), in: zone), wall)
      }
    }
  }

  func testAFileIsFoundByItsName() throws {
    let folder = FileManager.default.temporaryDirectory
      .appendingPathComponent(UUID().uuidString, isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    XCTAssertEqual(KeptForWidgets(in: folder).glance, .nothing)
    XCTAssertEqual(KeptForWidgets(in: nil).glance, .nothing)
    let file = folder.appendingPathComponent("glance.json")
    try Examples.read("glance.all.json").write(to: file)
    guard case .file = KeptForWidgets(in: folder).glance else { return XCTFail("not read") }
    try Data("{".utf8).write(to: file)
    XCTAssertEqual(KeptForWidgets(in: folder).glance, .unreadable)
  }
}
