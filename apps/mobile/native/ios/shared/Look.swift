// What only widgets and the watch draw: the ground they stand on, the sun and the icons. Colours and
// letters are in Ink.swift.
//
// Only in the widgets, the watch app and the watch face. The app itself doesn't compile it.

import SwiftUI
import WidgetKit

/// The ground that a widget stands on here and now.
struct OnGround: DynamicProperty {
  @Environment(\.colorScheme) private var scheme
  @Environment(\.widgetRenderingMode) private var mode
  @Environment(\.showsWidgetContainerBackground) private var hasPage

  /// Without a page of its own, as on a charging iPhone on its side, it stands on black.
  var ground: Look.Ground {
    if mode != .fullColor { return .plain }
    return hasPage ? .of(scheme) : .dark
  }
  /// The same for what stays white in the dark.
  var white: Look.Ground {
    if mode != .fullColor { return .plain }
    return hasPage ? .light : .dark
  }
  /// Whether our own colours are seen, on our own page.
  var hasColors: Bool { mode == .fullColor && hasPage }
}

/// The disc beside the word "Now". Nobody hears of it: the word says it.
struct Sun: View {
  let scale: CGFloat
  @Environment(\.widgetRenderingMode) private var mode
  @Environment(\.colorScheme) private var scheme
  @ScaledMetric(relativeTo: .footnote) private var whole: CGFloat = 14
  private var size: CGFloat { whole * scale }

  init(scale: CGFloat = 1) { self.scale = scale }

  var body: some View {
    Group {
      if mode == .fullColor {
        Circle().fill(Look.sun)
          // On ink it is clear enough without a ring.
          .overlay { if scheme != .dark { Circle().strokeBorder(Look.ink900, lineWidth: 2) } }
      } else {
        // The system takes our colours away here, so the shape has to say it.
        ZStack {
          Circle().strokeBorder(lineWidth: 2)
          Circle().padding(size * 0.28)
        }
      }
    }
    .frame(width: size, height: size)
    .widgetAccentable()
    .accessibilityHidden(true)
  }
}

/// An icon of the app, in the colour of the words around it: `IconLines.clock`. Nobody hears of it.
struct Icon: View {
  let lines: String
  let scale: CGFloat
  @ScaledMetric private var whole: CGFloat
  private var size: CGFloat { whole * scale }

  init(_ lines: String, size: CGFloat = 24, scale: CGFloat = 1) {
    self.lines = lines
    self.scale = scale
    _whole = ScaledMetric(wrappedValue: size, relativeTo: .headline)
  }

  var body: some View {
    Drawn(lines, on: CGSize(width: 24, height: 24))
      .stroke(style: StrokeStyle(lineWidth: size / 24 * 1.75, lineCap: .round, lineJoin: .round))
      .frame(width: size, height: size)
      .widgetAccentable()
      .accessibilityHidden(true)
  }
}

/// The sun above the hill, as on the icon of the app. Nothing is behind it. Nobody hears of it.
struct Sign: View {
  var body: some View {
    Drawn(SignLines.sign, on: CGSize(width: 400, height: 400))
      .fill()
      .aspectRatio(1, contentMode: .fit)
      .widgetAccentable()
      .accessibilityHidden(true)
  }
}
