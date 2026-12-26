import SwiftUI

struct AuctionRanks: View {
  let ranks: [String: TutorialGuide.SuitRanks]
  let trump: Suit?
  @State private var example: Suit = .spades

  private var active: Suit { trump ?? example }
  private var columns: [Suit] { [active] + Suit.allCases.filter { $0 != active } }
  private var trumps: [String] { ranks[active.rawValue]?.trump ?? [] }

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      if let trump {
        Text(trump.name + " are trump.").bold()
      } else {
        Picker("Preview trump", selection: $example) {
          ForEach(Suit.allCases, id: \.self) { suit in
            Text(suit.symbol + " " + suit.name).tag(suit)
          }
        }.pickerStyle(.menu).tint(.primary)
        Text("No one has chosen trump yet.")
      }
      Text("The ace of hearts (A♥) is always the third strongest trump.")
      Text("Strongest").font(.subheadline.bold())
      HStack(spacing: 6) {
        Capsule().fill(LinearGradient(colors: [.green, .green.opacity(0.15)],
                                     startPoint: .top, endPoint: .bottom)).frame(width: 6)
          .accessibilityHidden(true)
        VStack(spacing: 0) {
          HStack(spacing: 0) {
            Text("#").frame(width: 24)
            ForEach(columns, id: \.self) { suit in
              Text(suit == active ? "Trump " + suit.symbol : suit.name)
                .lineLimit(1).minimumScaleFactor(0.65).frame(maxWidth: .infinity, minHeight: 28)
                .background(suit == active ? Color.green.opacity(0.18) : Color.clear)
            }
          }.font(.caption.bold())
          ForEach(trumps.indices, id: \.self) { i in
            Divider()
            HStack(spacing: 0) {
              Text(String(i + 1)).font(.caption).foregroundStyle(.secondary).frame(width: 24)
              ForEach(columns, id: \.self) { suit in
                cell(suit, row: i)
              }
            }
          }
        }.monospacedDigit()
      }.fixedSize(horizontal: false, vertical: true)
      Text("Weakest").font(.subheadline.bold())
      Text("Read down each column. Any trump beats any non-trump card. If no one plays a trump, the strongest card in the first suit wins.")
    }.font(.subheadline).padding(.vertical, 4)
  }

  private func cell(_ suit: Suit, row: Int) -> some View {
    let cards = suit == active ? trumps : (ranks[suit.rawValue]?.plain ?? [])
    let card = cards[safe: row] ?? ""
    let ace = card == "A♥"
    return Text(card).font(.body.bold()).lineLimit(1).minimumScaleFactor(0.7)
      .foregroundStyle(ace || suit.red ? Color.red : Color.primary)
      .frame(maxWidth: .infinity, minHeight: 27)
      .background(ace ? Color.yellow.opacity(0.36) : suit == active ? Color.green.opacity(0.12) : Color.clear)
      .accessibilityLabel(ace ? "Ace of hearts, third strongest trump" : card)
  }
}
