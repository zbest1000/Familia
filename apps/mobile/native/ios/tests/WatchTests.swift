// What the watch keeps, takes and says. It uses files in a folder of its own, as on a watch.

import Foundation
import XCTest

@testable import GlanceCore

/// Made-up files for Madrid, on Monday, 4 January 2027.
/// Not `zone`: inside a test that is a function of NSObject.
private let madrid = TimeZone(identifier: "Europe/Madrid")!
private let turn = "5f0c1c9e-7a53-4c0e-9d0b-0d6a3f1b2c11"
private let other = "6f0c1c9e-7a53-4c0e-9d0b-0d6a3f1b2c11"
private let made = "2026-12-28T10:00:00.000Z"

private func wall(_ text: String) -> String { text.count == 5 ? "2027-01-04T\(text)" : text }
private func at(_ text: String) -> WallTime { WallTime(wall(text))! }
private func date(_ text: String) -> Date { at(text).moment(in: madrid) }
private func here(_ clock: String) -> Here {
  Here(now: date(clock), zone: madrid, clock: ClockWords(region: "US"))
}
private func id(_ number: Int) -> String { "00000000-0000-4000-8000-00000000000\(number)" }
private func json(_ fields: [String: Any]) -> Data {
  try! JSONSerialization.data(withJSONObject: fields)
}

private final class Turns: KeepsTurn {
  struct Trouble: Error {}
  var turn: String?
  /// As a Keychain that can't be read or written now.
  var cantRead = false
  var cantWrite = false
  func read() throws -> String? {
    if cantRead { throw Trouble() }
    return turn
  }
  func write(_ turn: String?) throws {
    if cantWrite { throw Trouble() }
    self.turn = turn
  }
}

/// A time, how many doses it has, and how many of them are open.
private typealias Time = (String, Int, Int)

private func head(_ turn: String, _ written: String) -> [String: Any] {
  let start = date(written)
  return [
    "v": 1, "turn": turn, "writtenAt": Moment(start).text,
    "freshUntil": Moment(start.addingTimeInterval(86_400)).text, "timeZone": "Europe/Madrid",
  ]
}
private func doses(_ times: [Time], turn: String = turn, written: String) -> [String: Any] {
  var all = head(turn, written)
  all["hasTimes"] = !times.isEmpty
  all["times"] = times.map { at, all, open -> [String: Any] in
    let said: Any = all > open ? "taken" : NSNull()
    return ["at": wall(at), "all": all, "open": (0..<open).map(id), "said": said]
  }
  return all
}
private func face(turn: String = turn) -> [String: Any] {
  var all = head(turn, "00:01")
  all["hasTimes"] = true
  all["times"] = [["at": wall("13:00"), "all": 2, "open": 2]]
  return all
}
private func state(
  _ n: Int, turn: String? = turn, owner: String? = "ada", drop: Bool = false,
  doses: [String: Any]? = nil, face: [String: Any]? = nil,
  card: [String: Any] = ["is": "remove"], settled: [[String: Any]] = []
) -> Data {
  json([
    "v": 1, "n": n, "turn": orNull(turn), "owner": orNull(owner), "dropActions": drop,
    "doses": orNull(doses), "face": orNull(face), "card": card, "settled": settled,
  ])
}
private func orNull(_ value: Any?) -> Any { value ?? NSNull() }
private func settled(_ action: GlanceAction, _ went: String, canUndo: Bool = false) -> [String: Any]
{
  ["id": action.id.text, "went": went, "canUndo": canUndo]
}
private let keep: [String: Any] = ["is": "keep", "updatedAt": made]
private func card(turn: String = turn, _ updatedAt: String = made) -> Data {
  json([
    "v": 1, "turn": turn,
    "card": [
      "updatedAt": updatedAt, "updatedInWords": "28 December 2026", "name": "Ana Example",
      "bornInWords": NSNull(), "emergency": NSNull(), "parts": [Any](), "bloodType": NSNull(),
      "contacts": [Any](),
    ],
  ])
}

class WithAWatch: XCTestCase {
  fileprivate var root = URL(fileURLWithPath: "/")
  fileprivate var turns = Turns()
  fileprivate var store = WatchStore(own: URL(fileURLWithPath: "/"), group: nil, turns: Turns())

  override func setUpWithError() throws {
    root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    turns = Turns()
    store = again()
  }
  override func tearDownWithError() throws { try? FileManager.default.removeItem(at: root) }

  /// As after a new start of the app.
  fileprivate func again() -> WatchStore {
    WatchStore(
      own: root.appendingPathComponent("own"), group: root.appendingPathComponent("group"),
      turns: turns)
  }
  fileprivate func files() -> Set<String> {
    let all = ["own", "group"].flatMap { folder in
      (try? FileManager.default.contentsOfDirectory(
        atPath: root.appendingPathComponent(folder).path)) ?? []
    }
    return Set(all)
  }
  /// A folder that isn't empty stands where the file was: then nothing can be written there.
  fileprivate func blockFile(_ name: String) throws {
    let url = root.appendingPathComponent(name)
    try? FileManager.default.removeItem(at: url)
    try FileManager.default.createDirectory(
      at: url.appendingPathComponent("full"), withIntermediateDirectories: true)
  }
  /// All that the watch can have.
  fileprivate func fill() throws {
    try store.take(
      state: state(1, doses: doses([("13:00", 1, 1)], written: "09:10"), face: face(), card: keep))
    XCTAssertTrue(try store.take(card: card(), hasCode: true))
    try store.keep(WatchAnswers(turn: XCTUnwrap(GlanceID(turn)), here("10:00")))
    _ = try press(.checkIn(pain: 1, mental: nil, energy: nil), "10:00")
    XCTAssertEqual(
      files(),
      ["state.json", "actions.json", "doses.json", "card.json", "answers.json", "face.json"])
  }
  fileprivate func page(_ clock: String, sending: Set<GlanceID> = []) -> DosesPage {
    DosesPage(store.read(now: date(clock), zone: madrid), sending: sending, here(clock))
  }
  fileprivate func press(_ what: GlanceAction.What?, _ clock: String) throws -> GlanceAction {
    try store.press(XCTUnwrap(what), now: date(clock), zone: madrid)
  }
}

final class WhatTheWatchTakes: WithAWatch {
  func testAStateIsTakenOnlyIfItIsNewer() throws {
    XCTAssertTrue(
      try store.take(state: state(7, doses: doses([("13:00", 2, 2)], written: "09:10"))))
    XCTAssertFalse(try store.take(state: state(7)))
    XCTAssertFalse(try store.take(state: state(6)))
    XCTAssertFalse(try store.take(state: Data("{}".utf8)))
    XCTAssertTrue(store.says(hasCode: true).hasDoses)
    XCTAssertTrue(try again().take(state: state(8)))
    XCTAssertFalse(store.says(hasCode: true).hasDoses)
  }

  func testTheExampleFilesAreTaken() throws {
    XCTAssertTrue(try store.take(state: Examples.read("for-watch.all.json")))
    XCTAssertTrue(try store.take(card: Examples.read("card-file.example.json"), hasCode: nil))
    XCTAssertEqual(
      files(), ["state.json", "doses.json", "card.json", "face.json"])
    XCTAssertNotNil(try FromWatch.read(store.says(hasCode: nil).written()))
  }

  func testSigningOutTakesEverything() throws {
    try fill()
    try store.take(state: state(2, turn: nil, owner: nil, drop: true))
    XCTAssertEqual(files(), ["state.json"])
    XCTAssertNil(turns.turn)
    XCTAssertEqual(store.says(hasCode: true).open, [])
    XCTAssertNil(store.says(hasCode: true).cardUpdatedAt)
    XCTAssertFalse(store.read().kept.isSignedIn)
    XCTAssertNil(store.read().kept.owner)
  }

  func testAfterASessionThatEndedOnlyTheSamePersonGetsTheirActions() throws {
    try store.take(state: state(1))
    _ = try press(.checkIn(pain: 1, mental: nil, energy: nil), "10:00")
    try store.take(state: state(2, turn: nil, owner: nil))
    XCTAssertEqual(store.says(hasCode: true).open.count, 1)
    XCTAssertThrowsError(try press(.checkIn(pain: 1, mental: nil, energy: nil), "10:01"))
    try store.take(state: state(3, turn: other))
    XCTAssertEqual(store.says(hasCode: true).open.count, 1)
    try store.take(state: state(4, turn: turn, owner: "ben"))
    XCTAssertEqual(store.says(hasCode: true).open, [])
  }

  /// The iPhone says it until it knows that the watch has heard it.
  func testSigningOutTakesNothingThatWasPressedAfterSigningInAgain() throws {
    try store.take(state: state(1))
    _ = try press(.checkIn(pain: 1, mental: nil, energy: nil), "10:00")
    try store.take(state: state(3, turn: other, drop: true))
    XCTAssertEqual(store.says(hasCode: true).open.count, 0)
    _ = try press(.checkIn(pain: 2, mental: nil, energy: nil), "10:05")
    try store.take(state: state(4, turn: other, drop: true))
    XCTAssertEqual(store.says(hasCode: true).open.count, 1)
  }

  func testWhatGoesGoesAlsoIfSomethingElseFails() throws {
    let signedOut = state(2, turn: nil, owner: nil, drop: true)
    let health: Set = ["doses.json", "card.json", "answers.json", "face.json"]

    try fill()
    try blockFile("own/state.json")
    XCTAssertThrowsError(try store.take(state: signedOut))
    XCTAssertEqual(files(), ["state.json"])

    for cant in [\Turns.cantRead, \Turns.cantWrite] {
      try FileManager.default.removeItem(at: root)
      try fill()
      turns[keyPath: cant] = true
      _ = try? store.take(state: signedOut)
      XCTAssertTrue(files().isDisjoint(with: health.union(["actions.json"])))
      turns[keyPath: cant] = false
      // What failed is done again.
      _ = try store.take(state: signedOut)
      XCTAssertNil(turns.turn)
      XCTAssertEqual(files(), ["state.json"])
    }
  }

  func testAnotherSignInTakesAllAlsoIfTheKeychainCantBeRead() throws {
    try fill()
    turns.cantRead = true
    try store.take(state: state(2, turn: other, card: keep))
    XCTAssertEqual(files(), ["state.json", "actions.json"])
    XCTAssertEqual(turns.turn, other)
  }

  func testAFileThatCantBeDeletedKeepsNoOtherOne() throws {
    try fill()
    // Nothing in this folder can be deleted. An administrator can all the same.
    let group = root.appendingPathComponent("group")
    try FileManager.default.setAttributes([.posixPermissions: 0o500], ofItemAtPath: group.path)
    defer {
      try? FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: group.path)
    }
    _ = try? store.take(state: state(2, turn: nil, owner: nil, drop: true))
    XCTAssertTrue(files().isSubset(of: ["state.json", "face.json"]))
  }

  func testNobodyGetsTheActionsOfAnotherPersonEvenWithABrokenState() throws {
    try fill()
    try Data("{".utf8).write(to: root.appendingPathComponent("own/state.json"))
    try store.take(state: state(5, turn: other, owner: "ben"))
    XCTAssertEqual(store.toSend(), [])
    XCTAssertFalse(files().contains("actions.json"))
    // And those of the same person stay.
    _ = try press(.checkIn(pain: 1, mental: nil, energy: nil), "10:00")
    try Data("{".utf8).write(to: root.appendingPathComponent("own/state.json"))
    try store.take(state: state(6, turn: other, owner: "ben"))
    XCTAssertEqual(store.toSend().count, 1)
  }

  func testActionsThatCantBeReadNowAreNotLost() throws {
    try fill()
    // As before the watch was first unlocked.
    try blockFile("own/actions.json")
    XCTAssertThrowsError(try store.take(state: state(2, turn: other)))
    XCTAssertEqual(files(), ["state.json", "actions.json"])
    XCTAssertEqual(store.read(now: date("10:00"), zone: madrid).kept.n, 1)
  }

  func testActionsThatNobodyCanReadGo() throws {
    try fill()
    try Data("{\"v\":2}".utf8).write(to: root.appendingPathComponent("own/actions.json"))
    _ = store.read(now: date("10:00"), zone: madrid)
    XCTAssertFalse(files().contains("actions.json"))
  }

  func testACardStaysOnlyIfItIsWantedAndTheWatchHasAPasscode() throws {
    XCTAssertFalse(try store.take(card: card(), hasCode: true))
    try store.take(state: state(1))
    XCTAssertFalse(try store.take(card: card(), hasCode: true))
    try store.take(state: state(2, card: keep))
    XCTAssertFalse(try store.take(card: card(), hasCode: false))
    XCTAssertFalse(try store.take(card: card(turn: other), hasCode: true))
    XCTAssertTrue(try store.take(card: card(), hasCode: nil))
    XCTAssertEqual(store.says(hasCode: true).cardUpdatedAt?.text, made)
    // An older one that comes late doesn't take its place.
    XCTAssertTrue(try store.take(card: card("2026-12-01T10:00:00.000Z"), hasCode: true))
    XCTAssertEqual(store.says(hasCode: true).cardUpdatedAt?.text, made)

    for gone in ["none", "remove"] {
      let n = store.read().kept.n
      try store.take(state: state(n + 1, card: keep))
      XCTAssertTrue(try store.take(card: card(), hasCode: true))
      try store.take(state: state(n + 2, card: ["is": gone]))
      XCTAssertFalse(files().contains("card.json"))
      XCTAssertNil(store.says(hasCode: true).cardUpdatedAt)
    }
  }

  func testNothingAboutHealthStaysInMemory() throws {
    try fill()
    let now = store.read(now: date("10:00"), zone: madrid)
    XCTAssertNotNil(now.answers)
    let left = now.outOfSight
    XCTAssertEqual(left.doses, .nothing)
    XCTAssertEqual(left.card, .nothing)
    XCTAssertNil(left.answers)
    XCTAssertTrue(left.kept.isSignedIn)
  }

  func testAFileOfAnotherVersionGoesAndIsNotTakenForALock() throws {
    try store.take(state: state(1, card: keep))
    try store.take(card: card(), hasCode: true)
    try Data("{\"v\":2}".utf8).write(to: root.appendingPathComponent("own/card.json"))
    XCTAssertFalse(store.read().isLocked)
    XCTAssertFalse(files().contains("card.json"))
    XCTAssertNil(store.says(hasCode: true).cardUpdatedAt)
  }

  func testWhatAnotherWatchLeftIsDeletedFirst() throws {
    try store.take(
      state: state(1, doses: doses([("13:00", 1, 1)], written: "09:10"), face: face(), card: keep))
    try store.take(card: card(), hasCode: true)
    XCTAssertFalse(try store.clean())
    XCTAssertTrue(files().contains("card.json"))
    // A backup brings no turn.
    turns.turn = nil
    // The watch face has to be drawn anew.
    XCTAssertTrue(try store.clean())
    XCTAssertFalse(try store.clean())
    XCTAssertEqual(files(), ["state.json"])
    XCTAssertFalse(store.read().kept.isSignedIn)
    // The state that the phone sent last counts again.
    XCTAssertTrue(try store.take(state: state(1)))
  }
}

final class WhatIsPressedOnTheWatch: WithAWatch {
  override func setUpWithError() throws {
    try super.setUpWithError()
    try store.take(
      state: state(1, doses: doses([("13:00", 2, 2), ("21:00", 1, 1)], written: "09:10")))
  }

  func testOneTimeIsNowAndTheOtherIsARow() throws {
    let page = self.page("13:05")
    let top = try XCTUnwrap(page.top)
    XCTAssertTrue(top.isNow)
    XCTAssertEqual(top.said, "Now, 1:00\u{a0}PM, 2 to mark")
    XCTAssertEqual(top.note, "2 to mark")
    XCTAssertEqual(top.took?.label, "I took all 2")
    XCTAssertEqual(top.skip?.said, "I skipped all 2, 1:00\u{a0}PM")
    XCTAssertEqual(top.some, "Only some? Use your iPhone.")
    XCTAssertEqual(page.rows.map(\.note), ["1 dose"])
    XCTAssertEqual(page.rows.first?.took?.label, "I took it")
    XCTAssertNil(page.rows.first?.some)
    XCTAssertEqual(page.asOf, "As of 9:10\u{a0}AM")
    XCTAssertEqual(page.brief, WatchBrief("Now, 2 to mark", isNow: true))
    XCTAssertEqual(self.page("10:00").brief.words, "1:00\u{a0}PM, 2 doses")
    XCTAssertNil(self.page("10:00").top)
  }

  func testItIsNeverTakenBeforeItIsSaved() throws {
    let mark = try press(page("13:05").top?.took?.what, "13:05")
    XCTAssertEqual(page("13:05", sending: [mark.id]).top?.lines, ["Saving…"])
    var top = try XCTUnwrap(page("13:06").top)
    XCTAssertEqual(
      top.lines, ["Waiting for your iPhone.", "It's kept on this watch until then."])
    XCTAssertNil(top.took)
    // There is nothing to do now any more, but it keeps its place.
    XCTAssertFalse(top.isNow)
    XCTAssertEqual(top.said, "1:00\u{a0}PM, Waiting")
    XCTAssertEqual(top.undo?.label, "Undo")
    XCTAssertEqual(page("13:06").brief.words, "1 waiting to be saved")
    XCTAssertEqual(store.toSend(), [mark])
    try store.confirm([mark.id.text.uppercased()])
    XCTAssertEqual(store.toSend(), [])
    XCTAssertEqual(store.says(hasCode: true).open, [mark.id])
    XCTAssertEqual(page("13:06").top?.lines.first, "Waiting for your iPhone.")

    // Also with a list from before the press.
    try store.take(
      state: state(
        2, doses: doses([("13:00", 2, 2), ("21:00", 1, 1)], written: "09:10"),
        settled: [settled(mark, "saved", canUndo: true)]))
    top = try XCTUnwrap(page("13:07").top)
    XCTAssertEqual(top.lines, ["Taken"])
    XCTAssertTrue(top.isSaved)
    XCTAssertFalse(top.isNow)
    XCTAssertNil(top.took)
    XCTAssertNotNil(top.undo)
    XCTAssertEqual(store.says(hasCode: true).open, [])
    XCTAssertEqual(page("13:07").brief.words, "9:00\u{a0}PM, 1 dose")
  }

  func testAnUndo() throws {
    let mark = try press(page("13:05").top?.skip?.what, "13:05")
    let undo = try press(page("13:06").top?.undo?.what, "13:06")
    XCTAssertEqual(undo.what, .undo(of: mark.id))
    XCTAssertEqual(store.toSend(), [mark, undo])
    let top = try XCTUnwrap(page("13:07").top)
    XCTAssertEqual(
      top.lines,
      ["Undo is waiting for your iPhone.", "Until then, your records may still say Skipped."])
    XCTAssertNil(top.took)
    XCTAssertNil(top.undo)
    XCTAssertFalse(top.isNow)
    try store.take(
      state: state(
        2, doses: doses([("13:00", 2, 2)], written: "13:08"),
        settled: [settled(mark, "already"), settled(undo, "saved")]))
    XCTAssertEqual(page("13:09").top?.took?.label, "I took all 2")
    XCTAssertEqual(page("13:09").top?.isNow, true)
    XCTAssertEqual(page("13:09").top?.lines, [])
  }

  func testWhatElseCanBecomeOfAnUndo() throws {
    let mark = try press(page("13:05").top?.took?.what, "13:05")
    let undo = try press(.undo(of: mark.id), "13:06")
    let words = [
      "already": "This was changed meanwhile. Look on your iPhone.",
      "unknown": "We don't know if this was undone. Look on your iPhone.",
    ]
    for (n, (went, said)) in words.enumerated() {
      try store.take(
        state: state(
          n + 2, doses: doses([("13:00", 2, 0)], written: "13:08"),
          settled: [settled(mark, "saved"), settled(undo, went)]))
      XCTAssertEqual(page("13:09").top?.lines, [said])
      XCTAssertNil(page("13:09").top?.undo)
    }
  }

  func testWhatElseCanBecomeOfAMark() throws {
    let mark = try press(page("13:05").top?.took?.what, "13:05")
    let words = [
      ("already", ["This was already marked.", "Taken"]),
      ("partly", ["Some of these were saved. Look at 1:00\u{a0}PM on your iPhone."]),
      (
        "unknown",
        ["We don't know if this was saved. Look on your iPhone before you try again."]
      ),
    ]
    for (n, (went, said)) in words.enumerated() {
      try store.take(
        state: state(
          n + 2, doses: doses([("13:00", 2, 0)], written: "13:08"),
          settled: [settled(mark, went)]))
      XCTAssertEqual(page("13:09").top?.lines, said)
      XCTAssertEqual(page("13:09").top?.isSaved, false)
    }
    // One that was refused can be tried again, and the new try takes its place.
    try store.take(
      state: state(
        9, doses: doses([("13:00", 2, 2)], written: "09:10"), settled: [settled(mark, "refused")]))
    let top = try XCTUnwrap(page("13:10").top)
    XCTAssertEqual(top.lines, ["We couldn't save this. Please try again."])
    _ = try press(top.took?.what, "13:10")
    XCTAssertEqual(page("13:10").top?.lines.first, "Waiting for your iPhone.")
  }

  func testOnlyOpenOnesAreCounted() throws {
    try store.take(state: state(2, doses: doses([("13:00", 3, 2)], written: "09:10")))
    let what = page("13:05").top?.took?.what
    guard case .mark(_, let ids, .taken) = what else { return XCTFail("no mark") }
    XCTAssertEqual(ids.count, 2)
  }

  func testAPressIsNotSentAnyMoreAfterSevenDays() throws {
    let mark = try press(page("13:05").top?.took?.what, "13:05")
    let later = at("13:05").moment(in: madrid).addingTimeInterval(7 * 86_400 + 60)
    let there = Here(now: later, zone: madrid, clock: ClockWords(region: "US"))
    var late = DosesPage(store.read(now: later, zone: madrid), there)
    XCTAssertEqual(late.news.map(\.words), ["This was not saved. Look on your iPhone."])
    XCTAssertEqual(store.toSend(), [])
    try store.see(mark.id)
    late = DosesPage(store.read(now: later, zone: madrid), there)
    XCTAssertEqual(late.news, [])
  }

  func testOneThatThePhoneHadIsNotCalledLost() throws {
    let mark = try press(page("13:05").top?.took?.what, "13:05")
    try store.confirm([mark.id.text])
    let later = at("13:05").moment(in: madrid).addingTimeInterval(7 * 86_400 + 60)
    let there = Here(now: later, zone: madrid, clock: ClockWords(region: "US"))
    XCTAssertEqual(
      DosesPage(store.read(now: later, zone: madrid), there).news.map(\.words),
      ["We don't know if this was saved. Look on your iPhone before you try again."])
  }

  /// Nothing of the answers, the medicines and the times.
  private func says(_ words: [String]) throws -> Bool {
    let file = try String(
      contentsOf: root.appendingPathComponent("own/actions.json"), encoding: .utf8)
    return words.contains { file.contains($0) }
  }

  func testAfterSevenDaysOnlyWhatBecameOfItStays() throws {
    let what = ["medicationIds", "00000000-0000-4000-8000-000000000001", "pain", "13:00"]
    let mark = try press(page("13:05").top?.took?.what, "13:05")
    let checkIn = try press(.checkIn(pain: 3, mental: nil, energy: nil), "13:05")
    try store.confirm([checkIn.id.text])
    let end = date("13:05").addingTimeInterval(7 * 86_400)
    _ = store.read(now: end, zone: madrid)
    XCTAssertEqual(store.toSend(), [mark])
    XCTAssertTrue(try says(what))

    let now = store.read(now: end.addingTimeInterval(1), zone: madrid)
    XCTAssertFalse(try says(what))
    XCTAssertEqual(now.actions, [])
    XCTAssertEqual(now.old.map(\.kind), [.mark, .checkIn])
    XCTAssertEqual(now.old.map(\.went), [.refused, .unknown])
    XCTAssertEqual(store.says(hasCode: true).open, [])
    let result = try XCTUnwrap(CheckInResult(now.actions, old: now.old))
    XCTAssertEqual(
      result.lines,
      ["We don't know if your check-in was saved. Look on your iPhone before you save it again."])
    XCTAssertNil(result.again)
    try store.see(result.id)
    try store.see(mark.id)
    XCTAssertEqual(store.read(now: end.addingTimeInterval(2), zone: madrid).old, [])
  }

  func testWhatFailedIsAlsoNotKeptLonger() throws {
    let checkIn = try press(.checkIn(pain: 3, mental: nil, energy: nil), "13:05")
    try store.take(state: state(2, settled: [settled(checkIn, "refused")]))
    let now = store.read(now: date("13:05").addingTimeInterval(7 * 86_400 + 1), zone: madrid)
    XCTAssertFalse(try says(["pain"]))
    let result = CheckInResult(now.actions, old: now.old)
    XCTAssertEqual(result?.lines, ["This was not saved. Look on your iPhone."])
    XCTAssertNil(result?.again)
    // And nothing at all after 14 days.
    let late = store.read(now: date("13:05").addingTimeInterval(14 * 86_400 + 1), zone: madrid)
    XCTAssertEqual(late.old, [])
  }

  func testAResultThatComesLateIsSaidToo() throws {
    let mark = try press(page("13:05").top?.took?.what, "13:05")
    let later = date("13:05").addingTimeInterval(7 * 86_400 + 1)
    _ = store.read(now: later, zone: madrid)
    try store.take(state: state(2, settled: [settled(mark, "partly")]), now: later)
    XCTAssertEqual(store.read(now: later, zone: madrid).old.map(\.went), [.partly])
    try store.take(state: state(3, settled: [settled(mark, "saved")]), now: later)
    XCTAssertEqual(store.read(now: later, zone: madrid).old, [])
  }

  func testAfterSevenDaysNothingStaysIfNobodyIsSignedIn() throws {
    _ = try press(page("13:05").top?.took?.what, "13:05")
    _ = try press(.checkIn(pain: 3, mental: nil, energy: nil), "13:05")
    try store.take(state: state(2, turn: nil, owner: nil))
    let end = date("13:05").addingTimeInterval(7 * 86_400)
    _ = store.read(now: end, zone: madrid)
    XCTAssertEqual(store.toSend().count, 2)
    _ = store.read(now: end.addingTimeInterval(1), zone: madrid)
    XCTAssertEqual(store.toSend(), [])
    XCTAssertFalse(files().contains("actions.json"))
  }

  func testYesterdayUntilFour() throws {
    try store.take(
      state: state(
        2, doses: doses([("2027-01-03T23:00", 1, 1), ("08:00", 1, 1)], written: "00:05")))
    XCTAssertEqual(
      page("03:59").rows.map(\.name), ["Yesterday, 11:00\u{a0}PM", "8:00\u{a0}AM"])
    XCTAssertFalse(page("00:30").all.contains { $0.took == nil })
    XCTAssertFalse(page("04:00").all.contains { $0.day != nil })
  }

  func testWithoutAList() throws {
    XCTAssertEqual(
      page("2027-01-05T09:11").lines,
      ["We don't have today's doses yet. Open FAMILIA on your iPhone."])
    XCTAssertEqual(page("2027-01-05T09:11").all, [])
    XCTAssertEqual(page("2027-01-05T09:11").brief.words, "Not up to date")
    try store.take(state: state(2))
    XCTAssertEqual(page("13:00").lines.first, "Your doses are not on this watch.")
    XCTAssertEqual(page("13:00").brief.words, "Not on this watch")
    try store.take(state: state(3, doses: doses([], written: "09:10")))
    XCTAssertEqual(page("13:00").lines, ["No dose times yet. You set them on the website."])
    try store.take(state: state(4, doses: doses([("08:00", 2, 0)], written: "09:10")))
    XCTAssertEqual(page("13:00").lines, ["Nothing left to mark today."])
    XCTAssertEqual(page("13:00").rows.map(\.note), ["Taken"])
    try store.take(
      state: state(5, doses: doses([("2027-01-05T08:00", 1, 1)], written: "09:10")))
    XCTAssertEqual(page("13:00").lines, ["No dose times today."])
  }
}

final class ACheckInOnTheWatch: WithAWatch {
  private func answers(_ clock: String = "10:00") throws -> WatchAnswers {
    WatchAnswers(turn: try XCTUnwrap(GlanceID(turn)), here(clock))
  }

  func testTheThreeQuestions() throws {
    var answers = try self.answers()
    XCTAssertEqual(answers.question, .pain)
    XCTAssertNil(answers.what)
    answers.answer(3)
    XCTAssertEqual(answers.question, .mental)
    answers.back()
    XCTAssertEqual(answers[.pain], 3)
    answers.answer(4)
    answers.answer(nil)
    answers.answer(7)
    XCTAssertNil(answers.question)
    XCTAssertEqual(answers.what, .checkIn(pain: 4, mental: nil, energy: 7))
    XCTAssertEqual(
      answers.summary[1], Words.watchCheckInNotAnswered(question: Words.journalMental))
  }

  func testTheWordsOfACell() {
    XCTAssertEqual(CheckInQuestion.pain.scores, 0...10)
    XCTAssertEqual(CheckInQuestion.energy.scores, 1...10)
    XCTAssertEqual(CheckInQuestion.pain.place, "1 of 3")
    XCTAssertEqual(CheckInQuestion.pain.said(3), "Pain, 3 of 10")
    XCTAssertEqual(CheckInQuestion.pain.said(0), "Pain, 0 of 10. 0: No pain")
  }

  func testHalfAnswersStayUntilTheEndOfTheDay() throws {
    try store.take(state: state(1))
    var half = try answers()
    half.answer(3)
    try store.keep(half)
    XCTAssertEqual(store.read(now: date("23:59"), zone: madrid).answers, half)
    XCTAssertNil(store.read(now: date("2027-01-05T00:00"), zone: madrid).answers)
    XCTAssertFalse(files().contains("answers.json"))
  }

  func testWhatBecameOfIt() throws {
    try store.take(state: state(1))
    let one = try press(.checkIn(pain: 3, mental: nil, energy: nil), "10:00")
    func result(_ sending: Set<GlanceID> = []) -> CheckInResult? {
      CheckInResult(store.read(now: date("10:01"), zone: madrid).actions, sending: sending)
    }
    XCTAssertEqual(result([one.id])?.lines, ["Saving…"])
    XCTAssertEqual(result()?.lines.first, "Waiting for your iPhone.")
    try store.see(one.id)
    XCTAssertNil(result())
    // It was closed while it waited, so what went wrong is said again.
    try store.take(state: state(2, settled: [settled(one, "refused")]))
    XCTAssertEqual(result()?.lines, ["We couldn't save it. Try again in a moment."])
    XCTAssertEqual(result()?.again, one.what)
    try store.take(state: state(3, settled: [settled(one, "saved")]))
    XCTAssertEqual(result()?.lines, ["Your check-in is saved."])
    XCTAssertEqual(result()?.isSaved, true)
    try store.see(one.id)
    XCTAssertEqual(store.read(now: date("10:02"), zone: madrid).actions, [])
  }
}

final class TheCardOnTheWatch: WithAWatch {
  private func page(_ now: Date) -> CardPage {
    CardPage(store.read(now: now, zone: madrid), now: now)
  }

  func testItSaysWhyItIsNotHere() throws {
    try store.take(state: state(1))
    XCTAssertEqual(
      page(date("10:00")),
      .words([
        "Your card is not on this watch.",
        "To keep it here, open FAMILIA on your iPhone: Me, then Widgets, watch and Siri.",
        "For an emergency call, press and hold the side button.",
      ]))
    try store.take(state: state(2, card: ["is": "none"]))
    guard case .words(let words) = page(date("10:00")) else { return XCTFail("a card") }
    XCTAssertEqual(words.first, "You don't have a card yet. Make it on your iPhone.")
  }

  func testItSaysThatItIsACopyOnceItIsOld() throws {
    func isCopy(_ clock: String) -> Bool? {
      guard case .card(_, let isCopy) = page(date(clock)) else { return nil }
      return isCopy
    }
    try store.take(state: state(1, card: keep), now: date("10:00"))
    try store.take(card: card(), hasCode: true)
    XCTAssertEqual(isCopy("11:00"), false)
    XCTAssertEqual(isCopy("2027-01-05T10:01"), true)
    let newer = "2027-01-04T10:30:00.000Z"
    try store.take(
      state: state(2, card: ["is": "keep", "updatedAt": newer]), now: date("11:30"))
    XCTAssertEqual(isCopy("11:31"), true)
  }

  func testAnAddressThatCalls() {
    XCTAssertEqual(CardPage.call("+44 20 7946 0000")?.absoluteString, "tel:+442079460000")
    XCTAssertNil(CardPage.call("ask Ben"))
  }
}

final class TheWatchFace: XCTestCase {
  func testItSaysWhatTheWidgetSays() throws {
    let file = try XCTUnwrap(ForWatch.read(Examples.read("for-watch.all.json"))?.face)
    let kept = KeptForWidgets(face: .file(file))
    let words = DoseWords(kept, here("13:00"))
    XCTAssertEqual(words.lead, .time(ClockTime("8:00 PM")))
    XCTAssertEqual(words.line, "Next dose 8:00\u{a0}PM")
    XCTAssertEqual(words.onFace, words)
    // Signed out, private, too old, and a day with nothing left all look the same.
    for none in [KeptForWidgets(face: .nothing), KeptForWidgets(face: .unreadable)] {
      XCTAssertEqual(DoseWords(none, here("13:00")).onFace, .hiddenOutside)
    }
    XCTAssertEqual(DoseWords(kept, here("2027-01-05T09:00")).onFace, .hiddenOutside)
    let nothing = GlanceTimes(hasTimes: true, times: [])
    XCTAssertEqual(DoseWords.of(nothing, waiting: [], here("13:00")).onFace, .hiddenOutside)
    let plan = WidgetPlan.doses(kept, now: date("13:00"), zone: madrid)
    XCTAssertTrue(plan.moments.contains(date("20:00")))
  }
}
