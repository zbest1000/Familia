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
  /// Of those that are older than 7 days.
  var old: [Old]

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
  /// What became of it, until they have read it. No answers, no medicines and no dose time.
  struct Old: Codable, Equatable {
    let id: GlanceID
    let owner: String
    let tappedAt: Moment
    let kind: GlanceAction.Kind
    var went: Went
  }
  var isRight: Bool { true }

  static var nothing: WatchActions { WatchActions(v: VersionOne(), last: 0, all: [], old: []) }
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
  var old: [WatchActions.Old] = []

  /// The files are there and can't be read now. Then a page shows only its title.
  var isLocked: Bool { doses == .unreadable || card == .unreadable }

  /// While the app is not in front, nothing about health stays in its memory.
  var outOfSight: WatchNow {
    var left = self
    left.doses = .nothing
    left.card = .nothing
    left.answers = nil
    return left
  }

  static var nothing: WatchNow {
    WatchNow(kept: .nothing, doses: .nothing, card: .nothing, answers: nil, actions: [])
  }
}

final class WatchStore {
  /// An action is never sent after so many days, here or on the phone. What it says goes then too.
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
    try? drop(name)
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
  /// Says whether something went: then the watch face has to be drawn anew.
  @discardableResult
  func clean() throws -> Bool {
    try alone {
      let turn = try turns.read().flatMap { GlanceID($0) }
      var gone: [Name] = []
      if case .file(let file) = find(.doses) as Found<GlanceDoses>, file.turn != turn {
        gone.append(.doses)
      }
      if case .file(let file) = find(.answers) as Found<WatchAnswers>, file.turn != turn {
        gone.append(.answers)
      }
      if case .file(let file) = find(.face) as Found<ForWatch.Face>, file.turn != turn {
        gone.append(.face)
      }
      if case .file(let file) = find(.card) as Found<CardFile>, file.turn != turn {
        gone.append(.card)
      }
      // Without a turn nobody is signed in here, whatever is there.
      if turn == nil { gone = [.doses, .answers, .face, .card].filter { isThere($0) } }
      var tries = Tries()
      for name in gone { tries.now { try drop(name) } }
      try tries.end()
      guard turn == nil else { return !gone.isEmpty }
      var kept = self.kept()
      guard kept.isSignedIn else { return !gone.isEmpty }
      kept.isSignedIn = false
      kept.hasDoses = false
      // So that the last state of the phone counts again.
      kept.n = -1
      try write(.state, kept)
      return true
    }
  }

  /// Several things of which each is tried, also if one before it failed.
  private struct Tries {
    private var first: Error?
    mutating func now(_ job: () throws -> Void) {
      do { try job() } catch { first = first ?? error }
    }
    func end() throws { if let first { throw first } }
  }

  private func drop(_ name: Name) throws {
    if name == .card { try removeCard() } else { try remove(name) }
  }

  /// Only the actions of this person stay, and none of a broken file. If it can't be read now, such as
  /// before the watch was first unlocked, this throws and is done again.
  private func dropActions(butOf owner: String) throws {
    guard isThere(.actions) else { return }
    guard case .file(let before) = find(.actions) as Found<WatchActions> else {
      _ = try Data(contentsOf: own.appendingPathComponent("\(Name.actions.rawValue).json"))
      return try remove(.actions)
    }
    var after = before
    after.all.removeAll { $0.action.owner != owner }
    after.old.removeAll { $0.owner != owner }
    guard after != before else { return }
    guard !after.all.isEmpty || !after.old.isEmpty else { return try remove(.actions) }
    do { try write(.actions, after) } catch {
      try remove(.actions)
      throw error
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

      // A Keychain that can't be read says nothing, so it may be another sign-in.
      let isSame = (try? turns.read()).map { $0.flatMap { GlanceID($0) } == state.turn } ?? false
      var gone: [Name] = []
      if state.turn == nil || !isSame { gone = [.doses, .answers, .face, .card] }
      if state.doses == nil { gone.append(.doses) }
      if state.face == nil { gone.append(.face) }
      if state.card.is != .keep { gone.append(.card) }
      var tries = Tries()
      for name in gone { tries.now { try drop(name) } }
      // The iPhone asks for it until it knows that we have heard it. In the same sign-in we had it
      // already, and what was pressed since is theirs.
      if state.dropActions && !(isSame && state.turn != nil) {
        tries.now { try remove(.actions) }
      } else if let owner = state.owner {
        tries.now { try dropActions(butOf: owner) }
      }
      if !isSame { tries.now { try turns.write(state.turn?.text) } }
      try tries.end()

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
        for result in state.settled {
          for at in actions.old.indices where actions.old[at].id == result.id {
            actions.old[at].went = result.went
          }
        }
        actions.old.removeAll { $0.went == .saved }
      }

      kept = self.kept()
      kept.n = state.n
      kept.takenAt = Moment(now)
      kept.isSignedIn = state.turn != nil
      if let owner = state.owner {
        kept.owner = owner
      } else if state.dropActions {
        kept.owner = nil
      }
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
        actions.old.removeAll { $0.id == id }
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
      let _: Found<WatchActions> = findOrDrop(.actions)
      let kept = self.kept()
      if kept.isSignedIn {
        try? change { Self.tidy(&$0, now: now, zone: zone) }
      } else {
        dropOld(now)
      }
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
        kept: kept, doses: doses, card: card, answers: answers, actions: self.actions().all,
        old: self.actions().old)
    }
  }

  private static func isOld(_ tapped: Moment, _ now: Date, after days: Double = days) -> Bool {
    now.timeIntervalSince(tapped.date) > days * 86_400
  }

  /// Nobody is signed in. The actions wait for the same person, and what is too old goes.
  private func dropOld(_ now: Date) {
    guard isThere(.actions) else { return }
    try? change { actions in
      actions.all.removeAll { Self.isOld($0.action.tappedAt, now) }
      actions.old = []
    }
    if actions().all.isEmpty { try? remove(.actions) }
  }

  /// What is too old is given up, and what nobody needs any more goes.
  static func tidy(_ actions: inout WatchActions, now: Date, zone: TimeZone) {
    for one in actions.all where isOld(one.action.tappedAt, now) {
      // One that the phone never had was surely not saved.
      let went = one.went ?? (one.isConfirmed ? .unknown : .refused)
      guard went != .saved, one.went == nil || !one.isSeen else { continue }
      actions.old.append(
        WatchActions.Old(
          id: one.action.id, owner: one.action.owner, tappedAt: one.action.tappedAt,
          kind: one.action.what.kind, went: went))
    }
    actions.all.removeAll { isOld($0.action.tappedAt, now) }
    actions.old.removeAll { isOld($0.tappedAt, now, after: 2 * days) }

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
      switch one.action.what {
      case .mark(let at, _, _):
        if undone.contains(one.action.id) { return true }
        if waiting.contains(one.action.id) || at.day >= first { return false }
        return went == .saved || one.isSeen
      case .undo: return went == .saved || one.isSeen
      case .checkIn:
        let day = WallTime(one.action.tappedAt.date, in: zone).day
        return one.isSeen || (went == .saved && day < WallTime(now, in: zone).day)
      }
    }
  }
}
