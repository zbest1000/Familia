import Foundation
import XCTest

@testable import GlanceCore

final class Times: XCTestCase {
  func testADayThatDoesNotExistIsNone() {
    for text in ["2027-02-29T08:00", "2027-13-01T08:00", "2027-00-10T08:00", "2027-04-31T08:00"] {
      XCTAssertNil(WallTime(text), text)
    }
    XCTAssertNotNil(WallTime("2028-02-29T08:00"))
    XCTAssertNil(WallTime("2100-02-29T08:00"))
  }

  func testOnlyOneWayOfWriting() {
    for text in [
      "", "2027-01-04", "2027-01-04T8:00", "2027-01-04T08:00:00", "2027-01-04 08:00",
      "2027-01-04T24:00", "2027-01-04T08:60", "1899-12-31T08:00", "2200-01-01T08:00",
      "٢٠٢٧-01-04T08:00",
    ] {
      XCTAssertNil(WallTime(text), text)
    }
  }

  func testWhatTheClockShows() throws {
    let moment = try XCTUnwrap(Moment("2026-03-01T03:30:00.000Z")).date
    let shows = { (zone: String) in WallTime(moment, in: TimeZone(identifier: zone)!).text }
    XCTAssertEqual(shows("America/New_York"), "2026-02-28T22:30")
    XCTAssertEqual(shows("Asia/Kolkata"), "2026-03-01T09:00")
  }

  func testTheClockBeforeAndAfterItChanges() throws {
    // New York, 8 March 2026: after 1:59 AM comes 3:00 AM.
    let zone = TimeZone(identifier: "America/New_York")!
    let shows = { (text: String) in WallTime(Moment(text)!.date, in: zone).text }
    XCTAssertEqual(shows("2026-03-08T06:59:59.999Z"), "2026-03-08T01:59")
    XCTAssertEqual(shows("2026-03-08T07:00:00.000Z"), "2026-03-08T03:00")
  }

  func testDaysCountOnOverAYearAndBefore1970() throws {
    let last = try XCTUnwrap(WallTime("2027-12-31T23:59"))
    let first = try XCTUnwrap(WallTime("2028-01-01T00:00"))
    XCTAssertEqual(first.day, last.day + 1)
    XCTAssertEqual(first.minutes, last.minutes + 1)
    let old = try XCTUnwrap(WallTime("1969-12-31T23:59"))
    XCTAssertEqual([old.minutes, old.day, old.minuteOfDay], [-1, -1, 1439])
    for day in stride(from: -25_000, to: 80_000, by: 1) {
      let (y, m, d) = CalendarDay.parts(of: day)
      XCTAssertEqual(CalendarDay.number(year: y, month: m, day: d), day)
    }
  }

  func testAMomentIsWrittenAsJavaScriptDoes() throws {
    for text in ["2027-01-04T06:30:00.000Z", "1969-12-31T23:59:59.999Z", "2026-12-28T10:00:07.045Z"] {
      XCTAssertEqual(Moment(try XCTUnwrap(Moment(text)).date).text, text)
    }
    XCTAssertEqual(Moment("2027-01-04T06:30Z")?.date, Moment("2027-01-04T06:30:00.000Z")?.date)
    for text in ["2027-01-04T06:30:00", "2027-01-04T06:30:00.Z", "2027-01-04T06:30:00+01:00"] {
      XCTAssertNil(Moment(text), text)
    }
  }

  func testAnIdIsTheSameInCapitalLetters() {
    let small = GlanceID("0f0c1c9e-7a53-4c0e-9d0b-0d6a3f1b2c11")
    XCTAssertEqual(small, GlanceID("0F0C1C9E-7A53-4C0E-9D0B-0D6A3F1B2C11"))
    XCTAssertEqual(Set([small, GlanceID("0F0C1C9E-7A53-4C0E-9D0B-0D6A3F1B2C11")]).count, 1)
    XCTAssertNil(GlanceID("0f0c1c9e"))
  }
}

final class Actions: XCTestCase {
  func testANewOneIsReadByTheOtherSide() throws {
    let at = try XCTUnwrap(WallTime("2027-01-04T08:00"))
    let zone = try XCTUnwrap(TimeZone(identifier: "Europe/Madrid"))
    let mark = GlanceAction(
      .mark(at: at, medicationIds: [GlanceID()], state: .taken), owner: "someone", from: .siri,
      n: 1, now: Date(timeIntervalSince1970: 1_800_000_000.0004), zone: zone)
    XCTAssertEqual(GlanceAction.read(try mark.written()), mark)
    let json = try JSONSerialization.jsonObject(with: mark.written()) as? [String: Any]
    XCTAssertEqual(
      json.map { Set($0.keys) },
      ["v", "id", "owner", "from", "n", "tappedAt", "timeZone", "is", "at", "medicationIds", "state"])
    XCTAssertEqual(json?["tappedAt"] as? String, "2027-01-15T08:00:00.000Z")
    XCTAssertEqual(json?["is"] as? String, "mark")
  }

  func testAnEmptyCheckInIsNotRight() {
    let empty = GlanceAction(
      .checkIn(pain: nil, mental: nil, energy: nil), owner: "someone", from: .watch, n: 1)
    XCTAssertFalse(empty.isRight)
  }
}
