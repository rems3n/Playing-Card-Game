import {
  AIDifficulty,
  Suit,
  auctionTeamCount,
  type Card,
  type PlayedCard,
  type VisibleGameState,
} from "@card-game/shared-types";
import type { AIPlayer } from "../AIPlayer.js";
import {
  beats,
  bidAI,
  keepAI,
  playAI,
  pow,
  tr,
  trumpAI,
  type Position,
} from "./policy.js";

const suits = [Suit.Clubs, Suit.Diamonds, Suit.Hearts, Suit.Spades];
const id = (card: Card) => suits.indexOf(card.suit) * 13 + card.rank - 2;
const play = (p: PlayedCard) => ({ i: p.seatIndex, c: id(p.card) });
const levels: Record<AIDifficulty, number> = {
  beginner: 5,
  novice: 6,
  intermediate: 7,
  advanced: 7,
  expert: 8,
  master: 9,
};

// The seat's own discards are supplied separately and never go over the wire.
// playedCards already includes currentTrick. The live high-trump marker in
// the engine updates at trick resolution, so count the current trick here too.
function position(
  s: VisibleGameState,
  phase: Position["phase"],
  discarded: Card[] = [],
): Position {
  const n = s.players.length,
    m = auctionTeamCount(n, s.config.teamCount);
  const active = s.players
    .map((p) => p.seatIndex)
    .filter((i) => !s.playoffTeams || s.playoffTeams.includes(i % m));
  const bids = s.bids ?? Array<number | null>(n).fill(null);
  const bid = s.contract ?? Math.max(0, ...bids.map((b) => b ?? 0));
  const owner = s.declarerSeat ?? (bid > 0 ? bids.indexOf(bid) : -1);
  const points = Array<number>(m).fill(0);
  for (const p of s.players) points[p.seatIndex % m] += p.tricksWon * 5;
  const t = s.trumpSuit ? suits.indexOf(s.trumpSuit) : -1;
  const trick = s.currentTrick.map(play),
    history = (s.playedCards ?? []).map(play);
  let high = -1,
    highSeat = -1,
    top = -1,
    winning = -1;
  if (t >= 0) {
    for (const { i, c } of history)
      if (tr(c, t) && (high < 0 || pow[t][c] > pow[t][high])) {
        high = c;
        highSeat = i;
      }
    for (const { i, c } of trick)
      if (top < 0 || beats(c, top, t)) {
        top = c;
        winning = i;
      }
  }
  return {
    i: s.mySeat,
    n,
    m,
    active,
    hand: s.myHand.map(id),
    dead: discarded.map(id),
    owner,
    bid,
    bids,
    dealer: s.dealerSeat ?? 0,
    scores: s.scores.slice(0, m),
    t,
    min: s.minKeep ?? Math.max(1, active.length - 4),
    points,
    high,
    highSeat,
    trick,
    history,
    winning,
    top,
    phase,
  };
}

export class AuctionBot implements AIPlayer {
  readonly difficulty: AIDifficulty;
  readonly displayName: string;
  private readonly level: number;
  constructor(difficulty: AIDifficulty, name: string) {
    this.difficulty = difficulty;
    this.displayName = name;
    this.level = levels[difficulty];
  }
  chooseBid(s: VisibleGameState) {
    const legal = s.legalBids!;
    const bid = bidAI(position(s, "bid"), this.level);
    const choice = legal.includes(bid) ? bid : legal[0];
    return choice < 0 ? ("pass" as const) : choice;
  }
  chooseTrump(s: VisibleGameState) {
    return suits[trumpAI(position(s, "trump"), this.level)];
  }
  chooseKeep(s: VisibleGameState) {
    const selected = keepAI(position(s, "keep"), this.level);
    return s.myHand.filter((c) => selected.includes(id(c)));
  }
  chooseCard(s: VisibleGameState, discarded: Card[] = []) {
    if (s.legalMoves.length === 1) return s.legalMoves[0];
    const chosen = playAI(position(s, "play", discarded), this.level);
    return s.legalMoves.find((c) => id(c) === chosen) ?? s.legalMoves[0];
  }
  choosePassCards(): Card[] {
    return [];
  }
}
