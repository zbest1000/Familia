// The look of the widgets and the watch: section 5.1 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md, and the phone design. A view never
// writes a colour, a size of letters or a weight itself.
//
// Only in the widgets, the watch app and the watch face. The app itself doesn't compile it.

import SwiftUI
import WidgetKit

enum Look {
  // The same as in packages/tokens and apps/mobile/src/ui/looks.ts: a test compares them.
  static let ink900 = color(0x0F2A33)
  static let ink800 = color(0x1D414D)
  static let ink600 = color(0x4B646D)
  static let ink200 = color(0xDAE2E4)
  static let edge = color(0x6F858D)
  /// Now and today, and nothing else. Never without a word.
  static let sun = color(0xFFD98A)
  /// The emergency call. Never a dose or a value.
  static let alarm = color(0xB91C1C)

  /// What a page is made of. A watch is always dark.
  struct Ground {
    let page: Color
    let words: Color
    let notes: Color
    static let light = Ground(page: .white, words: ink900, notes: ink600)
    static let dark = Ground(page: ink900, words: .white, notes: ink200)

    /// Where the system takes our colours away. It only looks at how much can be seen through.
    static let plain = Ground(page: .clear, words: .primary, notes: .primary.opacity(0.8))

    static func of(_ scheme: ColorScheme) -> Ground { scheme == .dark ? .dark : .light }
  }

  static func color(_ hex: UInt32) -> Color {
    Color(
      .sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255)
  }
}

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

/// The sizes of letters that the phone app has too. They grow with the setting of the person.
enum Letters {
  case display, h2, h3, body, bodySmall, label, value, legal

  var font: Font { sized(1) }

  /// Smaller than that, for something that must never be cut.
  func sized(_ scale: CGFloat) -> Font {
    switch self {
    case .display: return .custom(Self.medium, size: 30 * scale, relativeTo: .title)
    case .h2: return .custom(Self.medium, size: 20 * scale, relativeTo: .title3)
    // SemiBold in the app. Widgets and watch have only the two files, to stay small.
    case .h3: return .custom(Self.medium, size: 17 * scale, relativeTo: .headline)
    case .body: return .custom(Self.regular, size: 16 * scale, relativeTo: .body)
    case .bodySmall: return .custom(Self.regular, size: 14 * scale, relativeTo: .subheadline)
    case .label: return .custom(Self.medium, size: 13 * scale, relativeTo: .footnote)
    case .value: return .custom(Self.medium, size: 16 * scale, relativeTo: .body)
    case .legal: return .custom(Self.regular, size: 13 * scale, relativeTo: .footnote)
    }
  }

  private static let regular = "MonaSans-Regular"
  private static let medium = "MonaSans-Medium"
}

/// The disc beside the word "Now". Nobody hears of it: the word says it.
struct Sun: View {
  @Environment(\.widgetRenderingMode) private var mode
  @Environment(\.colorScheme) private var scheme
  @ScaledMetric(relativeTo: .footnote) private var size: CGFloat = 14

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

/// Lines of Shapes.generated.swift, as large as there is room for.
struct Drawn: Shape {
  let steps: [LineStep]
  /// How wide and high they are drawn.
  let sheet: CGSize

  init(_ lines: String, on sheet: CGSize) {
    steps = LineStep.read(lines)
    self.sheet = sheet
  }

  func path(in rect: CGRect) -> Path {
    var path = Path()
    for step in steps {
      switch step {
      case .move(let x, let y): path.move(to: CGPoint(x: x, y: y))
      case .line(let x, let y): path.addLine(to: CGPoint(x: x, y: y))
      case .curve(let x1, let y1, let x2, let y2, let x, let y):
        path.addCurve(
          to: CGPoint(x: x, y: y), control1: CGPoint(x: x1, y: y1),
          control2: CGPoint(x: x2, y: y2))
      case .close: path.closeSubpath()
      }
    }
    return path.applying(
      CGAffineTransform(translationX: rect.minX, y: rect.minY)
        .scaledBy(x: rect.width / sheet.width, y: rect.height / sheet.height))
  }
}

/// An icon of the app, in the colour of the words around it: `IconLines.clock`. Nobody hears of it.
struct Icon: View {
  let lines: String
  @ScaledMetric private var size: CGFloat

  init(_ lines: String, size: CGFloat = 24) {
    self.lines = lines
    _size = ScaledMetric(wrappedValue: size, relativeTo: .headline)
  }

  var body: some View {
    Drawn(lines, on: CGSize(width: 24, height: 24))
      .stroke(style: StrokeStyle(lineWidth: size / 24 * 1.75, lineCap: .round, lineJoin: .round))
      .frame(width: size, height: size)
      .widgetAccentable()
      .accessibilityHidden(true)
  }
}
