// The app on the watch, and its first page. Section 5.4 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// Xcode compiles every Swift file in this folder, so a new one needs no other change. What the pages
// say is decided in native/ios/shared/WatchWords.swift, and tested there.

import SwiftUI
import WatchKit

@main
struct WatchApp: App {
  @WKApplicationDelegateAdaptor(WatchLaunch.self) private var launch
  @StateObject private var watch = WatchModel.shared
  @Environment(\.scenePhase) private var phase

  var body: some Scene {
    WindowGroup {
      NavigationStack(path: $watch.path) {
        FirstPage()
          .navigationDestination(for: Place.self) { $0 }
      }
      .environmentObject(watch)
      // The watch face with the private look has no address, and opens the first page.
      .onOpenURL { watch.open($0) }
      .onChange(of: phase, initial: true) { _, phase in watch.show(phase == .active) }
    }
  }
}

/// A page that can be opened from another one.
enum Place: Hashable, View {
  case doses
  case time(WallTime)
  /// A question by its number, and 3 for all of them together.
  case checkIn(Int)
  case card

  var body: some View {
    switch self {
    case .doses: DosesView()
    case .time(let at): TimeView(at: at)
    case .checkIn(let step): CheckInView(step: step)
    case .card: CardView()
    }
  }
}

struct FirstPage: View {
  @EnvironmentObject private var watch: WatchModel

  var body: some View {
    WatchPage(title: Words.appName) {
      if watch.now.kept.isSignedIn {
        EachMinute { here in
          let doses = DosesPage(watch.now, sending: watch.sending, here)
          // So that all three are in sight at once on a 40 mm watch.
          VStack(spacing: 4) {
            NavigationLink(value: Place.doses) { Row(Words.watchDoses, doses.brief) }
            Button {
              watch.openCheckIn()
            } label: {
              Row(Words.widgetCheckIn)
            }
            NavigationLink(value: Place.card) {
              Row(Words.emergencyCardTitle, card)
            }
          }
          .buttonStyle(RowButton())
        }
      } else {
        Say(Words.watchSignedOut)
      }
    }
  }

  /// Nil if it is here.
  private var card: WatchBrief? {
    if watch.isBehind { return WatchBrief(Words.watchNotUpToDate) }
    if case .file = watch.now.card { return nil }
    return WatchBrief(Words.watchNotHere)
  }
}

private struct Row: View {
  let title: String
  let brief: WatchBrief?

  init(_ title: String, _ brief: WatchBrief? = nil) {
    self.title = title
    self.brief = brief
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(title).font(Letters.h3.font).foregroundStyle(Look.Ground.dark.words)
      if let brief {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          if brief.isNow { Sun() }
          Text(brief.words).font(Letters.bodySmall.font).foregroundStyle(Look.Ground.dark.notes)
        }
      }
    }
    .fixedSize(horizontal: false, vertical: true)
    .accessibilityElement(children: .combine)
  }
}
