// The same example files and cases as in packages/domain/tests/glance.test.ts.

import Foundation
import XCTest

@testable import GlanceCore

/// packages/domain/fixtures/glance, which both languages read.
enum Examples {
  static let folder: URL = {
    var folder = URL(fileURLWithPath: #filePath)
    for _ in 0..<6 { folder.deleteLastPathComponent() }
    return folder.appendingPathComponent("packages/domain/fixtures/glance")
  }()

  static func read(_ name: String) throws -> Data {
    try Data(contentsOf: folder.appendingPathComponent(name))
  }
  /// The names of the files in the folder itself, or in one inside it.
  static func files(_ inside: String = "") throws -> [String] {
    try FileManager.default
      .contentsOfDirectory(atPath: folder.appendingPathComponent(inside).path)
      .filter { $0.hasSuffix(".json") || $0.hasSuffix(".txt") }
      .map { inside + $0 }
      .sorted()
  }
  static func cases<T: Decodable>(_ name: String, as type: T.Type) throws -> T {
    try JSONDecoder().decode(T.self, from: read(name))
  }

  /// A file is named after what it is an example of: "glance.next-dose.json".
  static func kind(of name: String) -> String {
    String(name.split(separator: "/").last!.split(separator: ".").first!)
  }
  static let kinds: [String: any GlanceFile.Type] = [
    "glance": Glance.self, "waiting": GlanceWaiting.self, "doses": GlanceDoses.self,
    "whose": GlanceWhose.self, "settled": GlanceSettled.self, "for-watch": ForWatch.self,
    "card-file": CardFile.self, "from-watch": FromWatch.self, "action": GlanceAction.self,
  ]
  /// What is read, and written again. Nil if it is read as nothing.
  static func again(_ name: String) throws -> Data? {
    guard let type = kinds[kind(of: name)] else {
      throw CocoaError(.fileReadUnknown, userInfo: [NSFilePathErrorKey: name])
    }
    return try readAndWrite(type, try read(name))
  }
  private static func readAndWrite<T: GlanceFile>(_ type: T.Type, _ data: Data) throws -> Data? {
    try T.read(data)?.written()
  }
}

final class ExampleFiles: XCTestCase {
  func testEachIsReadWithNothingChanged() throws {
    let files = try Examples.files()
    XCTAssertEqual(Set(files.map(Examples.kind)), Set(Examples.kinds.keys))
    for name in files {
      let again = try XCTUnwrap(try Examples.again(name), name)
      XCTAssertEqual(
        try JSONDecoder().decode(JSONValue.self, from: again),
        try JSONDecoder().decode(JSONValue.self, from: Examples.read(name)), name)
    }
  }

  func testABrokenOneIsReadAsNothing() throws {
    let files = try Examples.files("broken/")
    XCTAssertGreaterThan(files.count, 10)
    for name in files { XCTAssertNil(try Examples.again(name), name) }
  }

  func testOneThatIsNotThereIsNothingToo() {
    XCTAssertNil(Glance.read(nil))
    XCTAssertNil(Glance.read(Data()))
  }
}

final class WhichTimeIsShown: XCTestCase {
  private struct Case: Decodable {
    let says: String
    let now: WallTime
    let times: [GlanceTime]
    let waiting: [WallTime]
    let expect: Expected
  }
  private struct Expected: Decodable, Equatable {
    let `is`: ShownDose.Kind
    let time: Time?
    let still: Int
    let waiting: Int
    let today: ShownDose.Today
    struct Time: Decodable, Equatable {
      let at: WallTime
      let all: Int
      let open: Int
      let isWaiting: Bool
    }
  }

  func testEachCase() throws {
    let cases = try Examples.cases("rules/shown.json", as: [Case].self)
    XCTAssertGreaterThan(cases.count, 10)
    for one in cases {
      let shown = ShownDose(one.times, now: one.now, waiting: one.waiting)
      let time = shown.time.map {
        Expected.Time(at: $0.at, all: $0.all, open: $0.open, isWaiting: $0.isWaiting)
      }
      XCTAssertEqual(
        Expected(
          is: shown.kind, time: time, still: shown.still, waiting: shown.waiting,
          today: shown.today), one.expect, one.says)
    }
  }
}

final class WhatCanBeMarked: XCTestCase {
  private struct Case: Decodable {
    let says: String
    let now: WallTime
    let times: [GlanceDoses.DoseTime]
    let waiting: [WallTime]
    let expect: Expected
  }
  private struct Expected: Decodable {
    let firstOpenDay: String
    let toShow: [WallTime]
    let siri: Siri
    struct Siri: Decodable, Equatable {
      let `is`: String
      let at: [WallTime]
    }
  }
  private func said(_ siri: GlanceDoses.ForSiri) -> Expected.Siri {
    switch siri {
    case .ask(let times): return .init(is: "ask", at: times.map(\.at))
    case .waits(let at): return .init(is: "waits", at: [at])
    case .later: return .init(is: "later", at: [])
    case .allMarked: return .init(is: "allMarked", at: [])
    case .noTimes: return .init(is: "noTimes", at: [])
    }
  }

  func testEachCase() throws {
    let cases = try Examples.cases("rules/to-mark.json", as: [Case].self)
    XCTAssertGreaterThan(cases.count, 10)
    let head = try XCTUnwrap(GlanceDoses.read(Examples.read("doses.some.json")))
    for one in cases {
      let doses = GlanceDoses(
        v: head.v, turn: head.turn, writtenAt: head.writtenAt, freshUntil: head.freshUntil,
        timeZone: head.timeZone, hasTimes: true, times: one.times)
      XCTAssertEqual(CalendarDay.text(of: one.now.firstOpenDay), one.expect.firstOpenDay, one.says)
      XCTAssertEqual(doses.toShow(one.now).map(\.at), one.expect.toShow, one.says)
      XCTAssertEqual(said(doses.forSiri(one.now, waiting: one.waiting)), one.expect.siri, one.says)
    }
  }
}

final class WhetherTimesMayBeShown: XCTestCase {
  private struct File: Decodable {
    let head: Glance
    let cases: [Case]
  }
  private struct Case: Decodable {
    let says: String
    let now: Moment
    let timeZone: ZoneName
    let isUpToDate: Bool
  }

  func testEachCase() throws {
    let file = try Examples.cases("rules/up-to-date.json", as: File.self)
    XCTAssertGreaterThan(file.cases.count, 5)
    for one in file.cases {
      XCTAssertEqual(
        file.head.isUpToDate(one.now.date, in: one.timeZone.zone), one.isUpToDate, one.says)
    }
  }

  func testAllergiesGoAfterTheirLastMoment() throws {
    let glance = try XCTUnwrap(Glance.read(Examples.read("glance.all.json")))
    let until = try XCTUnwrap(glance.allergies).until.date
    XCTAssertNotNil(glance.allergies(at: until))
    XCTAssertNil(glance.allergies(at: until.addingTimeInterval(1)))
  }
}
