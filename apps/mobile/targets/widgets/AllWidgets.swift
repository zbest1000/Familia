// The widgets of the iPhone. Section 5.2 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// What they say, and when they change, is in native/ios/shared: DoseWords.swift and
// WidgetWords.swift, with tests. Here they are only drawn. Xcode compiles every Swift file in this
// folder, so a new one needs no other change.

import SwiftUI
import WidgetKit

@main
struct AllWidgets: WidgetBundle {
  var body: some Widget {
    NextDoseWidget()
    CheckInWidget()
    EmergencyCardWidget()
  }
}

extension WidgetConfiguration {
  /// What all of them have: our own margins, and no place where others look on too.
  func ours(_ families: [WidgetFamily]) -> some WidgetConfiguration {
    supportedFamilies(families)
      .contentMarginsDisabled()
      .disfavoredLocations(Self.notThere, for: families)
  }

  /// A Mac on a desk, and the screen of a car.
  private static var notThere: [WidgetLocation] {
    var places: [WidgetLocation] = [.iPhoneWidgetsOnMac]
    if #available(iOS 26.0, *) { places.append(.carPlay) }
    return places
  }
}

/// What one of them says from a moment on.
struct Said<Saying>: TimelineEntry {
  let date: Date
  let saying: Saying
}

/// Reads the kept files, and makes an entry for each moment at which something changes.
struct Sayings<Saying>: TimelineProvider {
  /// Says nothing about the person.
  let hidden: (Here) -> Saying
  let say: (KeptForWidgets, Here) -> Saying
  let plan: (KeptForWidgets, Date, TimeZone) -> WidgetPlan

  func placeholder(in context: Context) -> Said<Saying> {
    Said(date: .now, saying: hidden(Here()))
  }

  /// In the list of widgets it is the private look, because that is what they get at first.
  func getSnapshot(in context: Context, completion: @escaping (Said<Saying>) -> Void) {
    let here = Here()
    completion(Said(date: here.now, saying: context.isPreview ? hidden(here) : say(kept(), here)))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Said<Saying>>) -> Void) {
    let here = Here()
    let kept = self.kept()
    let plan = self.plan(kept, here.now, here.zone)
    let entries = plan.moments.map { moment in
      Said(date: moment, saying: say(kept, Here(now: moment, zone: here.zone, clock: here.clock)))
    }
    let policy: TimelineReloadPolicy
    if let again = plan.again { policy = .after(again) } else { policy = .never }
    completion(Timeline(entries: entries, policy: policy))
  }

  private func kept() -> KeptForWidgets {
    KeptForWidgets(in: GlanceFolder.url(in: AppGroup.id))
  }
}
