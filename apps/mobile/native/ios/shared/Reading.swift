// How the files for widgets, watch and Siri are read. The rules are those of
// packages/domain/src/glance.ts, and both are tested with packages/domain/fixtures/glance.
//
// A file that isn't there, is broken, is of another version or has a field that nobody knows is
// nothing. Whoever reads nothing shows nothing about health. Nobody guesses.
//
// Everything in this folder but Ink.swift and Look.swift needs only Foundation, so that it can be
// tested without an iPhone: `swift test` in apps/mobile.

import Foundation

/// A file of its own, or what is sent between iPhone and watch.
protocol GlanceFile: Codable, Equatable {
  /// What the types alone can't say, such as that no more are open than there are.
  var isRight: Bool { get }
}

extension GlanceFile {
  /// Nil for anything that isn't exactly one of these.
  static func read(_ data: Data?) -> Self? {
    guard let data,
      let file = try? JSONDecoder().decode(Self.self, from: data), file.isRight,
      // What Swift didn't take is lost when it writes the file again. So a field that nobody knows,
      // also one deep inside, makes the two differ.
      let again = try? file.written(),
      let before = try? JSONDecoder().decode(JSONValue.self, from: data),
      let after = try? JSONDecoder().decode(JSONValue.self, from: again), before == after
    else { return nil }
    return file
  }

  /// As the other side reads it.
  func written() throws -> Data {
    try JSONEncoder().encode(self)
  }
}

/// Any JSON at all, to compare two of them.
enum JSONValue: Decodable, Equatable {
  case nothing
  case yes(Bool)
  case number(Double)
  case text(String)
  case list([JSONValue])
  case fields([String: JSONValue])

  init(from decoder: Decoder) throws {
    let one = try decoder.singleValueContainer()
    if one.decodeNil() {
      self = .nothing
    } else if let yes = try? one.decode(Bool.self) {
      self = .yes(yes)
    } else if let number = try? one.decode(Double.self) {
      self = .number(number)
    } else if let text = try? one.decode(String.self) {
      self = .text(text)
    } else if let list = try? one.decode([JSONValue].self) {
      self = .list(list)
    } else {
      self = .fields(try one.decode([String: JSONValue].self))
    }
  }
}

/// A field that is always there, with null if there is nothing to say. One that is simply optional
/// is left out instead, and null is then a fault.
@propertyWrapper
struct OrNull<Value: Codable & Equatable>: Codable, Equatable {
  var wrappedValue: Value?

  init(wrappedValue: Value?) {
    self.wrappedValue = wrappedValue
  }

  init(from decoder: Decoder) throws {
    let one = try decoder.singleValueContainer()
    wrappedValue = one.decodeNil() ? nil : try one.decode(Value.self)
  }

  func encode(to encoder: Encoder) throws {
    var one = encoder.singleValueContainer()
    if let wrappedValue {
      try one.encode(wrappedValue)
    } else {
      try one.encodeNil()
    }
  }
}

/// A text that has to look a certain way, such as a day and a time. It stays as it was written.
protocol ReadText: Codable, Hashable, CustomStringConvertible {
  var text: String { get }
  init?(_ text: String)
}

extension ReadText {
  var description: String { text }

  init(from decoder: Decoder) throws {
    let one = try decoder.singleValueContainer()
    guard let read = Self(try one.decode(String.self)) else {
      throw DecodingError.dataCorruptedError(in: one, debugDescription: "not a \(Self.self)")
    }
    self = read
  }

  func encode(to encoder: Encoder) throws {
    var one = encoder.singleValueContainer()
    try one.encode(text)
  }
}

/// The only version that this app knows.
struct VersionOne: Codable, Equatable {
  init() {}

  init(from decoder: Decoder) throws {
    let one = try decoder.singleValueContainer()
    guard try one.decode(Int.self) == 1 else {
      throw DecodingError.dataCorruptedError(in: one, debugDescription: "another version")
    }
  }

  func encode(to encoder: Encoder) throws {
    var one = encoder.singleValueContainer()
    try one.encode(1)
  }
}

/// A UUID. An iPhone writes it in capital letters and the API in small ones: both are the same.
struct GlanceID: ReadText {
  let text: String
  let uuid: UUID

  init?(_ text: String) {
    guard let uuid = UUID(uuidString: text) else { return nil }
    self.text = text
    self.uuid = uuid
  }

  /// A new one.
  init() {
    uuid = UUID()
    text = uuid.uuidString.lowercased()
  }

  static func == (a: GlanceID, b: GlanceID) -> Bool { a.uuid == b.uuid }
  func hash(into hasher: inout Hasher) { hasher.combine(uuid) }
}
