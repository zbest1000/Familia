// Colours, sizes of letters and drawn lines: section 5.1 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md, and the phone design. A view never
// writes a colour, a size of letters or a weight itself.
//
// For the widgets and the watch, and for the card below Siri in the app itself. So it may need SwiftUI,
// but nothing newer than iOS 16.4.

import SwiftUI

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

/// The sizes of letters that the phone app has too. They grow with the setting of the person.
enum Letters {
  case display, h2, h3, body, bodySmall, label, value, legal

  var font: Font { sized(1) }

  /// For times: each figure is as wide as any other.
  func figures(_ scale: CGFloat = 1) -> Font { sized(scale).monospacedDigit() }

  /// Smaller than that, for something that must never be cut.
  func sized(_ scale: CGFloat) -> Font {
    switch self {
    case .display: return .custom(Self.medium, size: 30 * scale, relativeTo: .title)
    case .h2: return .custom(Self.medium, size: 20 * scale, relativeTo: .title3)
    case .h3: return .custom(Self.semiBold, size: 17 * scale, relativeTo: .headline)
    case .body: return .custom(Self.regular, size: 16 * scale, relativeTo: .body)
    case .bodySmall: return .custom(Self.regular, size: 14 * scale, relativeTo: .subheadline)
    case .label: return .custom(Self.medium, size: 13 * scale, relativeTo: .footnote)
    case .value: return .custom(Self.medium, size: 16 * scale, relativeTo: .body)
    case .legal: return .custom(Self.regular, size: 13 * scale, relativeTo: .footnote)
    }
  }

  private static let regular = "MonaSans-Regular"
  private static let medium = "MonaSans-Medium"
  private static let semiBold = "MonaSans-SemiBold"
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
