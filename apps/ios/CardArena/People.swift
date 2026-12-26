import SwiftUI

struct TableInvite: View {
  @EnvironmentObject var arena: Arena
  let invite: Invite
  var body: some View {
    VStack(alignment: .leading) {
      Text(invite.from.displayName + " invited you to " + invite.gameType.name).bold()
      HStack {
        Button("Join") { arena.launch(.join(invite.roomId)) }.buttonStyle(.borderedProminent)
        Button("Dismiss") { Task { await arena.friendAction("dismiss", body: ["id": invite.id]) } }
          .buttonStyle(.bordered)
      }.controlSize(.large)
    }
  }
}
struct FriendsScreen: View {
  @EnvironmentObject var arena: Arena
  @State var name = ""
  @State var game = Game.auction
  @State var remove: Contact?
  var body: some View {
    Group {
      if !arena.signedIn {
        ContentUnavailableView {
          Label("Play with friends", systemImage: "person.2")
        } description: {
          Text(
            "Anyone can join using a table code. Sign in to save friends and send invitations here."
          )
        } actions: {
          NavigationLink("Sign in or create an account") { AccountScreen() }.buttonStyle(
            .borderedProminent)
        }
      } else {
        List {
          ForEach(arena.friends.invites) { TableInvite(invite: $0) }
          NavigationLink("Groups & leaderboards") { ClubScreen() }
          Section("Add a friend") {
            TextField("Username", text: $name).textInputAutocapitalization(.never)
              .autocorrectionDisabled()
            Button("Send friend request") {
              let value = name
              Task {
                await arena.friendAction("request", body: ["targetUsername": value])
                if arena.notice == nil { name = "" }
              }
            }.disabled(name.isEmpty)
          }
          if !arena.friends.requests.isEmpty {
            Section("Requests") {
              ForEach(arena.friends.requests) { item in
                VStack(alignment: .leading) {
                  person(item.from)
                  HStack {
                    forRequest(item, true)
                    forRequest(item, false)
                  }.buttonStyle(.bordered)
                }
              }
            }
          }
          if !arena.friends.sent.isEmpty {
            Section("Waiting for a reply") {
              ForEach(arena.friends.sent) { p in
                HStack {
                  person(p)
                  Spacer()
                  Button("Cancel") { remove = p }
                }
              }
            }
          }
          Section("Invite a friend") {
            GameChoices(selection: $game)
            if arena.friends.friends.isEmpty {
              Text("Accepted friends will appear here.").foregroundStyle(.secondary)
            }
            ForEach(arena.friends.friends) { p in
              HStack {
                person(p)
                Spacer()
                Button("Invite") { arena.launch(.host(game, game.seats.first ?? 4, "intermediate"), invite: p) }
                  .buttonStyle(.borderedProminent).disabled(arena.connecting)
              }.swipeActions { Button("Remove", role: .destructive) { remove = p } }
            }
          }
        }.refreshable { await arena.refreshFriends() }.task { await arena.refreshFriends() }
          .confirmationDialog(
            "Remove this connection?",
            isPresented: Binding(get: { remove != nil }, set: { if !$0 { remove = nil } }),
            titleVisibility: .visible, presenting: remove
          ) { p in
            Button("Remove " + p.displayName, role: .destructive) {
              Task { await arena.friendAction(p.id, remove: true) }
            }
          }
      }
    }.navigationTitle("Friends")
  }
  func person(_ p: Contact) -> some View {
    VStack(alignment: .leading) {
      Text(p.displayName).bold()
      if let name = p.username { Text("@" + name).font(.caption) }
    }
  }
  func forRequest(_ item: FriendRequest, _ accept: Bool) -> some View {
    Button(accept ? "Accept" : "Decline") {
      Task {
        await arena.friendAction("respond", body: ["friendshipId": item.id, "accept": accept])
      }
    }
  }
}
struct HistoryScreen: View {
  @EnvironmentObject var arena: Arena
  @State var confirm = false
  var body: some View {
    List {
      if arena.canImport > 0 {
        Button("Import guest games (\(arena.canImport))") { confirm = true }
      }
      if arena.history.isEmpty {
        if arena.loading {
          ProgressView()
        } else {
          ContentUnavailableView(
            "No finished games", systemImage: "suit.spade",
            description: Text("Finish a game to see the result here."))
        }
      }
      if !arena.signedIn {
        Text(
          "Guest results stay linked to this phone. Create an account to keep them across devices."
        ).foregroundStyle(.secondary)
      }
      ForEach(arena.history) { item in
        DisclosureGroup {
          ForEach(item.players.sorted { $0.id < $1.id }) { p in
            HStack {
              Text(p.id == item.mySeat ? "You" : p.displayName)
              Spacer()
              Text(String(p.finalScore)).monospacedDigit()
            }
          }
        } label: {
          VStack(alignment: .leading, spacing: 6) {
            Text(item.gameType.name + (item.config?.tutorial == true ? " · Tutorial" : "")).font(.headline)
            Text(item.outcome + " · " + String(item.myScore) + " pts").font(.subheadline)
            if let value = item.completedAt,
              let date = try? Date(value, strategy: .iso8601.time(includingFractionalSeconds: true))
            {
              Text(date, style: .date).font(.caption).foregroundStyle(.secondary)
            }
          }
        }
      }
      if arena.hasMore { Button("Load more") { Task { await arena.games(more: true) } } }
    }.navigationTitle("My games").refreshable { await arena.games() }.task { await arena.games() }
      .confirmationDialog(
        "Move this phone’s completed guest games into your account?", isPresented: $confirm,
        titleVisibility: .visible
      ) {
        Button("Import games") { Task { await arena.games(importGuest: true) } }
      }
  }
}
struct AccountScreen: View {
  @EnvironmentObject var arena: Arena
  @AppStorage("auctionHints") private var auctionHints = false
  @AppStorage("largeText") var large = false
  @State var mode = "login"
  @State var username = ""
  @State var name = ""
  @State var password = ""
  @State var recovery = ""
  @State var code = ""
  @State var busy = false
  @State var confirm = false
  @State var reset = false
  @State var copied = false
  var body: some View {
    Form {
      if !code.isEmpty {
        Section("Save this recovery code") {
          Text("Keep this code somewhere private. You’ll need it to reset your password.")
          Text(code).font(.body.monospaced().bold()).textSelection(.enabled)
          Button(copied ? "Copied ✓" : "Copy code") {
            UIPasteboard.general.setItems(
              [["public.utf8-plain-text": code]],
              options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(120)])
            copied = true
          }
          Button("I saved my code") { code = "" }
        }
      }
      if arena.signedIn {
        Section("Player profile") {
          if let handle = arena.profile?.username { Text("@" + handle).foregroundStyle(.secondary) }
          TextField("Display name", text: $name)
          Button("Save name") { Task { await arena.loadProfile(name: name) } }.disabled(
            name.isEmpty || name == arena.nickname)
        }.task {
          await arena.loadProfile()
          name = arena.profile?.displayName ?? arena.nickname
        }
        Section("Game records") {
          ForEach(Game.allCases) { game in
            if let stats = arena.profile?.gameStats?[game.rawValue] {
              LabeledContent(game.name, value: String(stats.wins) + " wins / " + String(stats.played) + " games")
            }
          }
          NavigationLink("Groups, stats & lessons") { ClubScreen() }
        }
        Button("Sign out", role: .destructive) { confirm = true }
      } else {
        Section {
          Text("Accounts are optional. Sign in to keep game history and save friends.")
          Picker("Account", selection: $mode) {
            Text("Sign in").tag("login")
            Text("Create").tag("create")
            Text("Recover").tag("recover")
          }.pickerStyle(.segmented)
          if mode == "create" {
            TextField("Name at the table", text: $name).textContentType(.nickname)
          }
          TextField("Username", text: $username).textInputAutocapitalization(.never)
            .autocorrectionDisabled().textContentType(.username)
          if mode == "recover" {
            TextField("Recovery code", text: $recovery).textInputAutocapitalization(.never)
              .autocorrectionDisabled()
          }
          SecureField(mode == "login" ? "Password" : "New password", text: $password)
            .textContentType(mode == "login" ? .password : .newPassword)
          if mode != "login" {
            Text(
              "Use 3–30 letters, digits or underscores for your username and at least 12 characters for your password."
            ).font(.footnote)
          }
          Button(
            busy
              ? "Please wait…"
              : mode == "login"
                ? "Sign in" : mode == "recover" ? "Reset password" : "Create account"
          ) { submit() }
          .disabled(
            busy || password.count < 12 || username.count < 3 || (mode == "create" && name.isEmpty)
              || (mode == "recover" && recovery.isEmpty))
        }.disabled(busy)
        if arena.session != nil {
          Button("Forget guest on this phone", role: .destructive) { reset = true }
        }
      }
      Section("Display") {
        Toggle("Larger text", isOn: $large)
        Toggle("45s · Show suggested play", isOn: $auctionHints)
      }
      if let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
         let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String {
        LabeledContent("App version", value: "\(version) (\(build))")
      }
      Section("How to play") {
        ForEach(Game.allCases) { game in NavigationLink(game.name) { RuleBook(game: game) }
        }
      }
    }.navigationTitle(arena.signedIn ? "Profile" : "Account")
      .confirmationDialog("Sign out?", isPresented: $confirm, titleVisibility: .visible) {
        Section("Game records") {
          ForEach(Game.allCases) { game in
            if let stats = arena.profile?.gameStats?[game.rawValue] {
              LabeledContent(game.name, value: String(stats.wins) + " wins / " + String(stats.played) + " games")
            }
          }
          NavigationLink("Groups, stats & lessons") { ClubScreen() }
        }
        Button("Sign out", role: .destructive) {
          arena.signOut()
          name = ""
          code = ""
        }
      }
      .confirmationDialog(
        "This removes access to this guest’s games on this phone.", isPresented: $reset,
        titleVisibility: .visible
      ) { Button("Forget guest", role: .destructive) { arena.resetGuest() } }
  }
  func submit() {
    busy = true
    let newCode =
      mode == "login" ? "" : UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
    let data = [
      "username": username.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(
        in: CharacterSet(charactersIn: "@")), "password": password, "mode": mode,
      "newCode": newCode, "recoveryCode": recovery, "displayName": name,
    ]
    Task {
      defer { busy = false }
      do {
        try await arena.authenticate(data)
        password = ""
        recovery = ""
        copied = false
        code = stride(from: 0, to: newCode.count, by: 4).map {
          String(newCode.dropFirst($0).prefix(4))
        }.joined(separator: "-")
      } catch { arena.capture(error) }
    }
  }
}
struct Rules: View {
  @Environment(\.dismiss) var dismiss
  let game: Game
  var body: some View {
    NavigationStack { RuleBook(game: game).toolbar { Button("Done") { dismiss() } } }
  }
}
struct RuleBook: View {
  let game: Game
  var body: some View {
    List {
      if game == .backgammon {
        CheckerSections()
      } else if game == .auction {
        Section("First to 120") {
          Text("A trick is one card from each player. A hand lasts five tricks. Your bid is the number of points you expect to earn in that hand.")
          Text("With four or six players, you play in pairs. With two, three, five or seven players, you keep your own score.")
        }
        Section("Bid for the hand") {
          Text("Each player gets five cards. The player to the dealer’s left bids first. Each player has one turn to pass or bid more than the last player. You can bid 15, 20, 25 or 30 points. If everyone else passes, the dealer must bid 15.")
          Text("The highest bidder chooses the trump suit. Any trump beats any non-trump card. The bidder then takes three extra cards called the kitty.")
        }
        Section("Choose which cards to keep") {
          Text("Tap a card to add or remove a check mark. You keep the checked cards. Keep at least one and at most five. With six players, keep at least two. With seven players, keep at least three.")
          Text("When everyone confirms, each player draws enough cards to have five. The bidder plays first.")
        }
        Section("Play a trick") {
          Text("If the first player plays a non-trump card, play the same suit or a trump. If you have no cards in the first suit, you can play any card.")
          Text("If the first player plays a trump, play a trump if you have one. You can play a different suit only if every trump you have is one of the top three and beats the first card.")
          Text("Suppose spades are trump and J♠ is your only trump. If the first card is K♠, you can save J♠ even if someone plays 5♠ later. If the first card is 5♠, you must play J♠.")
          Text("The strongest trump wins. If no one plays a trump, the strongest card in the first suit wins. The winner starts the next trick.")
        }
        Section("Compare cards") {
          Text("The 5 of trump ranks first. The jack of trump ranks second. The ace of hearts always ranks third, even when another suit is trump.")
          Text("If another suit is trump, its ace ranks fourth. The king and queen come next. The remaining number cards run from 2 to 10 in black suits and from 10 to 2 in red suits. Skip the 5 because it ranks first.")
          Text("In the other suits, the king beats the queen and the queen beats the jack. In black suits, the ace comes next and the 2 beats the 3. In red suits, the 10 beats the 9. The ace of diamonds ranks last unless diamonds are trump.")
        }
        Section("Add up your points") {
          Text("Each trick earns 5 points. The player who plays the strongest trump in the hand earns 5 more. Partners add their points together.")
          Text("If you bid 20 and earn 25 points, add 25 to your score. If you bid 20 and earn only 15, subtract 20 from your score. Your opponents keep the points they earn.")
          Text("If the bidder or the bidder’s team reaches 120 points, they win. Otherwise, the highest score of 120 or more wins. If the leaders tie, only they keep playing.")
        }
      } else if game == .bridge {
        Section("Auction") {
          Text("Four players in two pairs. The dealer calls first, clockwise. Pass or raise the level or strain (♣ ♦ ♥ ♠ NT). Double an opponent’s bid or redouble your doubled bid. Three passes end the auction after a bid. Four opening passes score zero.")
        }
        Section("Play") {
          Text("The first partner who named the final strain declares. The next opponent clockwise leads. Declarer controls both hands once dummy appears. Follow suit if possible. Highest trump wins, otherwise highest in the suit led. The winner leads next.")
          Text("Make six tricks plus the level. Duplicate scoring applies on each of four deals. Vulnerability changes each deal. Highest total wins.")
        }
      } else if game == .spades {
        Text("Bid clockwise from the dealer’s left. Partners sit opposite. The first bidder leads. Follow suit if possible. Spades are always trump. Break spades before leading them unless you have only spades.")
        Text("Make the combined bid for 10 per bid trick and 1 per extra, or lose 10 per bid trick. Nil is worth +100 for no tricks or −100 for any. Race to 500.")
      } else if game == .hearts {
        Text("Pass three left, right, across, then keep. Lead the 2♣. Follow suit when possible. Highest card of the led suit wins. Avoid points on the first trick. Break hearts before leading them unless you have only hearts.")
        Text("Hearts cost one each and Q♠ costs 13. Take all 26 and each opponent gets 26 instead. Lowest total wins when anyone reaches 100.")
      } else if game == .rummy {
        Text("Draw from stock or the discard pile. Meld three or more of one rank or a run of consecutive cards of one suit. Add compatible cards to existing melds. Discard to end your turn.")
        Text("Empty your hand first. Cards left cost their face value, 10 for picture cards and 1 for aces. Lowest total wins when anyone reaches 100.")
      } else {
        Section("13 hands") {
          Text(
            "Deal seven cards each. Reduce by one each hand down to one, then increase back to seven. The extra face-up card sets trump and stays out of play."
          )
        }
        Section("Bid exactly") {
          Text(
            "Start left of the dealer. Bid from zero to the hand size. The dealer bids last and cannot make all bids add up to the number of tricks."
          )
        }
        Section("Play") {
          Text(
            "The player left of the dealer leads. Follow suit whenever possible. You can lead trump on the first trick of each hand. After that, lead trump if it has been played or you hold only trump. Highest trump wins, otherwise the highest card of the suit led wins. Aces are high. The winner leads next."
          )
        }
        Section("Scoring") {
          Text(
            "Match your bid for 10 points plus the bid. Bid zero and take none for 10 points. Miss in either direction for zero. Highest total wins."
          )
        }
      }
    }.navigationTitle(game.name).navigationBarTitleDisplayMode(.inline)
  }
}
