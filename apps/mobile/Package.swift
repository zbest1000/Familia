// swift-tools-version: 5.9
// Only for the tests of the Swift parts that need no iPhone: `swift test` in this folder, on a Mac or
// on Linux. The app itself is not built with this: see "Widgets, watch and Siri" in README.md.

import PackageDescription

let package = Package(
  name: "GlanceCore",
  platforms: [.macOS(.v13), .iOS(.v16), .watchOS(.v10)],
  targets: [
    // The same files as in the app, the widgets and the watch. The two that draw need SwiftUI.
    .target(
      name: "GlanceCore", path: "native/ios/shared", exclude: ["Ink.swift", "Look.swift"]),
    .testTarget(name: "GlanceCoreTests", dependencies: ["GlanceCore"], path: "native/ios/tests"),
    // Only the files that the module keeps. The rest of it needs Expo.
    .target(name: "GlanceFiles", path: "modules/glance/ios", sources: ["GlanceFiles.swift"]),
    .testTarget(
      name: "GlanceFilesTests", dependencies: ["GlanceFiles"], path: "modules/glance/ios-tests"),
  ]
)
