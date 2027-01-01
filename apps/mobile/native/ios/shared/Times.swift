// Days and times as the files have them: what the clock on the wall shows, and moments.

import Foundation

/// Days since 1 January 1970 in the calendar that we all use, without a time zone.
enum CalendarDay {
  static func number(year: Int, month: Int, day: Int) -> Int {
    // The year begins in March here, so that the day that only some years have is its last one.
    let y = month <= 2 ? year - 1 : year
    let era = (y >= 0 ? y : y - 399) / 400
    let yearOfEra = y - era * 400
    let dayOfYear = (153 * (month + (month > 2 ? -3 : 9)) + 2) / 5 + day - 1
    return era * 146_097 + yearOfEra * 365 + yearOfEra / 4 - yearOfEra / 100 + dayOfYear - 719_468
  }

  static func parts(of number: Int) -> (year: Int, month: Int, day: Int) {
    let z = number + 719_468
    let era = (z >= 0 ? z : z - 146_096) / 146_097
    let dayOfEra = z - era * 146_097
    let yearOfEra = (dayOfEra - dayOfEra / 1460 + dayOfEra / 36_524 - dayOfEra / 146_096) / 365
    let dayOfYear = dayOfEra - (365 * yearOfEra + yearOfEra / 4 - yearOfEra / 100)
    let m = (5 * dayOfYear + 2) / 153
    let month = m < 10 ? m + 3 : m - 9
    let year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0)
    return (year, month, dayOfYear - (153 * m + 2) / 5 + 1)
  }

  /// "2027-01-04"
  static func text(of number: Int) -> String {
    let (year, month, day) = parts(of: number)
    return "\(digits(year, 4))-\(digits(month, 2))-\(digits(day, 2))"
  }
}

/// With as many digits as asked for, and never in the digits of another language.
private func digits(_ number: Int, _ count: Int) -> String {
  let text = String(number)
  return String(repeating: "0", count: max(0, count - text.count)) + text
}

/// Reads "2027-01-04T08:00" from the front, one part after the other.
private struct Reader {
  var rest: Substring.UTF8View

  init(_ text: String) { rest = text[...].utf8 }

  mutating func number(_ count: Int) -> Int? {
    guard rest.count >= count else { return nil }
    var number = 0
    for byte in rest.prefix(count) {
      guard (48...57).contains(byte) else { return nil }
      number = number * 10 + Int(byte - 48)
    }
    rest = rest.dropFirst(count)
    return number
  }

  mutating func take(_ sign: Character) -> Bool {
    guard rest.first == sign.asciiValue else { return false }
    rest = rest.dropFirst()
    return true
  }

  /// The day that is there, if there is such a day.
  mutating func day() -> Int? {
    guard let year = number(4), take("-"), let month = number(2), take("-"), let day = number(2)
    else { return nil }
    let found = CalendarDay.number(year: year, month: month, day: day)
    // One that doesn't exist comes back as another one.
    return CalendarDay.parts(of: found) == (year, month, day) ? found : nil
  }

  mutating func minuteOfDay() -> Int? {
    guard let hour = number(2), take(":"), let minute = number(2), hour < 24, minute < 60
    else { return nil }
    return hour * 60 + minute
  }
}

/// "2027-01-04T08:00": a day and the time that the clock shows, without a time zone.
struct WallTime: ReadText, Comparable {
  let text: String
  /// Since 1970, as if every day had 24 hours. Only to compare two of them.
  let minutes: Int

  init?(_ text: String) {
    var reader = Reader(text)
    guard let day = reader.day(), reader.take("T"), let minute = reader.minuteOfDay(),
      reader.rest.isEmpty, (1900..<2200).contains(CalendarDay.parts(of: day).year)
    else { return nil }
    self.text = text
    minutes = day * 1440 + minute
  }

  /// What the clock shows at a moment in a time zone.
  init(_ moment: Date, in zone: TimeZone) {
    let seconds = moment.timeIntervalSince1970 + Double(zone.secondsFromGMT(for: moment))
    self.init(minutes: Int((seconds / 60).rounded(.down)))
  }

  /// A time of a day that has the number `day`.
  init(day: Int, minute: Int) { self.init(minutes: day * 1440 + minute) }

  private init(minutes: Int) {
    self.minutes = minutes
    let day = Self.day(of: minutes)
    let minute = minutes - day * 1440
    text = CalendarDay.text(of: day) + "T\(digits(minute / 60, 2)):\(digits(minute % 60, 2))"
  }

  private static func day(of minutes: Int) -> Int {
    Int((Double(minutes) / 1440).rounded(.down))
  }
  /// The number of its day. The one after it has one more.
  var day: Int { Self.day(of: minutes) }
  var minuteOfDay: Int { minutes - day * 1440 }

  static func < (a: WallTime, b: WallTime) -> Bool { a.minutes < b.minutes }

  /// The moment at which the clock there shows this. As `momentOf` in packages/domain: a time that the
  /// clocks skip in spring comes as much later as they go forward, and one that comes twice in autumn
  /// counts the first time.
  func moment(in zone: TimeZone) -> Date {
    let day = Double(self.day) * 86_400
    let ahead = { (seconds: Double) in
      Double(zone.secondsFromGMT(for: Date(timeIntervalSince1970: seconds)))
    }
    // Every place is between 12 hours behind UTC and 14 ahead: one is before the day, one after.
    let before = ahead(day - 14 * 3600)
    let after = ahead(day + 36 * 3600)
    let wall = Double(minutes) * 60
    let found = [wall - before, wall - after].sorted().first {
      WallTime(Date(timeIntervalSince1970: $0), in: zone).minutes == minutes
    }
    return Date(timeIntervalSince1970: found ?? wall - before)
  }
}

/// "2027-01-04T06:30:00.000Z": a moment, the same everywhere.
struct Moment: ReadText, Comparable {
  let text: String
  let date: Date

  init?(_ text: String) {
    var reader = Reader(text)
    guard let day = reader.day(), reader.take("T"), let minute = reader.minuteOfDay()
    else { return nil }
    var seconds = 0.0
    if reader.take(":") {
      guard let whole = reader.number(2), whole < 60 else { return nil }
      seconds = Double(whole)
      if reader.take(".") {
        guard reader.rest.first != 90 else { return nil }
        var part = 0.1
        while let digit = reader.number(1) {
          seconds += Double(digit) * part
          part /= 10
        }
      }
    }
    guard reader.take("Z"), reader.rest.isEmpty else { return nil }
    self.text = text
    date = Date(timeIntervalSince1970: Double(day * 1440 + minute) * 60 + seconds)
  }

  /// To the millisecond, as JavaScript writes it.
  init(_ date: Date) {
    let ms = Int((date.timeIntervalSince1970 * 1000).rounded())
    let day = Int((Double(ms) / 86_400_000).rounded(.down))
    let rest = ms - day * 86_400_000
    let clock = [rest / 3_600_000, rest / 60_000 % 60, rest / 1000 % 60].map { digits($0, 2) }
    text =
      CalendarDay.text(of: day) + "T" + clock.joined(separator: ":") + ".\(digits(rest % 1000, 3))Z"
    self.date = Date(timeIntervalSince1970: Double(ms) / 1000)
  }

  static func < (a: Moment, b: Moment) -> Bool { a.date < b.date }
}

/// The name of a time zone that this device knows, such as "Europe/Madrid".
struct ZoneName: ReadText {
  let text: String
  let zone: TimeZone

  init?(_ text: String) {
    // JavaScript would also give the name to an offset such as "+02:00".
    guard let first = text.unicodeScalars.first, first.isASCII, first.properties.isAlphabetic,
      let zone = TimeZone(identifier: text)
    else { return nil }
    self.text = text
    self.zone = zone
  }

  init(_ zone: TimeZone) {
    text = zone.identifier
    self.zone = zone
  }

  static func == (a: ZoneName, b: ZoneName) -> Bool { a.text == b.text }
  func hash(into hasher: inout Hasher) { hasher.combine(text) }
}
