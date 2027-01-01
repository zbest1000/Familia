// Parts that more than one widget has.

import SwiftUI
import WidgetKit

/// The addresses that a press opens. The same as in src/navigation/open-from.ts.
enum Address {
  static let doses = URL(string: "familia://doses")
  static let checkIn = URL(string: "familia://check-in")
  static let card = URL(string: "familia://card")
}

/// Around every widget. It is one place to press, with one name.
struct Whole<Saying, Page: View, Inside: View>: View {
  let saying: Saying
  /// What it says where the system wants nothing of the person to be seen: on a locked iPhone, if
  /// they chose that, and until there is something to show.
  let hidden: Saying
  let address: URL?
  @ViewBuilder let page: (Saying) -> Page
  @ViewBuilder let inside: (Saying) -> Inside
  @Environment(\.redactionReasons) private var reasons

  private var isHidden: Bool { !reasons.isDisjoint(with: [.privacy, .placeholder]) }

  var body: some View {
    Group {
      if isHidden {
        // These words are for everyone, so the system needn't cover them.
        inside(hidden).unredacted()
      } else {
        inside(saying).privacySensitive()
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .widgetURL(address)
    .containerBackground(for: .widget) { page(isHidden ? hidden : saying) }
  }
}

extension View {
  /// One element with one name, which has everything that a screen reader says.
  func says(_ name: String) -> some View {
    accessibilityElement(children: .ignore).accessibilityLabel(name)
  }

  /// 16 at home. On a lock screen, what the system wants there.
  func edges() -> some View { modifier(Edges()) }
}

private struct Edges: ViewModifier {
  @Environment(\.widgetFamily) private var family
  @Environment(\.widgetContentMargins) private var margins

  func body(content: Content) -> some View {
    switch family {
    case .systemSmall, .systemMedium: content.padding(16)
    default: content.padding(margins)
    }
  }
}

/// A text that has no room if one of its words doesn't fit in a line: then it would be cut in two.
/// Inside `ViewThatFits(in: .vertical)`, which then takes the next one. Not as its last one.
struct WholeWords: View {
  let text: String
  let font: Font

  init(_ text: String, _ font: Font) {
    self.text = text
    self.font = font
  }

  var body: some View {
    OnlyIfEachFits {
      Text(text).font(font)
      ForEach(Array(text.split(separator: " ").enumerated()), id: \.offset) { _, word in
        Text(word).font(font).lineLimit(1).hidden()
      }
    }
  }
}

/// The first one is shown. If any other is wider than the room, it is too high for everything.
private struct OnlyIfEachFits: Layout {
  private static let tooHigh: CGFloat = 100_000

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let text = subviews.first else { return .zero }
    let size = text.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil))
    let widest = subviews.dropFirst().map { $0.sizeThatFits(.unspecified).width }.max() ?? 0
    if let width = proposal.width, widest > width {
      return CGSize(width: size.width, height: Self.tooHigh)
    }
    return size
  }

  func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
  ) {
    let room = ProposedViewSize(width: bounds.width, height: bounds.height)
    for view in subviews { view.place(at: bounds.origin, proposal: room) }
  }
}

/// The sun, and the word without which it never stands.
struct NowWord: View {
  let font: Font

  var body: some View {
    HStack(spacing: 6) {
      Sun()
      Text(Words.phoneUiNow).font(font).lineLimit(1)
    }
  }
}

/// On a lock screen: an icon, or the sign of the app, on the round ground of the system.
struct InCircle<Inside: View>: View {
  @ViewBuilder let inside: () -> Inside

  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      inside()
    }
    .clipShape(Circle())
  }
}
