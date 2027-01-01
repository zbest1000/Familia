// Where the widgets, the watch app and the watch face read their files: the folder of the App Group.
// An iPhone and a watch each have their own one, and nothing in it goes from one to the other.

import Foundation

/// What is there under the name of a file.
enum Found<File: GlanceFile>: Equatable {
  /// Nobody is signed in, or the app was never opened. Nobody can tell which.
  case nothing
  /// Something is there that can't be read: it is broken, from a newer app, or the iPhone was not
  /// unlocked yet since it started.
  case unreadable
  case file(File)
}

enum GlanceFolder {
  /// The same name as in modules/glance/ios/GlanceFiles.swift.
  static let name = "Glance"

  static func find<File: GlanceFile>(_ name: String, in folder: URL?) -> Found<File> {
    guard let url = folder?.appendingPathComponent("\(name).json") else { return .nothing }
    do {
      guard let file = File.read(try Data(contentsOf: url)) else { return .unreadable }
      return .file(file)
    } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
      return .nothing
    } catch {
      return .unreadable
    }
  }

  #if canImport(Darwin)
    /// `group`: `AppGroup.id`. Nil in a build that isn't allowed to use the group.
    static func url(in group: String) -> URL? {
      FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
        .appendingPathComponent(name, isDirectory: true)
    }

    /// Nil if it isn't there, can't be read, or isn't what it should be.
    static func read<File: GlanceFile>(_ name: String, in group: String) -> File? {
      guard case .file(let file) = find(name, in: url(in: group)) as Found<File> else { return nil }
      return file
    }
  #endif
}

/// All that the widgets of an iPhone read.
struct KeptForWidgets: Equatable {
  let glance: Found<Glance>
  let waiting: Found<GlanceWaiting>

  init(glance: Found<Glance>, waiting: Found<GlanceWaiting> = .nothing) {
    self.glance = glance
    self.waiting = waiting
  }

  init(in folder: URL?) {
    self.init(
      glance: GlanceFolder.find("glance", in: folder),
      waiting: GlanceFolder.find("waiting", in: folder))
  }

  /// The times with something that isn't saved yet. Nil if nobody can tell: then one that waits would
  /// look like an open one.
  func waitingTimes(of turn: GlanceID) -> [WallTime]? {
    switch waiting {
    case .nothing: return []
    case .unreadable: return nil
    // One of somebody else, or of an earlier sign-in, is none.
    case .file(let file): return file.turn == turn ? file.times.map(\.at) : []
    }
  }
}
