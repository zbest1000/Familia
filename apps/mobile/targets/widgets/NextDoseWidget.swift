import SwiftUI
import WidgetKit

struct NextDoseWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "NextDose", provider: NextDoseTimes()) { _ in
      PrivateDay()
    }
    .configurationDisplayName(Words.widgetDose)
    .description(Words.widgetDoseAbout)
    .supportedFamilies([.systemSmall, .systemMedium])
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
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let ground = Look.Ground.of(scheme)
    VStack(alignment: .leading, spacing: 8) {
      Text(Words.phoneUiToday)
        .font(Letters.label.font)
        .foregroundStyle(ground.notes)
      Spacer(minLength: 0)
      Text(Words.widgetDosePrivate)
        .font(Letters.body.font)
        .foregroundStyle(ground.words)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .containerBackground(ground.page, for: .widget)
    .widgetURL(URL(string: "familia://doses"))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Words.widgetSaidPrivate)
  }
}
