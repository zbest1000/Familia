// The pages of the watch, for Xcode: open this file and its canvas. They go through the same rules as
// on a watch, with made-up files. Look at each also with the largest letters.

#if DEBUG
  import SwiftUI

  /// Made-up files of today.
  @MainActor
  private enum Made {
    static let turn = GlanceID()
    static let now = Date()

    static func at(_ minutes: Int) -> WallTime {
      WallTime(now.addingTimeInterval(Double(minutes) * 60), in: .current)
    }
    static func time(_ minutes: Int, _ all: Int, open: Int) -> GlanceDoses.DoseTime {
      GlanceDoses.DoseTime(
        at: at(minutes), all: all, open: (0..<open).map { _ in GlanceID() },
        said: open < all ? .taken : nil)
    }
    static var doses: GlanceDoses {
      GlanceDoses(
        v: VersionOne(), turn: turn, writtenAt: Moment(now),
        freshUntil: Moment(now.addingTimeInterval(86_400)), timeZone: ZoneName(.current),
        hasTimes: true, times: [time(-180, 2, open: 0), time(-5, 2, open: 2), time(120, 1, open: 1)])
    }
    static var card: CardFile {
      CardFile(
        v: VersionOne(), turn: turn,
        card: WatchCard(
          updatedAt: Moment(now), updatedInWords: "28 December 2026", name: "Ana Example",
          bornInWords: "1 January 1980",
          emergency: WatchCard.Emergency(
            number: "000", countryInWords: "Exampleland", isReviewed: false),
          parts: [
            WatchCard.Part(
              title: Words.emergencyCardAllergies, none: nil,
              rows: [WatchCard.Row(text: "Example allergy", severe: "Severe", note: "Rash")])
          ],
          bloodType: "O+",
          contacts: [WatchCard.Contact(name: "Ben Example", note: "Brother", phone: "000 000")]))
    }

    static func watch(hasAll: Bool = true, isSignedIn: Bool = true) -> WatchModel {
      var kept = WatchKept.nothing
      kept.isSignedIn = isSignedIn
      kept.takenAt = Moment(now)
      kept.hasDoses = hasAll
      kept.newestCard = hasAll ? card.card.updatedAt : nil
      return WatchModel(
        showing: WatchNow(
          kept: kept, doses: hasAll ? .file(doses) : .nothing, card: hasAll ? .file(card) : .nothing,
          answers: nil, actions: []))
    }
  }

  @MainActor
  private func page(_ place: Place, hasAll: Bool = true) -> some View {
    NavigationStack { place }.environmentObject(Made.watch(hasAll: hasAll))
  }

  #Preview("First page") { NavigationStack { FirstPage() }.environmentObject(Made.watch()) }
  #Preview("Signed out") {
    NavigationStack { FirstPage() }.environmentObject(Made.watch(isSignedIn: false))
  }
  #Preview("Doses") { page(.doses) }
  #Preview("Doses, off") { page(.doses, hasAll: false) }
  #Preview("Pain") { page(.checkIn(0)) }
  #Preview("All three") { page(.checkIn(3)) }
  #Preview("Card") { page(.card) }
  #Preview("Card, not here") { page(.card, hasAll: false) }
#endif
