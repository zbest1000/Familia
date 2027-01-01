// The emergency card, if they asked for it on the phone. The words and their order come from there:
// nothing about health is decided here, and nothing is shortened. It is the one white page on the watch,
// so that it is known at once.

import SwiftUI
import WatchKit

struct CardView: View {
  @EnvironmentObject private var watch: WatchModel

  var body: some View {
    WatchPage(title: Words.emergencyCardTitle, dimmed: Words.watchCardDimmed, isOfFiles: true) {
      EachMinute { here in
        switch CardPage(watch.now, now: here.now) {
        case .words(let lines):
          VStack(alignment: .leading, spacing: 8) {
            ForEach(lines, id: \.self) { Say($0) }
          }
        case .card(let card, let isCopy): WholeCard(card: card, isCopy: isCopy)
        }
      }
    }
  }
}

private let ground = Look.Ground.light

/// Ink on white. It takes as many lines as it needs.
private struct Ink: View {
  let text: String
  let letters: Letters
  let color: Color

  init(_ text: String, _ letters: Letters = .body, _ color: Color = ground.words) {
    self.text = text
    self.letters = letters
    self.color = color
  }

  var body: some View {
    Text(text).font(letters.font).foregroundStyle(color)
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)
  }
}

private struct WholeCard: View {
  let card: WatchCard
  let isCopy: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if isCopy { Ink(Words.watchCardIsCopy, .bodySmall) }
      Help(emergency: card.emergency)
      VStack(alignment: .leading, spacing: 2) {
        Ink(card.name, .h2).accessibilityAddTraits(.isHeader)
        if let born = card.bornInWords { Ink(Words.emergencyCardBorn(date: born)) }
      }
      ForEach(Array(card.parts.enumerated()), id: \.offset) { _, part in
        Section(title: part.title) {
          if part.rows.isEmpty, let none = part.none { Ink(none) }
          ForEach(Array(part.rows.enumerated()), id: \.offset) { _, row in RowOfCard(row: row) }
        }
      }
      if let bloodType = card.bloodType {
        Section(title: Words.emergencyCardBloodType) { Ink(bloodType, .h2) }
      }
      if !card.contacts.isEmpty {
        Section(title: Words.emergencyCardContacts) {
          ForEach(Array(card.contacts.enumerated()), id: \.offset) { _, contact in
            Person(contact: contact)
          }
        }
      }
      VStack(alignment: .leading, spacing: 4) {
        Ink(Words.emergencyCardNotVerified, .value)
        Ink(Words.emergencyCardIncomplete)
        Ink(Words.emergencyCardUpdated(time: card.updatedInWords), .bodySmall, ground.notes)
      }
    }
    .padding(12)
    .background(ground.page, in: RoundedRectangle(cornerRadius: 16))
  }
}

private struct Section<Inside: View>: View {
  let title: String
  @ViewBuilder let inside: () -> Inside

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Rectangle().fill(ground.words).frame(height: 1.5).accessibilityHidden(true)
      Ink(title, .h3).accessibilityAddTraits(.isHeader)
      inside()
    }
  }
}

private struct RowOfCard: View {
  let row: WatchCard.Row

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Ink(row.text, .value)
      if let severe = row.severe {
        Text(severe).font(Letters.label.font).foregroundStyle(ground.page)
          .padding(.horizontal, 8).padding(.vertical, 2)
          .background(ground.words, in: RoundedRectangle(cornerRadius: 6))
      }
      if let note = row.note { Ink(note, .bodySmall, ground.notes) }
    }
    .accessibilityElement(children: .combine)
  }
}

/// The number of the country on the card, before everything else.
private struct Help: View {
  let emergency: WatchCard.Emergency?

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      if let emergency, let address = CardPage.call(emergency.number) {
        Button {
          WKApplication.shared().openSystemURL(address)
        } label: {
          HStack(spacing: 8) {
            Icon(IconLines.phone, size: 20)
            Text(Words.emergencyCall(number: emergency.number)).font(Letters.h3.font)
          }
          .foregroundStyle(ground.page)
          .frame(maxWidth: .infinity, minHeight: 52)
          .background(Look.alarm, in: RoundedRectangle(cornerRadius: 16))
          .contentShape(RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
        Ink(Words.emergencyCallIn(country: emergency.countryInWords), .bodySmall)
        if !emergency.isReviewed { Ink(Words.emergencyCallNotReviewed, .bodySmall) }
      } else {
        Ink(Words.emergencyCallUnknown)
        Ink(Words.watchCardSideButton)
      }
      Ink(Words.emergencyCallLimits, .bodySmall)
    }
  }
}

private struct Person: View {
  let contact: WatchCard.Contact

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      VStack(alignment: .leading, spacing: 2) {
        Ink(contact.name, .value)
        if let note = contact.note { Ink(note, .bodySmall, ground.notes) }
      }
      .accessibilityElement(children: .combine)
      if let address = CardPage.call(contact.phone) {
        Button {
          WKApplication.shared().openSystemURL(address)
        } label: {
          Text(Words.emergencyCardCall(name: contact.name)).font(Letters.value.font)
            .multilineTextAlignment(.center)
            .foregroundStyle(ground.words)
            .padding(.horizontal, 12).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background {
              RoundedRectangle(cornerRadius: 22).strokeBorder(ground.words, lineWidth: 1.5)
            }
            .contentShape(RoundedRectangle(cornerRadius: 22))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Words.phoneHelpCall(name: contact.name, phone: contact.phone))
      }
    }
  }
}
