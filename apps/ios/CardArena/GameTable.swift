import SwiftUI

enum Panel: String, Identifiable {
  case menu, scores, chat, rules, previous, call, ranks, coach
  var id: String { rawValue }
}
private func signed(_ n: Int) -> String { n > 0 ? "+\(n)" : String(n) }
struct GameTable: View {
  @EnvironmentObject var arena: Arena
  let game: Match
  @State private var sheet: Panel?
  @State private var chatVisible = false
  @AppStorage("auctionHints") private var auctionHints = false
  @State private var showLeave = false
  @State private var substitute: Player?
  @State private var checker: Int?
  @State private var selected: Card?
  @State private var previous: Trick?
  @State private var received = Date()
  @StateObject private var call = TableCall()
  @Environment(\.dynamicTypeSize) var textSize
  @AppStorage("largeText") var large = false
  @AppStorage("haptics") var haptics = true

  var body: some View {
    GeometryReader { area in
      let landscape = area.size.width >= 640 && area.size.width > area.size.height
      let layout = landscape ? AnyLayout(HStackLayout(spacing: 0)) : AnyLayout(VStackLayout(spacing: 0))
      VStack(spacing: 0) {
        layout {
          surface(sideChat: landscape && chatVisible)
            .disabled(game.pausedBy != nil)
            .overlay {
              if let seat = game.pausedBy {
                ZStack {
                  Color.pine.opacity(0.96)
                  VStack(spacing: 14) {
                    Text("Game paused").font(.title.bold())
                    Text("Paused by " + game.name(seat))
                    Button("Resume game") { arena.move("game:pause", ["paused": false], lock: false) }
                      .buttonStyle(MainAction(gold: true)).disabled(!arena.connected)
                    Button("Back to games") { arena.leave() }
                  }.foregroundStyle(Color.white).tint(.white).padding(24)
                }
              }
            }
        if chatVisible {
          Chat(call: call, onClose: { chatVisible = false })
            .foregroundStyle(Color.primary).tint(Color.felt)
            .frame(width: landscape ? min(310, area.size.width * 0.34) : nil,
                   height: landscape ? nil : min(222, max(168, area.size.height * 0.24)))
            .background(Color(uiColor: .systemBackground))
        }
        }
        DeskTools(game: game, panel: $sheet)
      }
    }
    .overlay {
      if game.is45 && game.over { VictoryConfetti().allowsHitTesting(false).accessibilityHidden(true) }
    }
  }

  private func surface(sideChat: Bool) -> some View {
    GeometryReader { box in
      let wide = game.gameType == .backgammon ? (box.size.width > box.size.height && box.size.width > 440) : sideChat || (box.size.width > box.size.height && box.size.width > 550)
      let extra = textSize.isAccessibilitySize
      let height = game.gameType == .backgammon ? box.size.height : max(box.size.height, extra ? 825 : wide ? 294 : 510)
      ScrollView {
        VStack(spacing: 5) {
          bar
          if !arena.connected {
            Button("Reconnecting · Try again") { arena.reconnect() }.buttonStyle(.bordered)
          }
          if !game.ended {
            ForEach(game.players.filter { !$0.isAI && !$0.isConnected && $0.id != game.mySeat }) {
              p in disconnected(p)
            }
            if game.is45 || game.gameType == .seven { info(wide: wide) }
            if game.is45 && !game.roster.isEmpty {
              Text(game.roster).font(.subheadline.bold()).foregroundStyle(Color.honey)
                .lineLimit(1).minimumScaleFactor(0.7).accessibilityIdentifier("auctionRoster")
            }
          }
          if game.ended {
            results
          } else if [.hearts, .bridge, .spades, .rummy].contains(game.gameType) {
            VideoFelt(call: call, room: call.room, compact: wide || height < 700,
                      content: ExtraTable(game: game))
          } else if let board = game.backgammon {
            VideoFelt(call: call, room: call.room, compact: wide || height < 700,
                      content: CheckerTable(game: game, board: board, wide: wide, choice: $checker))
              .frame(height: max(wide ? 206 : 406, height - 61))
          } else {
            let layout =
              wide ? AnyLayout(HStackLayout(spacing: 12)) : AnyLayout(VStackLayout(spacing: 5))
            layout {
              let cardWidth: CGFloat = wide ? 46 : height < 620 ? 54 : height < 715 ? 70 : 92
              VideoFelt(call: call, room: call.room, compact: wide || height < 700,
                        content: center(trumpWidth: cardWidth)).frame(
                maxWidth: .infinity,
                minHeight: game.phase == "playing" || game.review
                  ? max(224, height - (wide ? 125 : 337) - (game.trumpSuit == nil ? 0 : 54)) : nil, maxHeight: .infinity)
              dock.frame(width: wide ? box.size.width * 0.42 : nil)
            }
          }
        }.frame(minHeight: height - 12).frame(maxWidth: 780).padding(.horizontal, 9).padding(
          .vertical, 6
        )
        .frame(maxWidth: .infinity)
      }.scrollBounceBehavior(.basedOnSize)
    }
    .background(
      RadialGradient(
        colors: [Color.felt, Color.pine, Color(red: 0.02, green: 0.16, blue: 0.15)],
        center: .center, startRadius: 10, endRadius: 520
      ).ignoresSafeArea()
    )
    .foregroundStyle(.white).tint(.white)
    .sheet(item: $sheet) { item in
      Group {
        switch item {
        case .ranks: StudyScreen(ranks: true)
        case .coach: StudyScreen(ranks: false)
        case .menu: menu
        case .scores: ScoreSheet(game: game)
        case .rules: Rules(game: game.gameType)
        case .previous: if let previous { TrickReview(game: game, trick: previous) }
        case .chat: Chat(call: call)
        case .call: CallSheet(call: call)
        }
      }.foregroundStyle(Color.primary).tint(Color.felt).notices()
    }
    .onChange(of: game.actionKey) { _, _ in
      selected = nil
      if haptics && game.mine { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    }
    .onChange(of: game.serverTime) { _, _ in received = Date() }
    .onDisappear { call.leave() }
    .confirmationDialog("Leave this game?", isPresented: $showLeave, titleVisibility: .visible) {
      Button("Leave table", role: .destructive) { arena.leave() }
    } message: {
      Text("You can return until a bot takes your seat.")
    }
    .confirmationDialog(
      "Replace this player for the rest of the game?",
      isPresented: Binding(get: { substitute != nil }, set: { if !$0 { substitute = nil } }),
      titleVisibility: .visible, presenting: substitute
    ) { p in
      Button("Replace " + p.displayName, role: .destructive) {
        arena.move("game:replace_with_ai", ["seatIndex": p.id], lock: false)
      }
    }
  }
  func disconnected(_ player: Player) -> some View {
    TimelineView(.periodic(from: received, by: 1)) { context in
      let wait = (game.replaceAfter?[String(player.id)] ?? 0) - (game.serverTime ?? 0)
      let remaining = Int(ceil(wait / 1000 - context.date.timeIntervalSince(received)))
      HStack {
        Text(player.displayName + " is offline").lineLimit(1)
        Spacer()
        if remaining > 0 {
          Text("Waiting \(remaining)s")
        } else {
          Button("Use a bot") { substitute = player }.buttonStyle(.bordered)
        }
      }.font(.subheadline).padding(5).background(
        .black.opacity(0.2), in: RoundedRectangle(cornerRadius: 12))
    }
  }
  var bar: some View {
    HStack(spacing: 6) {
      Button {
        sheet = .menu
      } label: {
        Image(systemName: "line.3.horizontal").frame(width: 44, height: 44).background(
          .white.opacity(0.11), in: Circle())
      }.accessibilityLabel("Table menu")
      Button {
        sheet = game.gameType == .backgammon ? .rules : .scores
      } label: {
        if game.gameType == .backgammon {
          Text("Backgammon · Rules").font(.headline).frame(maxWidth: .infinity)
        } else if game.solo {
          Text("You " + String(game.scores[safe: game.mySeat] ?? 0) + " · Scores")
            .lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity)
        } else if game.is45 {
          HStack(spacing: game.teamCount == 3 ? 7 : 12) {
            ForEach(game.sides, id: \.self) { team in
              side(team, game.sideName(team))
            }
          }.frame(maxWidth: .infinity)
        } else {
          Text("Scores · \(game.scores[safe:game.mySeat] ?? 0) pts").font(.headline).lineLimit(1)
            .minimumScaleFactor(0.7).frame(maxWidth: .infinity)
        }
      }.frame(minHeight: 44).accessibilityHint(game.gameType == .backgammon ? "Read the rules" : "See all scores").accessibilityIdentifier("scores")
      if arena.callEnabled {
        Button {
          sheet = .call
        } label: {
          VStack(spacing: 1) {
            Image(systemName: call.active ? (call.camera ? "video.fill" : "phone.fill") : "video")
              .font(.body)
            Text(call.active ? (call.camera ? "Live" : "Audio") : "Video").font(.caption2.bold()).lineLimit(1)
          }.frame(minWidth: 48, minHeight: 44)
            .foregroundStyle(call.active ? Color.pine : Color.white)
            .background(call.active ? Color.honey : Color.white.opacity(0.11), in: RoundedRectangle(cornerRadius: 14))
        }.accessibilityLabel("Video and audio call").accessibilityIdentifier("videoCall")
          .accessibilityValue(call.active ? "Camera \(call.camera ? "on" : "off"), microphone \(call.microphone ? "on" : "off")" : "Not connected")
      }
      Button {
        chatVisible.toggle()
      } label: {
        Image(systemName: "bubble.left.and.bubble.right").frame(width: 44, height: 44).background(
          .white.opacity(0.11), in: Circle()
        )
        .overlay(alignment: .topTrailing) {
          if arena.unread > 0 {
            Text("\(arena.unread)").font(.caption.bold()).foregroundStyle(Color.pine).padding(4)
              .background(Color.honey, in: Circle())
          }
        }
      }.accessibilityLabel("Chat, \(arena.unread) unread").accessibilityIdentifier("chat")
    }.font(.headline)
  }
  func side(_ index: Int, _ label: String) -> some View {
    VStack(spacing: 1) {
      Text(label + " " + String(game.scores[safe: index] ?? 0)).bold().foregroundStyle(
        index == game.myTeam ? Color.honey : .white)
      if game.phase == "playing" || game.review {
        Text("Hand \(game.teamPoints(index))").font(.caption)
      }
    }.monospacedDigit().lineLimit(1).minimumScaleFactor(0.72)
  }
  func info(wide: Bool) -> some View {
    let playing = game.phase == "playing" || game.review
    let number = game.review ? game.lastTrick?.trickNumber ?? game.trickNumber : game.trickNumber
    let hand = game.is45 ? "Hand \(game.roundNumber+1)" : "Hand \(game.roundNumber+1)/13"
    let trick = "Trick \(number+1)/\(game.handSize ?? 5)"
    return HStack(spacing: 4) {
      if playing, let suit = game.trumpSuit {
        if game.is45 {
          CalledTrump(suit: suit, width: wide ? 38 : 50)
        } else if let card = game.trumpCard {
          TurnedTrump(card: card, width: wide ? 38 : 50)
        }
        Spacer()
        VStack(alignment: .trailing, spacing: 3) {
          Text(hand)
          Text(trick).bold()
        }
      } else {
        Text(hand)
        Spacer()
        if playing {
          Text(trick)
        } else if let dealer = game.dealerSeat {
          Text("Dealer · " + game.name(dealer))
        }
        if game.is45 && game.trumpSuit == nil {
          Spacer()
          Text("Auction").bold().foregroundStyle(Color.honey)
        }
      }
    }.font(.subheadline).lineLimit(1).minimumScaleFactor(0.7).padding(.vertical, 4).overlay(
      alignment: .top
    ) { Divider().overlay(.white.opacity(0.25)) }
  }
  @ViewBuilder func center(trumpWidth: CGFloat) -> some View {
    switch game.phase {
    case "bidding": BidSurface(game: game, trumpWidth: trumpWidth).id(game.actionKey)
    case "drawing":
      if game.isActive(game.mySeat) {
        DrawSurface(game: game, trumpWidth: trumpWidth).id(game.actionKey)
      } else {
        Text("The finalists are drawing cards").font(.headline)
      }
    case "playing", "trick_resolution": TrickSurface(game: game).frame(minHeight: 224)
    default: ProgressView("Dealing…").tint(.white)
    }
  }
  @ViewBuilder var dock: some View {
    if game.phase != "drawing" {
      VStack(spacing: 7) {
        Divider().overlay(.white.opacity(0.32))
        if game.phase != "bidding" {
          HStack {
            if game.is45, let bidder = game.declarerSeat {
              Text("\(game.name(bidder)) bid \(game.contract ?? 0)")
            } else {
              Text("Tricks / bid · points")
            }
            Spacer()
            if let first = game.cardsOnTable.first {
              Text((game.isTrump(first.card) ? "Trump" : first.card.suit.name) + " led")
            }
          }.font(.subheadline).lineLimit(1).minimumScaleFactor(0.72)
        }
        if !game.myHand.isEmpty { Hand(game: game, selected: $selected) }
        if let card = selected, game.mine, game.legalMoves.contains(card) {
          Button(arena.sending ? "Sending…" : "Play " + card.spoken) {
            arena.move("game:play_card", ["card": card.payload])
          }.buttonStyle(MainAction(gold: true)).disabled(!arena.connected || arena.sending)
            .accessibilityIdentifier("confirmPlay")
        } else if game.phase != "bidding" {
          HStack {
            Text(cue).font(.headline).foregroundStyle(
              game.mine || game.review ? Color.honey : .white
            ).frame(maxWidth: .infinity, alignment: .leading)
            if let last = game.lastTrick {
              Button("Last trick") {
                previous = last
                sheet = .previous
              }.underline().frame(minHeight: 44)
            }
          }.frame(minHeight: 52)
        }
      }
    }
  }
  var cue: String {
    if game.review, let last = game.lastTrick {
      return game.name(last.winningSeat) + (last.winningSeat == game.mySeat ? " win" : " wins")
        + " the trick"
    }
    if !game.mine { return game.name(game.currentPlayerSeat) + " to play" }
    if let led = game.currentTrick.first?.card {
      if !game.is45 && game.myHand.contains(where: { $0.suit == led.suit }) {
        return "Follow " + led.suit.name.lowercased()
      }
      return "Your turn · Tap a card"
    }
    return !game.is45 && game.legalMoves.count < game.myHand.count
      ? "Lead a non-trump card" : "Lead a card"
  }
  var resultTitle: String {
    if !game.over { return "Hand \(game.roundNumber+1) complete" }
    if game.winnerSeat == -1 { return "Tie game" }
    if game.gameType.teams, let winner = game.winnerSeat {
      if game.team(winner) == game.myTeam { return game.paired ? "Your team won!" : "You won!" }
      return (game.paired ? "Team " + AuctionTeams.letter(game.team(winner)) : game.name(winner)) + " won"
    }
    let lowestWins = game.gameType == .hearts || game.gameType == .rummy
    guard let best = lowestWins ? game.scores.min() : game.scores.max(), let i = game.scores.firstIndex(of: best) else {
      return "Final scores"
    }
    if game.scores.filter({ $0 == best }).count > 1 { return "Tie at \(best) points" }
    return i == game.mySeat ? "You won!" : game.name(i) + " won"
  }
  var results: some View {
    VStack(spacing: 14) {
      Spacer(minLength: 8)
      Text(resultTitle).font(.system(.title, design: .serif).bold()).multilineTextAlignment(.center)
        .foregroundStyle(Color.honey)
      if game.gameType == .backgammon {
        let points = game.scores.max() ?? 1
        Text(points == 3 ? "Backgammon · 3 points" : points == 2 ? "Gammon · 2 points" : "Single · 1 point")
      } else if game.is45, let i = game.declarerSeat {
        Text("\(game.name(i)) bid \(game.contract ?? 0) · Took \(game.teamPoints(game.team(i)))").bold()
        LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: min(game.teamCount, 3))) {
          ForEach(game.sides, id: \.self) { side in
            VStack {
              Text(game.sideName(side)).bold().lineLimit(1).minimumScaleFactor(0.7)
              Text(String(game.scores[safe: side] ?? 0) + " pts").font(.headline)
              Text(signed(game.roundScores[safe: side] ?? 0)).font(.largeTitle.bold())
                .foregroundStyle(Color.honey)
              if (game.roundScores[safe: side] ?? 0) < 0 { Text("Missed bid") }
            }.padding(game.teamCount >= 3 ? 8 : 16).frame(maxWidth: .infinity).background(
              .black.opacity(0.15), in: RoundedRectangle(cornerRadius: 18))
          }
        }
        if !game.over && game.playoffTeams != nil {
          Text(game.roster).bold()
          Text("Only the tied leaders play on.").font(.subheadline)
        }
        if game.over && (game.scores[safe: i] ?? 0) >= 120 && (game.roundScores[safe: i] ?? 0) > 0 &&
          game.sides.filter({ (game.scores[safe: $0] ?? 0) >= 120 }).count > 1 {
          Text("The bidding side reached 120 and wins the tiebreak.")
        }
        if game.over, let stats = game.auctionStats {
          AuctionSummary(game: game, stats: stats)
        }
        if let high = game.highTrumpSeat, let card = game.highTrumpCard {
          Text("High trump · " + card.id + " · " + game.name(high) + " +5")
        }
      } else if let bridge = game.bridge {
        Text(bridge.contract)
        if let i = bridge.declarer {
          Text("Declarer · " + game.name(i) + " · Target " + String(game.contract ?? 0))
        }
        ScoreGrid(game: game)
      } else if game.gameType == .rummy || game.gameType == .hearts {
        ScoreGrid(game: game)
      } else {
        Text(
          "You bid \(game.bid(game.mySeat)) · Took \(game.players[safe:game.mySeat]?.tricksWon ?? 0)"
        )
        ScoreGrid(game: game)
      }
      if let last = game.lastTrick {
        Button("Review last trick") {
          previous = last
          sheet = .previous
        }.underline().frame(minHeight: 44)
      }
      Spacer(minLength: 6)
      if arena.unsaved { Button("Save failed · Retry") { arena.sync() } }
      if game.over {
        let ready = game.rematchSeats?.count ?? 0
        let count = game.players.filter { !$0.isAI }.count
        Button((game.voted ? "Cancel rematch" : "Play again") + " · \(ready)/\(count)") {
          arena.move("game:rematch", ["ready": !game.voted])
        }.buttonStyle(MainAction(gold: true)).disabled(arena.sending || !arena.connected)
        Button("Back to games") { arena.leave() }.frame(minHeight: 44)
      } else {
        if game.autoDeal == true { autoDeal }
        Button("Deal next hand") { arena.move("game:deal_next", ["roundNumber": game.roundNumber]) }
          .buttonStyle(MainAction(gold: true)).disabled(arena.sending || !arena.connected)
          .accessibilityIdentifier("dealNext")
      }
    }
  }
  var autoDeal: some View {
    Toggle(
      "Auto-deal for everyone",
      isOn: Binding(
        get: { game.autoDeal == true },
        set: { arena.move("game:set_auto_deal", ["enabled": $0], lock: false) })
    ).tint(Color.felt).disabled(!arena.connected)
  }
  var menu: some View {
    NavigationStack {
      List {
        Section {
          if arena.callEnabled {
            Button(call.active ? "Video and audio controls" : "Join a video or audio call") { sheet = .call }
          }
          if game.gameType != .backgammon { Button("Scores by player") { sheet = .scores } }
          if let last = game.lastTrick {
            Button("Last trick") {
              previous = last
              sheet = .previous
            }
          }
          Button("How to play") { sheet = .rules }
          if !game.over && (game.is45 || game.gameType == .seven || game.gameType == .bridge) { autoDeal }
        }
        Section("On this iPhone") {
          Toggle("Larger text", isOn: $large)
          Toggle("Turn vibration", isOn: $haptics)
          if game.is45 {
            Toggle("Show suggested play · Orange line", isOn: $auctionHints)
              .accessibilityIdentifier("auctionHints")
          }
        }
        Button("Reconnect") {
          arena.reconnect()
          sheet = nil
        }
        Button("Leave table", role: .destructive) {
          sheet = nil
          showLeave = true
        }
      }.navigationTitle(game.gameType.name).navigationBarTitleDisplayMode(.inline).toolbar {
        Button("Done") { sheet = nil }
      }
    }
  }
}

private struct AuctionSummary: View {
  let game: Match
  let stats: [AuctionStats]

  var body: some View {
    VStack(spacing: 10) {
      Text("Game summary · \(game.roundNumber + 1) hands").font(.headline)
      Grid(alignment: .trailing, horizontalSpacing: 12, verticalSpacing: 8) {
        GridRow {
          Text("Player").gridColumnAlignment(.leading)
          Text("Tricks")
          Text("High trump")
          Text("Bids made")
        }.font(.caption.bold())
        ForEach(game.players) { player in
          if let row = stats[safe: player.id] {
            GridRow {
              Text(game.tableName(player.id)).lineLimit(1).minimumScaleFactor(0.75)
              Text(String(row.tricks))
              Text(String(row.high))
              Text("\(row.made)/\(row.contracts)")
            }
          }
        }
      }.font(.subheadline).monospacedDigit()
    }.padding(12).frame(maxWidth: .infinity)
      .background(.black.opacity(0.16), in: RoundedRectangle(cornerRadius: 16))
  }
}

private struct VictoryConfetti: View {
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var falling = false
  private let colors: [Color] = [.honey, .mint, .orange, .pink]

  var body: some View {
    if !reduceMotion {
      GeometryReader { area in
        ZStack {
          ForEach(0..<36, id: \.self) { i in
            Rectangle().fill(colors[i % colors.count]).frame(width: 7, height: 13)
              .rotationEffect(.degrees(falling ? 690 : 0))
              .position(x: area.size.width * CGFloat(i * 47 % 100) / 100,
                        y: falling ? area.size.height + 22 : -22)
              .animation(.easeIn(duration: 2.25).delay(Double(i % 9) * 0.12), value: falling)
          }
        }.onAppear { falling = true }
      }.clipped()
    }
  }
}
