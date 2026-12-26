import SwiftUI

extension Color {
  static let pine = Color(red: 0.025, green: 0.21, blue: 0.18)
  static let felt = Color(red: 0.055, green: 0.34, blue: 0.27)
  static let honey = Color(red: 1, green: 0.86, blue: 0.53)
  static let cream = Color(red: 0.99, green: 0.98, blue: 0.94)
  static let ruby = Color(red: 0.73, green: 0.08, blue: 0.19)
}
struct MainAction: ButtonStyle {
  @Environment(\.isEnabled) var enabled
  var gold = false
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.headline).multilineTextAlignment(.center).frame(
      maxWidth: .infinity, minHeight: 52
    )
    .foregroundStyle(gold ? Color.pine : Color.white)
    .background(
      gold ? Color.honey : Color.pine, in: RoundedRectangle(cornerRadius: 15, style: .continuous)
    )
    .opacity(enabled ? (configuration.isPressed ? 0.75 : 1) : 0.48)
  }
}
struct Face: View {
  let card: Card
  var body: some View {
    GeometryReader { box in
      let w = box.size.width
      ZStack {
        RoundedRectangle(cornerRadius: w * 0.105, style: .continuous).fill(Color.cream)
        Text(card.suit.symbol).font(.system(size: w * 0.65, weight: .medium, design: .serif))
        VStack(spacing: 0) {
          Text(card.face).font(.system(size: w * 0.425, weight: .bold, design: .serif)).frame(
            maxWidth: .infinity, alignment: .leading)
          Spacer(minLength: 0)
          Text(card.face).font(.system(size: w * 0.32, weight: .bold, design: .serif))
            .rotationEffect(.degrees(180)).frame(maxWidth: .infinity, alignment: .trailing)
        }.padding(.horizontal, w * 0.065).padding(.vertical, w * 0.03)
      }.foregroundStyle(card.suit.red ? Color.ruby : Color(red: 0.07, green: 0.13, blue: 0.19))
    }.aspectRatio(5.0 / 7.0, contentMode: .fit).shadow(color: .black.opacity(0.2), radius: 2, y: 2)
      .accessibilityElement(children: .ignore).accessibilityLabel(card.spoken)
  }
}
struct Notice: ViewModifier {
  @EnvironmentObject var arena: Arena
  func body(content: Content) -> some View {
    content.alert(
      "Gusty’s Cards",
      isPresented: Binding(get: { arena.notice != nil }, set: { if !$0 { arena.notice = nil } })
    ) {
      Button("OK") { arena.notice = nil }
    } message: {
      Text(arena.notice ?? "")
    }
  }
}
extension View { func notices() -> some View { modifier(Notice()) } }

@main
struct CardArenaApp: App {
  @StateObject private var arena = Arena()
  @Environment(\.scenePhase) private var scene
  @AppStorage("largeText") var large = false
  @Environment(\.dynamicTypeSize) private var systemSize
  var body: some Scene {
    WindowGroup {
      Root().environmentObject(arena).tint(.felt)
        .environment(\.dynamicTypeSize, large ? max(.xxLarge, systemSize) : systemSize)
        .onOpenURL { arena.receiveLink($0) }
        .onChange(of: scene) { _, phase in if phase == .active { arena.foreground() } }
    }
  }
}
struct Root: View {
  @EnvironmentObject var arena: Arena
  @State var tab = 0
  var body: some View {
    Group {
      switch arena.destination {
      case .home:
        TabView(selection: $tab) {
          NavigationStack { Home() }.tabItem { Label("Play", systemImage: "suit.club.fill") }.tag(0)
          NavigationStack { FriendsScreen() }.tabItem {
            Label("Friends", systemImage: "person.2.fill")
          }.badge(arena.friends.invites.count + arena.friends.requests.count).tag(1)
          NavigationStack { HistoryScreen() }.tabItem { Label("My games", systemImage: "clock") }
            .tag(2)
          NavigationStack { AccountScreen() }.tabItem {
            Label(arena.signedIn ? "Profile" : "Account", systemImage: "person.crop.circle")
          }.tag(3)
        }.onChange(of: arena.openLink, initial: true) { _, open in if open { tab = 0 } }
          .task(id: arena.session?.userId) {
            guard arena.signedIn else { return }
            while !Task.isCancelled {
              await arena.refreshFriends(silent: true)
              try? await Task.sleep(for: .seconds(20))
            }
          }
      case .room:
        if let lobby = arena.lobby {
          NavigationStack { WaitingRoom(room: lobby) }
        } else {
          LoadingTable()
        }
      case .game:
        if let match = arena.match {
          GameTable(game: match).id(match.gameId)
        } else {
          LoadingTable()
        }
      }
    }.notices()
  }
}
struct LoadingTable: View {
  @EnvironmentObject var arena: Arena
  var body: some View {
    VStack(spacing: 20) {
      ProgressView("Joining the table…")
      Button("Reconnect") { arena.reconnect() }.buttonStyle(.borderedProminent)
      Button("Back to games") { arena.leave() }
    }
  }
}
struct Home: View {
  @EnvironmentObject var arena: Arena
  @State var game = Game.auction
  @State var mode = 0
  @State var seats = 4
  @State var level = "intermediate"
  @State var showRules = false
  @FocusState var editing: Bool
  private var seatLabel: String {
    let title = "\(seats) players"
    guard game == .auction else { return title }
    if seats % 2 == 1 { return title + " · Cut-throat" }
    if seats > 2 { return title + " · \(seats / 2) pairs" }
    return title
  }
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 18) {
        HStack {
          VStack(alignment: .leading, spacing: 6) {
            Text("GUSTY’S CARDS").tracking(2.5).font(.caption.bold()).foregroundStyle(Color.honey)
            Text(mode == 1 ? "Join a game" : game.name).font(
              .system(.largeTitle, design: .serif).bold()
            ).minimumScaleFactor(0.72).lineLimit(1)
            Text(mode == 1 ? "Use a link or table code" : game.tagline).font(.subheadline)
          }.frame(maxWidth: .infinity, alignment: .leading)
          if mode == 1 {
            Image(systemName: "link").font(.largeTitle).accessibilityHidden(true)
          } else if game == .backgammon {
            BackgammonPreview()
          } else {
            ZStack {
              Face(card: Card(suit: .hearts, rank: 14)).rotationEffect(.degrees(-17)).offset(
                x: -24, y: 3)
              Face(card: Card(suit: .spades, rank: game == .auction ? 5 : 7)).rotationEffect(
                .degrees(9))
            }.frame(width: 54, height: 86).padding(.leading, 18).accessibilityHidden(true)
          }
        }.padding(20).foregroundStyle(.white).background(
          LinearGradient(
            colors: [.felt, .pine], startPoint: .topLeading, endPoint: .bottomTrailing),
          in: RoundedRectangle(cornerRadius: 24))
        if mode != 1 {
          GameChoices(selection: $game)
        }
        if let id = arena.savedGame {
          HStack {
            Button {
              arena.launch(.resume(id))
            } label: {
              Label("Return to game", systemImage: "arrow.uturn.backward")
            }.font(.headline)
            Spacer()
            Button {
              arena.saveGame(nil)
            } label: {
              Image(systemName: "xmark.circle").frame(width: 44, height: 44)
            }.accessibilityLabel("Dismiss saved game")
          }
        }
        ForEach(arena.friends.invites) { TableInvite(invite: $0) }
        Picker("Play mode", selection: $mode) {
          Text("Host").tag(0)
          Text("Join").tag(1)
          Text("Practice").tag(2)
          Text("Tutorial").tag(3)
        }.pickerStyle(.segmented)
        if arena.signedIn {
          Label(arena.nickname, systemImage: "person.crop.circle.fill").font(.headline)
        } else {
          VStack(alignment: .leading, spacing: 6) {
            Text("Your name").font(.headline)
            TextField("First name or nickname", text: $arena.nickname).textContentType(.nickname)
              .autocorrectionDisabled().focused($editing).padding(13).background(
                Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12)
              ).accessibilityIdentifier("nickname")
          }
        }
        if mode == 1 {
          TextField("Table code or invitation link", text: $arena.invitation)
            .textInputAutocapitalization(.never).autocorrectionDisabled().focused($editing).padding(
              14
            ).background(
              Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
        } else {
          VStack(spacing: 5) {
            if game.seats.count == 1 {
              Label(game == .backgammon ? (mode == 0 ? "2 players · Invite a friend" : "2 players · You and the computer") : "4 players",
                    systemImage: "person.2.fill")
                .font(.headline).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            } else {
              Stepper(
                value: Binding(
                  get: { game.seats.firstIndex(of: seats) ?? 0 }, set: { seats = game.seats[$0] }),
                in: 0...(game.seats.count - 1)
              ) {
                Text(seatLabel)
                  .lineLimit(1).minimumScaleFactor(0.78)
                  .font(.headline).monospacedDigit()
              }.padding(.vertical, 6).accessibilityIdentifier("seats")
            }
            Divider()
            HStack {
              Text("Bot level")
              Spacer()
              Picker("Bot level", selection: $level) {
                if game == .auction { Text("Novice").tag("novice") }
                Text("Easy").tag("beginner")
                Text("Medium").tag("intermediate")
                Text("Expert").tag("expert")
                if game == .auction { Text("Master").tag("master") }
              }.labelsHidden()
            }.frame(minHeight: 44)
          }.padding(12).background(
            Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
        }
        Button {
          editing = false
          if mode == 1 {
            guard let code = Site.code(arena.invitation) else {
              arena.notice = "Enter the 8-character table code or paste your invitation."
              return
            }
            arena.launch(.join(code))
          } else {
            let count = game == .backgammon ? 2 : seats
            arena.tutorial = mode == 3
            arena.launch(mode == 0 ? .host(game, count, level) : .practice(game, count, level))
          }
        } label: {
          if arena.connecting {
            ProgressView().tint(.white)
          } else {
            Text(
              mode == 0
                ? "Create private table" : mode == 1 ? "Join and mark me ready" : mode == 3 ? "Start tutorial" : "Start practice")
          }
        }.buttonStyle(MainAction()).accessibilityIdentifier("start")
        if mode != 1 {
          Button {
            showRules = true
          } label: {
            Label("How to play " + game.name, systemImage: "book").frame(
              maxWidth: .infinity, minHeight: 44)
          }.font(.headline)
        }
      }.frame(maxWidth: 540).padding().disabled(arena.connecting)
    }.scrollDismissesKeyboard(.immediately)
      .onChange(of: game) { _, value in
        editing = false
        if value != .auction && ["master","novice"].contains(level) { level = "intermediate" }
        if value != .backgammon && !value.seats.contains(seats) { seats = 4 }
      }
      .onChange(of: arena.openLink, initial: true) { _, active in
        if active {
          mode = 1
          arena.openLink = false
        }
      }
      .sheet(isPresented: $showRules) { Rules(game: game) }
      .toolbar {
        ToolbarItemGroup(placement: .keyboard) {
          Spacer()
          Button("Done") { editing = false }
        }
      }
      .navigationBarHidden(true)
  }
}
struct WaitingRoom: View {
  @EnvironmentObject var arena: Arena
  let room: Lobby
  @State var swap: Int?
  @State var leave = false
  @State var removing: LobbySeat?
  var body: some View {
    List {
      Section {
        VStack(alignment: .center, spacing: 12) {
          Text(room.roomId.uppercased()).font(.system(.title, design: .monospaced).bold()).tracking(
            3
          ).accessibilityTextContentType(.sourceCode)
          HStack {
            Button {
              UIPasteboard.general.string = room.roomId
              arena.notice = "Code copied."
            } label: {
              Label("Copy", systemImage: "doc.on.doc")
            }
            Spacer()
            ShareLink(
              item: URL(string: Site.web + "/room/" + room.roomId)!,
              message: Text(
                "Join my " + room.gameType.name + " game. Code " + room.roomId.uppercased())
            ) { Label("Invite", systemImage: "square.and.arrow.up") }
          }.buttonStyle(.bordered).controlSize(.large)
        }
      }
      Section("At the table · \(room.players.count)/\(room.maxPlayers)") {
        ForEach(0..<room.maxPlayers, id: \.self) { i in
          let seat = room.players.first { $0.id == i }
          let count = AuctionTeams.count(room.maxPlayers)
          let team = i % count
          HStack {
            Text("\(i+1)").font(.subheadline.bold()).frame(width: 28, height: 28).background(
              room.gameType.teams && team == (room.mySeat ?? 0) % count ? Color.honey : Color.gray.opacity(0.18),
              in: Circle()
            ).foregroundStyle(Color.pine)
            VStack(alignment: .leading) {
              Text(seat?.displayName ?? "Open seat").font(.headline)
              if room.gameType.teams && room.maxPlayers > count {
                Text("Team " + AuctionTeams.letter(team) + (team == (room.mySeat ?? 0) % count ? " · Your team" : "")).font(.caption)
              } else if room.gameType == .auction && room.maxPlayers % 2 == 1 {
                Text("Cut-throat · Solo").font(.caption)
              }
            }
            Spacer()
            if let seat {
              Text(
                seat.connected == false
                  ? "Away" : seat.isHost ? "Host" : seat.ready ? "Ready" : "Waiting"
              ).font(.subheadline)
            }
            if room.host && room.gameType.teams {
              Button(swap == nil ? "Move" : swap == i ? "Cancel" : "Here") {
                if let from = swap {
                  if from != i { arena.roomAction("room:swap", ["from": from, "to": i]) }
                  swap = nil
                } else {
                  swap = i
                }
              }.disabled(swap == nil && seat == nil).buttonStyle(.borderless)
            }
          }.frame(minHeight: 40).swipeActions {
            if room.host, let seat, !seat.isHost {
              Button("Remove", role: .destructive) { removing = seat }
            }
          }
        }
      }
      if arena.signedIn && !arena.friends.friends.isEmpty {
        Section("Invite friends") {
          ForEach(arena.friends.friends) { p in
            Button {
              Task { await arena.invite(p) }
            } label: {
              HStack {
                Text(p.displayName)
                Spacer()
                Text(arena.invitesSent.contains(p.id) ? "Sent ✓" : "Invite")
              }
            }.disabled(arena.invitesSent.contains(p.id))
          }
        }
      }
    }.navigationTitle(room.gameType.name).navigationBarTitleDisplayMode(.inline)
      .toolbar { ToolbarItem(placement: .topBarLeading) { Button("Leave") { leave = true } } }
      .safeAreaInset(edge: .bottom) {
        VStack {
          if !arena.connected {
            Button("Reconnect") { arena.reconnect() }
          } else if room.host {
            if room.players.count < 2 {
              Text("Invite at least one player to start.")
            } else if !room.canStart {
              Text("Waiting for everyone to be ready.")
            }
            Button(
              room.players.count == room.maxPlayers
                ? "Start game" : "Start and fill open seats with bots"
            ) { arena.roomAction("room:start") }.buttonStyle(MainAction()).disabled(!room.canStart)
          } else {
            Button(room.ready ? "I need more time" : "I’m ready") {
              arena.roomAction("room:set_ready", ["ready": !room.ready])
            }.buttonStyle(MainAction())
          }
        }.padding().background(.regularMaterial)
      }.confirmationDialog("Leave this table?", isPresented: $leave, titleVisibility: .visible) {
        Button("Leave", role: .destructive) { arena.leave() }
      }
      .confirmationDialog(
        "Remove player?",
        isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
        titleVisibility: .visible, presenting: removing
      ) { seat in
        Button("Remove " + seat.displayName, role: .destructive) {
          arena.roomAction("room:remove_player", ["seatIndex": seat.id])
        }
      }
  }
}
