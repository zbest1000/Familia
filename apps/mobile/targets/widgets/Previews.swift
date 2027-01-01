// Every state of every widget, for Xcode: open this file and its canvas. They go through the same
// rules as on an iPhone, with made-up files. Look at each also in the dark, tinted and with large
// letters: the buttons below the canvas do that.

#if DEBUG
  import SwiftUI
  import WidgetKit

  /// Made-up files of a Monday, 4 January 2027.
  private enum Made {
    /// The zone of the Mac: otherwise all of it would be from another place, and so too old.
    static let zone = TimeZone.current
    static let turn = GlanceID()

    static func wall(_ clock: String, _ day: Int = 4) -> WallTime {
      WallTime("2027-01-0\(day)T\(clock)")!
    }
    static func here(_ clock: String) -> Here {
      Here(now: wall(clock).moment(in: zone), zone: zone, clock: ClockWords(region: "US"))
    }

    static func kept(
      _ times: GlanceTimes? = nil, savedAt: WallTime? = nil, allergies: Glance.Allergies? = nil,
      waiting: [WallTime] = [], isOld: Bool = false
    ) -> KeptForWidgets {
      let start = wall("00:00").moment(in: zone)
      let glance = Glance(
        v: VersionOne(), turn: turn, writtenAt: Moment(start),
        freshUntil: Moment(start.addingTimeInterval(isOld ? 1 : 86_400)), timeZone: ZoneName(zone),
        nextDose: times, checkIn: savedAt.map { Glance.CheckIn(savedAt: $0) }, allergies: allergies)
      let waits = waiting.map { GlanceWaiting.Waiting(at: $0, actionId: GlanceID()) }
      return KeptForWidgets(
        glance: .file(glance),
        waiting: .file(GlanceWaiting(v: VersionOne(), turn: turn, times: waits)))
    }

    static func allergies(_ names: [String]?, _ count: Int) -> Glance.Allergies {
      Glance.Allergies(
        names: names, count: count, updatedInWords: "28 December 2026",
        updatedShort: "28 Dec 2026", until: Moment("2027-02-03T06:30:00.000Z")!)
    }

    // The day of these pictures.
    static let morning = GlanceTime(at: wall("08:00"), all: 2, open: 0)
    static let noon = GlanceTime(at: wall("13:00"), all: 2, open: 2)
    static let noonDone = GlanceTime(at: wall("13:00"), all: 2, open: 0)
    static let evening = GlanceTime(at: wall("22:30"), all: 1, open: 1)
    static let tomorrow = GlanceTime(at: wall("08:00", 5), all: 2, open: 2)
    static func times(_ all: GlanceTime...) -> GlanceTimes {
      GlanceTimes(hasTimes: !all.isEmpty, times: all)
    }
    static let day = times(morning, noon, evening, tomorrow)
    static let many = GlanceTimes(
      hasTimes: true,
      times: (6..<14).map { hour in
        GlanceTime(at: WallTime(day: wall("00:00").day, minute: hour * 60), all: 1, open: hour < 10 ? 0 : 1)
      })
  }

  /// All that the next dose can say, one after the other.
  private enum Doses {
    static func says(_ kept: KeptForWidgets, at clock: String) -> Said<DoseWords> {
      let here = Made.here(clock)
      return Said(date: here.now, saying: DoseWords(kept, here))
    }
    static let start = says(KeptForWidgets(glance: .nothing), at: "10:00")
    static let hidden = says(Made.kept(), at: "10:00")
    static let noTimes = says(Made.kept(Made.times()), at: "10:00")
    static let next = says(Made.kept(Made.day), at: "10:00")
    static let now = says(Made.kept(Made.day), at: "13:10")
    static let still = says(Made.kept(Made.day), at: "15:00")
    static let waiting = says(Made.kept(Made.day, waiting: [Made.noon.at]), at: "13:10")
    static let otherWaiting = says(Made.kept(Made.day, waiting: [Made.noon.at]), at: "15:00")
    static let done = says(
      Made.kept(Made.times(Made.morning, Made.noonDone, Made.tomorrow)), at: "15:00")
    static let onlyTomorrow = says(
      Made.kept(Made.times(Made.morning, Made.noon, Made.tomorrow)), at: "15:00")
    static let nothing = says(
      Made.kept(Made.times(GlanceTime(at: Made.wall("08:00", 6), all: 1, open: 1))), at: "10:00")
    static let many = says(Made.kept(Made.many), at: "10:30")
    static let old = says(Made.kept(Made.day, isOld: true), at: "10:00")
  }

  #Preview("Next dose", as: .systemSmall) {
    NextDoseWidget()
  } timeline: {
    Doses.start
    Doses.hidden
    Doses.noTimes
    Doses.next
    Doses.now
    Doses.still
    Doses.waiting
    Doses.otherWaiting
    Doses.done
    Doses.onlyTomorrow
    Doses.nothing
    Doses.old
  }

  #Preview("The day", as: .systemMedium) {
    NextDoseWidget()
  } timeline: {
    Doses.start
    Doses.hidden
    Doses.noTimes
    Doses.next
    Doses.now
    Doses.still
    Doses.waiting
    Doses.otherWaiting
    Doses.done
    Doses.onlyTomorrow
    Doses.nothing
    Doses.many
    Doses.old
  }

  #Preview("Lock screen, rectangle", as: .accessoryRectangular) {
    NextDoseWidget()
  } timeline: {
    Doses.hidden
    Doses.next
    Doses.now
    Doses.waiting
    Doses.done
    Doses.nothing
    Doses.old
  }

  #Preview("Lock screen, circle", as: .accessoryCircular) {
    NextDoseWidget()
  } timeline: {
    Doses.hidden
    Doses.next
    Doses.now
    Doses.waiting
    Doses.done
    Doses.nothing
  }

  #Preview("Above the clock", as: .accessoryInline) {
    NextDoseWidget()
  } timeline: {
    Doses.hidden
    Doses.next
    Doses.now
    Doses.waiting
    Doses.done
  }

  private enum CheckIns {
    static func says(_ kept: KeptForWidgets, at clock: String) -> Said<CheckInWords> {
      let here = Made.here(clock)
      return Said(date: here.now, saying: .of(kept, here))
    }
    static let morning = says(Made.kept(), at: "07:00")
    static let day = says(Made.kept(), at: "12:00")
    static let evening = says(Made.kept(), at: "19:00")
    static let night = says(Made.kept(), at: "22:00")
    static let saved = says(Made.kept(savedAt: Made.wall("08:10")), at: "12:00")
  }

  #Preview("Check-in", as: .systemSmall) {
    CheckInWidget()
  } timeline: {
    CheckIns.morning
    CheckIns.day
    CheckIns.evening
    CheckIns.night
    CheckIns.saved
  }

  #Preview("Check-in, circle", as: .accessoryCircular) {
    CheckInWidget()
  } timeline: {
    CheckIns.day
  }

  private enum Cards {
    static func says(_ allergies: Glance.Allergies?) -> Said<CardWords?> {
      let now = Made.here("10:00").now
      return Said(date: now, saying: CardWords(Made.kept(allergies: allergies), now: now))
    }
    static let hidden = says(nil)
    static let names = says(Made.allergies(["Penicillin", "latex"], 2))
    static let tooMany = says(
      Made.allergies((1...14).map { "Example allergy number \($0)" }, 14))
    static let one = says(Made.allergies(nil, 1))
    static let none = says(Made.allergies([], 0))
  }

  #Preview("Emergency card", as: .systemSmall) {
    EmergencyCardWidget()
  } timeline: {
    Cards.hidden
    Cards.names
  }

  #Preview("Emergency card, wide", as: .systemMedium) {
    EmergencyCardWidget()
  } timeline: {
    Cards.hidden
    Cards.names
    Cards.tooMany
    Cards.one
    Cards.none
  }

  #Preview("Emergency card, rectangle", as: .accessoryRectangular) {
    EmergencyCardWidget()
  } timeline: {
    Cards.hidden
    Cards.names
    Cards.tooMany
    Cards.one
    Cards.none
  }

  #Preview("Emergency card, circle", as: .accessoryCircular) {
    EmergencyCardWidget()
  } timeline: {
    Cards.hidden
  }
#endif
