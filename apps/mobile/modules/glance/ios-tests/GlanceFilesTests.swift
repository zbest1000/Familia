import Foundation
import XCTest

@testable import GlanceFiles

final class TheFiles: XCTestCase {
  private let owner = "9f2b"
  private let turn = "5f0c1c9e-7a53-4c0e-9d0b-0d6a3f1b2c11"
  private let id = "00000000-0000-4000-8000-00000000000a"
  private var root = URL(fileURLWithPath: "/")
  private var files = GlanceFiles(
    forWidgets: URL(fileURLWithPath: "/"), own: URL(fileURLWithPath: "/"))

  override func setUpWithError() throws {
    root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    files = GlanceFiles(
      forWidgets: root.appendingPathComponent("group/Glance"),
      own: root.appendingPathComponent("own/Glance"))
  }
  override func tearDownWithError() throws { try? FileManager.default.removeItem(at: root) }

  private func json(_ fields: [String: Any]) throws -> Data {
    try JSONSerialization.data(withJSONObject: fields, options: .sortedKeys)
  }
  private func mark(_ id: String? = nil, owner: String? = nil, at: String = "2027-01-04T08:00")
    throws -> Data
  {
    try json([
      "v": 1, "id": id ?? self.id, "owner": owner ?? self.owner, "is": "mark", "at": at,
      "medicationIds": ["x"],
    ])
  }
  private func signIn() throws {
    try files.write(.whose, json(["v": 1, "turn": turn, "owner": owner]))
  }
  private func times() throws -> [[String: String]]? {
    let data = try files.read(.waiting)
    let all = try data.map { try JSONSerialization.jsonObject(with: $0) as? [String: Any] }
    return all??["times"] as? [[String: String]]
  }

  func testAFileIsWrittenReadAndRemoved() throws {
    for file in KeptFile.allCases {
      XCTAssertNil(try files.read(file))
      try files.write(file, Data("one".utf8))
      try files.write(file, Data("two".utf8))
      XCTAssertEqual(try files.read(file), Data("two".utf8))
      try files.remove(file)
      XCTAssertNil(try files.read(file))
      try files.remove(file)
    }
  }

  func testOnlyWhatWidgetsReadIsInTheFolderOfTheGroup() throws {
    for file in KeptFile.allCases { try files.write(file, Data()) }
    let inside = try FileManager.default.contentsOfDirectory(atPath: files.forWidgets.path)
    XCTAssertEqual(Set(inside), ["glance.json", "waiting.json"])
  }

  func testNothingIsTakenForNobodyOrSomeoneElse() throws {
    XCTAssertEqual(try files.take(mark()), .notTheirs)
    try signIn()
    XCTAssertEqual(try files.take(mark(owner: "another")), .notTheirs)
    XCTAssertEqual(try files.actions(), [])
  }

  func testAnActionIsKeptOnceAlsoInCapitalLetters() throws {
    try signIn()
    XCTAssertEqual(try files.take(mark()), .kept(isNew: true))
    try files.noteTry(id)
    XCTAssertEqual(try files.take(mark(id.uppercased())), .kept(isNew: false))
    let all = try files.actions()
    XCTAssertEqual(all.map(\.id), [id])
    XCTAssertEqual(Data(try XCTUnwrap(all.first).json.utf8), try mark())
    XCTAssertNotNil(all.first?.triedAt)
  }

  func testOneThatIsSettledGetsItsResultAndNoNewFile() throws {
    try signIn()
    let settled: [String: Any] = [
      "v": 1, "owner": owner, "toSay": [],
      "settled": [["id": id, "went": "already", "canUndo": false]],
    ]
    try files.write(.settled, json(settled))
    XCTAssertEqual(try files.take(mark(id.uppercased())), .known("already"))
    XCTAssertEqual(try files.actions(), [])
    XCTAssertEqual(files.result(of: try XCTUnwrap(UUID(uuidString: id))), "already")
    XCTAssertNil(files.result(of: UUID()))

    try files.write(.settled, json(settled.merging(["owner": "another"]) { $1 }))
    XCTAssertEqual(try files.take(mark()), .kept(isNew: true))
  }

  func testWidgetsLearnWhatWaitsOnlyWhileTheyShowTheNextDose() throws {
    try signIn()
    _ = try files.take(mark())
    XCTAssertNil(try times())
    try files.write(.glance, json(["v": 1, "turn": turn]))
    _ = try files.take(mark("00000000-0000-4000-8000-00000000000b"))
    XCTAssertNil(try times())

    let next: [String: Any] = ["hasTimes": true, "times": []]
    try files.write(.glance, json(["v": 1, "turn": turn, "nextDose": next]))
    let c = "00000000-0000-4000-8000-00000000000c"
    _ = try files.take(mark(c))
    _ = try files.take(mark(c))
    let d = "00000000-0000-4000-8000-00000000000d"
    _ = try files.take(mark(d, at: "2027-01-04T20:00"))
    XCTAssertEqual(
      try times(),
      [
        ["at": "2027-01-04T08:00", "actionId": c], ["at": "2027-01-04T20:00", "actionId": d],
      ])
    XCTAssertEqual(files.waitingTimes().count, 4)
  }

  func testWhatWaitsOfAnEarlierSignInIsLeftOut() throws {
    try signIn()
    try files.write(.glance, json(["turn": turn, "nextDose": ["times": []]]))
    try files.write(
      .waiting, json(["turn": "another", "times": [["at": "2027-01-01T08:00", "actionId": id]]]))
    _ = try files.take(mark())
    XCTAssertEqual(try times(), [["at": "2027-01-04T08:00", "actionId": id]])
  }

  func testAnActionWithoutAnIdIsNotTaken() throws {
    try signIn()
    for action in ["", "{", "[]", "{\"id\":\"../whose\",\"owner\":\"9f2b\"}"] {
      XCTAssertThrowsError(try files.take(Data(action.utf8)), action)
    }
  }

  func testTheFirstTryCounts() throws {
    try signIn()
    try files.noteTry(id)
    XCTAssertEqual(try files.take(mark()), .kept(isNew: true))
    XCTAssertNil(try files.actions().first?.triedAt)
    try files.noteTry(id, now: Date(timeIntervalSince1970: 1_800_000_000))
    try files.noteTry(id, now: Date(timeIntervalSince1970: 1_900_000_000))
    XCTAssertEqual(try files.actions().first?.triedAt, "2027-01-15T08:00:00.000Z")
    try files.removeAction(id)
    try files.removeAction(id)
    XCTAssertEqual(try files.actions(), [])
    _ = try files.take(mark())
    XCTAssertNil(try files.actions().first?.triedAt)
  }

  func testTheNextNumberOfSiriComesAfterWhatStillWaits() throws {
    try signIn()
    XCTAssertEqual(files.nextNumber(), 1)
    func keep(_ last: Int, from: String, n: Int) throws {
      let id = "00000000-0000-4000-8000-00000000000\(last)"
      _ = try files.take(
        json(["id": id, "owner": owner, "is": "undo", "of": id, "from": from, "n": n]))
    }
    try keep(1, from: "siri", n: 4)
    try keep(2, from: "siri", n: 2)
    try keep(3, from: "watch", n: 90)
    XCTAssertEqual(files.nextNumber(), 5)
  }

  func testOnlyOneThatNobodyHasBegunToSendIsUnsent() throws {
    try signIn()
    let uuid = try XCTUnwrap(UUID(uuidString: id))
    XCTAssertFalse(files.isUnsent(uuid))
    _ = try files.take(mark())
    XCTAssertTrue(files.isUnsent(uuid))
    try files.noteTry(id)
    XCTAssertFalse(files.isUnsent(uuid))
    try files.removeAction(id)
    XCTAssertFalse(files.isUnsent(uuid))
  }

  func testANameNeverLeadsOutOfTheFolder() throws {
    try signIn()
    for name in ["../whose", "a/b", "", "..", ".hidden"] {
      XCTAssertThrowsError(try files.removeAction(name), name)
    }
    XCTAssertNotNil(try files.read(.whose))
  }

  func testWhatAFaultMeans() {
    XCTAssertEqual(GlanceTrouble(CocoaError(.fileReadNoPermission)), .locked)
    XCTAssertEqual(GlanceTrouble(CocoaError(.fileWriteNoPermission)), .locked)
    XCTAssertEqual(GlanceTrouble(CocoaError(.fileWriteOutOfSpace)), .noRoom)
    XCTAssertEqual(GlanceTrouble(CocoaError(.fileReadCorruptFile)), .failed)
    XCTAssertEqual(GlanceTrouble(GlanceTrouble.noWatch), .noWatch)
  }
}
