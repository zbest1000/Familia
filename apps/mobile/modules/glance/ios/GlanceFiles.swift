// The files that the iPhone keeps for its widgets, for Siri and from the watch, and the rules by which
// an action is taken. Sections 4.6 and 7.2 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// This module is a part of its own, so it can't see the types in native/ios/shared. It moves whole
// files, and of an action it reads only these fields: `id`, `owner`, `is`, `at`, `from` and `n`.
//
// Only Foundation here, so that this is tested without an iPhone: `swift test` in apps/mobile.

import Foundation

/// What JavaScript gets as `code`: `Why` in modules/glance/index.ts.
enum GlanceTrouble: String, Error {
  case locked, noRoom, noWatch, notHere, failed

  /// What a fault of the file system means for the person.
  init(_ error: Error) {
    if let known = error as? GlanceTrouble {
      self = known
      return
    }
    switch (error as? CocoaError)?.code {
    // A file with a protection can't be read or made while the phone is locked.
    case .fileReadNoPermission, .fileWriteNoPermission: self = .locked
    case .fileWriteOutOfSpace: self = .noRoom
    default: self = .failed
    }
  }
}

enum KeptFile: String, CaseIterable {
  case glance, waiting, doses, whose, settled, forWatch

  /// The widgets read these two, so they are in the folder of the App Group.
  var isForWidgets: Bool { self == .glance || self == .waiting }
  /// These two say which doses are open. Only Siri and JavaScript read them, and only on an unlocked
  /// phone. The others are needed while it is locked: to draw a widget, and to take what the watch sends.
  var isOnlyWhileUnlocked: Bool { self == .doses || self == .forWatch }
}

/// What came from the watch or Siri and isn't settled.
struct WaitingAction: Equatable {
  /// The name of its file.
  let id: String
  let json: String
  /// When it was first sent to the API.
  let triedAt: String?
}

struct GlanceFiles {
  /// In the App Group. The same name as in native/ios/shared/Folder.swift.
  static let folder = "Glance"
  let forWidgets: URL
  let own: URL

  private var outbox: URL { own.appendingPathComponent("outbox", isDirectory: true) }

  // ---- Whole files ----

  private func url(_ file: KeptFile) -> URL {
    (file.isForWidgets ? forWidgets : own).appendingPathComponent("\(file.rawValue).json")
  }

  /// Nil if it isn't there. It throws if it is there and can't be read.
  func read(_ file: KeptFile) throws -> Data? { try read(url(file)) }

  private func read(_ url: URL) throws -> Data? {
    do {
      return try Data(contentsOf: url)
    } catch CocoaError.fileReadNoSuchFile, CocoaError.fileNoSuchFile {
      return nil
    }
  }

  /// Whole or not at all.
  func write(_ file: KeptFile, _ data: Data) throws {
    try write(
      data, to: url(file), in: file.isForWidgets ? forWidgets : own,
      onlyWhileUnlocked: file.isOnlyWhileUnlocked)
  }

  private func write(
    _ data: Data, to url: URL, in folder: URL, onlyWhileUnlocked: Bool = false
  ) throws {
    try prepare(folder)
    #if canImport(Darwin)
      let protection: Data.WritingOptions =
        onlyWhileUnlocked
        ? .completeFileProtection : .completeFileProtectionUntilFirstUserAuthentication
      try data.write(to: url, options: [.atomic, protection])
    #else
      try data.write(to: url, options: .atomic)
    #endif
  }

  /// Keeps the folder out of backups. Not the files: one that is written anew loses its mark.
  private func prepare(_ folder: URL) throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    #if canImport(Darwin)
      var folder = folder
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try folder.setResourceValues(values)
    #endif
  }

  func remove(_ file: KeptFile) throws { try remove(url(file)) }

  private func remove(_ url: URL) throws {
    do {
      try FileManager.default.removeItem(at: url)
    } catch CocoaError.fileNoSuchFile, CocoaError.fileReadNoSuchFile {
      // That is what was wanted.
    }
  }

  // ---- Actions ----

  /// A name from JavaScript never leads out of the folder.
  private func url(ofAction id: String, _ ending: String) throws -> URL {
    guard !id.isEmpty, !id.hasPrefix("."), !id.contains("/") else { throw GlanceTrouble.failed }
    return outbox.appendingPathComponent("\(id).\(ending)")
  }

  func actions() throws -> [WaitingAction] {
    let names: [String]
    do {
      names = try FileManager.default.contentsOfDirectory(atPath: outbox.path)
    } catch CocoaError.fileReadNoSuchFile, CocoaError.fileNoSuchFile {
      return []
    }
    return try names.filter { $0.hasSuffix(".json") }.sorted().compactMap { name in
      let id = String(name.dropLast(".json".count))
      guard let data = try read(outbox.appendingPathComponent(name)) else { return nil }
      let tried = try read(url(ofAction: id, "tried"))
      return WaitingAction(
        id: id, json: String(decoding: data, as: UTF8.self),
        triedAt: tried.map { String(decoding: $0, as: UTF8.self) })
    }
  }

  /// Only the first time counts.
  func noteTry(_ id: String, now: Date = Date()) throws {
    guard try read(url(ofAction: id, "json")) != nil else { return }
    let tried = try url(ofAction: id, "tried")
    guard try read(tried) == nil else { return }
    let format = ISO8601DateFormatter()
    format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    try write(Data(format.string(from: now).utf8), to: tried, in: outbox)
  }

  /// The action first: without its try, one that was sent would look as if it never was.
  func removeAction(_ id: String) throws {
    try remove(url(ofAction: id, "json"))
    try remove(url(ofAction: id, "tried"))
  }

  enum Taken: Equatable { case kept(isNew: Bool), known(String), notTheirs }

  /// The same for the watch and for Siri. It throws if the action can't be kept: then whoever made it
  /// must keep it. Only after this may anyone be told that it is kept.
  func take(_ action: Data) throws -> Taken {
    let fields = Fields(action)
    guard let id = fields.uuid("id"), let owner = fields.text("owner") else {
      throw GlanceTrouble.failed
    }
    guard let whose = try read(.whose).map(Fields.init), whose.text("owner") == owner else {
      return .notTheirs
    }
    if let settled = try read(.settled).map(Fields.init), settled.text("owner") == owner,
      let went = settled.list("settled").first(where: { $0.uuid("id") == id })?.text("went")
    {
      return .known(went)
    }
    // In small letters, so that the same one always has the same name.
    let name = id.uuidString.lowercased()
    let file = try url(ofAction: name, "json")
    if try read(file) != nil { return .kept(isNew: false) }
    try write(action, to: file, in: outbox)
    // It is kept, whatever happens now. The phone app writes all of them anew when it runs.
    if fields.text("is") == "mark", let at = fields.text("at") { try? noteWaiting(at, name) }
    return .kept(isNew: true)
  }

  /// Only as long as the widgets show the next dose: otherwise no dose time is in that folder.
  private func noteWaiting(_ at: String, _ id: String) throws {
    guard let glance = try read(.glance).map(Fields.init), glance.has("nextDose"),
      let turn = glance.text("turn")
    else { return }
    let before = try read(.waiting).map(Fields.init)
    let isOfThisTurn = before?.text("turn") == turn
    var times: [[String: String]] = (isOfThisTurn ? before?.list("times") ?? [] : [])
      .compactMap { one in
        guard let at = one.text("at"), let id = one.text("actionId") else { return nil }
        return ["at": at, "actionId": id]
      }
    times.append(["at": at, "actionId": id])
    let all: [String: Any] = ["v": 1, "turn": turn, "times": times]
    try write(.waiting, JSONSerialization.data(withJSONObject: all, options: .sortedKeys))
  }

  /// The times of what waits, for Siri. From the actions, because the widgets may show none.
  func waitingTimes() -> [String] {
    ((try? actions()) ?? []).compactMap { action in
      let fields = Fields(Data(action.json.utf8))
      return fields.text("is") == "mark" ? fields.text("at") : nil
    }
  }

  /// The `n` of the next action of Siri. Only the order of those that still wait counts, so nothing
  /// has to be kept for it.
  func nextNumber() -> Int {
    let all = ((try? actions()) ?? []).map { Fields(Data($0.json.utf8)) }
    return (all.filter { $0.text("from") == "siri" }.compactMap { $0.number("n") }.max() ?? 0) + 1
  }

  /// Whether an action is still there and nobody has begun to send it. False if that can't be read.
  func isUnsent(_ id: UUID) -> Bool {
    let name = id.uuidString.lowercased()
    guard let isThere = try? read(url(ofAction: name, "json")) != nil,
      let isTried = try? read(url(ofAction: name, "tried")) != nil
    else { return false }
    return isThere && !isTried
  }

  /// What became of an action, if that is known already.
  func result(of id: UUID) -> String? {
    guard let settled = try? read(.settled) else { return nil }
    return Fields(settled).list("settled").first { $0.uuid("id") == id }?.text("went")
  }
}

/// The few fields that this module reads. Nothing for what is no JSON.
private struct Fields {
  private let all: [String: Any]

  init(_ data: Data) {
    all = ((try? JSONSerialization.jsonObject(with: data)) as? [String: Any]) ?? [:]
  }
  private init(_ all: [String: Any]) { self.all = all }

  func text(_ name: String) -> String? { all[name] as? String }
  func number(_ name: String) -> Int? { all[name] as? Int }
  func uuid(_ name: String) -> UUID? { text(name).flatMap { UUID(uuidString: $0) } }
  func has(_ name: String) -> Bool { all[name] is [String: Any] }
  func list(_ name: String) -> [Fields] {
    (all[name] as? [Any] ?? []).compactMap { ($0 as? [String: Any]).map { Fields($0) } }
  }
}
