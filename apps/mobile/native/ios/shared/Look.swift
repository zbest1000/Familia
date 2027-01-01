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

    static func of(_ scheme: ColorScheme) -> Ground { scheme == .dark ? .dark : .light }
  }

  private static func color(_ hex: UInt32) -> Color {
    Color(
      .sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255)
  }
}

/// The sizes of letters that the phone app has too. They grow with the setting of the person.
enum Letters {
  case display, h2, h3, body, bodySmall, label, value

  var font: Font {
    switch self {
    case .display: return .custom(Self.medium, size: 30, relativeTo: .title)
    case .h2: return .custom(Self.medium, size: 20, relativeTo: .title3)
    // SemiBold in the app. Widgets and watch have only the two files, to stay small.
    case .h3: return .custom(Self.medium, size: 17, relativeTo: .headline)
    case .body: return .custom(Self.regular, size: 16, relativeTo: .body)
    case .bodySmall: return .custom(Self.regular, size: 14, relativeTo: .subheadline)
    case .label: return .custom(Self.medium, size: 13, relativeTo: .footnote)
    case .value: return .custom(Self.medium, size: 16, relativeTo: .body)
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
    .accessibilityHidden(true)
  }
}
