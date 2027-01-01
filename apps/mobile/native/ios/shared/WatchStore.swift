// What the watch keeps, and the rules by which it takes a state, a card and a press. Sections 4.6, 4.7
// and 7.2 of docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// Only Foundation here, so that it is tested without a watch. What needs one is in targets/watch: the
// connection, the Keychain and the question whether the watch has a passcode.

import Foundation

/// state.json: what the watch must know of its last state while it is locked. Nothing about health.
struct WatchKept: GlanceFile {
  let v: VersionOne
  /// Of the last state. Only a higher one is taken.
  var n: Int
  var takenAt: Moment
  var isSignedIn: Bool
  /// For whom the actions are. It stays when a session ends by itself: only the same person gets them.
  @OrNull var owner: String?
  /// Whether the switch is on. The doses themselves can only be read while the watch is unlocked.
  var hasDoses: Bool
  var card: ForWatch.Card.Order
  /// Of the newest card that the phone knows of.
  @OrNull var newestCard: Moment?
  /// Of the one that is here.
  @OrNull var keptCard: Moment?

  var isRight: Bool { n >= -1 }

  static var nothing: WatchKept {
    WatchKept(
      v: VersionOne(), n: -1, takenAt: Moment(Date(timeIntervalSince1970: 0)), isSignedIn: false,
      owner: nil, hasDoses: false, card: .remove, newestCard: nil, keptCard: nil)
  }
}

/// actions.json: all that was pressed here, until its result is known and was seen.
struct WatchActions: GlanceFile {
  let v: VersionOne
  /// The `n` of the last one.
  var last: Int
  var all: [One]

  struct One: Codable, Equatable {
    let action: GlanceAction
    /// The phone has it in a file.
    var isConfirmed: Bool
    /// Nil until the result is known.
    @OrNull var went: Went?
    var canUndo: Bool
    /// They have read what became of it.
    var isSeen: Bool
  }
  var isRight: Bool { true }

  static var nothing: WatchActions { WatchActions(v: VersionOne(), last: 0, all: []) }
}

/// answers.json: a check-in that isn't finished. Only until the end of the day.
struct WatchAnswers: GlanceFile {
  let v: VersionOne
  let turn: GlanceID
  let startedAt: WallTime
  @OrNull var pain: Int?
  @OrNull var mental: Int?
  @OrNull var energy: Int?
  /// The question that they are at. 3 is the page with all of them.
  var step: Int

  var isRight: Bool { (0...3).contains(step) }
}

/// In the Keychain, which no backup brings to another watch.
protocol KeepsTurn {
  func read() throws -> String?
  func write(_ turn: String?) throws
}

enum WatchTrouble: Error {
  /// Nobody is signed in, so nobody knows for whom it would be.
  case nobody
}

/// All that the pages need, read at once.
struct WatchNow: Equatable {
  var kept: WatchKept
  var doses: Found<GlanceDoses>
  var card: Found<CardFile>
  var answers: WatchAnswers?
  var actions: [WatchActions.One]

  /// The files are there and can't be read now. Then a page shows only its title.
  var isLocked: Bool { doses == .unreadable || card == .unreadable }

  static var nothing: WatchNow {
    WatchNow(kept: .nothing, doses: .nothing, card: .nothing, answers: nil, actions: [])
  }
}

final class WatchStore {
  /// An action is never sent after so many days, here or on the phone.
  static let days = 7.0
  /// For how long the state counts as new, as the dose times do.
  static let freshHours = 24.0

  private let own: URL
  private let group: URL?
  private let turns: KeepsTurn
  /// The connection calls from the background while a page is open.
  private let lock = NSRecursiveLock()

  /// `own`: a folder of the watch app alone. `group`: the one that the watch face reads.
  init(own: URL, group: URL?, turns: KeepsTurn) {
    self.own = own
    self.group = group
    self.turns = turns
  }

  private func alone<Result>(_ job: () throws -> Result) rethrows -> Result {
    lock.lock()
    defer { lock.unlock() }
    return try job()
  }

  // ---- Files ----

  private enum Name: String {
    case state, actions, doses, card, answers, face
    /// Not readable while the watch is locked.
    var isHealth: Bool { self == .doses || self == .card || self == .answers }
  }

  private func folder(of name: Name) -> URL? { name == .face ? group : own }

  private func find<File: GlanceFile>(_ name: Name) -> Found<File> {
    GlanceFolder.find(name.rawValue, in: folder(of: name))
  }

  /// A file that can be read and isn't right, for example from another version of the app, goes. So one
  /// that is there and unreadable means that the watch is locked.
  private func findOrDrop<File: GlanceFile>(_ name: Name) -> Found<File> {
    let found: Found<File> = find(name)
    guard found == .unreadable, let folder = self.folder(of: name),
      (try? Data(contentsOf: folder.appendingPathComponent("\(name.rawValue).json"))) != nil
    else { return found }
    if name == .card { try? removeCard() } else { try? remove(name) }
    return .nothing
  }

  private func isThere(_ name: Name) -> Bool {
    guard let folder = self.folder(of: name) else { return false }
    return FileManager.default.fileExists(
      atPath: folder.appendingPathComponent("\(name.rawValue).json").path)
  }

  private func write<File: GlanceFile>(_ name: Name, _ file: File) throws {
    guard var folder = self.folder(of: name) else { return }
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let url = folder.appendingPathComponent("\(name.rawValue).json")
    let data = try file.written()
    #if canImport(Darwin)
      // The folder is kept out of backups. A file that is written anew would lose such a mark.
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try folder.setResourceValues(values)
      guard name.isHealth else {
        try data.write(
          to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        return
      }
      do {
        try data.write(to: url, options: [.atomic, .completeFileProtection])
      } catch {
        // While the watch is locked, such a file can't be made. This kind can, and once it is closed
        // it can't be read either until the watch is unlocked.
        try data.write(to: url, options: [.atomic, .completeFileProtectionUnlessOpen])
      }
    #else
      try data.write(to: url, options: .atomic)
    #endif
  }

  private func remove(_ name: Name) throws {
    guard let folder = self.folder(of: name) else { return }
    let url = folder.appendingPathComponent("\(name.rawValue).json")
    guard FileManager.default.fileExists(atPath: url.path) else { return }
    try FileManager.default.removeItem(at: url)
  }

  /// A broken one is as good as none: then the next state is taken, whatever its number.
  private func kept() -> WatchKept {
    guard case .file(let file) = find(.state) as Found<WatchKept> else { return .nothing }
    return file
  }

  private func actions() -> WatchActions {
    guard case .file(let file) = find(.actions) as Found<WatchActions> else { return .nothing }
    return file
  }

  private func change(_ job: (inout WatchActions) -> Void) throws {
    let before = actions()
    var after = before
    job(&after)
    if after != before { try write(.actions, after) }
  }

  // ---- Before anything is drawn ----

  /// Deletes what belongs to another sign-in, for example of a watch that this one was set up from.
  func clean() throws {
    try alone {
      let turn = try turns.read().flatMap { GlanceID($0) }
      if case .file(let file) = find(.doses) as Found<GlanceDoses>, file.turn != turn {
        try remove(.doses)
      }
      if case .file(let file) = find(.answers) as Found<WatchAnswers>, file.turn != turn {
        try remove(.answers)
      }
      if case .file(let file) = find(.face) as Found<ForWatch.Face>, file.turn != turn {
        try remove(.face)
      }
      if case .file(let file) = find(.card) as Found<CardFile>, file.turn != turn {
        try removeCard()
      }
      // Without a turn nobody is signed in here, whatever is there.
      guard turn == nil else { return }
      for name in [Name.doses, .answers, .face] { try remove(name) }
      try removeCard()
      var kept = self.kept()
      guard kept.isSignedIn else { return }
      kept.isSignedIn = false
      kept.hasDoses = false
      // So that the last state of the phone counts again.
      kept.n = -1
      try write(.state, kept)
    }
  }

  private func removeCard() throws {
    try remove(.card)
    var kept = self.kept()
    guard kept.keptCard != nil else { return }
    kept.keptCard = nil
    try write(.state, kept)
  }

  // ---- From the phone ----

  /// Says whether it was newer. What goes, goes first: if something can't be written, the old is gone
  /// all the same, and the same state can be taken again.
  @discardableResult
  func take(state data: Data, now: Date = Date()) throws -> Bool {
    try alone {
      guard let state = ForWatch.read(data) else { return false }
      var kept = self.kept()
      guard state.n > kept.n else { return false }

      let before = try turns.read().flatMap { GlanceID($0) }
      let isOther = state.owner != nil && kept.owner != nil && state.owner != kept.owner
      if state.dropActions || isOther { try change { $0.all = [] } }
      if state.turn != before {
        for name in [Name.doses, .answers, .face] { try remove(name) }
        try removeCard()
        try turns.write(state.turn?.text)
      }
      if state.turn == nil || state.doses == nil { try remove(.doses) }
      if state.turn == nil || state.face == nil { try remove(.face) }
      if state.turn == nil || state.card.is != .keep { try removeCard() }

      if state.turn != nil {
        if let doses = state.doses { try write(.doses, doses) }
        if let face = state.face { try write(.face, face) }
      }
      try change { actions in
        for result in state.settled {
          guard let at = actions.all.firstIndex(where: { $0.action.id == result.id }) else {
            continue
          }
          // The same one comes again until the phone knows that it is here.
          if actions.all[at].went != result.went { actions.all[at].isSeen = false }
          actions.all[at].isConfirmed = true
          actions.all[at].went = result.went
          actions.all[at].canUndo = result.canUndo
        }
      }

      kept = self.kept()
      kept.n = state.n
      kept.takenAt = Moment(now)
      kept.isSignedIn = state.turn != nil
      if let owner = state.owner { kept.owner = owner } else if state.dropActions { kept.owner = nil }
      kept.hasDoses = state.turn != nil && state.doses != nil
      kept.card = state.turn == nil ? .remove : state.card.is
      kept.newestCard = state.turn == nil ? nil : state.card.updatedAt
      // Last, so that a state of which something failed is not taken for done.
      try write(.state, kept)
      return true
    }
  }

  /// Only if the state lets it stay, and never on a watch without a passcode. Says whether it is kept.
  @discardableResult
  func take(card data: Data, hasCode: Bool?) throws -> Bool {
    try alone {
      var kept = self.kept()
      guard let file = CardFile.read(data), kept.isSignedIn, kept.card == .keep, hasCode != false,
        try turns.read().flatMap({ GlanceID($0) }) == file.turn
      else { return false }
      if let here = kept.keptCard, here > file.card.updatedAt { return true }
      try write(.card, file)
      kept.keptCard = file.card.updatedAt
      try write(.state, kept)
      return true
    }
  }

  /// The phone has these in a file, or knew already what became of them.
  func confirm(_ kept: [String], known: [String: String] = [:]) throws {
    let safe = Set(kept.compactMap { GlanceID($0) })
    var results: [GlanceID: Went] = [:]
    for (id, went) in known {
      if let id = GlanceID(id), let went = Went(rawValue: went) { results[id] = went }
    }
    try alone {
      try change { actions in
        for at in actions.all.indices {
          let id = actions.all[at].action.id
          if safe.contains(id) { actions.all[at].isConfirmed = true }
          // The next state says it too, and whether it can be undone.
          guard let went = results[id], actions.all[at].went == nil else { continue }
          actions.all[at].isConfirmed = true
          actions.all[at].went = went
        }
      }
    }
  }

  // ---- To the phone ----

  /// What this watch has, as it is told to the phone.
  func says(hasCode: Bool?) -> FromWatch {
    alone {
      let kept = self.kept()
      let open = actions().all.filter { $0.went == nil }.map(\.action.id)
      return FromWatch(
        v: VersionOne(), n: max(0, kept.n), hasDoses: isThere(.doses), hasFace: isThere(.face),
        cardUpdatedAt: isThere(.card) ? kept.keptCard : nil, hasCode: hasCode, open: open)
    }
  }

  /// All that the phone hasn't confirmed, in the order in which it was pressed.
  func toSend() -> [GlanceAction] {
    alone {
      actions().all.filter { !$0.isConfirmed && $0.went == nil }.map(\.action)
        .sorted { $0.n < $1.n }
    }
  }

  // ---- What they press ----

  /// Keeps it. Only after this may a page say that it waits.
  @discardableResult
  func press(_ what: GlanceAction.What, now: Date = Date(), zone: TimeZone = .current) throws
    -> GlanceAction
  {
    try alone {
      let kept = self.kept()
      guard kept.isSignedIn, let owner = kept.owner else { throw WatchTrouble.nobody }
      var all = self.actions()
      // Also by the clock, so that it goes up after the app was removed and put here again.
      let n = max(all.last + 1, Int(now.timeIntervalSince1970))
      let action = GlanceAction(what, owner: owner, from: .watch, n: n, now: now, zone: zone)
      all.last = n
      // A new try for the same time takes the place of one that failed.
      if case .mark(let at, _, _) = what {
        all.all.removeAll { one in
          guard case .mark(at, _, _) = one.action.what, let went = one.went else { return false }
          return went == .refused || went == .unknown
        }
      }
      all.all.append(
        WatchActions.One(
          action: action, isConfirmed: false, went: nil, canUndo: false, isSeen: false))
      try write(.actions, all)
      return action
    }
  }

  /// They have read what became of it. One that still waits says it again once it has failed.
  func see(_ id: GlanceID) throws {
    try alone {
      try change { actions in
        for at in actions.all.indices where actions.all[at].action.id == id {
          actions.all[at].isSeen = true
        }
      }
    }
  }

  /// Nil: they are saved, or given up.
  func keep(_ answers: WatchAnswers?) throws {
    try alone {
      if let answers { try write(.answers, answers) } else { try remove(.answers) }
    }
  }

  // ---- To draw ----

  /// Of this sign-in. Nil if nobody is signed in.
  func turn() -> GlanceID? {
    alone { (try? turns.read()).flatMap { GlanceID($0) } }
  }

  func read(now: Date = Date(), zone: TimeZone = .current) -> WatchNow {
    alone {
      // If it can't be kept, for example without room, it is done again the next time.
      try? change { Self.tidy(&$0, now: now, zone: zone) }
      let kept = self.kept()
      guard kept.isSignedIn else {
        var nothing = WatchNow.nothing
        nothing.kept = kept
        return nothing
      }
      var answers: WatchAnswers?
      if case .file(let file) = find(.answers) as Found<WatchAnswers> {
        if file.startedAt.day == WallTime(now, in: zone).day {
          answers = file
        } else {
          try? remove(.answers)
        }
      }
      let doses: Found<GlanceDoses> = findOrDrop(.doses)
      let card: Found<CardFile> = findOrDrop(.card)
      return WatchNow(
        kept: kept, doses: doses, card: card, answers: answers, actions: self.actions().all)
    }
  }

  /// What is too old is given up, and what nobody needs any more goes.
  static func tidy(_ actions: inout WatchActions, now: Date, zone: TimeZone) {
    for at in actions.all.indices where actions.all[at].went == nil {
      let one = actions.all[at]
      guard now.timeIntervalSince(one.action.tappedAt.date) > days * 86_400 else { continue }
      // One that the phone never had was surely not saved.
      actions.all[at].went = one.isConfirmed ? .unknown : .refused
      actions.all[at].isSeen = false
    }
    let first = WallTime(now, in: zone).firstOpenDay
    let undone = Set(
      actions.all.compactMap { one -> GlanceID? in
        guard case .undo(let of) = one.action.what, one.went == .saved else { return nil }
        return of
      })
    let waiting = Set(
      actions.all.compactMap { one -> GlanceID? in
        guard case .undo(let of) = one.action.what, one.went == nil else { return nil }
        return of
      })
    actions.all.removeAll { one in
      guard let went = one.went else { return false }
      let isOver = now.timeIntervalSince(one.action.tappedAt.date) > 2 * days * 86_400
      switch one.action.what {
      case .mark(let at, _, _):
        if undone.contains(one.action.id) { return true }
        if waiting.contains(one.action.id) || at.day >= first { return false }
        return went == .saved || one.isSeen || isOver
      case .undo: return went == .saved || one.isSeen || isOver
      case .checkIn:
        let day = WallTime(one.action.tappedAt.date, in: zone).day
        return one.isSeen || isOver || (went == .saved && day < WallTime(now, in: zone).day)
      }
    }
  }
}
