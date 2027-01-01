// Where the widgets, the watch app and the watch face read their files: the folder of the App Group.
// An iPhone and a watch each have their own one, and nothing in it goes from one to the other.

import Foundation

enum GlanceFolder {
  /// The same name as in modules/glance/ios/GlanceFiles.swift.
  static let name = "Glance"

  #if canImport(Darwin)
    /// `group`: `AppGroup.id`. Nil in a build that isn't allowed to use the group.
    static func url(in group: String) -> URL? {
      FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
        .appendingPathComponent(name, isDirectory: true)
    }

    /// Nil if it isn't there, can't be read, or isn't what it should be.
    static func read<File: GlanceFile>(_ name: String, in group: String) -> File? {
      guard let url = url(in: group)?.appendingPathComponent("\(name).json") else { return nil }
      return File.read(try? Data(contentsOf: url))
    }
  #endif
}
