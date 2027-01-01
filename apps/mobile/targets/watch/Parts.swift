// Parts that more than one page of the watch has: section 5.4 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.

import SwiftUI

/// The time goes on while a page is open.
struct EachMinute<Inside: View>: View {
  @ViewBuilder let inside: (Here) -> Inside

  var body: some View {
    TimelineView(.everyMinute) { _ in inside(Here()) }
  }
}

/// A page that scrolls with the crown. With the wrist down, while the watch is locked and while the app
/// is not in front, only its title stays, and what `dimmed` says.
struct WatchPage<Inside: View>: View {
  let title: String
  var dimmed: String?
  /// It shows the doses or the card: nothing of them before all that the phone sent was taken.
  var isOfFiles = false
  @ViewBuilder let inside: () -> Inside
  @EnvironmentObject private var watch: WatchModel
  @Environment(\.isLuminanceReduced) private var isDimmed

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 8) {
        if watch.isReady && watch.isInFront && !isDimmed && !watch.now.isLocked {
          if isOfFiles && watch.isBehind { Say(Words.watchNotUpToDate) } else { inside() }
        } else if let dimmed, watch.isReady {
          Say(dimmed)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .navigationTitle(title)
    // Beside the clock, so that more of the page is in sight.
    .navigationBarTitleDisplayMode(.inline)
  }
}

private struct IsInBlock: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
  fileprivate var isInBlock: Bool {
    get { self[IsInBlock.self] }
    set { self[IsInBlock.self] = newValue }
  }
}

extension View {
  /// A block of ink around it.
  func inBlock() -> some View {
    environment(\.isInBlock, true)
      .padding(Look.inset)
      .background(Look.ink900, in: RoundedRectangle(cornerRadius: 16))
  }
}

/// A sentence on black. It takes as many lines as it needs, and begins where the words of a row begin:
/// the glass of a watch is round at its edge.
struct Say: View {
  @Environment(\.isInBlock) private var isInBlock
  let text: String
  let letters: Letters
  let color: Color

  init(
    _ text: String, _ letters: Letters = .body, _ color: Color = Look.Ground.dark.words
  ) {
    self.text = text
    self.letters = letters
    self.color = color
  }

  var body: some View {
    Text(text).font(letters.font).foregroundStyle(color)
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, isInBlock ? 0 : Look.inset)
  }
}

extension Look {
  /// From the edge of the watch, or of a block, to its words.
  static let inset: CGFloat = 12
}

/// A white pill with ink words, over the full width.
struct MainButton: ButtonStyle {
  @Environment(\.isEnabled) private var isEnabled

  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(Letters.value.font)
      .multilineTextAlignment(.center)
      .foregroundStyle(Look.ink900)
      .padding(.horizontal, 12)
      .padding(.vertical, 8)
      .frame(maxWidth: .infinity, minHeight: 44)
      .background(Look.Ground.light.page, in: RoundedRectangle(cornerRadius: 22))
      .contentShape(RoundedRectangle(cornerRadius: 22))
      .opacity(isEnabled ? (configuration.isPressed ? 0.7 : 1) : 0.5)
  }
}

/// Only an edge.
struct SecondButton: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(Letters.value.font)
      .multilineTextAlignment(.center)
      .foregroundStyle(Look.Ground.dark.words)
      .padding(.horizontal, 12)
      .padding(.vertical, 8)
      .frame(maxWidth: .infinity, minHeight: 44)
      .background { RoundedRectangle(cornerRadius: 22).strokeBorder(Look.edge, lineWidth: 1.5) }
      .contentShape(RoundedRectangle(cornerRadius: 22))
      .opacity(configuration.isPressed ? 0.7 : 1)
  }
}

/// A block of ink that can be pressed. Ink on black is hard to see, so it has an edge.
struct RowButton: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .padding(.horizontal, Look.inset)
      .padding(.vertical, 6)
      .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
      .background {
        RoundedRectangle(cornerRadius: 16).fill(Look.ink900)
          .overlay { RoundedRectangle(cornerRadius: 16).strokeBorder(Look.edge, lineWidth: 1) }
      }
      .contentShape(RoundedRectangle(cornerRadius: 16))
      .opacity(configuration.isPressed ? 0.7 : 1)
  }
}
