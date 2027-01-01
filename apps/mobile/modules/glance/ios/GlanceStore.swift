// What the shortcuts of Siri can call, in native/ios/FamiliaShortcuts.swift. They run in the main app,
// so they use the same files as JavaScript and the watch, and one after the other.

import Foundation
import Network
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
  public static func take(_ action: Data) throws -> Taken { try take(action, ifNew: {}) }

  /// `ifNew` comes before JavaScript hears of it.
  static func take(_ action: Data, ifNew: () -> Void) throws -> Taken {
    switch try use({ try $0.take(action) }) {
    case .known(let went): return .known(went)
    case .notTheirs: return .notTheirs
    case .kept(let isNew):
      if isNew {
        ifNew()
        WidgetCenter.shared.reloadAllTimelines()
        GlanceEvents.send(.action, String(decoding: action, as: UTF8.self))
      }
      return .kept
    }
  }

  /// "doses" or "whose". Nil if it isn't there. It throws if it is there and can't be read, such as the
  /// doses on a locked phone.
  public static func read(_ what: String) throws -> Data? {
    guard let file = KeptFile(rawValue: what) else { throw GlanceTrouble.failed }
    return try use { try $0.read(file) }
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

  /// The `n` of a new action of Siri.
  public static func nextNumber() -> Int {
    (try? use { $0.nextNumber() }) ?? 1
  }

  /// Whether an action is kept and nobody has begun to send it. False if nobody can tell.
  public static func isUnsent(_ id: UUID) -> Bool {
    (try? use { $0.isUnsent(id) }) ?? false
  }

  /// Whether the iPhone has no connection at all now.
  public static func isOffline() async -> Bool {
    let monitor = NWPathMonitor()
    return await withCheckedContinuation { answer in
      monitor.pathUpdateHandler = { path in
        // It tells once by itself, and then of each change. Only the first one counts.
        monitor.pathUpdateHandler = nil
        monitor.cancel()
        answer.resume(returning: path.status == .unsatisfied)
      }
      monitor.start(queue: DispatchQueue(label: "glance.connection"))
    }
  }

  /// Opens one of the three addresses of src/navigation/open-from.ts. JavaScript gets it at once, or as
  /// soon as it listens: a shortcut can be what starts the app.
  public static func open(_ address: URL?) {
    if let address { GlanceEvents.send(.opened, address.absoluteString) }
  }

  // ---- For this module only ----

  private static let lock = NSLock()
  private static var results: [UUID: String] = [:]

  /// What JavaScript says of an action. A result of `settled` comes at the same time.
  static func tell(_ id: String, _ went: String) {
    TimeToFinish.end(for: id)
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
