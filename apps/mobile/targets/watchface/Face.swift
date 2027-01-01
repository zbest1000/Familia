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
      if case .time(let time) = words.lead { Text(time.text) }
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

/// Three lines. Without room the last one goes first. The time never goes.
private struct InRectangle: View {
  let words: DoseWords

  var body: some View {
    ViewThatFits(in: .vertical) {
      lines(hasNote: true)
      lines(hasNote: false)
      lead.minimumScaleFactor(0.3)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func lines(hasNote: Bool) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 6) {
        if words.isNow { Sun() }
        Text(words.label).font(Letters.label.font).lineLimit(1)
      }
      lead
      if hasNote, let note = words.note { Text(note).font(Letters.bodySmall.font).lineLimit(1) }
    }
  }

  @ViewBuilder private var lead: some View {
    switch words.lead {
    case .words(let text): Text(text).font(Letters.bodySmall.font)
    case .time(let time): Text(time.text).font(Letters.h2.font).lineLimit(1)
    }
  }
}

/// The sun above the hill, as on the icon of the app.
private struct Sign: View {
  var body: some View {
    Image("sign").resizable().scaledToFit().widgetAccentable()
  }
}
