// What a watch face shows. Section 5.3 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// Only a first one is here, and it only ever shows the private look: it reads nothing. Xcode compiles
// every Swift file in this folder, so a new one needs no other change.

import SwiftUI
import WidgetKit

@main
struct AllFaces: WidgetBundle {
  var body: some Widget {
    NextDoseFace()
  }
}

struct NextDoseFace: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "NextDose", provider: NextDoseTimes()) { _ in
      PrivateDay()
    }
    .configurationDisplayName(Words.widgetDose)
    .description(Words.widgetDoseAbout)
    .supportedFamilies([.accessoryRectangular, .accessoryInline])
  }
}

struct NextDoseEntry: TimelineEntry {
  let date: Date
}

struct NextDoseTimes: TimelineProvider {
  func placeholder(in context: Context) -> NextDoseEntry {
    NextDoseEntry(date: .now)
  }
  func getSnapshot(in context: Context, completion: @escaping (NextDoseEntry) -> Void) {
    completion(NextDoseEntry(date: .now))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<NextDoseEntry>) -> Void) {
    completion(Timeline(entries: [NextDoseEntry(date: .now)], policy: .never))
  }
}

/// Says nothing about health, not even that the person takes something.
private struct PrivateDay: View {
  @Environment(\.widgetFamily) private var family

  var body: some View {
    Group {
      if family == .accessoryInline {
        Text(Words.appName)
      } else {
        VStack(alignment: .leading, spacing: 2) {
          Text(Words.appName).font(Letters.label.font)
          Text(Words.widgetDosePrivate).font(Letters.bodySmall.font)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .containerBackground(.clear, for: .widget)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Words.widgetSaidPrivate)
  }
}
