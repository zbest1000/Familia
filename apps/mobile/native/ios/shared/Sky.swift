// The sky of Home, for the check-in widget: which one it is, where everything in it stands, and how the
// lines in Shapes.generated.swift are read. The same rules as in src/ui/Sky.tsx and
// src/widgets/sky-picture.ts, with the same cases in packages/domain/fixtures/glance/rules/sky.json.

import Foundation

/// What the sky looks like at an hour of the clock.
enum SkyTime: String, Codable, CaseIterable {
  case morning, day, evening, night

  /// The hours at which it changes.
  static let changes = [5, 10, 17, 21]

  init(hour: Int) {
    switch hour {
    case 5..<10: self = .morning
    case 10..<17: self = .day
    case 17..<21: self = .evening
    default: self = .night
    }
  }
}

/// As 0xRRGGBB. `sunX` is a part of the width, `sunY` counts from the top of a picture 200 high.
struct SkyColors: Equatable {
  let high, low, far, middle, near: UInt32
  let sun, glow: UInt32
  let sunX, sunY, sunSize: Double
}

/// Where the hills and the sun are in a picture of any size, which can be low and wide or high and
/// narrow. There the parts can't all grow by the same number.
struct SkyScene: Equatable {
  /// How wide and high the hills are drawn in `HillLines`.
  static let hillsWide = 400.0
  static let hillsHigh = 120.0
  private static let skyHigh = 200.0
  /// How much steeper than drawn they may be, and how much of them may be beside the picture.
  private static let steepest = 1.2
  private static let largest = 1.7
  /// The sun is never larger than this part of the sky, and never a mere point.
  private static let sunPart = 0.18
  private static let leastSun = 5.0
  private static let aboveSun = 3.0

  let hillsLeft, hillsTop: Double
  /// By how much the hills are larger than drawn, from left to right and upwards.
  let across, up: Double
  /// The middle of the sun, and from there to its edge.
  let sunX, sunY, sunSize: Double

  init(_ colors: SkyColors, width: Double, height: Double) {
    let part = height / Self.skyHigh
    let fit = width / Self.hillsWide
    // In a high sky the hills are larger, and cut at both sides, before there is more sky above them.
    across = fit * min(Self.largest, max(1, part / fit / Self.steepest))
    up = min(part, across * Self.steepest)
    hillsLeft = (width - Self.hillsWide * across) / 2
    hillsTop = height - Self.hillsHigh * up
    sunSize = max(
      Self.leastSun, min(colors.sunSize * across * Self.steepest, Self.sunPart * height))
    // In the morning and in the evening it stands on the hills, otherwise in the open sky.
    let isLow = colors.sunY > Self.skyHigh - Self.hillsHigh
    let y = isLow ? height - (Self.skyHigh - colors.sunY) * up : colors.sunY * part
    sunX = colors.sunX * width
    sunY = max(y, sunSize + Self.aboveSun)
  }
}

/// One step of a line: see tools/glance-shapes.mjs.
enum LineStep: Equatable {
  case move(x: Double, y: Double)
  case line(x: Double, y: Double)
  case curve(x1: Double, y1: Double, x2: Double, y2: Double, x: Double, y: Double)
  case close

  /// Reads "M 2 12 L 4 12". Empty if there is anything else in it.
  static func read(_ text: String) -> [LineStep] {
    var steps: [LineStep] = []
    var rest = text.split(separator: " ")[...]
    while let letter = rest.popFirst() {
      let count = letter == "C" ? 6 : letter == "Z" ? 0 : 2
      let numbers = rest.prefix(count).compactMap { Double($0) }
      guard numbers.count == count else { return [] }
      rest = rest.dropFirst(count)
      switch letter {
      case "M": steps.append(.move(x: numbers[0], y: numbers[1]))
      case "L": steps.append(.line(x: numbers[0], y: numbers[1]))
      case "C":
        steps.append(
          .curve(
            x1: numbers[0], y1: numbers[1], x2: numbers[2], y2: numbers[3], x: numbers[4],
            y: numbers[5]))
      case "Z": steps.append(.close)
      default: return []
      }
    }
    return steps
  }
}
