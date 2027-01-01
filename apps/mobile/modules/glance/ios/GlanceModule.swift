// What JavaScript can call. Each is explained in modules/glance/index.ts, and has the same name there.

import ExpoModulesCore
import UIKit
import WidgetKit

public final class GlanceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FamiliaGlance")

    Events(GlanceEvent.allCases.map(\.rawValue))
    OnCreate {
      GlanceEvents.listen { [weak self] event, json in
        self?.sendEvent(event.rawValue, ["json": json])
      }
    }
    OnDestroy { GlanceEvents.listen(nil) }
    OnStartObserving("action") { GlanceEvents.set(.action, isHeard: true) }
    OnStopObserving("action") { GlanceEvents.set(.action, isHeard: false) }
    OnStartObserving("fromWatch") { GlanceEvents.set(.fromWatch, isHeard: true) }
    OnStopObserving("fromWatch") { GlanceEvents.set(.fromWatch, isHeard: false) }
    OnStartObserving("opened") { GlanceEvents.set(.opened, isHeard: true) }
    OnStopObserving("opened") { GlanceEvents.set(.opened, isHeard: false) }
    OnStartObserving("unlocked") { GlanceEvents.set(.unlocked, isHeard: true) }
    OnStopObserving("unlocked") { GlanceEvents.set(.unlocked, isHeard: false) }
    OnStartObserving("zoneChanged") { GlanceEvents.set(.zoneChanged, isHeard: true) }
    OnStopObserving("zoneChanged") { GlanceEvents.set(.zoneChanged, isHeard: false) }
    OnStartObserving("watchChanged") { GlanceEvents.set(.watchChanged, isHeard: true) }
    OnStopObserving("watchChanged") { GlanceEvents.set(.watchChanged, isHeard: false) }
    OnStartObserving("cardFailed") { GlanceEvents.set(.cardFailed, isHeard: true) }
    OnStopObserving("cardFailed") { GlanceEvents.set(.cardFailed, isHeard: false) }

    AsyncFunction("read") { (what: String) throws -> String? in
      let file = try kept(what)
      return try files { try $0.read(file) }.map { String(decoding: $0, as: UTF8.self) }
    }
    AsyncFunction("write") { (what: String, json: String) throws in
      let file = try kept(what)
      try files { try $0.write(file, Data(json.utf8)) }
    }
    AsyncFunction("remove") { (what: String) throws in
      let file = try kept(what)
      try files { try $0.remove(file) }
    }

    AsyncFunction("actions") { () throws -> [[String: String?]] in
      try files { try $0.actions() }.map { action in
        ["id": action.id, "json": action.json, "triedAt": action.triedAt]
      }
    }
    AsyncFunction("noteTry") { (id: String) throws in try files { try $0.noteTry(id) } }
    AsyncFunction("removeAction") { (id: String) throws in try files { try $0.removeAction(id) } }
    AsyncFunction("tell") { (id: String, went: String) in GlanceStore.tell(id, went) }

    AsyncFunction("reloadWidgets") { () in WidgetCenter.shared.reloadAllTimelines() }

    AsyncFunction("isUnlocked") { () async -> Bool in
      await MainActor.run { UIApplication.shared.isProtectedDataAvailable }
    }
    AsyncFunction("beginTime") { () async -> Int in await TimeToFinish.begin() }
    AsyncFunction("endTime") { (id: Int) async in await TimeToFinish.end(id) }

    AsyncFunction("watch") { () async -> [String: Bool] in
      let (isPaired, hasApp) = await WatchLink.shared.watch()
      return ["isPaired": isPaired, "hasApp": hasApp]
    }
    AsyncFunction("sendToWatch") { (state: String) async throws in
      try await coded { try await WatchLink.shared.send(state: Data(state.utf8)) }
    }
    AsyncFunction("sendCard") { (card: String?) async throws in
      try await coded { try await WatchLink.shared.send(card: card.map { Data($0.utf8) }) }
    }
    // Only Android needs to be told when to draw.
    AsyncFunction("drawAgainAt") { (_: Double?) in }
  }
}

private func kept(_ what: String) throws -> KeptFile {
  guard let file = KeptFile(rawValue: what) else { throw withCode(GlanceTrouble.failed) }
  return file
}

private func files<Result>(_ job: (GlanceFiles) throws -> Result) throws -> Result {
  do {
    return try GlanceStore.use(job)
  } catch {
    throw withCode(error)
  }
}

private func coded(_ job: () async throws -> Void) async throws {
  do {
    try await job()
  } catch {
    throw withCode(error)
  }
}

/// JavaScript gets the code, and nothing that says what is in a file or where it is.
private func withCode(_ error: Error) -> Exception {
  let code = GlanceTrouble(error).rawValue
  return Exception(name: "GlanceTrouble", description: "glance: \(code)", code: code)
}

/// Time to finish something after the app has gone to the back.
@MainActor
private enum TimeToFinish {
  private static var last = 0
  private static var open: [Int: UIBackgroundTaskIdentifier] = [:]

  static func begin() -> Int {
    last += 1
    let id = last
    // iOS ends the app if nobody says that it is done, also when the time is over.
    open[id] = UIApplication.shared.beginBackgroundTask(withName: "glance") {
      MainActor.assumeIsolated { end(id) }
    }
    return id
  }

  static func end(_ id: Int) {
    guard let task = open.removeValue(forKey: id), task != .invalid else { return }
    UIApplication.shared.endBackgroundTask(task)
  }
}
