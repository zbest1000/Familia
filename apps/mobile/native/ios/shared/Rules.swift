// Which dose times are shown, and which can be marked. Section 4.4 and 5.6 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md. Ask `isUpToDate` first.

import Foundation

/// The one dose time that a widget or a watch face shows. As `shownDose` in
/// packages/domain/src/glance.ts.
struct ShownDose: Equatable {
  enum Kind: String, Codable { case now, next, tomorrow, nothing }
  struct Time: Equatable {
    let at: WallTime
    let all: Int
    let open: Int
    /// Something is on its way for it, so it is not for sure.
    let isWaiting: Bool
  }
  struct Today: Codable, Equatable {
    let all: Int
    let marked: Int
  }

  let kind: Kind
  /// Nil for "nothing".
  let time: Time?
  /// How many doses of today are open besides, whose time has come. Never call them late.
  let still: Int
  /// How many other times wait to be saved. They are neither open nor marked.
  let waiting: Int
  let today: Today

  init(_ times: [GlanceTime], now: WallTime, waiting: [WallTime] = []) {
    let inOrder = times.sorted { $0.at < $1.at }
    let ofToday = inOrder.filter { $0.at.day == now.day }
    // Just after midnight that can be one of yesterday.
    let current = inOrder.first {
      $0.open > 0 && $0.at <= now && now.minutes - $0.at.minutes < GlanceLimits.nowMinutes
    }
    let next = ofToday.first { $0.open > 0 && $0.at > now }
    let first = inOrder.first { $0.at.day == now.day + 1 }

    let shown = current ?? next ?? first
    kind = current != nil ? .now : next != nil ? .next : first != nil ? .tomorrow : .nothing
    time = shown.map {
      Time(at: $0.at, all: $0.all, open: $0.open, isWaiting: waiting.contains($0.at))
    }
    still =
      ofToday
      .filter { $0.at != shown?.at && $0.at <= now && !waiting.contains($0.at) }
      .reduce(0) { $0 + $1.open }
    self.waiting = Set(waiting.filter { $0 != shown?.at }).count
    today = Today(
      all: ofToday.reduce(0) { $0 + $1.all },
      marked: ofToday.reduce(0) { $0 + $1.all - $1.open })
  }
}

extension WallTime {
  /// The first day whose doses are still open on a watch and for Siri: at ten past midnight,
  /// someone means the one of 11:00 PM. As `firstOpenDoseDay` in packages/domain.
  var firstOpenDay: Int { minuteOfDay < GlanceLimits.yesterdayOpenUntil ? day - 1 : day }
}

extension GlanceDoses {
  /// In order: what is still open from yesterday until 4:00 AM, and all of today.
  func toShow(_ now: WallTime) -> [DoseTime] {
    times.filter {
      $0.at.day == now.day
        || ($0.at.day < now.day && $0.at.day >= now.firstOpenDay && !$0.open.isEmpty)
    }
    .sorted { $0.at < $1.at }
  }

  /// What Siri does with "Log a dose".
  enum ForSiri: Equatable {
    /// Of one, whether they took it. Of several, which one.
    case ask([DoseTime])
    /// What could be asked about is on its way already.
    case waits(WallTime)
    /// Something is open today, but not near.
    case later
    case allMarked
    case noTimes
  }

  /// Times that have come and aren't fully marked, and the next one of today if it is near. So at
  /// 8:55 PM, with 8:00 AM unmarked and a dose at 9:00 PM, it asks which, and never picks one.
  func forSiri(_ now: WallTime, waiting: [WallTime] = []) -> ForSiri {
    let shown = toShow(now)
    let open = shown.filter { !$0.open.isEmpty }
    let next = open.first { $0.at > now }
    let near = open.filter {
      $0.at <= now
        || ($0.at == next?.at && $0.at.minutes - now.minutes <= GlanceLimits.siriAheadMinutes)
    }
    let free = near.filter { !waiting.contains($0.at) }
    if !free.isEmpty { return .ask(free) }
    if let first = near.first { return .waits(first.at) }
    if next != nil { return .later }
    return shown.contains { $0.at.day == now.day } ? .allMarked : .noTimes
  }
}
