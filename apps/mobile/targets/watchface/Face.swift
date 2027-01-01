// The next dose on a watch face: section 5.4 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md. What it says is decided in
// native/ios/shared/DoseWords.swift, the same as for the widget of the iPhone.
//
// It reads only face.json in the App Group, which has times and counts. Xcode compiles every Swift file
// in this folder, so a new one needs no other change.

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
    StaticConfiguration(kind: "NextDose", provider: NextDoseTimes()) { entry in
      OnFace(words: entry.words)
    }
    .configurationDisplayName(Words.widgetDose)
    .description(Words.widgetDoseAbout)
    .supportedFamilies([
      .accessoryCircular, .accessoryCorner, .accessoryRectangular, .accessoryInline,
    ])
  }
}

struct NextDoseEntry: TimelineEntry {
  let date: Date
  let words: DoseWords
}

struct NextDoseTimes: TimelineProvider {
  private var kept: KeptForWidgets {
    KeptForWidgets(faceIn: GlanceFolder.url(in: AppGroup.id))
  }

  func placeholder(in context: Context) -> NextDoseEntry {
    NextDoseEntry(date: .now, words: .hiddenOutside)
  }
  /// In the list of faces, nothing of the person is shown.
  func getSnapshot(in context: Context, completion: @escaping (NextDoseEntry) -> Void) {
    let words = context.isPreview ? .hiddenOutside : DoseWords(kept, Here()).onFace
    completion(NextDoseEntry(date: .now, words: words))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<NextDoseEntry>) -> Void) {
    let kept = self.kept
    let plan = WidgetPlan.doses(kept, now: .now, zone: .current)
    let entries = plan.moments.map { moment in
      NextDoseEntry(date: moment, words: DoseWords(kept, Here(now: moment)).onFace)
    }
    let policy = plan.again.map { TimelineReloadPolicy.after($0) } ?? .never
    completion(Timeline(entries: entries, policy: policy))
  }
}

/// Around every shape. Where the watch hides what is private, it is the look without anything of the
/// person, and not a grey one.
struct OnFace: View {
  let words: DoseWords
  @Environment(\.redactionReasons) private var reasons

  private var isHidden: Bool { !reasons.isDisjoint(with: [.privacy, .placeholder]) }

  var body: some View {
    let shown = isHidden ? DoseWords.hiddenOutside : words
    Group {
      if isHidden {
        Shapes(words: shown).unredacted()
      } else {
        Shapes(words: shown).privacySensitive()
      }
    }
    // Without an address, a press opens the first page.
    .widgetURL(shown == .hiddenOutside ? nil : Address.doses)
    .containerBackground(.clear, for: .widget)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(shown.said)
  }
}

private struct Shapes: View {
  let words: DoseWords
  @Environment(\.widgetFamily) private var family

  var body: some View {
    switch family {
    case .accessoryInline: InLine(words: words)
    case .accessoryCorner: InCorner(words: words)
    case .accessoryRectangular: InRectangle(words: words)
    default: InCircle(words: words)
    }
  }
}

/// The watch draws it in its own letters.
private struct InLine: View {
  let words: DoseWords

  var body: some View {
    ViewThatFits {
      Text(words.line)
      // Alone it would be taken for a time of today that is still open.
      if case .time(let time) = words.lead, !words.isOfAnotherDay, !words.isWaiting {
        Text(time.text)
      }
    }
  }
}

/// A clock and the time, or the ring of the sun around it. Without room for "PM", which its name has.
/// Without a time, the sign of the app.
private struct InCircle: View {
  let words: DoseWords

  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      if case .time(let time) = words.lead {
        VStack(spacing: 0) {
          if words.isNow {
            Text(Words.phoneUiNow).font(Letters.label.sized(0.8))
          } else {
            Icon(IconLines.clock, size: 13)
          }
          Text(time.digits).font(Letters.value.font)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .padding(7)
        if words.isNow {
          Circle().strokeBorder(Look.sun, lineWidth: 3.5).widgetAccentable()
        }
      } else {
        Sign()
      }
    }
    .clipShape(Circle())
  }
}

/// The time stands in the corner, and what it is bends around it.
private struct InCorner: View {
  let words: DoseWords

  var body: some View {
    if case .time(let time) = words.lead {
      Text(time.digits)
        .font(Letters.h2.font)
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .foregroundStyle(words.isNow ? Look.sun : Look.Ground.dark.words)
        .widgetAccentable(words.isNow)
        .widgetCurvesContent()
        .widgetLabel(words.label)
    } else {
      Sign().widgetLabel(words.label)
    }
  }
}

/// Three lines. What goes without room is decided in `DoseWords.layouts`. The time never goes.
private struct InRectangle: View {
  let words: DoseWords

  var body: some View {
    let all = words.layouts
    ViewThatFits(in: .vertical) {
      ForEach(Array(all.enumerated()), id: \.offset) { _, layout in lines(layout) }
      if let least = all.last { lines(least).minimumScaleFactor(0.3) }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func lines(_ layout: DoseLayout) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      if layout.above != .nothing {
        HStack(spacing: 6) {
          if words.isNow { Sun(scale: layout.scale) }
          Text(layout.above == .waiting ? Words.widgetWaitingShort : words.label)
            .font(Letters.label.sized(layout.scale)).lineLimit(1)
        }
      }
      switch words.lead {
      case .words(let text): Text(text).font(Letters.bodySmall.sized(layout.scale))
      case .time(let time): Text(time.text).font(Letters.h2.sized(layout.scale)).lineLimit(1)
      }
      if let note = note(layout) {
        Text(note).font(Letters.bodySmall.sized(layout.scale)).lineLimit(1)
      }
    }
  }
  private func note(_ layout: DoseLayout) -> String? {
    switch layout.below {
    case .note: words.note
    case .waiting: Words.widgetWaitingShort
    case .nothing: nil
    }
  }
}
