// Made by tools/glance-shapes.mjs from src/ui/Icon.tsx and src/ui/Sky.tsx. Don't change it here.
// The icons are from Lucide: see src/ui/icons-license.txt.

/// Lines on a square of 24. `LineStep.read` reads them.
enum IconLines {
  static let clock = "M 2 12 C 2 17.523 6.477 22 12 22 C 17.523 22 22 17.523 22 12 C 22 6.477 17.523 2 12 2 C 6.477 2 2 6.477 2 12 M 12 6 L 12 12 L 16 14"
  static let checkIn = "M 2 12 C 2 17.523 6.477 22 12 22 C 17.523 22 22 17.523 22 12 C 22 6.477 17.523 2 12 2 C 6.477 2 2 6.477 2 12 M 8 14 C 8 14 9.5 16 12 16 C 14.5 16 16 14 16 14 M 9 9 L 9.01 9 M 15 9 L 15.01 9"
  static let card = "M 7 18 L 7 12 C 7 9.239 9.239 7 12 7 C 14.761 7 17 9.239 17 12 L 17 18 M 5 21 C 5 21.552 5.448 22 6 22 L 18 22 C 18.552 22 19 21.552 19 21 L 19 20 C 19 18.895 18.105 18 17 18 L 7 18 C 5.895 18 5 18.895 5 20 Z M 21 12 L 22 12 M 18.5 4.5 L 18 5 M 2 12 L 3 12 M 12 2 L 12 3 M 4.929 4.929 L 5.636 5.636 M 12 12 L 12 18"
  static let phone = "M 13.832 16.568 C 14.257 16.763 14.761 16.637 15.045 16.265 L 15.4 15.8 C 15.778 15.296 16.37 15 17 15 L 20 15 C 21.105 15 22 15.895 22 17 L 22 20 C 22 21.105 21.105 22 20 22 C 10.059 22 2 13.941 2 4 C 2 2.895 2.895 2 4 2 L 7 2 C 8.105 2 9 2.895 9 4 L 9 7 C 9 7.63 8.704 8.222 8.2 8.6 L 7.732 8.951 C 7.353 9.24 7.231 9.756 7.44 10.184 C 8.807 12.96 11.054 15.205 13.832 16.568"
  static let tick = "M 20 6 L 9 17 L 4 12"
}

/// From the one at the back to the one in front, in a picture of 400 x 120.
enum HillLines {
  static let far = "M 0 58 C 60 18 110 22 170 48 C 230 74 300 74 400 20 L 400 121 L 0 121 Z"
  static let middle = "M 0 88 C 70 92 120 50 200 58 C 280 66 330 96 400 66 L 400 121 L 0 121 Z"
  static let near = "M 0 96 C 90 74 170 116 260 108 C 350 100 360 92 400 100 L 400 121 L 0 121 Z"
}

/// The sun above a hill, in a picture of 400 x 400.
enum SignLines {
  static let sign = "M 179.688 156.25 C 179.617 170.253 187.047 183.222 199.162 190.244 C 211.277 197.266 226.224 197.266 238.339 190.244 C 250.454 183.222 257.884 170.253 257.813 156.25 C 257.884 142.247 250.454 129.278 238.339 122.256 C 226.224 115.234 211.277 115.234 199.162 122.256 C 187.047 129.278 179.617 142.247 179.688 156.25 Z M 0 265.5 C 70 269.5 120 227.5 200 235.5 C 280 243.5 330 273.5 400 243.5 L 400 400 L 0 400 Z"
}

extension SkyTime {
  var colors: SkyColors {
    switch self {
    case .morning:
      return SkyColors(
        high: 0xA9CBD8, low: 0xFBDCBD, far: 0xD9A99B, middle: 0x7D7488, near: 0x24394B,
        sun: 0xFFF6E3, glow: 0xFFF0D6, sunX: 0.25, sunY: 96, sunSize: 34)
    case .day:
      return SkyColors(
        high: 0x8FC3DF, low: 0xE6F3F1, far: 0x9CC6C4, middle: 0x4D8A8D, near: 0x17474F,
        sun: 0xFFFBEA, glow: 0xFFFAE2, sunX: 0.67, sunY: 62, sunSize: 34)
    case .evening:
      return SkyColors(
        high: 0x56498A, low: 0xF4A988, far: 0xB4657F, middle: 0x633F70, near: 0x2A2148,
        sun: 0xFFE0B0, glow: 0xFFC48C, sunX: 0.71, sunY: 108, sunSize: 34)
    case .night:
      return SkyColors(
        high: 0x0C1735, low: 0x46578C, far: 0x35467A, middle: 0x202F5C, near: 0x121C3C,
        sun: 0xF1F3F8, glow: 0xBECCF0, sunX: 0.6, sunY: 58, sunSize: 24)
    }
  }
}
