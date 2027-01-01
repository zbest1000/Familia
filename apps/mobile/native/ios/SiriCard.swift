// The small card below what Siri says about a dose, in ink on white. What is on it comes from
// `SiriAnswer.shown`.

import AppIntents
import SwiftUI

struct SiriCard: View {
  let shown: SiriAnswer.Shown
  private let ground = Look.Ground.light

  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      if shown.done != nil || shown.time != nil || shown.note != nil {
        VStack(alignment: .leading, spacing: 4) {
          if let done = shown.done {
            HStack(spacing: 8) {
              Tick()
              Text(done).font(Letters.h3.font)
            }
          }
          if let time = shown.time { Text(time).font(Letters.display.font) }
          if let note = shown.note {
            Text(note)
              .font(Letters.body.font)
              .foregroundStyle(shown.time == nil ? ground.words : ground.notes)
          }
        }
        .accessibilityElement(children: .combine)
      }
      if let way = shown.way { ToOpen(way: way) }
    }
    // Words take another line before they are cut.
    .fixedSize(horizontal: false, vertical: true)
    .foregroundStyle(ground.words)
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(20)
    .background(ground.page)
  }
}

/// Nobody hears of it: the words beside it say it.
private struct Tick: View {
  @ScaledMetric(relativeTo: .headline) private var size: CGFloat = 24

  var body: some View {
    Drawn(IconLines.tick, on: CGSize(width: 24, height: 24))
      .stroke(style: StrokeStyle(lineWidth: size / 24 * 1.75, lineCap: .round, lineJoin: .round))
      .frame(width: size, height: size)
      .accessibilityHidden(true)
  }
}

/// A card can have a button from iOS 17 on. Before that, it only says where to go.
private struct ToOpen: View {
  let way: SiriAnswer.Way

  var body: some View {
    if #available(iOS 17.0, *) {
      Group {
        switch way {
        case .today: Button(intent: OpenDoses()) { label }
        case .app: Button(intent: OpenApp()) { label }
        }
      }
      .buttonStyle(.plain)
    } else {
      Text(way.name).font(Letters.body.font)
    }
  }

  /// As the main button of the app.
  private var label: some View {
    Text(way.name)
      .font(Letters.value.font)
      .foregroundStyle(Look.Ground.light.page)
      .multilineTextAlignment(.center)
      .padding(.horizontal, 24)
      .padding(.vertical, 12)
      .frame(maxWidth: .infinity, minHeight: 52)
      .background(Look.ink900, in: Capsule())
      .contentShape(Capsule())
  }
}
