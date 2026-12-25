import SwiftUI

struct TableInvite: View {
  @EnvironmentObject var arena: Arena
  let invite: Invite
  var body: some View {
    VStack(alignment: .leading) {
      Text(invite.from.displayName + " invited you to " + invite.gameType.name).bold()
      HStack {
        if [.seven, .auction, .backgammon].contains(invite.gameType) {
          Button("Join") { arena.launch(.join(invite.roomId)) }.buttonStyle(.borderedProminent)
        } else if let url = URL(string: Site.web + "/room/" + invite.roomId) {
          Link("Join in Safari", destination: url)
        }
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
          Section("Start a two-player game") {
            GameChoices(selection: $game)
            if arena.friends.friends.isEmpty {
              Text("Accepted friends will appear here.").foregroundStyle(.secondary)
            }
            ForEach(arena.friends.friends) { p in
              HStack {
                person(p)
                Spacer()
                Button("Invite") { arena.launch(.host(game, 2, "intermediate"), invite: p) }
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
            Text(item.gameType.name).font(.headline)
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
        ForEach([Game.auction, .seven, .backgammon]) { game in NavigationLink(game.name) { RuleBook(game: game) }
        }
      }
    }.navigationTitle(arena.signedIn ? "Profile" : "Account")
      .confirmationDialog("Sign out?", isPresented: $confirm, titleVisibility: .visible) {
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
          Text(
            "Three, five or seven play cut-throat. Each scores individually. Two play head-to-head. Four or six play with partners across the table. Six players form three pairs in seats 1 and 4, 2 and 5, 3 and 6. Each trick is worth 5 points. Whoever plays the highest trump of the hand earns 5 more."
          )
        }
        Section("Bid and draw") {
          Text(
            "Starting left of the dealer, pass or raise to 15, 20, 25 or 30. If everyone passes, the dealer takes 15."
          )
          Text(
            "The winner chooses trump and picks up the three-card kitty. Everyone chooses which cards to keep. Keep 1–5 cards, 2–5 with six or 3–5 with seven players. Draw back to five. The bidder leads."
          )
        }
        Section("Trumps, strongest first") {
          Text("5  J  A♥  A  K  Q").bold()
          Text("Black trumps then go 2, 3, 4, 6, 7, 8, 9, 10. Red trumps go 10, 9, 8, 7, 6, 4, 3, 2.")
          Text("The ace of hearts is always trump. Count it once if hearts are trump.")
        }
        Section("Plain suits") {
          Text(
            "K, Q, J lead each suit. In black suits the ace comes next, then 2 through 10. A black 2 beats a 3 even in trump. In red suits count down from 10 to 2. A plain ace of diamonds is lowest."
          )
        }
        Section("Follow suit or play trump") {
          Text(
            "On a plain lead, follow suit or play trump. If void in the suit led you may play anything. Reneging lets you save the 5 or J of trump or A♥ when it outranks the trump led. You may discard off suit only if every trump you hold is protected. If J is your only trump, follow a 5 lead. Save J if a lower trump was led and 5 came later."
          )
          Text(
            "The highest trump wins, otherwise the highest card of the suit led wins. The winner leads next."
          )
        }
        Section("Scoring") {
          Text(
            "Make the bid and keep all points earned. Miss and lose the amount bid. Defenders score what they take. The bidding side wins on reaching 120 even if another side finishes higher. Otherwise the highest score at or above 120 wins. Tied leaders play on alone until one wins."
          )
        }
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
