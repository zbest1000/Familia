// What Siri asks and says for "Log a dose", case by case as in the table of section 5.6.

import Foundation
import XCTest

@testable import GlanceCore

/// Made-up files for Madrid, on Monday, 4 January 2027.
private let zone = TimeZone(identifier: "Europe/Madrid")!
private let turn = "5f0c1c9e-7a53-4c0e-9d0b-0d6a3f1b2c11"
private let owner = "9f2b"

private func wall(_ text: String) -> String { text.count == 5 ? "2027-01-04T\(text)" : text }
private func ids(_ count: Int) -> [String] {
  (0..<count).map { "00000000-0000-4000-8000-00000000000\($0)" }
}
private func json(_ fields: [String: Any]) -> Data {
  try! JSONSerialization.data(withJSONObject: fields)
}
private let whose = json(["v": 1, "turn": turn, "owner": owner])

/// A time, how many doses it has and how many of them are open.
private func doses(_ times: [(String, Int, Int)], turn: String = turn) -> Data {
  json([
    "v": 1, "turn": turn, "writtenAt": "2027-01-03T23:00:00.000Z",
    "freshUntil": "2027-01-04T23:00:00.000Z", "timeZone": "Europe/Madrid", "hasTimes": true,
    "times": times.map { at, all, open -> [String: Any] in
      let said: Any = all > open ? "taken" : NSNull()
      return ["at": wall(at), "all": all, "open": ids(open), "said": said]
    },
  ])
}
private func here(_ clock: String, region: String = "US", zone there: TimeZone = zone) -> Here {
  Here(
    now: WallTime(wall(clock))!.moment(in: zone), zone: there, clock: ClockWords(region: region))
}
private func start(
  _ times: [(String, Int, Int)], at clock: String, waiting: [String] = [], region: String = "US"
) -> SiriStart {
  SiriStart(
    whose: .success(whose), doses: .success(doses(times)), waiting: waiting.map(wall),
    here(clock, region: region))
}
private func asked(_ start: SiriStart) -> [SiriChoice] {
  guard case .ask(let choices, let whose) = start else { return [] }
  XCTAssertEqual(whose, owner)
  return choices
}

final class WhatSiriAsks: XCTestCase {
  func testOneDoseAndSeveral() {
    XCTAssertEqual(
      asked(start([("13:00", 1, 1)], at: "13:05")).map(\.question),
      ["Did you take your 1:00 PM dose?"])
    XCTAssertEqual(
      asked(start([("13:00", 2, 2)], at: "13:05")).map(\.question),
      ["Did you take all 2 doses of 1:00 PM?"])
    // Only what is open is asked about.
    XCTAssertEqual(
      asked(start([("13:00", 2, 1)], at: "13:05")).map(\.question),
      ["Did you take your 1:00 PM dose?"])
  }

  func testTheTimeIsWrittenAsInTheirCountry() {
    XCTAssertEqual(
      asked(start([("13:00", 1, 1)], at: "13:05", region: "GB")).map(\.question),
      ["Did you take your 13:00 dose?"])
  }

  func testOneOfYesterdayUntilFour() {
    let late = [("2027-01-03T23:00", 1, 1), ("2027-01-04T08:00", 1, 1)]
    let choices = asked(start(late, at: "00:10"))
    XCTAssertEqual(choices.map(\.question), ["Did you take yesterday's 11:00 PM dose?"])
    XCTAssertEqual(choices.map(\.name), ["Yesterday, 11:00 PM"])
    XCTAssertEqual(
      asked(start([("2027-01-03T23:00", 2, 2)], at: "03:59")).map(\.question),
      ["Did you take all 2 of yesterday's 11:00 PM doses?"])
    XCTAssertEqual(start(late, at: "04:00"), .say(.notNear))
  }

  func testWithSeveralTimesItNeverPicksOne() {
    let day = [("08:00", 1, 1), ("21:00", 2, 2)]
    let choices = asked(start(day, at: "20:55"))
    XCTAssertEqual(choices.map(\.name), ["8:00 AM", "9:00 PM"])
    XCTAssertEqual(SiriChoice.which(choices), "Which time? 8:00 AM, or 9:00 PM?")
    let three = asked(start([("08:00", 1, 1), ("13:00", 1, 1), ("21:00", 1, 1)], at: "20:55"))
    XCTAssertEqual(SiriChoice.which(three), "Which time? 8:00 AM, 1:00 PM, or 9:00 PM?")
  }

  func testAYesMeansTheDosesThatWereOpenThen() throws {
    let choice = try XCTUnwrap(asked(start([("13:00", 3, 2)], at: "13:05")).first)
    XCTAssertEqual(choice.at.text, "2027-01-04T13:00")
    XCTAssertEqual(choice.open.map(\.text), ids(2))
  }
}

final class WhatSiriSaysWithoutAQuestion: XCTestCase {
  private let day = [("13:00", 1, 1)]

  func testSignedOutOrTurnedOff() {
    XCTAssertEqual(
      SiriStart(whose: .success(nil), doses: .success(doses(day)), waiting: [], here("13:05")),
      .say(.signedOut))
    XCTAssertEqual(
      SiriStart(whose: .success(Data("{".utf8)), doses: .success(nil), waiting: [], here("13:05")),
      .say(.signedOut))
    XCTAssertEqual(
      SiriStart(whose: .success(whose), doses: .success(nil), waiting: [], here("13:05")),
      .say(.off))
  }

  func testAFileThatIsThereAndCantBeReadIsNotTakenForASwitchThatIsOff() {
    struct Locked: Error {}
    let some = doses(day)
    XCTAssertEqual(
      SiriStart(
        whose: .success(whose), doses: .failure(Locked()), waiting: [], here("13:05")), .say(.old))
    XCTAssertEqual(
      SiriStart(
        whose: .failure(Locked()), doses: .success(some), waiting: [], here("13:05")), .say(.old))
  }

  func testOldOrNotForThemOrNotHere() {
    func says(_ doses: Data, _ here: Here) -> SiriStart {
      SiriStart(whose: .success(whose), doses: .success(doses), waiting: [], here)
    }
    XCTAssertEqual(says(doses(day), here("2027-01-05T00:01")), .say(.old))
    let lisbon = TimeZone(identifier: "Europe/Lisbon")!
    XCTAssertEqual(says(doses(day), here("13:05", zone: lisbon)), .say(.old))
    XCTAssertEqual(says(doses(day, turn: UUID().uuidString), here("13:05")), .say(.old))
    XCTAssertEqual(says(Data("{}".utf8), here("13:05")), .say(.old))
  }

  func testNothingToAskAbout() {
    XCTAssertEqual(start([("21:00", 1, 1)], at: "13:05"), .say(.notNear))
    XCTAssertEqual(start([("08:00", 1, 0)], at: "13:05"), .say(.allMarked))
    XCTAssertEqual(start([], at: "13:05"), .say(.noTimes))
  }

  func testWhatWaitsIsNotAskedAboutAgain() {
    XCTAssertEqual(start(day, at: "13:05", waiting: ["13:00"]), .say(.waits("1:00 PM")))
    let two = [("08:00", 1, 1), ("13:00", 1, 1)]
    XCTAssertEqual(asked(start(two, at: "13:05", waiting: ["08:00"])).map(\.name), ["1:00 PM"])
  }
}

final class WhatBecameOfIt: XCTestCase {
  private func choice(_ count: Int = 1) -> SiriChoice {
    SiriChoice(
      at: WallTime("2027-01-04T13:00")!, open: ids(count).map { GlanceID($0)! },
      isYesterday: false, clock: "1:00 PM")
  }
  private func answer(_ went: String?, _ count: Int = 1, isUnsent: Bool = false) -> SiriAnswer {
    SiriAnswer(choice(count), went: went, isUnsent: isUnsent)
  }

  func testLoggedIsOnlySaidOnceItIsSaved() {
    XCTAssertEqual(answer("saved").said, "Dose logged.")
    XCTAssertEqual(answer("saved", 2).said, "Doses logged.")
    XCTAssertEqual(
      answer("saved").shown, .init(done: "Dose logged.", time: "1:00 PM", way: .today))

    let others: [SiriAnswer] = [
      answer("already"), answer("partly"), answer("refused"), answer("unknown"),
      answer("something new"), answer(nil), answer(nil, isUnsent: true), .no, .off, .signedOut,
      .old, .notNear, .allMarked, .noTimes, .waits("1:00 PM"),
    ]
    for one in others {
      XCTAssertFalse(one.said.hasPrefix(Words.siriDoseLogged), one.said)
      XCTAssertFalse(one.said.hasPrefix(Words.siriDoseLoggedMany), one.said)
      XCTAssertNil(one.shown.done, one.said)
      XCTAssertNotEqual(one.shown, .init(), one.said)
    }
  }

  func testEachOtherEnd() {
    XCTAssertEqual(answer("already"), .already)
    XCTAssertEqual(answer("partly").shown, .init(time: "1:00 PM", way: .today))
    XCTAssertEqual(answer("refused").said, "That wasn't logged. Please try again.")
    XCTAssertEqual(answer("unknown"), .unsure)
    XCTAssertEqual(answer("something new"), .unsure)
  }

  func testWithoutAnAnswerItIsKeptOnlyIfItWasSurelyNotSent() {
    XCTAssertEqual(
      answer(nil, isUnsent: true).said,
      "It's not logged yet. It's kept on this iPhone and saved as soon as possible.")
    XCTAssertEqual(
      answer(nil, isUnsent: true).shown,
      .init(time: "1:00 PM", note: "Waiting to be saved", way: .today))
    XCTAssertEqual(answer(nil), .unsure)
  }

  func testWhatIsKeptIsWhatThePhoneAppReads() throws {
    let action = GlanceAction(
      .mark(at: choice(2).at, medicationIds: choice(2).open, state: .taken), owner: owner,
      from: .siri, n: 4)
    let again = try XCTUnwrap(GlanceAction.read(try action.written()))
    XCTAssertEqual(again, action)
    XCTAssertEqual(again.from, .siri)
  }
}
