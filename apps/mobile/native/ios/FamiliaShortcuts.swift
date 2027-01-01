// The shortcuts of Siri. Section 5.6 of docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
// They run in the app itself, beside the files of native/ios/shared, and keep an action with
// `GlanceStore` of modules/glance. SiriWords.swift decides what is asked and said.
//
// Keep `internal` before the import: the file that Expo makes has it too, and Swift refuses a module
// that is imported in both ways. Apple reads titles and phrases from the code, so each has to stand
// here as it is. tests/glance-siri.test.mjs compares them with packages/copy.

import AppIntents
internal import FamiliaGlance

/// Always asks, says the time, and never a medicine. Without an answer, it ends and nothing is logged:
/// it can also be started by a timed automation, a button, or somebody else's voice.
struct LogDose: AppIntent {
  static let title: LocalizedStringResource = "Log a dose"
  static let openAppWhenRun = false
  /// Only on an iPhone that is unlocked itself. Without "local", an unlocked watch would be enough. The
  /// system asks for that in its own words.
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication

  // Only what `requestDisambiguation` needs to ask. What a shortcut of their own may have put into them
  // is never looked at, and the summary below doesn't offer them there.
  @Parameter(title: "Which time?") var time: String?
  @Parameter(title: "Log a dose") var answer: YesOrNo?

  static var parameterSummary: some ParameterSummary { Summary("Log a dose") }

  /// For how long Siri waits for the phone app to hear from the API.
  private static let waits = 8.0
  /// Without any connection there is nothing to wait for, but it may be back just now.
  private static let waitsOffline = 2.0

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
    let end = try await ask()
    return .result(dialog: IntentDialog(stringLiteral: end.said), view: SiriCard(shown: end.shown))
  }

  private func ask() async throws -> SiriAnswer {
    let start = SiriStart(
      whose: Result { try GlanceStore.read("whose") },
      doses: Result { try GlanceStore.read("doses") },
      waiting: GlanceStore.waiting(), Here())
    switch start {
    case .say(let answer): return answer
    case .ask(let choices, let owner):
      guard let choice = try await which(of: choices) else { return .refused }
      // A choice and not the system's confirmation: a "no" to that ends in an error.
      let said = try await $answer.requestDisambiguation(
        among: [YesOrNo.yes, YesOrNo.no], dialog: IntentDialog(stringLiteral: choice.question))
      return said == .yes ? await log(choice, for: owner) : .no
    }
  }

  private func which(of choices: [SiriChoice]) async throws -> SiriChoice? {
    guard choices.count > 1 else { return choices.first }
    let said = try await $time.requestDisambiguation(
      among: choices.map(\.name), dialog: IntentDialog(stringLiteral: SiriChoice.which(choices)))
    return choices.first { $0.name == said }
  }

  /// Keeps it first, and then waits for what became of it. It is sent by JavaScript, here in the app.
  private func log(_ choice: SiriChoice, for owner: String) async -> SiriAnswer {
    let action = GlanceAction(
      .mark(at: choice.at, medicationIds: choice.open, state: .taken), owner: owner, from: .siri,
      n: GlanceStore.nextNumber())
    let id = action.id.uuid
    let wasOffline = await GlanceStore.isOffline()
    do {
      switch try GlanceStore.take(action.written()) {
      // They have signed out since the question.
      case .notTheirs: return .signedOut
      case .known(let went): return SiriAnswer(choice, went: went, isUnsent: false)
      case .kept: break
      }
    } catch {
      return .refused
    }
    let seconds = wasOffline ? Self.waitsOffline : Self.waits
    if let went = await GlanceStore.result(of: id, within: seconds) {
      return SiriAnswer(choice, went: went, isUnsent: false)
    }
    // The app notes a try before it has a connection. Without one, before and after, nothing was sent.
    let isOffline = await GlanceStore.isOffline()
    return SiriAnswer(
      choice, went: nil, isUnsent: GlanceStore.isUnsent(id) || (wasOffline && isOffline))
  }
}

enum YesOrNo: String, AppEnum {
  case yes, no

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Log a dose"
  static let caseDisplayRepresentations: [YesOrNo: DisplayRepresentation] = [
    .yes: "Yes", .no: "No",
  ]
}

/// Says the same whatever is there, and asks nothing aloud.
struct StartCheckIn: AppIntent {
  static let title: LocalizedStringResource = "Start a check-in"
  static let openAppWhenRun = true

  func perform() async throws -> some IntentResult & ProvidesDialog {
    GlanceStore.open(Address.checkIn)
    return .result(dialog: IntentDialog(stringLiteral: Words.siriCheckInOpening))
  }
}

/// Says the same if there is no card: no file tells it, and the app shows which it is.
struct OpenCard: AppIntent {
  static let title: LocalizedStringResource = "Emergency card"
  static let openAppWhenRun = true

  func perform() async throws -> some IntentResult & ProvidesDialog {
    GlanceStore.open(Address.card)
    return .result(dialog: IntentDialog(stringLiteral: Words.siriCardOpening))
  }
}

// ---- Only for the button of SiriCard.swift, and in no list ----

struct OpenDoses: AppIntent {
  static let title: LocalizedStringResource = "Open today's medications"
  static let openAppWhenRun = true
  static let isDiscoverable = false

  func perform() async throws -> some IntentResult {
    GlanceStore.open(Address.doses)
    return .result()
  }
}

struct OpenApp: AppIntent {
  static let title: LocalizedStringResource = "Open FAMILIA"
  static let openAppWhenRun = true
  static let isDiscoverable = false

  func perform() async throws -> some IntentResult { .result() }
}

/// The same for everyone who has the app. Nothing here may say anything about a person.
struct FamiliaShortcuts: AppShortcutsProvider {
  static let shortcutTileColor: ShortcutTileColor = .navy

  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: LogDose(),
      phrases: [
        "Log a dose in \(.applicationName)",
        "Log my dose in \(.applicationName)",
        "I took my dose in \(.applicationName)",
      ], shortTitle: "Log a dose", systemImageName: "checkmark.circle")
    AppShortcut(
      intent: StartCheckIn(),
      phrases: [
        "Start a check-in in \(.applicationName)",
        "Check in with \(.applicationName)",
      ], shortTitle: "Start a check-in", systemImageName: "face.smiling")
    AppShortcut(
      intent: OpenCard(),
      phrases: [
        "Open my emergency card in \(.applicationName)",
        "Show my emergency card in \(.applicationName)",
      ], shortTitle: "Emergency card", systemImageName: "light.beacon.max")
  }
}
