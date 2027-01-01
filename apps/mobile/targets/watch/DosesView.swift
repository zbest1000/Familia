// The doses of today. A press marks all open ones of a time, and is never called saved before it is.

import SwiftUI

struct DosesView: View {
  @EnvironmentObject private var watch: WatchModel

  var body: some View {
    WatchPage(title: Words.watchDoses) {
      EachMinute { here in
        let page = DosesPage(watch.now, sending: watch.sending, here)
        VStack(alignment: .leading, spacing: 8) {
          ForEach(page.news) { News(news: $0) }
          ForEach(page.lines, id: \.self) { Say($0) }
          if let top = page.top { TimeBlock(block: top) }
          ForEach(page.rows) { row in
            NavigationLink(value: Place.time(row.at)) { TimeRow(row: row) }
              .buttonStyle(RowButton())
          }
          if let asOf = page.asOf { Say(asOf, .bodySmall, Look.Ground.dark.notes) }
        }
      }
    }
  }
}

/// One of the other times, with the same block.
struct TimeView: View {
  let at: WallTime
  @EnvironmentObject private var watch: WatchModel

  var body: some View {
    WatchPage(title: Words.watchDoses) {
      EachMinute { here in
        let page = DosesPage(watch.now, sending: watch.sending, here)
        if let block = page.all.first(where: { $0.at == at }) {
          TimeBlock(block: block)
        } else {
          // It is over, or the list is too old.
          ForEach(page.lines, id: \.self) { Say($0) }
        }
      }
    }
  }
}

private struct TimeRow: View {
  let row: DoseBlock

  var body: some View {
    ViewThatFits(in: .horizontal) {
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        name.fixedSize()
        Spacer(minLength: 0)
        note.fixedSize()
      }
      VStack(alignment: .leading, spacing: 2) {
        name
        note
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(row.said)
  }

  private var name: some View {
    Text(row.name).font(Letters.value.font).foregroundStyle(Look.Ground.dark.words)
  }
  private var note: some View {
    Text(row.note).font(Letters.bodySmall.font).foregroundStyle(Look.Ground.dark.notes)
  }
}

private struct TimeBlock: View {
  let block: DoseBlock
  @EnvironmentObject private var watch: WatchModel
  /// The watch itself had no room for the press.
  @State private var hasFailed = false

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      head
      lines
      if let took = block.took { button(took).buttonStyle(MainButton()) }
      if let skip = block.skip { button(skip).buttonStyle(SecondButton()) }
      if let some = block.some { Say(some, .bodySmall, Look.Ground.dark.notes) }
      if let undo = block.undo { button(undo).buttonStyle(SecondButton()) }
    }
    .padding(12)
    .background(Look.ink900, in: RoundedRectangle(cornerRadius: 16))
  }

  private var head: some View {
    VStack(alignment: .leading, spacing: 0) {
      if block.isNow {
        HStack(spacing: 6) {
          Sun()
          Text(Words.phoneUiNow).font(Letters.label.font)
        }
      } else if let day = block.day {
        Text(day).font(Letters.label.font).foregroundStyle(Look.Ground.dark.notes)
      }
      Text(block.clock.text).font(Letters.display.font).lineLimit(1).minimumScaleFactor(0.5)
      if block.took != nil {
        Text(block.note).font(Letters.body.font).foregroundStyle(Look.Ground.dark.notes)
      }
    }
    .foregroundStyle(Look.Ground.dark.words)
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
    .accessibilityAddTraits(.isHeader)
  }

  private var lines: some View {
    VStack(alignment: .leading, spacing: 4) {
      ForEach(hasFailed ? [Words.dosesFailed] : block.lines, id: \.self) { line in
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          if block.isSaved && !hasFailed && line == block.lines.first {
            Icon(IconLines.tick, size: 16).foregroundStyle(Look.Ground.dark.words)
          }
          Say(line)
        }
      }
    }
    .accessibilityElement(children: .combine)
  }

  private func button(_ press: DoseBlock.Press) -> some View {
    Button(press.label) { hasFailed = !watch.press(press.what) }
      .accessibilityLabel(press.said)
  }
}

/// What wasn't saved, of a time that isn't in the list any more. It goes once they have read it.
private struct News: View {
  let news: WatchNews
  @EnvironmentObject private var watch: WatchModel

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Say(news.words)
      Button(Words.phoneDayDone) { watch.see(news.id) }.buttonStyle(SecondButton())
    }
    .padding(12)
    .background(Look.ink900, in: RoundedRectangle(cornerRadius: 16))
  }
}
