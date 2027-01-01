import SwiftUI
import WidgetKit

struct EmergencyCardWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(
      kind: "EmergencyCard",
      provider: Sayings<CardWords?>(
        hidden: { _ in nil }, say: { CardWords($0, now: $1.now) },
        plan: { kept, now, _ in WidgetPlan.card(kept, now: now) })
    ) { EmergencyCard(words: $0.saying) }
    .configurationDisplayName(Words.emergencyCardTitle)
    .description(Words.widgetCardAbout)
    .ours([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
  }
}

/// Without words it is only the way to the card.
struct EmergencyCard: View {
  let words: CardWords?
  @Environment(\.widgetFamily) private var family
  private var on = OnGround()

  init(words: CardWords?) { self.words = words }

  var body: some View {
    Whole(saying: words, hidden: nil, address: Address.card) { _ in
      // It is white in the dark too, as the card itself.
      on.white.page
    } inside: { words in
      switch family {
      case .accessoryCircular:
        InCircle { Icon(IconLines.card, size: 32) }.says(Words.widgetSaidCard)
      case .accessoryRectangular: LowCard(words: words, ground: on.white).edges()
      case .systemMedium: WideCard(words: words, ground: on.white).edges().inkEdge(on.white)
      default: ToCard(isWide: false, ground: on.white).edges().inkEdge(on.white)
      }
    }
  }
}

extension View {
  /// As on the card itself, so that it is known at once.
  fileprivate func inkEdge(_ ground: Look.Ground) -> some View {
    overlay { ContainerRelativeShape().strokeBorder(ground.words, lineWidth: 2) }
  }
}

/// "Emergency card", "Open". With little room all of it gets smaller, then "Open" goes, and the icon last.
private struct ToCard: View {
  let isWide: Bool
  let ground: Look.Ground

  var body: some View {
    ViewThatFits(in: .vertical) {
      ForEach([1, 0.9, 0.7, 0.55, 0.42], id: \.self) { (scale: CGFloat) in
        if isWide { beside(scale) }
        below(hasOpen: true, scale)
        below(hasOpen: false, scale)
      }
      names(hasOpen: false, 0.6)
      names(hasOpen: false, 0.42)
      Text(Words.emergencyCardTitle).font(Letters.h3.sized(0.4)).minimumScaleFactor(0.5)
        .foregroundStyle(ground.words)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .says(Words.widgetSaidCard)
  }

  private func icon(_ scale: CGFloat) -> some View {
    Icon(IconLines.card, scale: scale).foregroundStyle(ground.words)
  }
  private func beside(_ scale: CGFloat) -> some View {
    HStack(alignment: .top, spacing: 12) {
      icon(scale)
      names(hasOpen: true, scale)
    }
  }
  private func below(hasOpen: Bool, _ scale: CGFloat) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      icon(scale)
      Spacer(minLength: 4)
      names(hasOpen: hasOpen, scale)
    }
  }

  private func names(hasOpen: Bool, _ scale: CGFloat) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WholeWords(Words.emergencyCardTitle, Letters.h3.sized(scale)).foregroundStyle(ground.words)
      if hasOpen {
        Text(Words.widgetCardOpen).font(Letters.bodySmall.sized(scale))
          .foregroundStyle(ground.notes).lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// All allergies, or only how many: half a list is more dangerous than none. The letters of the names are
/// never smaller than the person wants them. How many there are can be smaller, with the short date.
private struct WideCard: View {
  let words: CardWords?
  let ground: Look.Ground

  var body: some View {
    if let words {
      ViewThatFits(in: .vertical) {
        if let names = words.names {
          details(names, [Words.emergencyCardNotVerified, words.updated], words.saidNames)
        }
        details(
          words.count,
          words.hasNone ? [Words.emergencyCardNotVerified, words.updated] : [words.updated],
          words.saidCount)
        // "None on this card" needs its second sentence, so it has no short one.
        if !words.hasNone {
          ForEach([1, 0.8, 0.6, 0.45], id: \.self) { (scale: CGFloat) in short(words, scale) }
        }
        ToCard(isWide: true, ground: ground)
      }
    } else {
      ToCard(isWide: true, ground: ground)
    }
  }

  private func short(_ words: CardWords, _ scale: CGFloat) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WholeWords(words.count, Letters.h3.sized(scale)).foregroundStyle(ground.words)
      Spacer(minLength: 4)
      WholeWords(words.updatedShort, Letters.bodySmall.sized(scale)).foregroundStyle(ground.notes)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .says(words.saidCount)
  }

  private func details(_ lead: String, _ notes: [String], _ said: String) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WholeWords(Words.emergencyCardAllergies, Letters.label.font).foregroundStyle(ground.notes)
      WholeWords(lead, Letters.h3.font).foregroundStyle(ground.words)
      Spacer(minLength: 4)
      ForEach(notes, id: \.self) { note in
        WholeWords(note, Letters.bodySmall.font).foregroundStyle(ground.notes)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .says(said)
  }
}

/// The rectangle of a lock screen. "None on this card" needs a second sentence, which has no room
/// here, so then it is only the way to the card.
private struct LowCard: View {
  let words: CardWords?
  let ground: Look.Ground

  var body: some View {
    if let words, !words.hasNone {
      ViewThatFits(in: .vertical) {
        if let names = words.names {
          lines(Words.widgetCardShort, names, .value, words.updatedShort, words.saidNames)
        }
        lines(nil, words.count, .bodySmall, words.updatedShort, words.saidCount)
        ToCard(isWide: true, ground: ground)
      }
    } else {
      ToCard(isWide: true, ground: ground)
    }
  }

  private func lines(
    _ label: String?, _ lead: String, _ letters: Letters, _ date: String, _ said: String
  ) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      if let label { WholeWords(label, Letters.label.font).foregroundStyle(ground.notes) }
      WholeWords(lead, letters.font).foregroundStyle(ground.words)
      WholeWords(date, Letters.label.font).foregroundStyle(ground.notes)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .says(said)
  }
}
