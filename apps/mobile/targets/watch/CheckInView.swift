// A short check-in: three questions, one on each page, and a page with all of them. Each page is opened
// on top of the one before, so the arrow back leads to the last question with its answer.

import SwiftUI

struct CheckInView: View {
  let step: Int
  @EnvironmentObject private var watch: WatchModel

  var body: some View {
    if let question = CheckInQuestion(rawValue: step) {
      QuestionPage(question: question)
    } else {
      LastPage()
    }
  }
}

extension WatchModel {
  /// What they have answered today, or nothing yet. Nil if nobody is signed in.
  fileprivate var answers: WatchAnswers? {
    now.answers ?? turn.map { WatchAnswers(turn: $0, Here()) }
  }

  fileprivate func answer(_ question: CheckInQuestion, _ score: Int?) {
    guard var all = answers else { return }
    all.step = question.rawValue
    all.answer(score)
    keep(all)
    path.append(.checkIn(all.step))
  }
}

private struct QuestionPage: View {
  let question: CheckInQuestion
  @EnvironmentObject private var watch: WatchModel
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    WatchPage(title: question.title) {
      Say(question.place, .label, Look.Ground.dark.notes)
      VStack(alignment: .leading, spacing: 2) {
        ForEach(question.ends, id: \.self) { Say($0, .bodySmall, Look.Ground.dark.notes) }
      }
      .accessibilityElement(children: .combine)
      LazyVGrid(columns: columns, spacing: 6) {
        ForEach(Array(question.scores), id: \.self) { score in
          let isChosen = watch.now.answers?[question] == score
          Button {
            watch.answer(question, score)
          } label: {
            Text(String(score))
          }
          .buttonStyle(Cell(isChosen: isChosen))
          .accessibilityLabel(question.said(score))
          .accessibilityAddTraits(isChosen ? .isSelected : [])
        }
      }
      Button(Words.watchCheckInSkip) { watch.answer(question, nil) }.buttonStyle(SecondButton())
    }
  }

  private var columns: [GridItem] {
    let isLarge = size >= .xxxLarge
    return Array(repeating: GridItem(.flexible(), spacing: 6), count: isLarge ? 2 : 3)
  }
}

/// No colours: no answer looks better or worse than another.
private struct Cell: ButtonStyle {
  let isChosen: Bool

  func makeBody(configuration: Configuration) -> some View {
    let shape = RoundedRectangle(cornerRadius: 12)
    return configuration.label
      .font(Letters.value.font)
      .foregroundStyle(isChosen ? Look.ink900 : Look.Ground.dark.words)
      .frame(maxWidth: .infinity, minHeight: 44)
      .background { shape.fill(isChosen ? Look.Ground.light.page : .clear) }
      .overlay { shape.strokeBorder(Look.Ground.dark.words, lineWidth: 1.5) }
      .contentShape(shape)
      .opacity(configuration.isPressed ? 0.7 : 1)
  }
}

private struct LastPage: View {
  @EnvironmentObject private var watch: WatchModel
  /// The watch itself had no room for it.
  @State private var hasFailed = false

  var body: some View {
    WatchPage(title: Words.widgetCheckIn) {
      if let result = CheckInResult(
        watch.now.actions, old: watch.now.old, sending: watch.sending)
      {
        became(result)
      } else if let answers = watch.answers {
        summary(answers)
      }
    }
  }

  @ViewBuilder private func became(_ result: CheckInResult) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      ForEach(result.lines, id: \.self) { Say($0) }
    }
    .accessibilityElement(children: .combine)
    if let again = result.again {
      // The answers are still here.
      Button(Words.journalSave) {
        if watch.press(again) { watch.see(result.id) }
      }
      .buttonStyle(MainButton())
      Button(Words.watchCheckInChange) { change(again, of: result) }.buttonStyle(SecondButton())
    } else {
      Button(Words.phoneDayDone) {
        // It stands where "Save" was, so a second press of that one could fall on it.
        guard !watch.hasJustPressed else { return }
        watch.see(result.id)
        watch.path = []
      }
      .buttonStyle(MainButton())
    }
  }

  @ViewBuilder private func summary(_ answers: WatchAnswers) -> some View {
    ForEach(answers.summary, id: \.self) { Say($0) }
    if hasFailed {
      Say(Words.checkinFailed)
    } else if answers.what == nil {
      Say(Words.watchCheckInNothing, .bodySmall, Look.Ground.dark.notes)
    }
    Button(Words.journalSave) {
      guard let what = answers.what else { return }
      hasFailed = !watch.press(what)
      if !hasFailed { watch.keep(nil) }
    }
    .buttonStyle(MainButton())
    .disabled(answers.what == nil)
    Button(Words.watchCheckInChange) { watch.path = [.checkIn(0)] }.buttonStyle(SecondButton())
    Say(Words.watchCheckInMore, .bodySmall, Look.Ground.dark.notes)
  }

  private func change(_ what: GlanceAction.What, of result: CheckInResult) {
    guard case .checkIn(let pain, let mental, let energy) = what, let turn = watch.turn else {
      return
    }
    var answers = WatchAnswers(turn: turn, Here())
    answers.pain = pain
    answers.mental = mental
    answers.energy = energy
    watch.keep(answers)
    watch.see(result.id)
    watch.path = [.checkIn(0)]
  }
}
