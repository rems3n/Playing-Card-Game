// ── Card primitives ──

export enum Suit {
  Clubs = "C",
  Diamonds = "D",
  Hearts = "H",
  Spades = "S",
}

export enum Rank {
  Two = 2,
  Three = 3,
  Four = 4,
  Five = 5,
  Six = 6,
  Seven = 7,
  Eight = 8,
  Nine = 9,
  Ten = 10,
  Jack = 11,
  Queen = 12,
  King = 13,
  Ace = 14,
}

export interface Card {
  suit: Suit;
  rank: Rank;
}

// ── Game types ──

export enum GameType {
  Bridge = "bridge",
  Backgammon = "backgammon",
  Hearts = "hearts",
  Spades = "spades",
  FortyFives = "forty-fives",
  Rummy = "rummy",
  SevenSix = "seven-six",
}

export enum GamePhase {
  Waiting = "waiting",
  Dealing = "dealing",
  Passing = "passing",
  Bidding = "bidding",
  Drawing = "drawing",
  Playing = "playing",
  TrickResolution = "trick_resolution",
  RoundScoring = "round_scoring",
  GameOver = "game_over",
}

export enum GameStatus {
  Waiting = "waiting",
  Active = "active",
  Completed = "completed",
  Abandoned = "abandoned",
}

// ── Player ──

export interface PlayerState {
  seatIndex: number;
  userId: string | null; // null for AI
  displayName: string;
  hand: Card[];
  tricksWon: number;
  score: number;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  isConnected: boolean;
}

export enum AIDifficulty {
  Beginner = "beginner",
  Novice = "novice",
  Intermediate = "intermediate",
  Advanced = "advanced",
  Expert = "expert",
  Master = "master",
}

export function validBotLevel(game: GameType, target: number, difficulty: AIDifficulty) {
  if (!Object.values(AIDifficulty).includes(difficulty)) return false;
  if (difficulty === AIDifficulty.Novice || difficulty === AIDifficulty.Master)
    return game === GameType.FortyFives && target === 120;
  return true;
}

// ── Trick ──

export interface PlayedCard {
  seatIndex: number;
  card: Card;
}

export interface TrickResult {
  winningSeat: number;
  cards: PlayedCard[];
  points: number;
}

/** Completed public trick, retained for review even after the next deal. */
export interface CompletedTrick extends TrickResult {
  sequence: number;
  roundNumber: number;
  trickNumber: number;
}

// ── Game state ──

/** Seats opposite one another are partners. Saved two-team tables retain their format. */
export function auctionTeamCount(seats: number, saved?: number): number {
  if (seats % 2 && seats >= 3) return seats;
  return seats === 6 && saved !== 2 ? 3 : 2;
}

export interface GameConfig {
  tutorial?: boolean;
  gameType: GameType;
  maxPlayers: number;
  targetScore: number;
  /** Auction 45s stores the partnership format alongside scores for replays. */
  teamCount?: number;
  aiDifficulty?: AIDifficulty;
}

export interface BridgeState {
  calls: {seat:number; bid:number; label:string}[];
  vulnerable: boolean[];
  bid: number;
  bidder: number;
  factor: number;
  contract: string;
  declarer?: number;
  dummy?: number;
}
export interface Guide {
  auctionRanks?: Record<Suit, { trump: string[]; plain: string[] }>;
  title:string; rules:string[]; ranks:string[]; trump:string[];
  tip:string; moves:{label:string;why:string}[];
  quiz:{question:string;choices:string[];answer:number;why:string};
}
export interface AuctionProgress {
  bridge?: BridgeState;
  pausedBy?: number;
  playoffTeams?: number[];
  auctionStats?: { tricks: number; high: number; contracts: number; made: number }[];
}

export interface GameState extends AuctionProgress {
  gameId: string;
  gameType: GameType;
  phase: GamePhase;
  config: GameConfig;
  players: PlayerState[];
  currentTrick: PlayedCard[];
  currentPlayerSeat: number;
  leadSeat: number;
  roundNumber: number;
  trickNumber: number;
  heartsBroken: boolean;
  passDirection?: PassDirection;
  scores: number[]; // cumulative scores per seat
  roundScores: number[]; // current round scores per seat
  trumpSuit?: Suit;
  bids?: (number | null)[]; // per seat, null = hasn't bid yet
  /** Every card played this hand, in order. Public: everyone saw them go. */
  playedCards?: PlayedCard[];
  // Rummy-specific
  drawPile?: Card[];
  discardPile?: Card[];
  melds?: Card[][][]; // [seat][meldIndex][cards]
  rummyPhase?: "draw" | "discard";
  // Seven-Six-specific
  trumpCard?: Card; // face-up card that determines trump
  dealerSeat?: number; // who is dealing this round
  handSize?: number; // cards per player this round
  totalRounds?: number; // total rounds in the game
}

/** What a specific player can see (hides opponents' hands) */
export interface BoardMove { from: number; to: number; die: number }
export interface BoardAction {
  revision: number;
  kind: "roll" | "move" | "undo" | "end";
  move?: BoardMove;
}
export interface BackgammonState {
  points: number[];
  bar: number[];
  off: number[];
  roll: number[];
  remaining: number[];
  moves: BoardMove[];
  revision: number;
  canUndo: boolean;
  last: string;
}
export interface VisibleGameState extends AuctionProgress {
  suggestedCard?: Card;
  guide?: Guide;
  dummyHand?: Card[];
  controller?: number;
  backgammon?: BackgammonState;
  gameId: string;
  gameType: GameType;
  phase: GamePhase;
  config: GameConfig;
  players: VisiblePlayerState[];
  currentTrick: PlayedCard[];
  currentPlayerSeat: number;
  leadSeat: number;
  roundNumber: number;
  trickNumber: number;
  heartsBroken: boolean;
  passDirection?: PassDirection;
  scores: number[];
  roundScores: number[];
  trumpSuit?: Suit;
  bids?: (number | null)[];
  /** Every card played this hand, in order. What a careful player remembers. */
  playedCards?: PlayedCard[];
  /** Hearts: this seat has handed in its pass and waits for the others. */
  passed?: boolean;
  myHand: Card[];
  mySeat: number;
  legalMoves: Card[];
  lastTrick?: CompletedTrick;
  /** Shared table preference, persisted for this game only. */
  autoDeal?: boolean;
  // Bidding options are supplied by the authoritative engine.
  legalTrumpCalls?: Array<Suit | "pass">;
  keptSeats?: number[];
  myKeep?: Card[];
  kitty?: Card[];
  minKeep?: number;
  winnerSeat?: number;
  highTrumpSeat?: number;
  highTrumpCard?: Card;
  rematchSeats?: number[];
  nextGameId?: string;
  replaceAfter?: Record<number, number>;
  serverTime?: number;
  // Forty-Fives: the auction, and who won it.
  legalBids?: number[];
  declarerSeat?: number;
  contract?: number;
  // Rummy-specific (visible to all)
  /** Where a card in this hand could be laid off on a meld on the table. */
  legalLayOffs?: Array<{ card: Card; ownerSeat: number; meldIndex: number }>;
  drawPileCount?: number;
  discardTop?: Card | null;
  melds?: Card[][][]; // all players' melds
  rummyPhase?: "draw" | "discard";
  // Seven-Six-specific (visible to all)
  trumpCard?: Card;
  dealerSeat?: number;
  handSize?: number;
  totalRounds?: number;
}

export interface VisiblePlayerState {
  seatIndex: number;
  displayName: string;
  cardCount: number;
  tricksWon: number;
  score: number;
  isAI: boolean;
  isConnected: boolean;
}

// ── Hearts-specific ──

export enum PassDirection {
  Left = "left",
  Right = "right",
  Across = "across",
  Keep = "keep",
}

// ── Game events (for event sourcing) ──

export enum GameEventType {
  BoardAction = "board_action",
  GameCreated = "game_created",
  PlayerJoined = "player_joined",
  DealStarted = "deal_started",
  CardsDealt = "cards_dealt",
  PassCards = "pass_cards",
  CardsKept = "cards_kept",
  BidPlaced = "bid_placed",
  CardPlayed = "card_played",
  TrickCompleted = "trick_completed",
  RoundEnded = "round_ended",
  GameEnded = "game_ended",
}

export interface GameEvent {
  type: GameEventType;
  seatIndex?: number;
  payload: Record<string, unknown>;
  timestamp: number;
  sequenceNum: number;
}

// ── Rating ──

export interface RatingInfo {
  rating: number;
  ratingDeviation: number;
  volatility: number;
  gamesPlayed: number;
}

export interface RatingChange {
  userId: string;
  gameType: GameType;
  before: number;
  after: number;
  change: number;
}
