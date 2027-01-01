// Something that was pressed on the watch, or said to Siri. The phone app sends it to the API, which
// remembers its ID. The same as `GlanceAction` in packages/domain/src/glance.ts.

import Foundation

struct GlanceAction: GlanceFile {
  /// Made at the press. A second copy with the same one changes nothing.
  let id: GlanceID
  /// Of the person for whom it was made: see `GlanceWhose`.
  let owner: String
  let from: Source
  /// Counts up on the device that made it. The order goes by this, not by a clock.
  let n: Int
  let tappedAt: Moment
  /// Where the device was then. It is sent with the action, not the phone's zone of later.
  let timeZone: ZoneName
  let what: What

  enum Source: String, Codable { case watch, siri }
  enum State: String, Codable { case taken, skipped }
  enum What: Equatable {
    case mark(at: WallTime, medicationIds: [GlanceID], state: State)
    /// The ID of a mark from the same watch.
    case undo(of: GlanceID)
    case checkIn(pain: Int?, mental: Int?, energy: Int?)

    var kind: Kind {
      switch self {
      case .mark: return .mark
      case .undo: return .undo
      case .checkIn: return .checkIn
      }
    }
  }
  enum Kind: String, Codable { case mark, undo, checkIn }

  var isRight: Bool {
    guard !owner.isEmpty, n >= 0 else { return false }
    switch what {
    case .mark(_, let medicationIds, _): return !medicationIds.isEmpty
    case .undo: return true
    case .checkIn(let pain, let mental, let energy):
      return [pain, mental, energy].contains { $0 != nil }
        && pain.map((0...10).contains) ?? true
        && mental.map((1...10).contains) ?? true
        && energy.map((1...10).contains) ?? true
    }
  }
}

extension GlanceAction {
  /// A new one, pressed now and here.
  init(
    _ what: What, owner: String, from: Source, n: Int, now: Date = Date(),
    zone: TimeZone = .current
  ) {
    self.init(
      id: GlanceID(), owner: owner, from: from, n: n, tappedAt: Moment(now),
      timeZone: ZoneName(zone), what: what)
  }
}

extension GlanceAction {
  /// All fields beside each other, as in the file.
  private struct Written: Codable {
    var v = VersionOne()
    let id: GlanceID
    let owner: String
    let from: Source
    let n: Int
    let tappedAt: Moment
    let timeZone: ZoneName
    let `is`: Kind
    var at: WallTime?
    var medicationIds: [GlanceID]?
    var state: State?
    var of: GlanceID?
    var pain: Int?
    var mental: Int?
    var energy: Int?
  }

  init(from decoder: Decoder) throws {
    let one = try Written(from: decoder)
    let what: What?
    // A field that belongs to another kind is not taken, so `read` finds that it is too much.
    switch one.is {
    case .mark:
      if let at = one.at, let medicationIds = one.medicationIds, let state = one.state {
        what = .mark(at: at, medicationIds: medicationIds, state: state)
      } else {
        what = nil
      }
    case .undo: what = one.of.map { .undo(of: $0) }
    case .checkIn: what = .checkIn(pain: one.pain, mental: one.mental, energy: one.energy)
    }
    guard let what else {
      throw DecodingError.dataCorrupted(
        .init(codingPath: decoder.codingPath, debugDescription: "a field is missing"))
    }
    self.init(
      id: one.id, owner: one.owner, from: one.from, n: one.n, tappedAt: one.tappedAt,
      timeZone: one.timeZone, what: what)
  }

  func encode(to encoder: Encoder) throws {
    var one = Written(
      id: id, owner: owner, from: from, n: n, tappedAt: tappedAt, timeZone: timeZone,
      is: what.kind)
    switch what {
    case .mark(let at, let medicationIds, let state):
      one.at = at
      one.medicationIds = medicationIds
      one.state = state
    case .undo(let of):
      one.of = of
    case .checkIn(let pain, let mental, let energy):
      one.pain = pain
      one.mental = mental
      one.energy = energy
    }
    try one.encode(to: encoder)
  }
}
