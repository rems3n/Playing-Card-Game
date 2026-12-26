import SwiftUI

/// Game actions are checked again by the shared server, including declarer's control of dummy.
struct ExtraTable: View {
  @EnvironmentObject var arena: Arena
  let game: Match
  @State private var chosen: Set<Card> = []
  @State private var call: Int?
  @State private var level = 1
  private var bridge: Bool { game.gameType == .bridge }
  private var rummy: Bool { game.gameType == .rummy }
  private var dummyTurn: Bool {
    game.bridge?.dummy == game.currentPlayerSeat && game.phase == "playing"
  }
  private var passing: Bool { game.phase == "passing" }
  private var enabled: Bool { game.mine && !arena.sending && arena.connected }
  private var selected: [Card] { game.myHand.filter { chosen.contains($0) } }
  private func player(_ i: Int) -> String {
    if bridge { return (["N", "E", "S", "W"][safe: i] ?? "") + " · " + game.name(i) }
    return game.tableName(i)
  }
  private var cue: String {
    if game.review { return player(game.currentPlayerSeat) + " won the trick" }
    if passing {
      return game.mine ? "Pass three · " + (game.passDirection ?? "") : "Waiting for passes"
    }
    if !game.mine {
      return player(game.controller ?? game.currentPlayerSeat)
        + (dummyTurn ? " plays dummy" : " to act")
    }
    if game.phase == "bidding" { return bridge ? "Your call" : "Your bid" }
    if rummy { return game.rummyPhase == "draw" ? "Draw a card" : "Meld, lay off or discard" }
    if dummyTurn { return "Play from dummy" }
    return game.currentTrick.first.map { "Led · " + $0.card.spoken } ?? "Your lead"
  }
  var body: some View {
    VStack(spacing: 9) {
      HStack {
        Text(game.gameType.name + " · Hand " + String(game.roundNumber + 1)).bold()
        Spacer()
        if let suit = game.trumpSuit { Text("Trump " + suit.symbol).foregroundStyle(Color.honey) }
      }
      if game.paired {
        Text(player(game.mySeat) + " + " + player((game.mySeat + 2) % 4))
          .font(.subheadline.bold()).foregroundStyle(Color.honey)
      }
      if let b = game.bridge {
        bridgeInfo(b)
      } else if !rummy && game.phase != "bidding" {
        ForEach(game.players) { p in
          HStack {
            Text(player(p.id)).lineLimit(1)
            Spacer()
            if game.gameType == .spades { Text("Bid " + game.bid(p.id)) }
            Text(String(p.tricksWon) + " tricks · " + String(game.scores[safe: p.id] ?? 0) + " pts")
          }.font(.subheadline).foregroundStyle(
            p.id == game.currentPlayerSeat ? Color.honey : Color.white)
        }
      }
      if game.phase == "bidding" {
        if bridge { bridgeAuction } else { spadeBids }
      } else if rummy {
        rummyArea
      } else if !passing {
        HStack(spacing: 6) {
          ForEach(game.cardsOnTable) { play in
            VStack {
              Text(player(play.id)).font(.caption).lineLimit(1).minimumScaleFactor(0.7)
              Face(card: play.card).frame(width: 48, height: 68)
            }.frame(maxWidth: .infinity)
          }
        }.frame(minHeight: 96)
      }
      Text(cue).bold().foregroundStyle(game.mine ? Color.honey : Color.white)
      if game.mySeat != game.bridge?.dummy || game.dummyHand == nil {
        cards(game.myHand, active: !dummyTurn)
      }
      if game.mine { action }
    }.onChange(of: game.actionKey, initial: true) { _, _ in
      chosen.removeAll()
      call = nil
      level = game.bidOptions.first(where: { $0 > 0 }).map { ($0 + 4) / 5 } ?? 1
    }
  }
  private func contractLine(_ contract: String, _ seat: Int) -> String {
    let partner = (seat + 2) % 4
    let taken = game.players[seat].tricksWon + game.players[partner].tricksWon
    let target = game.contract ?? 0
    return "\(contract) by \(player(seat)) · \(taken)/\(target)"
  }
  private func bridgeInfo(_ b: BridgeState) -> some View {
    let ns = b.vulnerable[safe: 0] == true
    let ew = b.vulnerable[safe: 1] == true
    let side = ns ? (ew ? "Both" : "N/S") : (ew ? "E/W" : "None")
    return VStack(spacing: 4) {
      HStack {
        Text("Vulnerable · " + side)
        Spacer()
        Text("Dealer · " + player(game.dealerSeat ?? 0))
      }.font(.subheadline)
      if let i = b.declarer {
        Text(verbatim: contractLine(b.contract, i)).bold()
      }
      if let dummy = b.dummy, let hand = game.dummyHand {
        Text("Dummy · " + player(dummy))
        cards(hand, active: dummyTurn)
      }
    }
  }
  @ViewBuilder private var bridgeAuction: some View {
    if let calls = game.bridge?.calls {
      ScrollViewReader { proxy in
        ScrollView {
          VStack(spacing: 3) {
            ForEach(calls.indices, id: \.self) { i in
              HStack {
                Text(player(calls[i].seat))
                Spacer()
                Text(calls[i].label).bold()
              }.padding(.horizontal, 8).id(i)
            }
            if calls.isEmpty { Text("Dealer opens · clockwise") }
          }
        }.frame(height: 88)
          .onChange(of: calls.count, initial: true) { _, n in
            if n > 0 { proxy.scrollTo(n - 1, anchor: .bottom) }
          }
      }
    }
    if game.mine {
      HStack(spacing: 4) {
        ForEach(1...7, id: \.self) { n in
          Button {
            level = n
            call = nil
          } label: {
            Text(String(n)).frame(maxWidth: .infinity, minHeight: 42)
              .foregroundStyle(level == n ? Color.pine : Color.white)
              .background(
                level == n ? Color.honey : Color.white.opacity(0.12),
                in: RoundedRectangle(cornerRadius: 8))
          }.accessibilityLabel("Level " + String(n))
        }
      }
      HStack(spacing: 4) { ForEach(1...5, id: \.self) { n in bid((level - 1) * 5 + n) } }
      HStack { ForEach(game.bidOptions.filter { $0 <= 0 }, id: \.self) { n in bid(n) } }
    }
  }
  @ViewBuilder private var spadeBids: some View {
    ForEach(0..<4, id: \.self) { offset in
      let seat = ((game.dealerSeat ?? 0) + 1 + offset) % 4
      HStack {
        Text(player(seat) + (seat == game.dealerSeat ? " · Dealer" : ""))
        Spacer()
        Text(game.bid(seat)).bold()
      }.foregroundStyle(game.currentPlayerSeat == seat ? Color.honey : Color.white)
    }
    if game.mine {
      LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 7)) {
        ForEach(0...13, id: \.self) { n in bid(n) }
      }
    }
  }
  private func bid(_ n: Int) -> some View {
    let ok = game.bidOptions.contains(n)
    return Button {
      call = n
    } label: {
      Text(bridge ? BridgeState.label(n) : n == 0 ? "Nil" : String(n))
        .font(.headline).frame(maxWidth: .infinity, minHeight: 42)
        .foregroundStyle(call == n ? Color.pine : Color.white)
        .background(
          call == n ? Color.honey : Color.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 8)
        )
    }.buttonStyle(.plain).disabled(!ok).opacity(ok ? 1 : 0.38)
  }
  @ViewBuilder private var rummyArea: some View {
    ForEach(game.players) { p in
      let melds = game.melds?[safe: p.id] ?? []
      HStack {
        Text(game.name(p.id)).bold()
        Spacer()
        Text(String(p.cardCount) + " cards · " + String(game.scores[safe: p.id] ?? 0) + " pts")
      }.font(.subheadline)
      ForEach(melds.indices, id: \.self) { i in
        Text(melds[i].map(\.id).joined(separator: " ")).foregroundStyle(Color.honey)
      }
    }
    HStack {
      Button("Stock · " + String(game.drawPileCount ?? 0)) {
        arena.move("game:draw_card", ["source": "stock"])
      }
      Button("Discard · " + (game.discardTop?.id ?? "–")) {
        arena.move("game:draw_card", ["source": "discard"])
      }
      .disabled(game.discardTop == nil)
    }.buttonStyle(.bordered).controlSize(.large).disabled(!enabled || game.rummyPhase != "draw")
  }
  private func cards(_ hand: [Card], active: Bool) -> some View {
    LazyVGrid(
      columns: Array(
        repeating: GridItem(.flexible(), spacing: 4), count: min(7, max(1, hand.count))), spacing: 5
    ) {
      ForEach(hand) { c in
        let selectable =
          active && enabled
          && (passing || (rummy && game.rummyPhase == "discard") || game.legalMoves.contains(c))
        Button {
          if chosen.contains(c) {
            chosen.remove(c)
          } else if passing || rummy {
            if !passing || chosen.count < 3 { chosen.insert(c) }
          } else {
            chosen = [c]
          }
        } label: {
          Text(c.id).font(.headline).lineLimit(1).minimumScaleFactor(0.72)
            .frame(maxWidth: .infinity, minHeight: 49)
            .foregroundStyle(c.suit.red ? Color.ruby : Color.pine)
            .background(
              chosen.contains(c) ? Color.honey : Color.cream, in: RoundedRectangle(cornerRadius: 6))
        }.buttonStyle(.plain).disabled(!selectable)
          .opacity(
            active && game.mine && !selectable && game.phase == "playing" && !rummy ? 0.63 : 1
          )
          .accessibilityLabel(c.spoken).accessibilityAddTraits(
            chosen.contains(c) ? .isSelected : [])
      }
    }
  }
  @ViewBuilder private var action: some View {
    if game.phase == "bidding" {
      let label = call.map { bridge ? BridgeState.label($0) : $0 == 0 ? "Nil" : String($0) }
      Button(label.map { "Confirm " + $0 } ?? "Choose a bid") {
        if let call { arena.move("game:bid", ["bid": call]) }
      }.buttonStyle(MainAction(gold: true)).disabled(!enabled || call == nil)
    } else if passing {
      Button("Pass " + String(selected.count) + " of 3") {
        arena.move("game:pass_cards", ["cards": selected.map(\.payload)])
      }.buttonStyle(MainAction(gold: true)).disabled(!enabled || selected.count != 3)
    } else if rummy {
      if game.rummyPhase == "discard" {
        HStack {
          Button("Meld selection") {
            arena.move("game:lay_meld", ["cards": selected.map(\.payload)])
          }
          .disabled(selected.count < 3)
          Button("Discard") {
            if let c = selected.first { arena.move("game:discard", ["card": c.payload]) }
          }.disabled(selected.count != 1)
        }.buttonStyle(MainAction(gold: true)).disabled(!enabled)
        if selected.count == 1, let card = selected.first {
          let options = (game.legalLayOffs ?? []).filter { $0.card == card }
          ForEach(options.indices, id: \.self) { i in
            let fit = options[i]
            Button("Add to " + game.name(fit.ownerSeat) + " · Meld " + String(fit.meldIndex + 1)) {
              arena.move(
                "game:lay_off",
                ["card": card.payload, "ownerSeat": fit.ownerSeat, "meldIndex": fit.meldIndex])
            }.buttonStyle(.bordered).disabled(!enabled)
          }
        }
      }
    } else {
      Button(chosen.first.map { "Play " + $0.id } ?? "Choose a card") {
        if let c = chosen.first { arena.move("game:play_card", ["card": c.payload]) }
      }.buttonStyle(MainAction(gold: true)).disabled(!enabled || chosen.isEmpty)
    }
  }
}
