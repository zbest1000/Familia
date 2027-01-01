// The app on the watch. Section 5.3 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// Only what it says while nobody is signed in is here. Xcode compiles every Swift file in this
// folder, so a new one needs no other change.

import SwiftUI

@main
struct WatchApp: App {
  var body: some Scene {
    WindowGroup {
      SignedOut()
    }
  }
}

struct SignedOut: View {
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 8) {
        Text(Words.appName)
          .font(Letters.h2.font)
          .foregroundStyle(Look.Ground.dark.words)
          .accessibilityAddTraits(.isHeader)
        Text(Words.watchSignedOut)
          .font(Letters.body.font)
          .foregroundStyle(Look.Ground.dark.notes)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}
