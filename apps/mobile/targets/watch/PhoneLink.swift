// The way between watch and iPhone, and all that only a watch has: its Keychain, its passcode and the
// light taps on the wrist. Sections 4.7, 5.4 and 7.2 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md. The rules are in
// native/ios/shared/WatchStore.swift.
//
// The other side is modules/glance/ios/WatchLink.swift, where the names of what is sent are explained.

import Accessibility
import LocalAuthentication
import Security
import SwiftUI
import WatchConnectivity
import WatchKit
import WidgetKit

/// Stays on this watch: no backup brings it to another one.
private struct TurnInKeychain: KeepsTurn {
  private struct Trouble: Error { let status: OSStatus }

  private var place: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: GlanceFolder.name,
      kSecAttrAccount as String: "turn",
    ]
  }

  func read() throws -> String? {
    var wanted = place
    wanted[kSecReturnData as String] = true
    wanted[kSecMatchLimit as String] = kSecMatchLimitOne
    var found: CFTypeRef?
    let status = SecItemCopyMatching(wanted as CFDictionary, &found)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let data = found as? Data else { throw Trouble(status: status) }
    return String(decoding: data, as: UTF8.self)
  }

  func write(_ turn: String?) throws {
    let gone = SecItemDelete(place as CFDictionary)
    guard gone == errSecSuccess || gone == errSecItemNotFound else { throw Trouble(status: gone) }
    guard let turn else { return }
    var new = place
    new[kSecValueData as String] = Data(turn.utf8)
    // A state can come while the watch is locked.
    new[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    let added = SecItemAdd(new as CFDictionary, nil)
    guard added == errSecSuccess else { throw Trouble(status: added) }
  }
}

/// Whether the watch has a passcode. Nil if it doesn't say.
private func hasPasscode() -> Bool? {
  var error: NSError?
  if LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) { return true }
  guard let error, error.domain == LAErrorDomain,
    error.code == LAError.Code.passcodeNotSet.rawValue
  else { return nil }
  return false
}

final class PhoneLink: NSObject, WCSessionDelegate {
  static let shared = PhoneLink()

  let store: WatchStore
  private var session: WCSession { .default }
  private let lock = NSLock()
  private var lastSaid: FromWatch?

  /// Something is new in the files. Called from any thread.
  var changed: () -> Void = {}
  /// The session has answered, so a state that waited is taken. Called from any thread.
  var isReady: () -> Void = {}
  /// These are not on their way any more. Called from any thread.
  var stopped: (Set<GlanceID>) -> Void = { _ in }

  override init() {
    // Without this folder nothing can be kept, and nothing of it is ever drawn.
    let own =
      FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
      ?? FileManager.default.temporaryDirectory
    store = WatchStore(
      own: own.appendingPathComponent(GlanceFolder.name, isDirectory: true),
      group: GlanceFolder.url(in: AppGroup.id), turns: TurnInKeychain())
    super.init()
  }

  func start() {
    session.delegate = self
    session.activate()
  }

  /// At each look at the watch: what came while it was locked is taken now, and what waits goes again.
  func comeToFront() {
    guard session.activationState == .activated else { return }
    take(session.receivedApplicationContext)
    say()
    sendActions()
  }

  // ---- To the phone ----

  /// What this watch has. It is queued if the phone isn't near, and only the newest one.
  private func say() {
    let says = store.says(hasCode: hasPasscode())
    lock.lock()
    let isSame = lastSaid == says
    lastSaid = says
    lock.unlock()
    guard !isSame, let data = try? says.written() else { return }
    for one in session.outstandingUserInfoTransfers where one.userInfo["says"] != nil {
      one.cancel()
    }
    let all: [String: Any] = ["says": data]
    guard session.isReachable else {
      session.transferUserInfo(all)
      return
    }
    session.sendMessage(all, replyHandler: { _ in }) { [weak self] _ in
      self?.session.transferUserInfo(all)
    }
  }

  /// All that the phone hasn't confirmed, in order: each queued, and at once if the phone is in reach.
  /// Gives those that are on their way this moment.
  @discardableResult
  func sendActions() -> Set<GlanceID> {
    let all = store.toSend()
    guard !all.isEmpty, session.activationState == .activated else { return [] }
    let queued = Set(
      session.outstandingUserInfoTransfers
        .flatMap { $0.userInfo["actions"] as? [Data] ?? [] }
        .compactMap { GlanceAction.read($0)?.id })
    for action in all where !queued.contains(action.id) {
      guard let data = try? action.written() else { continue }
      session.transferUserInfo(["actions": [data]])
    }
    guard session.isReachable else { return [] }
    let ids = Set(all.map(\.id))
    let message: [String: Any] = ["actions": all.compactMap { try? $0.written() }]
    session.sendMessage(
      message,
      replyHandler: { [weak self] answer in
        try? self?.store.confirm(
          answer["kept"] as? [String] ?? [], known: answer["known"] as? [String: String] ?? [:])
        self?.changed()
      },
      errorHandler: { [weak self] _ in self?.stopped(ids) })
    return ids
  }

  // ---- From the phone ----

  private func take(_ sent: [String: Any]) {
    guard let state = sent["state"] as? Data else { return }
    do {
      guard try store.take(state: state) else { return }
    } catch {
      // What had to go is gone. It is taken again when the watch is unlocked.
    }
    WidgetCenter.shared.reloadAllTimelines()
    say()
    changed()
  }

  func session(
    _ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?
  ) {
    if state == .activated {
      take(session.receivedApplicationContext)
      say()
      sendActions()
    }
    isReady()
  }

  func session(
    _ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]
  ) {
    take(applicationContext)
  }
  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    take(userInfo)
  }

  /// The system deletes the file as soon as this is over.
  func session(_ session: WCSession, didReceive file: WCSessionFile) {
    guard file.metadata?["card"] as? Bool == true, let data = try? Data(contentsOf: file.fileURL)
    else { return }
    _ = try? store.take(card: data, hasCode: hasPasscode())
    say()
    changed()
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    if session.isReachable { sendActions() }
  }
}

/// What the pages draw, and what they can do.
@MainActor
final class WatchModel: ObservableObject {
  static let shared = WatchModel()

  @Published private(set) var now = WatchNow.nothing
  /// On their way to the phone this moment.
  @Published private(set) var sending: Set<GlanceID> = []
  /// Until then only the title is drawn, so that an old card never flashes up.
  @Published private(set) var isReady = false
  @Published var path: [Place] = []

  /// Of this sign-in.
  private(set) var turn: GlanceID?

  private let link = PhoneLink.shared
  private var tasks: [WKWatchConnectivityRefreshBackgroundTask] = []
  /// What was pressed since the app was opened, and has no result yet.
  private var mine: Set<GlanceID> = []
  private var lastPress = Date.distantPast
  private var isInFront = false
  private var wanted: URL?

  private init() {}

  #if DEBUG
    /// For the previews of Xcode. It reads and sends nothing by itself.
    init(showing now: WatchNow) {
      self.now = now
      turn = GlanceID()
      isReady = true
    }
  #endif

  func start() {
    link.changed = { Task { @MainActor in WatchModel.shared.look() } }
    link.stopped = { ids in
      Task { @MainActor in WatchModel.shared.sending.subtract(ids) }
    }
    link.isReady = { Task { @MainActor in WatchModel.shared.getReady() } }
    link.start()
    Task {
      // If the session never answers, what is here counts.
      try? await Task.sleep(nanoseconds: 3_000_000_000)
      getReady()
    }
  }

  private func getReady() {
    guard !isReady else { return finishTasks() }
    isReady = true
    look()
    if let wanted { open(wanted) }
  }

  /// An address of the watch face. Nobody knows yet who is signed in when it has just started the app.
  func open(_ address: URL) {
    wanted = isReady ? nil : address
    guard isReady else { return }
    path = address == Address.doses && now.kept.isSignedIn ? [.doses] : []
  }

  func show(_ isInFront: Bool) {
    self.isInFront = isInFront
    guard isInFront else { return }
    link.comeToFront()
    look()
  }

  /// Reads all of it anew.
  func look() {
    // If nobody can tell for whom the files are, nothing of them is drawn.
    now = (try? link.store.clean()) == nil ? .nothing : link.store.read()
    turn = now.kept.isSignedIn ? link.store.turn() : nil
    if !now.kept.isSignedIn, !path.isEmpty { path = [] }
    tellResults()
    finishTasks()
  }

  // ---- What they press ----

  /// A second press that soon is one of a hand that shakes.
  var hasJustPressed: Bool { (0..<0.7).contains(Date().timeIntervalSince(lastPress)) }

  /// False if it couldn't be kept. A second press within 0.7 seconds does nothing.
  func press(_ what: GlanceAction.What) -> Bool {
    if hasJustPressed { return true }
    let now = Date()
    guard let action = try? link.store.press(what, now: now) else {
      tell(Self.words(for: what, .refused), isSaved: false)
      return false
    }
    lastPress = now
    mine.insert(action.id)
    let onTheWay = link.sendActions()
    sending.formUnion(onTheWay)
    look()
    if !onTheWay.isEmpty {
      Task {
        // The phone has it by then, and can't save it now.
        try? await Task.sleep(nanoseconds: 10_000_000_000)
        sending.subtract(onTheWay)
      }
    }
    return true
  }

  func see(_ id: GlanceID) {
    try? link.store.see(id)
    look()
  }

  func keep(_ answers: WatchAnswers?) {
    try? link.store.keep(answers)
    look()
  }

  /// With what they have answered already today.
  func openCheckIn() {
    if CheckInResult(now.actions) != nil {
      path = [.checkIn(3)]
    } else {
      path = (0...(now.answers?.step ?? 0)).map { Place.checkIn($0) }
    }
  }

  // ---- What they feel and hear ----

  private func tellResults() {
    for one in now.actions {
      guard let went = one.went, mine.remove(one.action.id) != nil else { continue }
      sending.remove(one.action.id)
      tell(Self.words(for: one.action.what, went), isSaved: went == .saved)
    }
    // A mark that was undone is gone, together with its undo: the buttons are back.
    let gone = mine.subtracting(now.actions.map(\.action.id))
    guard !gone.isEmpty else { return }
    mine.subtract(gone)
    sending.subtract(gone)
    if now.kept.isSignedIn { tell(nil, isSaved: true) }
  }

  private static func words(for what: GlanceAction.What, _ went: Went) -> String {
    switch what {
    case .mark(let at, _, let state):
      switch went {
      case .saved: return state == .taken ? Words.dosesTaken : Words.dosesSkipped
      case .already: return Words.watchDosesAlready
      case .partly: return Words.watchDosesPartly(time: ClockWords().time(at).text)
      case .refused: return Words.dosesFailed
      case .unknown: return Words.watchDosesUnsure
      }
    case .undo:
      switch went {
      case .saved, .already, .partly: return Words.watchUndoChanged
      case .refused: return Words.dosesFailed
      case .unknown: return Words.watchUndoUnsure
      }
    case .checkIn:
      switch went {
      case .saved: return Words.checkinSaved
      case .already: return Words.watchCheckInAlready
      case .refused: return Words.checkinFailed
      case .partly, .unknown: return Words.watchCheckInUnsure
      }
    }
  }

  /// One light tap if it is saved, and two if not. Only for what they have just done themselves.
  private func tell(_ words: String?, isSaved: Bool) {
    guard isInFront else { return }
    if let words { AccessibilityNotification.Announcement(words).post() }
    WKInterfaceDevice.current().play(.click)
    guard !isSaved else { return }
    Task {
      try? await Task.sleep(nanoseconds: 300_000_000)
      WKInterfaceDevice.current().play(.click)
    }
  }

  // ---- In the background ----

  func add(_ task: WKWatchConnectivityRefreshBackgroundTask) {
    tasks.append(task)
    finishTasks()
  }

  /// Only once all that came was taken: then the system may put the app to sleep again.
  private func finishTasks() {
    let session = WCSession.default
    guard session.activationState == .activated, !session.hasContentPending else { return }
    for task in tasks { task.setTaskCompletedWithSnapshot(true) }
    tasks = []
  }
}

@MainActor
final class WatchLaunch: NSObject, WKApplicationDelegate {
  func applicationDidFinishLaunching() { WatchModel.shared.start() }

  func handle(_ backgroundTasks: Set<WKRefreshBackgroundTask>) {
    for task in backgroundTasks {
      if let task = task as? WKWatchConnectivityRefreshBackgroundTask {
        WatchModel.shared.add(task)
      } else {
        task.setTaskCompletedWithSnapshot(false)
      }
    }
  }
}
