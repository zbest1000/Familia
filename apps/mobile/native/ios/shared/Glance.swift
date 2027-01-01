// What the phone app saves for widgets, watch and Siri. The same types as in
// packages/domain/src/glance.ts, where each field is explained. A change there needs one here.
//
// Other people see these surfaces. So there is no field for the name of a medicine, a condition, a
// doctor, the person or their account: what has no field can't be shown by mistake.

import Foundation

enum GlanceLimits {
  static let mostTimes = 60
  /// For how long a dose time is "now".
  static let nowMinutes = 60
  /// A clock that is further behind than this was set back.
  static let mostBehindMinutes = 5
  /// Until then, a dose of yesterday that nobody marked can still be marked.
  static let yesterdayOpenUntil = 4 * 60
  /// Siri asks about the next dose of today if it isn't further away than this.
  static let siriAheadMinutes = 2 * 60
}

/// What every file with dose times or counts begins with.
protocol HasHead {
  var turn: GlanceID { get }
  var writtenAt: Moment { get }
  var freshUntil: Moment { get }
  var timeZone: ZoneName { get }
}

extension HasHead {
  /// Whether dose times and counts may still be shown, here and now. If not, they are gone.
  func isUpToDate(_ now: Date = Date(), in zone: TimeZone = .current) -> Bool {
    zone.identifier == timeZone.text && now <= freshUntil.date
      && now >= writtenAt.date.addingTimeInterval(-Double(GlanceLimits.mostBehindMinutes) * 60)
  }
}

/// `open`: how many are not marked. One that was skipped is marked.
struct GlanceTime: Codable, Equatable {
  let at: WallTime
  let all: Int
  let open: Int
  var isRight: Bool { all >= 0 && open >= 0 && open <= all }
}

struct GlanceTimes: Codable, Equatable {
  /// Whether any medicine has dose times.
  let hasTimes: Bool
  let times: [GlanceTime]
  var isRight: Bool { times.count <= GlanceLimits.mostTimes && times.allSatisfy(\.isRight) }
}

/// glance.json: what the widgets read. A part is only there while its switch is on.
struct Glance: GlanceFile, HasHead {
  let v: VersionOne
  let turn: GlanceID
  let writtenAt: Moment
  let freshUntil: Moment
  let timeZone: ZoneName
  let nextDose: GlanceTimes?
  let checkIn: CheckIn?
  let allergies: Allergies?

  struct CheckIn: Codable, Equatable {
    /// The last one, if it was today.
    @OrNull var savedAt: WallTime?
  }

  struct Allergies: Codable, Equatable {
    /// Nil if one is sensitive or not simply "active": then only the count is shown.
    @OrNull var names: [String]?
    let count: Int
    /// "28 December 2026" and "28 Dec 2026"
    let updatedInWords: String
    let updatedShort: String
    /// After it, nothing of this is shown.
    let until: Moment
    var isRight: Bool { count >= 0 && (names.map { $0.count == count } ?? true) }
  }

  var isRight: Bool { nextDose?.isRight ?? true && allergies?.isRight ?? true }

  /// The allergies, for as long as they may be shown.
  func allergies(at now: Date) -> Allergies? {
    allergies.flatMap { now <= $0.until.date ? $0 : nil }
  }
}

/// waiting.json: the times with something that isn't saved yet, from a watch or Siri.
struct GlanceWaiting: GlanceFile {
  let v: VersionOne
  let turn: GlanceID
  let times: [Waiting]

  struct Waiting: Codable, Equatable {
    let at: WallTime
    let actionId: GlanceID
  }
  var isRight: Bool { true }
}

/// Doses that can be marked, on the watch or with Siri.
struct GlanceDoses: GlanceFile, HasHead {
  let v: VersionOne
  let turn: GlanceID
  let writtenAt: Moment
  let freshUntil: Moment
  let timeZone: ZoneName
  let hasTimes: Bool
  let times: [DoseTime]

  struct DoseTime: Codable, Equatable {
    let at: WallTime
    let all: Int
    /// The medicines with an open dose at this time. The IDs say nothing without the account.
    let open: [GlanceID]
    /// What the marked ones say. Nil if none is marked.
    @OrNull var said: Said?
    var isRight: Bool { all >= open.count }
  }
  enum Said: String, Codable { case taken, skipped, mixed }

  var isRight: Bool { times.count <= GlanceLimits.mostTimes && times.allSatisfy(\.isRight) }
}

/// whose.json: for whom an action is taken.
struct GlanceWhose: GlanceFile {
  let v: VersionOne
  let turn: GlanceID
  let owner: String
  var isRight: Bool { !owner.isEmpty }
}

/// What became of an action. "partly": some doses of it are saved and others are not.
enum Went: String, Codable { case saved, already, partly, refused, unknown }

/// settled.json: what became of the actions.
struct GlanceSettled: GlanceFile {
  let v: VersionOne
  let owner: String
  let settled: [Settled]
  let toSay: [ToSay]

  struct Settled: Codable, Equatable {
    let id: GlanceID
    let went: Went
    /// It saved something that its undo can still take back.
    let canUndo: Bool
    let at: Moment
  }
  struct ToSay: Codable, Equatable {
    /// The name of the file of the action.
    let id: String
    let `is`: Kind
    let went: Went
    @OrNull var at: WallTime?
    enum Kind: String, Codable { case mark, undo, checkIn }
  }
  var isRight: Bool {
    !owner.isEmpty && toSay.allSatisfy { !$0.id.isEmpty && $0.went != .saved }
  }
}

/// All that the watch gets, except the card itself. A newer one takes the place of all of it.
struct ForWatch: GlanceFile {
  let v: VersionOne
  /// Goes up with each one, also after a sign-out. The watch ignores one that is not newer.
  let n: Int
  /// Nil: nobody is signed in. Then doses, face and card go.
  @OrNull var turn: GlanceID?
  @OrNull var owner: String?
  /// After "Sign out": the actions on the watch go too.
  let dropActions: Bool
  @OrNull var doses: GlanceDoses?
  @OrNull var face: Face?
  let card: Card
  /// Each stays until the watch no longer has it in `open`, at most 8 days.
  let settled: [Settled]

  struct Face: GlanceFile, HasHead {
    let v: VersionOne
    let turn: GlanceID
    let writtenAt: Moment
    let freshUntil: Moment
    let timeZone: ZoneName
    let hasTimes: Bool
    let times: [GlanceTime]
    var isRight: Bool { times.count <= GlanceLimits.mostTimes && times.allSatisfy(\.isRight) }
  }
  /// "none": there is no card at all. "remove": it is not wanted here. Both delete it.
  struct Card: Codable, Equatable {
    let `is`: Order
    /// Only with "keep".
    let updatedAt: Moment?
    enum Order: String, Codable { case keep, none, remove }
  }
  struct Settled: Codable, Equatable {
    let id: GlanceID
    let went: Went
    let canUndo: Bool
  }
  var isRight: Bool {
    n >= 0 && owner != "" && doses?.isRight ?? true && face?.isRight ?? true
      && (card.is == .keep) == (card.updatedAt != nil)
  }
}

/// The card in words that the phone app has made, so that Swift decides nothing about health.
struct WatchCard: Codable, Equatable {
  let updatedAt: Moment
  let updatedInWords: String
  /// Or "No name on this card".
  let name: String
  @OrNull var bornInWords: String?
  @OrNull var emergency: Emergency?
  let parts: [Part]
  @OrNull var bloodType: String?
  let contacts: [Contact]

  struct Emergency: Codable, Equatable {
    let number: String
    let countryInWords: String
    let isReviewed: Bool
  }
  struct Part: Codable, Equatable {
    let title: String
    /// What to say if there are no rows.
    @OrNull var none: String?
    let rows: [Row]
  }
  struct Row: Codable, Equatable {
    let text: String
    @OrNull var severe: String?
    @OrNull var note: String?
  }
  struct Contact: Codable, Equatable {
    let name: String
    @OrNull var note: String?
    let phone: String
  }
}

/// Sent apart from the state. The watch keeps it only if its state says "keep".
struct CardFile: GlanceFile {
  let v: VersionOne
  let turn: GlanceID
  let card: WatchCard
  var isRight: Bool { true }
}

/// What the watch tells the phone, so that the app only says that something is gone once it is.
struct FromWatch: GlanceFile {
  let v: VersionOne
  /// The `n` of the state that it has.
  let n: Int
  let hasDoses: Bool
  let hasFace: Bool
  @OrNull var cardUpdatedAt: Moment?
  /// Whether the watch has a passcode. Nil if the system doesn't say.
  @OrNull var hasCode: Bool?
  /// The actions that it has no result for.
  let open: [GlanceID]
  var isRight: Bool { n >= 0 }
}
