// What the check-in and the emergency card say on the widgets of the iPhone, and when each widget
// changes by itself. Section 5.2, 5.8 and 8.3 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md. The views only draw it.

import Foundation

/// It never says that there was no check-in today: without one, it only asks.
struct CheckInWords: Equatable {
  let sky: SkyTime
  let words: String
  /// When it was saved. Nil if it only asks.
  let time: String?
  let said: String

  /// Says nothing about the person.
  static func asking(_ here: Here) -> CheckInWords {
    CheckInWords(
      sky: SkyTime(hour: WallTime(here.now, in: here.zone).minuteOfDay / 60),
      words: Words.widgetCheckInAsk, time: nil, said: Words.widgetSaidCheckIn)
  }
  /// The same under the sky that it has.
  var hidden: CheckInWords {
    CheckInWords(
      sky: sky, words: Words.widgetCheckInAsk, time: nil, said: Words.widgetSaidCheckIn)
  }

  static func of(_ kept: KeptForWidgets, _ here: Here) -> CheckInWords {
    let asking = Self.asking(here)
    guard case .file(let glance) = kept.glance, let savedAt = glance.checkIn?.savedAt,
      glance.isUpToDate(here.now, in: here.zone),
      savedAt.day == WallTime(here.now, in: here.zone).day
    else { return asking }
    let time = here.clock.time(savedAt).text
    return CheckInWords(
      sky: asking.sky, words: Words.widgetCheckInSaved, time: time,
      said: Words.widgetSaidCheckInSaved(time: time))
  }
}

/// What is on the card, as far as it may be shown.
struct CardWords: Equatable {
  /// All of them, or nil if not every one may be named. Never show a part of it.
  let names: String?
  /// Instead of the names: how many there are, or that there are none.
  let count: String
  let hasNone: Bool
  /// "Updated 28 December 2026"
  let updated: String
  /// "28 Dec 2026"
  let updatedShort: String
  let saidNames: String
  let saidCount: String

  /// Nil: only the way to the card.
  init?(_ kept: KeptForWidgets, now: Date) {
    guard case .file(let glance) = kept.glance, let allergies = glance.allergies(at: now) else {
      return nil
    }
    let named = (allergies.names ?? [])
      .map { $0.split(whereSeparator: \.isNewline).joined(separator: " ") }
      .joined(separator: ", ")
    names = named.isEmpty ? nil : named
    hasNone = allergies.count == 0
    count =
      hasNone
      ? Words.emergencyCardNoAllergies
      : allergies.count == 1
        ? Words.widgetCardCountOne : Words.widgetCardCount(count: allergies.count)
    updated = Words.widgetCardUpdated(date: allergies.updatedInWords)
    updatedShort = allergies.updatedShort
    saidNames = Words.widgetSaidCardNames(names: named, date: allergies.updatedInWords)
    saidCount =
      "\(Words.emergencyCardTitle). \(Words.emergencyCardAllergies): \(count) \(updated)."
  }
}

/// The moments at which a widget is drawn anew without any news.
struct WidgetPlan: Equatable {
  /// In order, and the first one is now.
  let moments: [Date]
  /// When iOS is to ask again. Nil: only when the app says so.
  let again: Date?

  /// The moments don't notice another time zone. Nobody has seen yet if iOS asks again by itself then,
  /// with the app closed, so it looks again after so many hours.
  private static let lookAgain: TimeInterval = 6 * 3600
  /// For something that can't be read, for example until the iPhone is unlocked for the first time.
  private static let tryAgain: TimeInterval = 3600

  static func doses(_ kept: KeptForWidgets, now: Date, zone: TimeZone) -> WidgetPlan {
    guard case .file(let glance) = kept.glance, glance.nextDose != nil else {
      return only(kept, now)
    }
    // In another time zone too: they may be back soon.
    let isOver = now > glance.freshUntil.date
    return WidgetPlan(
      moments: [now] + glance.changes(of: [.nextDose], after: now, in: zone),
      again: isOver ? nil : now.addingTimeInterval(lookAgain))
  }

  /// The sky changes too, whatever is turned on.
  static func checkIn(_ kept: KeptForWidgets, now: Date, zone: TimeZone) -> WidgetPlan {
    let today = WallTime(now, in: zone).day
    let end = now.addingTimeInterval(24 * 3600)
    let skies = [today, today + 1].flatMap { (day: Int) -> [Date] in
      SkyTime.changes.map { WallTime(day: day, minute: $0 * 60).moment(in: zone) }
    }
    var changes = skies.filter { $0 > now && $0 <= end }
    if case .file(let glance) = kept.glance {
      changes += glance.changes(of: [.checkIn], after: now, in: zone)
    }
    return WidgetPlan(
      moments: [now] + Set(changes).sorted(), again: now.addingTimeInterval(lookAgain))
  }

  static func card(_ kept: KeptForWidgets, now: Date) -> WidgetPlan {
    guard case .file(let glance) = kept.glance, glance.allergies?.until != nil else {
      return only(kept, now)
    }
    let changes = glance.changes(of: [.allergies], after: now, in: .current)
    return WidgetPlan(moments: [now] + changes, again: changes.last)
  }

  private static func only(_ kept: KeptForWidgets, _ now: Date) -> WidgetPlan {
    WidgetPlan(
      moments: [now], again: kept.glance == .unreadable ? now.addingTimeInterval(tryAgain) : nil)
  }
}

extension Glance {
  enum Part { case nextDose, checkIn, allergies }

  /// When a part says something else than now, in order: a dose time comes, or was an hour ago, the
  /// day ends, or something is too old. As `nextChange` in src/widgets/next-change.ts, one after the
  /// other, with the same cases in packages/domain/fixtures/glance/rules/changes.json.
  func changes(of parts: Set<Part>, after now: Date, in zone: TimeZone) -> [Date] {
    // Until the last moment, all of it still counts.
    let moment = 1.0
    var found: Set<Date> = []
    let hasDoses = parts.contains(.nextDose) && nextDose != nil
    let hasCheckIn = parts.contains(.checkIn) && checkIn != nil
    if (hasDoses || hasCheckIn) && isUpToDate(now, in: zone) {
      let end = freshUntil.date.addingTimeInterval(moment)
      found.insert(end)
      let today = WallTime(now, in: zone).day
      let last = WallTime(end, in: zone).day
      for day in today...max(last, today) {
        found.insert(WallTime(day: day + 1, minute: 0).moment(in: zone))
      }
      let times = hasDoses ? (nextDose?.times ?? []) : []
      for time in times {
        let comes = time.at.moment(in: zone)
        found.insert(comes)
        found.insert(comes.addingTimeInterval(Double(GlanceLimits.nowMinutes) * 60))
      }
      found = found.filter { $0 <= end }
    }
    if parts.contains(.allergies), let until = allergies?.until {
      found.insert(until.date.addingTimeInterval(moment))
    }
    return found.filter { $0 > now }.sorted()
  }
}
