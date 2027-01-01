// Time from iOS to finish something after the app has gone to the back, or while it was only started for
// the watch.

import UIKit

enum TimeToFinish {
  private static let lock = NSLock()
  private static var last = 0
  private static var open: [Int: UIBackgroundTaskIdentifier] = [:]
  /// Actions from the watch that nobody has settled yet.
  private static var actions: [String: Int] = [:]

  @MainActor static func begin() -> Int {
    let id = next()
    // iOS ends the app if nobody says that it is done, also when the time is over.
    let task = UIApplication.shared.beginBackgroundTask(withName: "glance") {
      MainActor.assumeIsolated { end(id) }
    }
    lock.lock()
    open[id] = task
    lock.unlock()
    return id
  }

  @MainActor static func end(_ id: Int) {
    lock.lock()
    let task = open.removeValue(forKey: id)
    actions = actions.filter { $0.value != id }
    lock.unlock()
    guard let task, task != .invalid else { return }
    UIApplication.shared.endBackgroundTask(task)
  }

  /// It has begun when this returns: after the answer to the watch, iOS may stop the app at once. It ends
  /// when JavaScript says what became of the action, or when iOS says that the time is over.
  static func begin(for action: String) {
    let begin = {
      MainActor.assumeIsolated {
        let id = self.begin()
        lock.lock()
        actions[action.uppercased()] = id
        lock.unlock()
      }
    }
    // What comes from the watch comes on a thread of its own.
    if Thread.isMainThread { begin() } else { DispatchQueue.main.sync(execute: begin) }
  }

  static func end(for action: String) {
    lock.lock()
    let id = actions[action.uppercased()]
    lock.unlock()
    guard let id else { return }
    Task { @MainActor in end(id) }
  }

  private static func next() -> Int {
    lock.lock()
    defer { lock.unlock() }
    last += 1
    return last
  }
}
