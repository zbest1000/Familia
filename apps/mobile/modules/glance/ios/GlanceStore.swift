// What the shortcuts of Siri can call, in native/ios/FamiliaShortcuts.swift. They run in the main app,
// so they use the same files as JavaScript and the watch, and one after the other.

import Foundation
import WidgetKit

public enum GlanceStore {
  public enum Taken: Equatable {
    case kept
    /// It was settled before. What became of it: `Went` in packages/domain.
    case known(String)
    case notTheirs
  }

  /// Keeps an action and tells JavaScript about it. The same for the watch and for Siri. It throws if
  /// the action can't be kept.
  public static func take(_ action: Data) throws -> Taken {
    switch try use({ try $0.take(action) }) {
    case .known(let went): return .known(went)
    case .notTheirs: return .notTheirs
    case .kept(let isNew):
      if isNew {
        WidgetCenter.shared.reloadAllTimelines()
        GlanceEvents.send(.action, String(decoding: action, as: UTF8.self))
      }
      return .kept
    }
  }

  /// "doses" or "whose". Nil if it isn't there or can't be read, such as the doses on a locked phone.
  public static func read(_ what: String) -> Data? {
    guard let file = KeptFile(rawValue: what) else { return nil }
    return try? use { try $0.read(file) }
  }

  /// Times that wait, so that Siri doesn't offer them.
  public static func waiting() -> [String] {
    (try? use { $0.waitingTimes() }) ?? []
  }

  /// What became of an action, or nil if nobody knows after `seconds`.
  public static func result(of id: UUID, within seconds: Double) async -> String? {
    let end = Date().addingTimeInterval(seconds)
    while true {
      if let went = told(id) ?? (try? use { $0.result(of: id) }) { return went }
      guard Date() < end else { return nil }
      do {
        try await Task.sleep(nanoseconds: 100_000_000)
      } catch {
        return nil
      }
    }
  }

  // ---- For this module only ----

  private static let lock = NSLock()
  private static var results: [UUID: String] = [:]

  /// What JavaScript says of an action. A result of `settled` comes at the same time.
  static func tell(_ id: String, _ went: String) {
    guard let id = UUID(uuidString: id) else { return }
    lock.lock()
    defer { lock.unlock() }
    results[id] = went
  }

  private static func told(_ id: UUID) -> String? {
    lock.lock()
    defer { lock.unlock() }
    return results[id]
  }

  /// One after the other: JavaScript, the watch and Siri each come on a thread of their own. What it
  /// throws is always a `GlanceTrouble`.
  static func use<Result>(_ job: (GlanceFiles) throws -> Result) throws -> Result {
    lock.lock()
    defer { lock.unlock() }
    do {
      return try job(try files())
    } catch {
      throw GlanceTrouble(error)
    }
  }

  private static func files() throws -> GlanceFiles {
    let manager = FileManager.default
    // plugins/with-glance.js writes the name of the App Group there.
    guard let group = Bundle.main.object(forInfoDictionaryKey: "FamiliaAppGroup") as? String,
      let shared = manager.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { throw GlanceTrouble.failed }
    let own = try manager.url(
      for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    return GlanceFiles(
      forWidgets: shared.appendingPathComponent(GlanceFiles.folder, isDirectory: true),
      own: own.appendingPathComponent(GlanceFiles.folder, isDirectory: true))
  }
}
