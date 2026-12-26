import Foundation

enum Game: String, CaseIterable, Codable, Identifiable {
  case auction = "forty-fives"
  case seven = "seven-six"
  case backgammon, bridge, hearts, spades, rummy
  var id: String { rawValue }
  var name: String {
    switch self {
    case .auction: return "Auction 45s"
    case .seven: return "Seven-Six"
    default: return rawValue.capitalized
    }
  }
  var seats: [Int] {
    switch self {
    case .backgammon: return [2]
    case .auction: return Array(2...7)
    case .seven: return Array(2...7)
    case .rummy: return Array(2...6)
    default: return [4]
    }
  }
  var goal: Int {
    switch self {
    case .backgammon: return 1
    case .auction: return 120
    case .seven, .bridge: return 0
    case .spades: return 500
    default: return 100
    }
  }
  var tagline: String {
    switch self {
    case .auction: return "Kitty & draw · First to 120"
    case .seven: return "7 cards down to 1 and back"
    case .bridge: return "Four deals · Duplicate scoring"
    case .hearts: return "Avoid hearts and the queen of spades"
    case .spades: return "Partner up · First to 500"
    case .rummy: return "Build sets and runs"
    case .backgammon: return "Race all 15 checkers home"
    }
  }
  var teams: Bool { self == .auction || self == .spades || self == .bridge }
}

enum Suit: String, Codable, CaseIterable {
  case hearts = "H"
  case diamonds = "D"
  case clubs = "C"
  case spades = "S"
  var symbol: String {
    switch self {
    case .hearts: return "♥"
    case .diamonds: return "♦"
    case .clubs: return "♣"
    case .spades: return "♠"
    }
  }
  var name: String { String(describing: self).capitalized }
  var red: Bool { self == .hearts || self == .diamonds }
}

struct Card: Codable, Hashable, Identifiable {
  let suit: Suit
  let rank: Int
  var id: String { face + suit.symbol }
  var face: String { [11: "J", 12: "Q", 13: "K", 14: "A"][rank] ?? String(rank) }
  var spoken: String {
    ([11: "Jack", 12: "Queen", 13: "King", 14: "Ace"][rank] ?? String(rank)) + " of " + suit.name
  }
  var payload: [String: Any] { ["rank": rank, "suit": suit.rawValue] }
}
struct Player: Decodable, Identifiable {
  let seatIndex: Int, displayName: String, cardCount: Int, tricksWon: Int, isAI: Bool,
    isConnected: Bool
  var id: Int { seatIndex }
}
struct Play: Decodable, Identifiable {
  let seatIndex: Int, card: Card
  var id: Int { seatIndex }
}
struct Trick: Decodable {
  let cards: [Play], winningSeat: Int, roundNumber: Int, trickNumber: Int, points: Int
}
struct LayOff: Decodable { let ownerSeat: Int, meldIndex: Int, card: Card }
struct TutorialGuide: Decodable {
  struct SuitRanks: Decodable { let trump, plain: [String] }
  let auctionRanks: [String: SuitRanks]?
  struct Move: Decodable { let label, why: String }
  struct Quiz: Decodable { let question: String, choices: [String], answer: Int, why: String }
  let title, tip: String
  let rules, ranks, trump: [String]
  let moves: [Move]
  let quiz: Quiz
}
struct BridgeState: Decodable {
  struct Call: Decodable { let seat, bid: Int, label: String }
  let calls: [Call], contract: String, vulnerable: [Bool]
  let declarer, dummy: Int?
  static func label(_ n: Int) -> String {
    if n <= 0 { return ["Pass", "Double", "Redouble"][safe: -n] ?? "Pass" }
    return String((n+4)/5) + ["♣","♦","♥","♠","NT"][(n-1)%5]
  }
}
struct Club: Decodable {
  struct Circle: Decodable, Identifiable { let id, title: String, code: String? }
  struct Standing: Decodable, Identifiable {
    let id, name: String, mine: Bool, played, wins: Int
  }
  struct Progress: Decodable { let game: Game, attempts, correct: Int }
  let groups: [Circle], standings: [Standing], progress: [Progress]
}
struct TableConfig: Decodable {
  let tutorial: Bool?
  let teamCount: Int?
}

struct AuctionStats: Decodable {
  let tricks, high, contracts, made: Int
}

enum AuctionTeams {
  static func count(_ seats: Int) -> Int { seats % 2 == 1 ? seats : seats == 6 ? 3 : 2 }
  static func letter(_ team: Int) -> String { ["A", "B", "C"][safe: team] ?? String(team + 1) }
}

struct CheckerMove: Decodable {
  let from, to, die: Int
}
struct CheckerBoard: Decodable {
  let points, bar, off, roll, remaining: [Int]
  let moves: [CheckerMove]
  let revision: Int
  let canUndo: Bool
  let last: String
}
struct Match: Decodable {
  let guide: TutorialGuide?, bridge: BridgeState?, dummyHand: [Card]?
  let controller, pausedBy: Int?
  let backgammon: CheckerBoard?
  let config: TableConfig?
  let gameId: String, gameType: Game, phase: String, players: [Player], mySeat: Int
  let myHand: [Card], legalMoves: [Card], currentTrick: [Play], currentPlayerSeat: Int
  let scores: [Int], roundScores: [Int], roundNumber: Int, trickNumber: Int
  let bids: [Int?]?, legalBids: [Int]?, legalTrumpCalls: [String]?, trumpSuit: Suit?,
    trumpCard: Card?
  let declarerSeat: Int?, contract: Int?, dealerSeat: Int?, handSize: Int?, totalRounds: Int?
  let suggestedCard: Card?, playoffTeams: [Int]?, auctionStats: [AuctionStats]?
  let highTrumpSeat: Int?, highTrumpCard: Card?, myKeep: [Card]?, minKeep: Int?, keptSeats: [Int]?
  let winnerSeat: Int?, lastTrick: Trick?, autoDeal: Bool?, rematchSeats: [Int]?,
    nextGameId: String?
  let replaceAfter: [String: Double]?, serverTime: Double?
  let passed: Bool?, passDirection: String?, heartsBroken: Bool?
  let drawPileCount: Int?, discardTop: Card?, rummyPhase: String?, melds: [[[Card]]]?,
    legalLayOffs: [LayOff]?
  var over: Bool { phase == "game_over" }
  var review: Bool { phase == "trick_resolution" }
  var ended: Bool { over || phase == "round_scoring" }
  var is45: Bool { gameType == .auction }
  var mine: Bool {
    if phase == "passing" { return passed != true }
    if phase == "drawing" { return isActive(mySeat) && myKeep == nil }
    return !ended && !review && mySeat == (controller ?? currentPlayerSeat)
      && ["bidding", "playing"].contains(phase)
  }
  var bidOptions: [Int] { legalBids ?? (gameType == .spades ? Array(0...13) : []) }
  var voted: Bool { rematchSeats?.contains(mySeat) == true }
  var actionKey: String {
    let position = [roundNumber, trickNumber, currentPlayerSeat, currentTrick.count, myHand.count]
      .map(String.init).joined(separator: "/")
    return [
      gameId, phase, String(pausedBy ?? -1), String(bridge?.calls.count ?? 0), position, rummyPhase ?? "", String(mine), String(voted),
      String(declarerSeat ?? -1), String(backgammon?.revision ?? -1),
    ].joined(separator: ":")
  }
  func name(_ i: Int) -> String { i == mySeat ? "You" : players[safe: i]?.displayName ?? "Player" }
  func isTrump(_ card: Card) -> Bool {
    trumpSuit != nil
      && (card.suit == trumpSuit || (is45 && card.rank == 14 && card.suit == .hearts))
  }
  func bid(_ i: Int) -> String {
    guard let value = bids?[safe: i] ?? nil else { return "–" }
    return value == -1 ? "Pass" : String(value)
  }
  func handPoints(_ i: Int) -> Int {
    if is45 { return (players[safe: i]?.tricksWon ?? 0) * 5 + (highTrumpSeat == i ? 5 : 0) }
    return roundScores[safe: i] ?? 0
  }
  var teamCount: Int {
    if !is45 || (players.count == 6 && config?.teamCount == 2) { return 2 }
    return AuctionTeams.count(players.count)
  }
  var solo: Bool { is45 && players.count % 2 == 1 }
  var paired: Bool { gameType.teams && teamCount < players.count }
  func isActive(_ seat: Int) -> Bool { playoffTeams?.contains(team(seat)) ?? true }
  var roster: String {
    if let playoffTeams {
      return (isActive(mySeat) ? "Playoff · " : "Watching playoff · ") +
        playoffTeams.map { sideName($0) }.joined(separator: " vs ")
    }
    if solo { return "Cut-throat · Each player scores separately" }
    guard paired else { return "" }
    let names = players.filter { team($0.id) == myTeam }.map { name($0.id) }
    return "Team " + AuctionTeams.letter(myTeam) + " · " + names.joined(separator: " + ")
  }
  func drawRank(_ card: Card) -> Int {
    if !isTrump(card) { return card.rank == 13 ? 20 : 21 }
    if card.suit == .hearts && card.rank == 14 { return 2 }
    let numbers = trumpSuit?.red == true ? [10,9,8,7,6,4,3,2] : [2,3,4,6,7,8,9,10]
    return ([5,11,0,14,13,12] + numbers).firstIndex(of: card.rank) ?? 19
  }
  func team(_ seat: Int) -> Int { seat % teamCount }
  var myTeam: Int { team(mySeat) }
  var sides: [Int] { (0..<teamCount).map { (myTeam + $0) % teamCount } }
  func sideName(_ side: Int) -> String {
    if players.count == 2 { return side == myTeam ? "You" : "Rival" }
    if solo { return name(side) }
    if paired { return (side == myTeam ? "Us " : "") + AuctionTeams.letter(side) }
    return side == myTeam ? "Us" : "Them"
  }
  func tableName(_ seat: Int) -> String {
    if !isActive(seat) { return "Out · " + name(seat) }
    return paired ? AuctionTeams.letter(team(seat)) + " · " + name(seat) : name(seat)
  }
  func teamPoints(_ side: Int) -> Int {
    players.filter { team($0.id) == side }.reduce(0) { $0 + handPoints($1.id) }
  }
  var cardsOnTable: [Play] { review ? (lastTrick?.cards ?? currentTrick) : currentTrick }
  var valid: Bool {
    players.indices.contains(mySeat) && gameType.seats.contains(players.count)
      && (gameType != .backgammon || (backgammon?.points.count == 25 && backgammon?.off.count == 2 && backgammon?.bar.count == 2))
      && players.enumerated().allSatisfy { $0.offset == $0.element.id }
  }
}

extension Collection {
  subscript(safe index: Index) -> Element? { indices.contains(index) ? self[index] : nil }
}

struct LobbySeat: Decodable, Identifiable {
  let seatIndex: Int, displayName: String, isHost: Bool, ready: Bool, connected: Bool?
  var id: Int { seatIndex }
}
struct Lobby: Decodable {
  let roomId: String, gameType: Game, mySeat: Int?, players: [LobbySeat], maxPlayers: Int
  var host: Bool { players.first(where: { $0.seatIndex == mySeat })?.isHost == true }
  var ready: Bool { players.first(where: { $0.seatIndex == mySeat })?.ready == true }
  var canStart: Bool {
    host && players.count >= 2 && players.allSatisfy { $0.ready && $0.connected != false }
  }
}
struct Note: Decodable, Identifiable {
  let id: String, gameId: String, seatIndex: Int, displayName: String, text: String,
    timestamp: Double, seconds: Int?
}
struct Session: Codable {
  let token: String, participantId: String, displayName: String, userId: String?
}
struct Contact: Decodable, Identifiable { let id: String, displayName: String, username: String? }
struct FriendRequest: Decodable, Identifiable {
  let friendshipId: String, from: Contact
  var id: String { friendshipId }
}
struct Invite: Decodable, Identifiable {
  let id: String, roomId: String, gameType: Game, from: Contact
}
struct Friends: Decodable {
  var friends: [Contact] = [], sent: [Contact] = [], requests: [FriendRequest] = [],
    invites: [Invite] = []
}
struct ResultSeat: Decodable, Identifiable {
  let seatPosition: Int, displayName: String, finalScore: Int
  var id: Int { seatPosition }
}
struct ResultRow: Decodable, Identifiable {
  let config: TableConfig?
  let id: String, gameType: Game, myScore: Int, mySeat: Int, players: [ResultSeat],
    completedAt: String?, winnerSeat: Int?, finalScores: [Int]
  var outcome: String {
    if winnerSeat == -1 { return "Tied" }
    if gameType.teams, let winner = winnerSeat, winner >= 0 {
      // Completed games without a format were played with alternating teams.
      let teams = gameType == .auction ? (config?.teamCount ?? 2) : 2
      guard teams > 0 else { return "Finished" }
      return winner % teams == mySeat % teams ? "Won" : "Finished"
    }
    let best = [.hearts, .rummy].contains(gameType) ? finalScores.min() : finalScores.max()
    guard myScore == best else { return "Finished" }
    return finalScores.filter { $0 == myScore }.count > 1 ? "Tied" : "Won"
  }
}
struct Profile: Decodable {
  struct Record: Decodable { let played, wins: Int }
  let username: String?, displayName: String
  let gameStats: [String: Record]?
}
