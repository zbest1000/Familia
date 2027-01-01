import SwiftUI
import WidgetKit

struct NextDoseWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(
      kind: "NextDose",
      provider: Sayings(
        hidden: { _ in DoseWords.hidden }, say: { DoseWords($0, $1) },
        plan: { WidgetPlan.doses($0, now: $1, zone: $2) })
    ) { NextDose(words: $0.saying) }
    .configurationDisplayName(Words.widgetDose)
    .description(Words.widgetDoseAbout)
    .ours([
      .systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline,
    ])
  }
}

struct NextDose: View {
  let words: DoseWords
  @Environment(\.widgetFamily) private var family
  private var on = OnGround()

  init(words: DoseWords) { self.words = words }

  var body: some View {
    Whole(saying: words, hidden: .hidden, address: Address.doses) { _ in
      on.ground.page
    } inside: { words in
      switch family {
      case .accessoryInline: LineAboveClock(words: words.outside)
      case .accessoryCircular: DoseInCircle(words: words.outside)
      case .accessoryRectangular:
        OneDose(words: words.outside, ground: on.ground, lead: .h2).edges()
      case .systemMedium: WideDose(words: words, ground: on.ground).edges()
      default: OneDose(words: words, ground: on.ground, lead: .display).edges()
      }
    }
  }
}

/// A line above the time or the sentence, and one below. What goes without room is decided in
/// `DoseWords.layouts`. The time never goes, and is never cut.
private struct OneDose: View {
  let words: DoseWords
  let ground: Look.Ground
  /// The letters of the time.
  let lead: Letters
  private var isSmall: Bool { lead != .display }

  var body: some View {
    let all = words.layouts
    ViewThatFits(in: .vertical) {
      ForEach(Array(all.enumerated()), id: \.offset) { _, layout in lines(layout) }
      if let least = all.last { last(least) }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .says(words.said)
  }

  private func lines(_ layout: DoseLayout) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      if layout.above != .nothing {
        above(layout)
        if !isSmall { Spacer(minLength: 4) }
      }
      switch words.lead {
      case .words(let text):
        WholeWords(text, (isSmall ? Letters.bodySmall : .body).sized(layout.scale))
          .foregroundStyle(ground.words)
      case .time(let time):
        Clock(time: time, letters: lead, scale: layout.scale).foregroundStyle(ground.words)
      }
      if let note = note(layout) {
        WholeWords(note, Letters.bodySmall.sized(layout.scale)).foregroundStyle(ground.notes)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder private func above(_ layout: DoseLayout) -> some View {
    let font = Letters.label.sized(layout.scale)
    if layout.above == .waiting {
      WholeWords(Words.widgetWaitingShort, font).foregroundStyle(ground.notes)
    } else if words.isNow {
      NowWord(font: font, scale: layout.scale).foregroundStyle(ground.words)
    } else {
      WholeWords(words.label, font).foregroundStyle(ground.notes)
    }
  }
  private func note(_ layout: DoseLayout) -> String? {
    switch layout.below {
    case .note: words.note
    case .waiting: Words.widgetWaitingShort
    case .nothing: nil
    }
  }

  /// For the largest letters in the smallest room. Each text gets as small as it has to.
  private func last(_ layout: DoseLayout) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      if layout.above != .nothing {
        Text(layout.above == .waiting ? Words.widgetWaitingShort : words.label)
          .font(Letters.label.sized(layout.scale)).lineLimit(1).minimumScaleFactor(0.2)
          .foregroundStyle(ground.notes)
      }
      switch words.lead {
      case .words(let text):
        Text(text).font(Letters.bodySmall.sized(0.5)).minimumScaleFactor(0.5)
          .foregroundStyle(ground.words)
      case .time(let time):
        Text(time.text).font(lead.figures(layout.scale)).lineLimit(1).minimumScaleFactor(0.2)
          .foregroundStyle(ground.words)
      }
      if let note = note(layout) {
        Text(note).font(Letters.bodySmall.sized(layout.scale)).lineLimit(1).minimumScaleFactor(0.2)
          .foregroundStyle(ground.notes)
      }
    }
  }
}

/// "1:00 PM", with "PM" below it if it has no room beside it, and smaller if that isn't enough.
private struct Clock: View {
  let time: ClockTime
  let letters: Letters
  let scale: CGFloat

  var body: some View {
    ViewThatFits(in: .horizontal) {
      beside(scale)
      below(scale)
      below(scale * 0.8)
      below(scale * 0.6)
      Text(time.text).font(letters.figures(scale * 0.6)).lineLimit(1).minimumScaleFactor(0.2)
    }
  }

  private func beside(_ scale: CGFloat) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) { parts(scale) }
  }
  private func below(_ scale: CGFloat) -> some View {
    VStack(alignment: .leading, spacing: 0) { parts(scale) }
  }
  @ViewBuilder private func parts(_ scale: CGFloat) -> some View {
    Text(time.digits).font(letters.figures(scale)).lineLimit(1)
    if let period = time.period {
      Text(period).font(Letters.value.sized(scale)).lineLimit(1)
    }
  }
}

/// The day from left to right, if it is known and all of it has room.
private struct WideDose: View {
  let words: DoseWords
  let ground: Look.Ground
  @Environment(\.dynamicTypeSize) private var letters

  var body: some View {
    if let day = words.day, !letters.isAccessibilitySize {
      ViewThatFits {
        WholeDay(day: day, most: 4, isSteady: true, ground: ground)
        WholeDay(day: day, most: 3, isSteady: true, ground: ground)
        WholeDay(day: day, most: 4, isSteady: false, ground: ground)
        WholeDay(day: day, most: 3, isSteady: false, ground: ground)
        OneDose(words: words, ground: ground, lead: .display)
      }
    } else {
      OneDose(words: words, ground: ground, lead: .display)
    }
  }
}

private struct WholeDay: View {
  let day: DayLine
  let most: Int
  /// The line of the day is at the same height in every state: what stands above or below it in
  /// another state keeps its room.
  let isSteady: Bool
  let ground: Look.Ground

  var body: some View {
    let places = day.places(atMost: most)
    let next = places.firstIndex { $0.when != .past }
    // The sun stands on a time that is now, and otherwise before the next one.
    let between = next.flatMap { places[$0].when == .next ? $0 : nil }
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline, spacing: 0) {
        Text(Words.phoneUiToday).font(Letters.value.font).foregroundStyle(ground.words)
        Spacer(minLength: 8)
        Text(day.marked).font(Letters.label.font).foregroundStyle(ground.notes)
      }
      .lineLimit(1)
      Spacer(minLength: 4)
      HStack(alignment: .top, spacing: 0) {
        ForEach(Array(places.enumerated()), id: \.offset) { at, place in
          if at == between {
            OnLine(place: nil, hasAbove: isSteady, ground: ground)
          }
          OnLine(
            place: place, hasAbove: isSteady || places.contains { $0.when == .now }, ground: ground)
        }
      }
      if isSteady || day.after != nil {
        Text(day.after ?? " ").font(Letters.bodySmall.font).foregroundStyle(ground.words)
          .lineLimit(1).padding(.top, 4)
      }
    }
    .says(day.said)
  }
}

/// One point of the day, with the line that goes on from it, to the edge after the last one. Nil: the
/// sun between two times.
private struct OnLine: View {
  let place: DayLine.Place?
  /// Whether a line is left free above the points, for "Now".
  let hasAbove: Bool
  let ground: Look.Ground
  @ScaledMetric(relativeTo: .footnote) private var point: CGFloat = 14
  @ScaledMetric(relativeTo: .footnote) private var several: CGFloat = 60

  init(place: DayLine.Place?, hasAbove: Bool, ground: Look.Ground) {
    self.place = place
    self.hasAbove = hasAbove
    self.ground = ground
  }

  private var isSun: Bool { place.map { $0.when == .now } ?? true }

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      if hasAbove {
        // It keeps its height for the others too, so that all points stand on one line.
        Text(Words.phoneUiNow).font(Letters.label.font).foregroundStyle(ground.words)
          .fixedSize().opacity(place?.when == .now ? 1 : 0)
      }
      HStack(spacing: 0) {
        if isSun { Sun() } else { dot }
        Rectangle().fill(ground.notes).frame(height: 1.75)
      }
      .frame(height: point)
      if let place {
        name(of: place)
        if let words = place.words {
          Text(words).font(Letters.legal.font).foregroundStyle(ground.notes).fixedSize()
            .padding(.trailing, 6)
        }
      } else {
        Text(Words.phoneUiNow).font(Letters.label.font).foregroundStyle(ground.words).fixedSize()
          .padding(.trailing, 6)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder private func name(of place: DayLine.Place) -> some View {
    let name = Text(place.name).font(Letters.label.font).foregroundStyle(ground.words)
    if place.isSeveral {
      name.lineLimit(2).frame(width: several, alignment: .leading)
        .fixedSize(horizontal: false, vertical: true)
    } else {
      name.fixedSize().padding(.trailing, 6)
    }
  }

  /// Filled: all of it is marked.
  private var dot: some View {
    Circle().fill(place?.isMarked == true ? ground.words : .clear)
      .overlay { Circle().strokeBorder(ground.words, lineWidth: 1.75) }
      .padding(point * 0.14)
      .frame(width: point, height: point)
  }
}

/// A clock and the time, or a ring like the sun's around it. It has no room for "PM", which its name
/// has.
private struct DoseInCircle: View {
  let words: DoseWords

  var body: some View {
    InCircle {
      switch words.lead {
      case .words: Sign()
      case .time(let time):
        VStack(spacing: 1) {
          if words.isNow {
            Text(Words.phoneUiNow).font(Letters.label.sized(0.85))
          } else {
            Icon(IconLines.clock, size: 16)
          }
          Text(time.digits).font(Letters.value.figures())
        }
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .padding(.horizontal, 9)
        .padding(.vertical, 8)
        if words.isNow { Circle().strokeBorder(lineWidth: 4).widgetAccentable() }
      }
    }
    .says(words.said)
  }
}

/// iOS draws it in its own letters.
private struct LineAboveClock: View {
  let words: DoseWords

  var body: some View {
    ViewThatFits {
      Text(words.line)
      if case .time(let time) = words.lead { Text(time.text) }
    }
    .accessibilityLabel(words.said)
  }
}
