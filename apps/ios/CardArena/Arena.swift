import SocketIO
import SwiftUI

enum Destination: Equatable {
  case home
  case room(String)
  case game(String)
}
enum Launch {
  case host(Game, Int, String)
  case practice(Game, Int, String)
  case join(String)
  case resume(String)
}
struct Account: Codable {
  let session: Session, cookies: [WebCookie], issued: Date
}

@MainActor final class Arena: ObservableObject {
  @Published var destination = Destination.home
  @Published var lobby: Lobby?
  @Published var match: Match?
  @Published var connected = false
  @Published var connecting = false
  @Published var sending = false
  @Published var notice: String?
  @Published var nickname: String
  @Published var session: Session?
  @Published var friends = Friends()
  var tutorial = false
  @Published var coachLog: [String] = []
  @Published var history: [ResultRow] = []
  @Published var profile: Profile?
  @Published var invitesSent = Set<String>()
  @Published var notes: [Note] = []
  @Published var unread = 0
  @Published var chatOpen = false
  @Published var callEnabled = false
  @Published var ticket: Ticket?
  @Published var unsaved = false
  @Published var invitation = ""
  @Published var openLink = false
  @Published var canImport = 0
  @Published var loading = false
  @Published var nextFriend: Contact?
  @Published var savedGame: String?
  private let service = Service()
  private var manager: SocketManager?
  private var socket: SocketIOClient? { manager?.defaultSocket }
  private var start: Launch?
  private var timer: Task<Void, Never>?
  private var opening: Task<Void, Never>?
  private var chatLoaded: String?
  private var readyOnJoin = false
  private var user: Account?
  private var guest: Session?
  private var sessionKey: String { "resume." + ((session?.participantId) ?? "none") }
  var signedIn: Bool { user != nil }

  init() {
    #if DEBUG && targetEnvironment(simulator)
      if let raw = ProcessInfo.processInfo.environment["TEST_HAND"],
        let hand = try? JSONDecoder().decode(Match.self, from: Data(raw.utf8)), hand.valid
      {
        callEnabled = true
        nickname = "Tester"
        match = hand
        destination = .game(hand.gameId)
        connected = true
        return
      }
    #endif
    let account = Keychain.load(Account.self, "account")
    let previous = Keychain.load(Session.self, "guest")
    let current = account?.session ?? previous
    user = account
    guest = previous
    session = current
    nickname = current?.displayName ?? ""
    savedGame = current.flatMap {
      UserDefaults.standard.string(forKey: "resume." + $0.participantId)
    }
  }
  func saveGame(_ id: String?) {
    UserDefaults.standard.set(id, forKey: sessionKey)
    savedGame = id
  }
  func capture(_ error: Error) {
    if !(error is CancellationError) && (error as? URLError)?.code != .cancelled {
      notice = error.localizedDescription
    }
  }
  func receiveLink(_ url: URL) {
    guard let code = Site.code(url.absoluteString) else { return }
    invitation = code
    if destination == .home {
      openLink = true
    } else {
      notice = "Leave your current table to open the invitation. The code is saved under Join."
    }
  }
  func authenticate(_ fields: [String: String]) async throws {
    let (result, cookies) = try await service.login(fields)
    let account = Account(session: result, cookies: cookies, issued: Date())
    try Keychain.save(account, "account")
    user = account
    session = result
    nickname = result.displayName
    savedGame = UserDefaults.standard.string(forKey: sessionKey)
    history = []
    profile = nil
  }
  func signOut() {
    leave()
    Keychain.remove("account")
    user = nil
    session = guest
    nickname = guest?.displayName ?? ""
    profile = nil
    friends = Friends()
    history = []
    canImport = 0
    savedGame = UserDefaults.standard.string(forKey: sessionKey)
  }
  private func credential(force: Bool = false) async throws -> Session {
    if let old = user {
      if !force && Date().timeIntervalSince(old.issued) < 5400 { return old.session }
      let updated = try await service.refresh(old.cookies)
      guard user?.session.userId == updated.userId else { throw CancellationError() }
      let account = Account(session: updated, cookies: old.cookies, issued: Date())
      try Keychain.save(account, "account")
      user = account
      session = updated
      nickname = updated.displayName
      return updated
    }
    let name = nickname.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !name.isEmpty, name.lowercased() != "guest", name.count <= 50 else {
      throw Problem("Enter a name to use at the table.")
    }
    if let guest, !force { return guest }
    let updated = try await service.guest(name, old: guest)
    try Task.checkCancellation()
    guard user == nil else { throw CancellationError() }
    try Keychain.save(updated, "guest")
    guest = updated
    session = updated
    nickname = updated.displayName
    return updated
  }
  func resetGuest() {
    Keychain.remove("guest")
    guest = nil
    if !signedIn {
      session = nil
      history = []
      savedGame = nil
    }
  }
  func refreshFriends(silent: Bool = false) async {
    guard signedIn else { return }
    do {
      let player = try await credential()
      let result = try await service.api(Friends.self, "/api/friends", token: player.token)
      if session?.userId == player.userId { friends = result }
    } catch { if !silent { capture(error) } }
  }
  func friendAction(_ path: String, body: [String: Any]? = nil, remove: Bool = false) async {
    do {
      let player = try await credential()
      _ = try await service.api(
        Confirmed.self, "/api/friends/" + path, token: player.token,
        method: remove ? "DELETE" : "POST", body: body)
      if path == "invite", let id = body?["friendId"] as? String { invitesSent.insert(id) }
      await refreshFriends(silent: true)
    } catch { capture(error) }
  }
  func invite(_ p: Contact) async {
    guard let lobby else { return }
    await friendAction("invite", body: ["friendId": p.id, "roomId": lobby.roomId])
  }
  func loadProfile(name: String? = nil) async {
    guard signedIn else { return }
    do {
      let player = try await credential()
      let info = try await service.api(
        AccountInfo.self, "/api/users/me", token: player.token,
        method: name == nil ? "GET" : "PATCH", body: name.map { ["displayName": $0] })
      guard player.userId == session?.userId else { return }
      profile = info.profile
      if name != nil { _ = try await credential(force: true) }
    } catch { capture(error) }
  }
  func games(importGuest: Bool = false, more: Bool = false) async {
    guard !loading, session != nil else { return }
    loading = true
    defer { loading = false }
    do {
      let player = try await credential()
      if signedIn, let guest {
        let count = try? await service.api(
          Imported.self, "/api/games/import", token: player.token, method: "POST",
          body: ["guestToken": guest.token, "confirm": importGuest])
        if importGuest && count == nil { throw Problem("Couldn’t import guest games. Try again.") }
        canImport = importGuest ? 0 : (count?.count ?? 0)
      }
      let result = try await service.api(
        History.self, "/api/games/history?limit=25&offset=\(more ? history.count : 0)",
        token: player.token)
      if player.participantId == session?.participantId {
        history = (more ? history : []) + result.games
        hasMore = result.games.count == 25
      }
    } catch { capture(error) }
  }
  @Published var hasMore = false

  func standings(group: String, game: String) async throws -> Club {
    let player = try await credential()
    return try await service.api(Club.self, "/api/club?group=" + group + "&game=" + game, token: player.token)
  }
  func updateClub(_ body: [String: Any]) async throws {
    let player = try await credential()
    _ = try await service.api(Confirmed.self, "/api/club", token: player.token, method: "POST", body: body)
  }
  func launch(_ action: Launch, invite friend: Contact? = nil) {
    guard !connecting else { return }
    notice = nil
    connecting = true
    start = action
    nextFriend = friend
    opening = Task {
      do {
        let player = try await credential(force: true)
        try Task.checkCancellation()
        openSocket(player)
        watch()
        callEnabled = (try? await service.api(CallConfig.self, "/media/config").enabled) ?? false
      } catch {
        connecting = false
        capture(error)
      }
    }
  }
  private func openSocket(_ player: Session) {
    closeSocket()
    let link = SocketManager(
      socketURL: URL(string: Site.server)!,
      config: [
        .version(.three), .handleQueue(.main), .reconnects(true), .reconnectWait(1),
        .reconnectWaitMax(8), .forceWebsockets(true),
      ])
    manager = link
    let client = link.defaultSocket
    client.on(clientEvent: .connect) { [weak self, weak client] _, _ in
      guard let self, client === self.socket else { return }
      self.connected = true
      self.begin()
    }
    for event in [SocketClientEvent.disconnect, .reconnect, .reconnectAttempt] {
      client.on(clientEvent: event) { [weak self, weak client] _, _ in
        guard let self, client === self.socket else { return }
        self.connected = false
        self.sending = false
      }
    }
    for event in [
      "game:answer", "game:state", "game:error", "game:over", "lobby:game_created", "room:created", "room:started",
      "room:update", "room:error", "media:credentials", "media:error", "chat:message",
    ] {
      client.on(event) { [weak self, weak client] data, _ in
        guard let self, self.socket === client, let payload = data.first as? [String: Any] else {
          return
        }
        self.receive(event, payload)
      }
    }
    client.connect(withPayload: ["token": player.token])
  }
  private func begin() {
    guard let action = start else {
      sync()
      return
    }
    start = nil
    switch action {
    case .join(let code):
      readyOnJoin = true
      destination = .room(code)
      sync()
    case .resume(let id): enter(id)
    case .host(let game, let seats, let level), .practice(let game, let seats, let level):
      var config: [String: Any] = [
        "targetScore": game.goal, "maxPlayers": seats, "aiDifficulty": level,
      ]
      if case .practice = action { config["tutorial"] = tutorial }
      var payload: [String: Any] = ["gameType": game.rawValue, "config": config]
      if case .practice = action {
        payload["fillWithAI"] = true
        payload["aiDifficulty"] = level
        socket?.emit("lobby:create_game", payload)
      } else {
        socket?.emit("room:create", payload)
      }
    }
  }
  func sync() {
    switch destination {
    case .home: return
    case .room(let code): socket?.emit("room:join", ["roomId": code])
    case .game(let id):
      chatLoaded = nil
      socket?.emit("game:join", ["gameId": id])
    }
  }
  func foreground() {
    guard destination != .home else { return }
    if connected { sync() } else { reconnect() }
  }
  func reconnect() {
    Task {
      do {
        let player = try await credential(force: true)
        guard destination != .home else { return }
        connected = false
        openSocket(player)
        watch()
      } catch { capture(error) }
    }
  }
  private func enter(_ id: String) {
    guard destination != .game(id) else { return }
    lobby = nil
    match = nil
    notes = []
    ticket = nil
    unread = 0
    unsaved = false
    destination = .game(id)
    sync()
    watch()
  }
  private func receive(_ event: String, _ obj: [String: Any]) {
    func decode<T: Decodable>(_ type: T.Type) throws -> T {
      try JSONDecoder().decode(type, from: JSONSerialization.data(withJSONObject: obj))
    }
    do {
      switch event {
      case "room:created":
        if let code = obj["roomId"] as? String {
          destination = .room(code)
          readyOnJoin = true
        }
      case "room:update":
        let value = try decode(Lobby.self)
        guard destination == .room(value.roomId) else { return }
        lobby = value
        confirmed()
        if readyOnJoin || (value.host && !value.ready) {
          readyOnJoin = false
          roomAction("room:set_ready", ["ready": true])
        }
        if let friend = nextFriend {
          nextFriend = nil
          Task { await invite(friend) }
        }
      case "room:started", "lobby:game_created":
        if let id = obj["gameId"] as? String { enter(id) }
      case "game:answer":
        if obj["gameId"] as? String == match?.gameId, let answer = obj["answer"] as? String {
          coachLog.append("Coach · " + answer)
        }
      case "game:state":
        let value = try decode(Match.self)
        guard destination == .game(value.gameId) else { return }
        guard value.valid else { throw Problem("The table is incomplete. Reconnect to continue.") }
        if let next = value.nextGameId {
          enter(next)
          return
        }
        if !sending || value.actionKey != match?.actionKey { confirmed() }
        if value.gameId != match?.gameId { coachLog.removeAll() }
        match = value
        saveGame(value.over ? nil : value.gameId)
        if chatLoaded != value.gameId { loadChat(value.gameId) }
      case "game:over":
        if obj["gameId"] as? String == match?.gameId { unsaved = (obj["saved"] as? Bool) == false }
      case "chat:message":
        let note = try decode(Note.self)
        if let match, note.gameId == match.gameId {
          merge([note])
          if !chatOpen && note.seatIndex != match.mySeat { unread += 1 }
        }
      case "media:credentials":
        ticket = try decode(Ticket.self)
      default:
        confirmed()
        notice = obj["message"] as? String ?? "Unable to finish. Try again."
        if lobby == nil && match == nil { leave() }
      }
    } catch {
      confirmed()
      capture(error)
    }
  }
  private func confirmed() {
    timer?.cancel()
    connecting = false
    sending = false
  }
  private func watch() {
    timer?.cancel()
    timer = Task { [weak self] in
      try? await Task.sleep(for: .seconds(15))
      guard !Task.isCancelled, let self else { return }
      self.sending = false
      self.connecting = false
      self.notice = "The table didn’t respond. Please reconnect."
      if self.destination == .home {
        self.start = nil
        self.closeSocket()
      } else {
        self.sync()
      }
    }
  }
  func roomAction(_ event: String, _ data: [String: Any] = [:]) {
    guard case .room(let code) = destination, connected else { return }
    var info = data
    info["roomId"] = code
    socket?.emit(event, info)
  }
  func move(_ event: String, _ data: [String: Any] = [:], lock: Bool = true) {
    guard let match, connected, !lock || !sending else { return }
    if lock {
      sending = true
      watch()
    }
    var info = data
    info["gameId"] = match.gameId
    socket?.emit(event, info)
  }
  func leave() {
    opening?.cancel()
    confirmed()
    if case .room(let code) = destination { socket?.emit("room:leave", ["roomId": code]) }
    if case .game(let id) = destination { socket?.emit("game:leave", ["gameId": id]) }
    destination = .home
    match = nil
    lobby = nil
    start = nil
    nextFriend = nil
    readyOnJoin = false
    ticket = nil
    notes = []
    invitesSent = []
    unread = 0
    chatOpen = false
    chatLoaded = nil
    closeSocket()
  }
  private func closeSocket() {
    socket?.removeAllHandlers()
    manager?.disconnect()
    manager = nil
    connected = false
  }

  private func merge(_ incoming: [Note]) {
    var all = Dictionary(uniqueKeysWithValues: notes.map { ($0.id, $0) })
    for item in incoming { all[item.id] = item }
    notes = Array(all.values.sorted { $0.timestamp < $1.timestamp }.suffix(60))
  }
  func loadChat(_ id: String) {
    chatLoaded = id
    socket?.emitWithAck("chat:history", ["gameId": id]).timingOut(after: 8) {
      [weak self] response in
      guard let self, self.match?.gameId == id, let list = response.first as? [Any],
        let data = try? JSONSerialization.data(withJSONObject: list),
        let decoded = try? JSONDecoder().decode([Note].self, from: data)
      else { return }
      self.merge(decoded)
    }
  }
  func sendNote(text: String = "", audio: Data? = nil, done: @escaping (Bool) -> Void) {
    guard let id = match?.gameId, let socket, connected else {
      done(false)
      return
    }
    var data: [String: Any] = ["gameId": id, "text": text]
    if let audio { data["audio"] = audio }
    socket.emitWithAck("chat:send", data).timingOut(after: 8) { [weak self] result in
      if let message = result.first as? String {
        self?.notice = message == "NO ACK" ? "Check the chat before resending." : message
        done(false)
      } else {
        done(true)
      }
    }
  }
  func listen(_ note: Note, done: @escaping (Data) -> Void) {
    socket?.emitWithAck("chat:voice", ["gameId": note.gameId, "id": note.id]).timingOut(after: 8) {
      [weak self] result in
      if let data = result.first as? Data {
        done(data)
      } else {
        self?.notice = "Voice note expired or unavailable."
      }
    }
  }
}
