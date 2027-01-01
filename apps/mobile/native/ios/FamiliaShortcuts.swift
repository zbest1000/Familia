// The shortcuts of Siri. Section 5.6 of docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
// They run in the app itself, beside the files of native/ios/shared, and keep an action with
// `GlanceStore` of modules/glance. There are none yet.
//
// Keep `internal` before the import: the file that Expo makes has it too, and Swift refuses a module
// that is imported in both ways. The titles and phrases of a shortcut have to stand here as they are,
// since Apple reads them from the code. So whoever writes them adds a test that compares them with
// packages/copy.

import AppIntents
internal import FamiliaGlance
