import SwiftUI
import WidgetKit

struct CheckInWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(
      kind: "CheckIn",
      provider: Sayings(
        hidden: { CheckInWords.asking($0) }, say: { CheckInWords.of($0, $1) },
        plan: { WidgetPlan.checkIn($0, now: $1, zone: $2) })
    ) { CheckIn(words: $0.saying) }
    .configurationDisplayName(Words.widgetCheckIn)
    .description(Words.widgetCheckInAbout)
    .ours([.systemSmall, .accessoryCircular])
  }
}

struct CheckIn: View {
  let words: CheckInWords
  @Environment(\.widgetFamily) private var family
  private var on = OnGround()

  init(words: CheckInWords) { self.words = words }

  var body: some View {
    Whole(saying: words, hidden: words.hidden, address: Address.checkIn) { words in
      Look.color(words.sky.colors.near)
    } inside: { words in
      if family == .accessoryCircular {
        // The same in every state.
        InCircle { Icon(IconLines.checkIn, size: 32) }.says(Words.widgetSaidCheckIn)
      } else {
        InSky(words: words, hasSky: on.hasColors)
      }
    }
  }
}

/// The sky of Home above the words, which stand on the nearest hill. Without our colours there is no
/// sky, but a plain ground with the icon.
///
/// Without room for all of it, "Start" goes before the sky: all of the widget is one place to press.
private struct InSky: View {
  let words: CheckInWords
  let hasSky: Bool

  var body: some View {
    GeometryReader { room in
      // The least of the sky that is still one, and not a scrap at the upper edge.
      let least = max(24, room.size.height / 5)
      ViewThatFits(in: .vertical) {
        all(least, hasStart: true)
        all(least, hasStart: false)
        all(least, hasStart: false, scale: 0.8)
        all(least, hasStart: false, scale: 0.6)
        all(least, hasStart: false, scale: 0.4)
      }
      .frame(width: room.size.width, height: room.size.height)
    }
    .foregroundStyle(hasSky ? Color.white : Color.primary)
    .says(words.said)
  }

  private func all(_ least: CGFloat, hasStart: Bool, scale: CGFloat = 1) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      Group {
        if hasSky {
          SkyPicture(time: words.sky)
        } else {
          Icon(IconLines.checkIn).padding([.top, .leading], 16)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
      }
      .frame(minHeight: least, idealHeight: least, maxHeight: .infinity)
      VStack(alignment: .leading, spacing: 0) {
        WholeWords(words.words, Letters.h3.sized(scale))
        if let time = words.time {
          // The sky takes all the room that it can get. Without a height of its own, the time would
          // become tiny.
          Text(time).font(Letters.body.sized(scale)).lineLimit(1).minimumScaleFactor(0.4)
            .fixedSize(horizontal: false, vertical: true)
        }
        if hasStart { start.padding(.top, 8) }
      }
      .padding([.horizontal, .bottom], 16)
    }
  }

  /// Drawn, and not a second place to press.
  private var start: some View {
    Text(Words.widgetCheckInStart)
      .font(Letters.label.font)
      .lineLimit(1)
      .foregroundStyle(hasSky ? Look.ink900 : .primary)
      .padding(.horizontal, 16)
      .padding(.vertical, 5)
      .background {
        if hasSky {
          Capsule().fill(.white)
        } else {
          Capsule().strokeBorder(lineWidth: 1.75)
        }
      }
      .widgetAccentable()
  }
}

/// The picture of src/widgets/sky-picture.ts, for any size.
private struct SkyPicture: View {
  let time: SkyTime

  var body: some View {
    Canvas { picture, size in
      let colors = time.colors
      let scene = SkyScene(colors, width: size.width, height: size.height)
      picture.fill(
        Path(CGRect(origin: .zero, size: size)),
        with: .linearGradient(
          Gradient(colors: [Look.color(colors.high), Look.color(colors.low)]), startPoint: .zero,
          endPoint: CGPoint(x: 0, y: size.height)))

      let middle = CGPoint(x: scene.sunX, y: scene.sunY)
      let around = { (reach: Double) in
        Path(
          ellipseIn: CGRect(
            x: scene.sunX - reach, y: scene.sunY - reach, width: 2 * reach, height: 2 * reach))
      }
      let glow = Look.color(colors.glow)
      let light = Gradient(stops: [
        .init(color: glow.opacity(0.75), location: 0), .init(color: glow.opacity(0.5), location: 0.32),
        .init(color: glow.opacity(0.16), location: 0.62), .init(color: glow.opacity(0), location: 1),
      ])
      let reach = scene.sunSize * 3.2
      picture.fill(
        around(reach),
        with: .radialGradient(light, center: middle, startRadius: 0, endRadius: reach))
      picture.fill(around(scene.sunSize), with: .color(Look.color(colors.sun)))

      let drawn = CGSize(width: SkyScene.hillsWide, height: SkyScene.hillsHigh)
      let place = CGRect(
        x: scene.hillsLeft, y: scene.hillsTop, width: drawn.width * scene.across,
        height: drawn.height * scene.up)
      let hills = [
        (HillLines.far, colors.far), (HillLines.middle, colors.middle), (HillLines.near, colors.near),
      ]
      for (lines, color) in hills {
        picture.fill(Drawn(lines, on: drawn).path(in: place), with: .color(Look.color(color)))
      }
    }
    .accessibilityHidden(true)
  }
}
