// What JavaScript hears from the phone, the watch and Siri: `GlanceEvent` in modules/glance/index.ts.

import ExpoModulesCore
import Foundation
import UIKit
import WidgetKit

enum GlanceEvent: String, CaseIterable {
  case action, fromWatch, opened, unlocked, zoneChanged, watchChanged, cardFailed

  /// The app can be started by the watch or by Siri, long before JavaScript listens. What they said
  /// then is kept until it does. The others don't matter then: JavaScript looks at all of it when it
  /// starts.
  var isKept: Bool { self == .action || self == .fromWatch || self == .opened }
}

enum GlanceEvents {
  private static let lock = NSLock()
  private static var hear: ((GlanceEvent, String?) -> Void)?
  private static var heard: Set<GlanceEvent> = []
  private static var kept: [GlanceEvent: String] = [:]

  static func listen(_ hear: ((GlanceEvent, String?) -> Void)?) {
    lock.lock()
    defer { lock.unlock() }
    self.hear = hear
    heard = []
  }

  static func send(_ event: GlanceEvent, _ json: String? = nil) {
    lock.lock()
    let hear = heard.contains(event) ? hear : nil
    // Only the newest one: an action is in its file, and the watch says all of its state each time.
    if hear == nil, event.isKept { kept[event] = json }
    lock.unlock()
    hear?(event, json)
  }

  /// JavaScript has begun to listen, or has stopped.
  static func set(_ event: GlanceEvent, isHeard: Bool) {
    lock.lock()
    if isHeard { heard.insert(event) } else { heard.remove(event) }
    let waiting = isHeard ? kept.removeValue(forKey: event) : nil
    lock.unlock()
    if let waiting { send(event, waiting) }
  }
}

/// Runs at every start of the app, also in the background, and before JavaScript.
public final class GlanceLaunch: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    WatchLink.shared.start()
    let center = NotificationCenter.default
    center.addObserver(
      forName: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil, queue: .main
    ) { _ in GlanceEvents.send(.unlocked) }
    center.addObserver(
      forName: NSNotification.Name.NSSystemTimeZoneDidChange, object: nil, queue: .main
    ) { _ in
      // Widgets show no dose time in another zone than the one that the file was written in.
      WidgetCenter.shared.reloadAllTimelines()
      GlanceEvents.send(.zoneChanged)
    }
    return true
  }
}
