import Foundation

/// The addresses that a widget and a shortcut open. The same as in src/navigation/open-from.ts.
enum Address {
  static let doses = URL(string: "familia://doses")
  static let checkIn = URL(string: "familia://check-in")
  static let card = URL(string: "familia://card")
}
