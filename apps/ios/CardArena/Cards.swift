import SwiftUI

struct Hand: View {
  @AppStorage("auctionHints") private var auctionHints = false
  let game: Match
  @Binding var selected: Card?
  @EnvironmentObject var arena: Arena
  var body: some View {
    let count = max(game.myHand.count, 4)
    GeometryReader { box in
      let gap: CGFloat = game.myHand.count > 5 ? 3 : 6
      let w = min(
        (box.size.width - CGFloat(count - 1) * gap) / CGFloat(count), box.size.height / 1.4)
      HStack(spacing: gap) {
        ForEach(game.myHand) { card in
          let legal = game.mine && game.phase == "playing" && game.legalMoves.contains(card)
          let hinted = game.is45 && auctionHints && legal && game.suggestedCard == card
          let chosen = selected == card
          let face = Face(card: card).frame(width: w, height: w * 1.4)
              .overlay(alignment: .bottom) {
                if game.is45 ? hinted : game.isTrump(card) {
                  Capsule().fill(Color.orange).frame(width: w * 0.65, height: 4).padding(.bottom, 1)
                }
              }
              .overlay {
                if chosen {
                  RoundedRectangle(cornerRadius: w * 0.1).strokeBorder(Color.honey, lineWidth: 4)
                }
              }
              .opacity(game.mine && game.phase == "playing" && !legal ? 0.44 : 1)
              .offset(y: chosen ? -7 : 0)
          let name = card.spoken + (game.isTrump(card) ? ", trump" : "") + (hinted ? ", suggested" : "")
          if game.phase == "bidding" {
            // A hand is a reference during the auction. Disabled buttons dim in SwiftUI.
            face.accessibilityLabel(name).accessibilityIdentifier("bidCard")
          } else {
            Button {
              withAnimation(.easeOut(duration: 0.14)) { selected = chosen ? nil : card }
            } label: {
              face
            }.buttonStyle(.plain).disabled(!legal || arena.sending || !arena.connected)
              .accessibilityIdentifier(legal ? "legalCard" : "handCard")
              .accessibilityLabel(name)
              .accessibilityAddTraits(chosen ? .isSelected : [])
          }
        }
      }.frame(maxWidth: .infinity, maxHeight: .infinity)
    }.aspectRatio(CGFloat(count) / 1.4, contentMode: .fit).frame(maxWidth: CGFloat(count) * 84)
      .padding(.top, 7)
  }
}

struct TurnedTrump: View {
  let card: Card
  let width: CGFloat
  var body: some View {
    HStack(spacing: width > 60 ? 18 : 10) {
      Face(card: card)
        .frame(width: width, height: width * 1.4)
        .overlay {
          RoundedRectangle(cornerRadius: width * 0.105, style: .continuous)
            .strokeBorder(Color.honey, lineWidth: 2)
        }
        .shadow(color: .black.opacity(0.22), radius: 4, y: 3)
      VStack(alignment: .leading, spacing: 1) {
        Text("Trump").font(.subheadline.weight(.semibold)).foregroundStyle(Color.honey)
        Text(card.suit.name).font(width > 60 ? .title.bold() : .headline).foregroundStyle(.white)
      }.lineLimit(1).minimumScaleFactor(0.75)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Trump, " + card.spoken)
    .accessibilityHint("Set aside for this hand")
    .accessibilityIdentifier("turnedTrump")
  }
}

// The bidder calls a suit. No ranked card leaves the deck in 45s.
struct CalledTrump: View {
  let suit: Suit
  let width: CGFloat
  var body: some View {
    HStack(spacing: 12) {
      Text(suit.symbol)
        .font(.system(size: width * 0.86, weight: .medium, design: .serif))
        .foregroundStyle(suit.red ? Color.ruby : Color.pine)
        .frame(width: width, height: width * 1.4)
        .background(Color.cream, in: RoundedRectangle(cornerRadius: width * 0.105))
        .overlay { RoundedRectangle(cornerRadius: width * 0.105).strokeBorder(Color.honey, lineWidth: 2) }
        .shadow(color: .black.opacity(0.22), radius: 4, y: 3)
      VStack(alignment: .leading, spacing: 1) {
        Text("Trump").font(.subheadline.bold()).foregroundStyle(Color.honey)
        Text(suit.name).font(width > 52 ? .title2.bold() : .headline).foregroundStyle(.white)
      }.lineLimit(1).minimumScaleFactor(0.75)
    }.accessibilityElement(children: .ignore)
      .accessibilityLabel("Trump, " + suit.name).accessibilityIdentifier("calledTrump")
  }
}

struct BidSurface: View {
  @EnvironmentObject var arena: Arena
  let game: Match
  let trumpWidth: CGFloat
  @State var choice: Int?
  @State var trump: Suit?
  var calls: [Suit] { (game.legalTrumpCalls ?? []).compactMap { Suit(rawValue: $0) } }
  var options: [Int] {
    game.is45 ? game.bidOptions : Array(0...(game.handSize ?? game.myHand.count))
  }
  var prompt: String {
    if !game.mine {
      return game.name(game.currentPlayerSeat)
        + (game.declarerSeat == nil ? " to bid" : " chooses trump")
    }
    if !calls.isEmpty { return "Choose trump" }
    if game.is45 { return game.bidOptions == [15] ? "Dealer takes 15" : "Bid or pass" }
    return "How many tricks will you take?"
  }
  var action: String {
    if arena.sending { return "Sending…" }
    if let trump { return "Call " + trump.name }
    guard let choice else { return calls.isEmpty ? "Select a bid" : "Select a suit" }
    return choice < 0 ? "Confirm pass" : "Bid \(choice)"
  }
  var body: some View {
    VStack(spacing: 10) {
      Spacer(minLength: 0)
      if !game.is45, let card = game.trumpCard {
        TurnedTrump(card: card, width: trumpWidth)
          .padding(.bottom, trumpWidth > 66 ? 8 : 0)
      }
      VStack(spacing: 2)
      {
        ForEach(0..<game.players.count, id: \.self) { offset in
          let i = ((game.dealerSeat ?? -1) + 1 + offset) % game.players.count
          HStack {
            Text(String(offset+1) + " · " + game.tableName(i) + (game.dealerSeat == i ? " · Dealer" : "")).lineLimit(1)
            Spacer(minLength: 2)
            Text(game.isActive(i) ? game.bid(i) : "Out").bold()
          }.font(.subheadline).foregroundStyle(i == game.currentPlayerSeat ? Color.honey : .white)
            .padding(.horizontal, 10).padding(.vertical, 2).background(
              .black.opacity(0.18), in: RoundedRectangle(cornerRadius: 9))
        }
      }
      Text(prompt).font(.headline).multilineTextAlignment(.center)
      if game.mine {
        if !calls.isEmpty {
          HStack(spacing: 6) {
            ForEach(calls, id: \.rawValue) { suit in
              Button {
                trump = suit
              } label: {
                VStack {
                  Text(suit.symbol).font(.largeTitle)
                  Text(suit.name).font(.caption.bold()).minimumScaleFactor(0.7).lineLimit(1)
                }.frame(maxWidth: .infinity, minHeight: 68).foregroundStyle(
                  suit.red ? Color.ruby : .pine
                )
                .background(
                  suit == trump ? Color.honey : .cream, in: RoundedRectangle(cornerRadius: 12))
              }.buttonStyle(.plain).accessibilityIdentifier("trumpChoice")
            }
          }
        } else {
          LazyVGrid(
            columns: Array(
              repeating: GridItem(.flexible(), spacing: 6),
              count: game.is45 ? min(5, max(1, options.count)) : min(4, options.count)), spacing: 6
          ) {
            ForEach(options, id: \.self) { bid in
              let legal = game.bidOptions.contains(bid)
              Button {
                choice = bid
              } label: {
                Text(bid < 0 ? "Pass" : String(bid)).strikethrough(!legal).font(.title3.bold())
                  .lineLimit(1).minimumScaleFactor(0.75)
                  .frame(maxWidth: .infinity, minHeight: 46).foregroundStyle(Color.pine)
                  .background(
                    bid == choice ? Color.honey : .cream, in: RoundedRectangle(cornerRadius: 12)
                  ).opacity(legal ? 1 : 0.5)
              }.buttonStyle(.plain).disabled(!legal).accessibilityIdentifier(
                legal ? "legalBid" : "blockedBid"
              ).accessibilityAddTraits(bid == choice ? .isSelected : [])
            }
          }
          if !game.is45, let forbidden = options.first(where: { !game.bidOptions.contains($0) }) {
            Text("Dealer skips \(forbidden) so bids don’t total \(game.handSize ?? 0).").font(
              .subheadline
            ).foregroundStyle(Color.honey)
          }
        }
        Button(action) {
          if let trump {
            arena.move("game:call_trump", ["suit": trump.rawValue])
          } else if let choice, game.bidOptions.contains(choice) {
            arena.move("game:bid", ["bid": choice])
          }
        }.buttonStyle(MainAction(gold: true)).disabled(
          !arena.connected || arena.sending || (choice == nil && trump == nil)
        ).accessibilityIdentifier("confirmBid")
      }
      Spacer(minLength: 0)
    }.frame(maxWidth: 500).padding(.horizontal, 2)
  }
}

struct DrawSurface: View {
  @EnvironmentObject var arena: Arena
  let game: Match
  let trumpWidth: CGFloat
  @State var keep = Set<Card>()
  var minimum: Int { game.minKeep ?? 1 }
  var action: String {
    if keep.count < minimum { return "Keep at least \(minimum)" }
    if keep.count > 5 { return "Remove \(keep.count-5) more" }
    return keep.count == 5 ? "Keep all five" : "Keep \(keep.count) and draw \(5-keep.count)"
  }
  var body: some View {
    VStack(spacing: 10) {
      Spacer(minLength: 0)
      if let suit = game.trumpSuit {
        CalledTrump(suit: suit, width: min(trumpWidth, game.myHand.count > 5 ? 52 : 70))
      }
      Text(game.myKeep == nil ? "Choose cards to keep" : "Cards saved").font(.title2.bold())
      if let kept = game.myKeep {
        Text("\(game.keptSeats?.count ?? 0) of \(game.players.filter { game.isActive($0.id) }.count) ready")
        HStack { ForEach(kept) { Face(card: $0).frame(maxWidth: 62) } }
      } else {
        Text(game.myHand.count > 5 ? "The + marks your kitty cards." : "Tap to keep or discard.")
          .font(.subheadline)
        let columns = game.myHand.count > 5 ? 4 : 5
        LazyVGrid(
          columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: columns), spacing: 12
        ) {
          ForEach(game.myHand) { card in
            let checked = keep.contains(card)
            Button {
              if checked { keep.remove(card) } else { keep.insert(card) }
            } label: {
              VStack(spacing: 4) {
                Face(card: card).frame(maxHeight: 116)
                  .overlay {
                    if checked {
                      RoundedRectangle(cornerRadius: 8).strokeBorder(Color.honey, lineWidth: 3)
                    }
                  }
                  .overlay(alignment: .topTrailing) {
                    if game.myHand.dropFirst(5).contains(card) {
                      Image(systemName: "plus.circle.fill").foregroundStyle(Color.pine, Color.honey)
                        .padding(3)
                    }
                  }
                Text(checked ? "✓ Keep" : "Out").font(.subheadline.bold()).minimumScaleFactor(0.75)
                  .lineLimit(1).foregroundStyle(checked ? Color.honey : .white)
              }
            }.buttonStyle(.plain).accessibilityLabel(
              card.spoken + (game.isTrump(card) ? ", trump" : "") + (checked ? ", keep" : ", discard")
            ).accessibilityAddTraits(checked ? .isSelected : []).accessibilityIdentifier("drawCard")
          }
        }.frame(maxWidth: 390)
        Spacer(minLength: 0)
        Button(action) {
          arena.move(
            "game:keep",
            [
              "roundNumber": game.roundNumber,
              "cards": game.myHand.filter { keep.contains($0) }.map(\.payload),
            ])
        }.buttonStyle(MainAction(gold: true)).disabled(
          !arena.connected || arena.sending || !(minimum...5).contains(keep.count)
        ).accessibilityIdentifier("keep")
      }
      Spacer(minLength: 0)
    }.onAppear {
      let best = game.myHand.filter { game.isTrump($0) }
        .sorted { game.drawRank($0) < game.drawRank($1) }
      keep = Set(best.prefix(5))
    }
  }
}
struct TrickSurface: View {
  let game: Match
  @Environment(\.accessibilityReduceMotion) var reduceMotion
  var body: some View {
    GeometryReader { box in
      let n = game.players.count
      let size = box.size
      let columns = n == 7 ? 4 : n == 2 ? 2 : 3
      let slot = size.width / CGFloat(columns)
      let w = max(34, min(108, slot * 0.80, (size.height - 102) / 2.8))
      ZStack {
        Ellipse().stroke(.white.opacity(0.10), lineWidth: 1).padding(.vertical, size.height * 0.10)
        ForEach(game.players) { p in
          let pos = SeatLayout.position(p.id, me: game.mySeat, count: n)
          let card = game.cardsOnTable.first { $0.seatIndex == p.id }?.card
          let winner = game.review && game.lastTrick?.winningSeat == p.id
          let active = game.phase == "playing" && game.currentPlayerSeat == p.id
          let upper = pos.y < 0.5
          let y =
            pos.y == 0.5 ? size.height * 0.5 : upper ? 23 + w * 0.7 : size.height - 23 - w * 0.7
          let tally =
            game.is45
            ? "\(p.tricksWon) \(p.tricksWon==1 ? "trick":"tricks") · \(game.handPoints(p.id)) pts"
            : "\(p.tricksWon)/\(game.bid(p.id)) · \(game.scores[safe:p.id] ?? 0) pts"
          VStack(spacing: 4) {
            if upper { label(p, tally, active || winner) }
            ZStack {
              if let card {
                Face(card: card).transition(.opacity.combined(with: .scale(scale: 0.86)))
              } else {
                RoundedRectangle(cornerRadius: w * 0.1).strokeBorder(
                  active ? Color.honey : .white.opacity(0.25),
                  style: StrokeStyle(lineWidth: 1, dash: [5, 4]))
              }
            }.frame(width: w, height: w * 1.4)
              .overlay {
                if winner {
                  RoundedRectangle(cornerRadius: w * 0.1).stroke(Color.honey, lineWidth: 3)
                }
              }
              .animation(reduceMotion ? nil : .easeOut(duration: 0.16), value: card)
            if !upper { label(p, tally, active || winner) }
          }.frame(width: n == 7 && !upper ? size.width / 3 : slot)
            .position(x: size.width * pos.x, y: y)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(
              [
                game.name(p.id), card?.spoken ?? (active ? "to play" : "waiting"),
                winner ? "winner" : "", tally,
              ].joined(separator: ", "))
        }
      }
    }.frame(maxWidth: 540, maxHeight: 560)
  }
  func label(_ player: Player, _ tally: String, _ highlight: Bool) -> some View {
    VStack(spacing: 1) {
      Text(game.tableName(player.id)).font(.system(size: 16, weight: .semibold)).padding(.horizontal, 4)
        .foregroundStyle(highlight ? Color.pine : player.id == game.mySeat ? Color.honey : .white)
        .background(highlight ? Color.honey : Color.clear, in: Capsule())
      Text(tally).font(.system(size: 14, weight: .medium)).monospacedDigit()
    }.lineLimit(1).minimumScaleFactor(0.75).frame(height: 39)
  }
}
struct ScoreGrid: View {
  let game: Match
  var body: some View {
    Grid(alignment: .trailing, horizontalSpacing: 10, verticalSpacing: 10) {
      GridRow {
        Text("Player").gridColumnAlignment(.leading)
        if game.gameType == .seven || game.gameType == .spades { Text("Bid") }
        if game.gameType != .rummy { Text("Tricks") }
        if game.is45 || game.ended { Text(game.is45 ? "Hand" : "Gain") }
        Text("Total")
      }.font(.caption.bold())
      ForEach(game.players) { p in
        GridRow {
          Text(game.tableName(p.id)).frame(maxWidth: .infinity, alignment: .leading)
          if game.gameType == .seven || game.gameType == .spades { Text(game.bid(p.id)) }
          if game.gameType != .rummy { Text(String(p.tricksWon)) }
          if game.is45 || game.ended {
            Text(game.is45 ? String(game.handPoints(p.id)) : signedGain(p.id))
          }
          Text(String(game.scores[safe: p.id] ?? 0)).bold()
        }.fontWeight(p.id == game.mySeat ? .bold : .regular)
      }
    }.monospacedDigit().font(.body)
  }
  func signedGain(_ i: Int) -> String {
    let n = game.roundScores[safe: i] ?? 0
    return n > 0 ? "+\(n)" : String(n)
  }
}
struct ScoreSheet: View {
  @Environment(\.dismiss) var dismiss
  let game: Match
  var body: some View {
    NavigationStack {
      List {
        Section("Hand \(game.roundNumber+1)") {
          if game.paired {
            ForEach(game.sides, id: \.self) { side in
              let pair = game.players.filter { game.team($0.id) == side }
              Text("Team " + AuctionTeams.letter(side) + " · " + pair.map { game.name($0.id) }.joined(separator: " & "))
                .font(.subheadline.bold())
            }
          }
          ScoreGrid(game: game)
          if let i = game.highTrumpSeat, let card = game.highTrumpCard {
            Text("High trump · " + game.name(i) + " · " + card.id + " +5")
          }
          if let i = game.dealerSeat { Text("Dealer · " + game.name(i)) }
          if let card = game.trumpCard { Text(card.spoken + " is set aside. No player holds it.") }
          Text(
            game.is45
              ? (game.paired ? "Tricks and high trump are worth 5 each. Totals show team scores." : "Tricks and high trump are worth 5 each. Totals show individual scores.")
              : "Each player scores 10 plus their exact bid or zero for a miss."
          ).font(.footnote)
        }
      }.navigationTitle("Scores").toolbar { Button("Done") { dismiss() } }
    }
  }
}
struct TrickReview: View {
  @Environment(\.dismiss) var dismiss
  let game: Match
  let trick: Trick
  var body: some View {
    NavigationStack {
      List {
        Section("Hand \(trick.roundNumber+1) · Trick \(trick.trickNumber+1)") {
          ForEach(trick.cards) { play in
            HStack {
              Face(card: play.card).frame(width: 50, height: 70)
              Text(game.name(play.id)).bold()
              if play.id == trick.cards.first?.seatIndex { Text("Led").font(.caption) }
              Spacer()
              if play.id == trick.winningSeat {
                Text("Won").bold().foregroundStyle(Color.pine).padding(8).background(
                  Color.honey, in: Capsule())
              }
            }
          }
        }
      }.navigationTitle("Last trick").toolbar { Button("Done") { dismiss() } }
    }
  }
}
