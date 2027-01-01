// The widgets of the iPhone. Section 5.2 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// Only a first one is here, and it only ever shows the private look: it reads nothing. Xcode compiles
// every Swift file in this folder, so a new one needs no other change.

import SwiftUI
import WidgetKit

@main
struct AllWidgets: WidgetBundle {
  var body: some Widget {
    NextDoseWidget()
  }
}
