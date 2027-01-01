// The way between iPhone and watch, from the first moment of the app on. Section 4.7 and 7.2 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// The other side is targets/watch/PhoneLink.swift. What is sent, by name, so that both sides agree:
//   to the watch    "state": `ForWatch`, as Data. A file with the metadata "card": true is `CardFile`
//   from the watch  "actions": a list of `GlanceAction`, each as Data. "says": `FromWatch`, as Data
//   the answer      "kept": the IDs that are safe here now. "known": what became of an ID before

import Foundation
import WatchConnectivity

final class WatchLink: NSObject, WCSessionDelegate {
  static let shared = WatchLink()

  /// Nil on an iPad, which has no watch.
  private let session: WCSession? = WCSession.isSupported() ? .default : nil
  private let lock = NSLock()
  private var isAsked = false
  private var hasAnswered = false
  private var waiting: [CheckedContinuation<Void, Never>] = []

  func start() {
    lock.lock()
    let isFirst = !isAsked
    isAsked = true
    lock.unlock()
    guard isFirst, let session else { return }
    session.delegate = self
    session.activate()
  }

  /// Until iOS has said what there is, `isPaired` is false for everyone.
  private func ready() async -> WCSession? {
    guard let session else { return nil }
    start()
    await withCheckedContinuation { (one: CheckedContinuation<Void, Never>) in
      lock.lock()
      let isThere = hasAnswered
      if !isThere { waiting.append(one) }
      lock.unlock()
      if isThere { one.resume() }
    }
    return session
  }

  func watch() async -> (isPaired: Bool, hasApp: Bool) {
    guard let session = await ready() else { return (false, false) }
    return (session.isPaired, session.isPaired && session.isWatchAppInstalled)
  }

  /// On both ways, since a closed watch app is not surely woken. A newer state takes the place of one
  /// that is still on its way.
  func send(state: Data) async throws {
    guard let session = await ready() else { throw GlanceTrouble.noWatch }
    for one in session.outstandingUserInfoTransfers where one.userInfo["state"] != nil {
      one.cancel()
    }
    guard session.isPaired, session.isWatchAppInstalled else { throw GlanceTrouble.noWatch }
    let all = ["state": state]
    try session.updateApplicationContext(all)
    session.transferUserInfo(all)
  }

  /// Nil only cancels one that is on its way.
  func send(card: Data?) async throws {
    guard let session = await ready() else {
      if card == nil { return }
      throw GlanceTrouble.noWatch
    }
    for one in session.outstandingFileTransfers { one.cancel() }
    try removeCards()
    guard let card else { return }
    guard session.isPaired, session.isWatchAppInstalled else { throw GlanceTrouble.noWatch }
    let folder = try cards()
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let file = folder.appendingPathComponent("\(UUID().uuidString).json")
    // iOS reads it when the watch is near, and the phone may be locked then.
    try card.write(
      to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    session.transferFile(file, metadata: ["card": true])
  }

  /// A folder that is never in a backup.
  private func cards() throws -> URL {
    try FileManager.default
      .url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent("glance-card", isDirectory: true)
  }
  private func removeCards() throws {
    let folder = try cards()
    guard FileManager.default.fileExists(atPath: folder.path) else { return }
    try FileManager.default.removeItem(at: folder)
  }

  // ---- What iOS says ----

  func session(
    _ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?
  ) {
    lock.lock()
    hasAnswered = true
    let all = waiting
    waiting = []
    lock.unlock()
    for one in all { one.resume() }
  }

  /// Another watch, or our app was put on it or removed. JavaScript then sends all of it again.
  func sessionWatchStateDidChange(_ session: WCSession) { GlanceEvents.send(.watchChanged) }

  func sessionDidBecomeInactive(_ session: WCSession) {}
  /// Someone uses another watch now.
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }

  /// It has come, or it never will. Our copy isn't needed any more.
  func session(
    _ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?
  ) {
    let file = fileTransfer.file.fileURL
    // The copy of one that we stopped ourselves is gone already, and nobody has to hear of it.
    let isOurs = FileManager.default.fileExists(atPath: file.path)
    try? FileManager.default.removeItem(at: file)
    if error != nil, isOurs { GlanceEvents.send(.cardFailed) }
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    _ = take(userInfo)
  }
  func session(
    _ session: WCSession, didReceiveMessage message: [String: Any],
    replyHandler: @escaping ([String: Any]) -> Void
  ) {
    replyHandler(take(message))
  }

  /// Only what is in a file is said to be kept. What isn't named in the answer stays on the watch.
  private func take(_ sent: [String: Any]) -> [String: Any] {
    var kept: [String] = []
    var known: [String: String] = [:]
    for action in sent["actions"] as? [Data] ?? [] {
      let fields = (try? JSONSerialization.jsonObject(with: action)) as? [String: Any]
      guard let id = fields?["id"] as? String else { continue }
      switch try? GlanceStore.take(action) {
      case .kept: kept.append(id)
      case .known(let went): known[id] = went
      case .notTheirs, nil: break
      }
    }
    if let says = sent["says"] as? Data {
      GlanceEvents.send(.fromWatch, String(decoding: says, as: UTF8.self))
    }
    return ["kept": kept, "known": known]
  }
}
