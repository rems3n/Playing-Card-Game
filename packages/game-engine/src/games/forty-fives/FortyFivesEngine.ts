import {
  GameEventType,
  auctionTeamCount,
  GamePhase,
  GameType,
  Rank,
  Suit,
  type Card,
  type GameConfig,
  type GameState,
  type PlayerState,
  type PlayedCard,
  type TrickResult,
  type VisibleGameState,
} from "@card-game/shared-types";
import { GameEngine } from "../../core/GameEngine.js";
import { StateMachine, type PhaseTransition } from "../../core/StateMachine.js";
import { cardInArray, sortCards } from "../../core/Card.js";
import { createStandardDeck, dealCards, shuffleDeck } from "../../core/Deck.js";
import { effectiveSuit, isTopTrump, isTrump, strength } from "./ranking.js";

/** A pass, stored in the bids array where a number would otherwise go. */
export const PASS = -1;
export const LEGAL_BIDS = [15, 20, 25, 30] as const;
export const HAND_SIZE = 5;
export const TRICK_POINTS = 5;
/** To whoever played the highest trump in the hand. */
export const HIGH_TRUMP_BONUS = 5;
export const TARGET_SCORE = 45;
/** Odd tables play cut-throat in Auction to 120. */
export const SEATS = [2, 3, 4, 5, 6, 7] as const;

/**
 * Auction Forty-Fives.
 *
 * Deal five each, bid in fives from 15 to 30, and the highest bidder names
 * trump and leads. Each trick is worth 5 and the highest trump played is worth
 * another 5, so 30 points are on the table. A side that bid and fell short
 * loses its bid instead of scoring. New 120-point tables draw after the auction.
 *
 * docs/FORTY-FIVES.md records the ranking and the variants this does not play.
 */
export class FortyFivesEngine extends GameEngine {
  // Keep old 45-point snapshots playable without changing their rules mid-game.
  private get auction120() {
    return this.state.config.targetScore === 120;
  }
  private stock: Card[] = [];
  private kitty: Card[] = [];
  private keeps: Record<number, Card[]> = {};
  // Private bot memory. Do not put it in public state, events or trick recaps.
  private botDiscards: Record<number, Card[]> = {};
  getBotDiscards(seat: number): Card[] {
    return [...(this.botDiscards[seat] ?? [])];
  }
  private get minKeep() {
    return Math.max(1, this.getActivePlayers().length - 4);
  }
  private dealerSeat = 0;
  /** Seat that won the auction; -1 until the bidding ends. */
  private declarer = -1;
  private contract = 0;
  /** Store the actual play so the bonus and the recap always identify the same card. */
  private highTrump?: PlayedCard;

  constructor(gameId: string, config?: Partial<GameConfig>) {
    const seats = config?.maxPlayers ?? 4;
    if ((seats % 2 && config?.targetScore !== 120) || !SEATS.includes(seats as (typeof SEATS)[number]))
      throw new Error("Choose 2, 4 or 6 players, or 3, 5 or 7 for cut-throat to 120");
    super(gameId, {
      ...config,
      gameType: GameType.FortyFives,
      // A caller may choose the target, never the table size validated above.
      maxPlayers: seats,
      teamCount: auctionTeamCount(seats),
      targetScore: config?.targetScore ?? TARGET_SCORE,
    });
  }

  protected createInitialState(gameId: string, config: GameConfig): GameState {
    const players: PlayerState[] = [];
    for (let i = 0; i < config.maxPlayers; i++)
      players.push({
        seatIndex: i,
        userId: null,
        displayName: `Player ${i + 1}`,
        hand: [],
        tricksWon: 0,
        score: 0,
        isAI: true,
        isConnected: true,
      });
    return {
      gameId,
      gameType: GameType.FortyFives,
      phase: GamePhase.Waiting,
      config,
      players,
      currentTrick: [],
      currentPlayerSeat: 0,
      leadSeat: 0,
      roundNumber: 0,
      trickNumber: 0,
      heartsBroken: false,
      scores: new Array(config.maxPlayers).fill(0),
      roundScores: new Array(config.maxPlayers).fill(0),
      bids: new Array(config.maxPlayers).fill(null),
    };
  }

  protected createStateMachine(): StateMachine {
    const transitions: PhaseTransition[] = [
      { from: GamePhase.Waiting, to: GamePhase.Dealing },
      { from: GamePhase.Dealing, to: GamePhase.Bidding },
      { from: GamePhase.Bidding, to: GamePhase.Playing },
      { from: GamePhase.Bidding, to: GamePhase.Drawing },
      { from: GamePhase.Drawing, to: GamePhase.Playing },
      { from: GamePhase.Playing, to: GamePhase.TrickResolution },
      { from: GamePhase.TrickResolution, to: GamePhase.Playing },
      { from: GamePhase.TrickResolution, to: GamePhase.RoundScoring },
      { from: GamePhase.RoundScoring, to: GamePhase.Dealing },
      { from: GamePhase.RoundScoring, to: GamePhase.GameOver },
    ];
    return new StateMachine(GamePhase.Waiting, transitions);
  }

  // ── Teams ──

  /** Six seats pair 0/3, 1/4 and 2/5. Two seats play head-to-head. */
  teamOf(seatIndex: number): number {
    return seatIndex % (this.state.config.teamCount ?? 2);
  }
  private teamSeats(team: number): number[] {
    return this.state.players
      .map((p) => p.seatIndex)
      .filter((seat) => this.teamOf(seat) === team);
  }
  private teams(): number[] {
    return Array.from({length: this.state.config.teamCount ?? 2}, (_, i) => i);
  }

  protected getActivePlayers(): PlayerState[] {
    const sides = this.state.playoffTeams;
    return this.state.players.filter(p => !sides || sides.includes(this.teamOf(p.seatIndex)));
  }

  setPlayer(
    seatIndex: number,
    userId: string | null,
    displayName: string,
    isAI: boolean,
  ): void {
    const player = this.state.players[seatIndex];
    if (!player) throw new Error("No such seat");
    Object.assign(player, { userId, displayName, isAI });
    if (this.auction120 && isAI) player.aiDifficulty = this.state.config.aiDifficulty;
  }

  startGame(): void {
    this.dealerSeat = Math.floor(Math.random() * this.state.players.length);
    this.deal();
  }

  // ── Dealing ──

  deal(): void {
    this.setPhase(GamePhase.Dealing);
    const seats = this.state.players.length;
    this.state.roundScores = new Array(seats).fill(0);
    this.state.bids = new Array(seats).fill(null);
    this.state.trumpSuit = undefined;
    this.state.playedCards = [];
    this.declarer = -1;
    this.contract = 0;
    this.highTrump = undefined;
    this.state.dealerSeat = this.dealerSeat;

    const deck = shuffleDeck(createStandardDeck());
    const active = this.getActivePlayers();
    const hands = dealCards(deck, active.length, HAND_SIZE);
    this.keeps = {};
    this.botDiscards = {};
    const dealt = active.length * HAND_SIZE;
    this.kitty = this.auction120 ? deck.slice(dealt, dealt + 3) : [];
    this.stock = this.auction120 ? deck.slice(dealt + 3) : [];
    for (const player of this.state.players) {
      const index = active.indexOf(player);
      player.hand = index < 0 ? [] : sortCards(hands[index]);
      player.tricksWon = 0;
      if (index < 0) this.state.bids[player.seatIndex] = PASS;
    }
    this.state.currentPlayerSeat = this.dealerSeat;
    this.advanceToNextPlayer();
    this.addEvent(GameEventType.CardsDealt, undefined, { handSize: HAND_SIZE });
    this.setPhase(GamePhase.Bidding);
  }

  // ── The auction ──

  private highestBid(): number {
    return (this.state.bids ?? []).reduce<number>(
      (best, bid) => (typeof bid === "number" && bid > best ? bid : best),
      0,
    );
  }
  private everyoneElsePassed(): boolean {
    return (this.state.bids ?? []).every(
      (bid, seat) => seat === this.dealerSeat || bid !== null,
    );
  }

  /**
   * What this seat may bid now. A bid must beat the standing one, except that
   * in older games the dealer may hold it at the same level, and if it comes round to the
   * dealer with nobody having bid, the dealer must take the minimum.
   */
  getLegalBids(seatIndex: number): number[] {
    if (this.state.phase !== GamePhase.Bidding) return [];
    // Once the auction is won there is nothing left to bid; the winner names
    // trump next. Without this the dealer could keep bidding after holding.
    if (this.declarer >= 0) return [];
    if (seatIndex !== this.state.currentPlayerSeat) return [];
    const standing = this.highestBid();
    const isDealer = seatIndex === this.dealerSeat;
    if (
      this.auction120 &&
      isDealer &&
      standing === 0 &&
      this.everyoneElsePassed()
    )
      return [15];
    const bids = LEGAL_BIDS.filter((bid) =>
      isDealer && !this.auction120 ? bid >= standing : bid > standing,
    );
    // The dealer cannot pass a hand out; everyone else may pass.
    const stuck = isDealer && standing === 0 && this.everyoneElsePassed();
    return stuck ? [...bids] : [...bids, PASS];
  }

  placeBid(seatIndex: number, bid: number): void {
    if (this.state.phase !== GamePhase.Bidding)
      throw new Error("Not in bidding phase");
    if (this.declarer >= 0) throw new Error("The auction is over");
    if (seatIndex !== this.state.currentPlayerSeat)
      throw new Error("Not your turn to bid");
    if (!Number.isInteger(bid) || !this.getLegalBids(seatIndex).includes(bid))
      throw new Error(
        `Bid ${LEGAL_BIDS.filter((b) => b > this.highestBid()).join(", ")} or pass`,
      );
    this.state.bids![seatIndex] = bid;
    this.addEvent(GameEventType.BidPlaced, seatIndex, { bid });

    if (seatIndex === this.dealerSeat) {
      this.closeAuction();
      return;
    }
    this.advanceToNextPlayer();
  }

  private closeAuction(): void {
    const bids = this.state.bids!;
    let best = -1;
    for (let seat = 0; seat < bids.length; seat++) {
      const bid = bids[seat];
      if (typeof bid !== "number" || bid === PASS) continue;
      const standing = best < 0 ? -1 : (bids[best] as number);
      // Only the dealer may match a standing bid, so a tie means they held it.
      if (bid > standing || (bid === standing && seat === this.dealerSeat))
        best = seat;
    }
    this.declarer = best;
    this.contract = bids[best] as number;
    // The auction is over; the declarer names trump before anyone leads.
    this.state.currentPlayerSeat = this.declarer;
  }

  /** Suits the declarer may name. Only they may name one, and they must. */
  getLegalTrumpCalls(seatIndex: number): Array<Suit | "pass"> {
    if (this.state.phase !== GamePhase.Bidding) return [];
    if (this.declarer < 0 || seatIndex !== this.declarer) return [];
    if (this.state.trumpSuit) return [];
    return [Suit.Hearts, Suit.Diamonds, Suit.Clubs, Suit.Spades];
  }

  callTrump(seatIndex: number, suit: Suit | "pass"): void {
    if (this.state.phase !== GamePhase.Bidding)
      throw new Error("Not in bidding phase");
    if (this.declarer < 0) throw new Error("The auction is not over");
    if (seatIndex !== this.declarer)
      throw new Error("Only the winning bidder names trump");
    if (!this.getLegalTrumpCalls(seatIndex).includes(suit))
      throw new Error("Name a suit for trump");
    this.state.trumpSuit = suit as Suit;
    this.addEvent(GameEventType.BidPlaced, seatIndex, { trump: suit });
    if (this.auction120) {
      this.state.players[seatIndex].hand.push(...this.kitty);
      this.setPhase(GamePhase.Drawing);
    } else this.beginPlaying();
  }

  keep(seat: number, cards: Card[], round: number) {
    const state = this.state,
      player = state.players[seat];
    if (
      !player || !this.getActivePlayers().includes(player) ||
      state.phase !== GamePhase.Drawing ||
      round !== state.roundNumber ||
      this.keeps[seat]
    )
      throw Error("This draw is closed.");
    if (
      !Array.isArray(cards) ||
      cards.length < this.minKeep ||
      cards.length > 5
    )
      throw Error("Choose " + this.minKeep + " to 5 cards to keep.");
    const kept = player.hand.filter((c) =>
      cards.some((k) => k?.rank === c.rank && k.suit === c.suit),
    );
    if (kept.length !== cards.length)
      throw Error("Choose distinct cards from your own hand.");
    this.keeps[seat] = kept;
    this.addEvent(GameEventType.CardsKept, seat, {});
    if (Object.keys(this.keeps).length !== this.getActivePlayers().length) return;
    for (let i = 1; i <= state.players.length; i++) {
      const p = state.players[(this.dealerSeat + i) % state.players.length],
        chosen = this.keeps[p.seatIndex];
      if (!chosen) continue;
      if (p.isAI)
        this.botDiscards[p.seatIndex] = p.hand.filter(c => !cardInArray(c, chosen));
      p.hand = sortCards([
        ...chosen,
        ...this.stock.splice(0, 5 - chosen.length),
      ]);
    }
    this.stock = [];
    this.kitty = [];
    this.keeps = {};
    this.beginPlaying();
  }

  private beginPlaying(): void {
    this.state.currentPlayerSeat = this.declarer;
    this.state.leadSeat = this.declarer;
    this.state.trickNumber = 0;
    this.state.currentTrick = [];
    this.setPhase(GamePhase.Playing);
  }

  // ── Move validation ──

  /**
   * Follow the led suit when you hold it, with the reneging exception: when a
   * trump is led you may hold back one of the top three trumps, but only if it
   * outranks the card led. Anything you may not hold back must be played.
   */
  isLegalMove(seatIndex: number, card: Card): boolean {
    const hand = this.state.players[seatIndex].hand;
    if (!cardInArray(card, hand)) return false;
    const trick = this.state.currentTrick;
    if (trick.length === 0) return true;
    const trump = this.state.trumpSuit;
    if (!trump) return true;

    const led = trick[0].card;
    const ledSuit = effectiveSuit(led, trump);
    const followers = hand.filter((c) => effectiveSuit(c, trump) === ledSuit);
    if (!followers.length) return true;
    if (effectiveSuit(card, trump) === ledSuit) return true;

    // Playing off-suit while holding the led suit is only allowed when every
    // card of that suit still in hand is a top trump the player may renege.
    if (ledSuit !== trump) return this.auction120 && isTrump(card, trump);
    const ledStrength = strength(led, trump, this.auction120);
    return followers.every(
      (c) =>
        isTopTrump(c, trump) &&
        strength(c, trump, this.auction120) > ledStrength,
    );
  }

  getLegalMoves(seatIndex: number): Card[] {
    if (this.state.phase !== GamePhase.Playing) return [];
    if (seatIndex !== this.state.currentPlayerSeat) return [];
    return this.state.players[seatIndex].hand.filter((card) =>
      this.isLegalMove(seatIndex, card),
    );
  }

  // ── Tricks ──

  private trackHighTrump(plays: PlayedCard[], trump: Suit): void {
    for (const play of plays) {
      if (!isTrump(play.card, trump)) continue;
      if (
        !this.highTrump ||
        strength(play.card, trump, this.auction120) >
          strength(this.highTrump.card, trump, this.auction120)
      ) {
        this.highTrump = play;
      }
    }
  }

  resolveTrick(): TrickResult {
    const trick = this.state.currentTrick;
    const trump = this.state.trumpSuit!;
    const ledSuit = effectiveSuit(trick[0].card, trump);
    let winner = trick[0];
    for (const play of trick) {
      const suit = effectiveSuit(play.card, trump);
      // Only trump and the led suit can win; trump always beats the led suit.
      if (suit !== trump && suit !== ledSuit) continue;
      const bestSuit = effectiveSuit(winner.card, trump);
      if (suit === trump && bestSuit !== trump) {
        winner = play;
        continue;
      }
      if (
        suit === bestSuit &&
        strength(play.card, trump, this.auction120) >
          strength(winner.card, trump, this.auction120)
      )
        winner = play;
    }
    // The highest trump played all hand is worth five at the end of it.
    this.trackHighTrump(trick, trump);
    return {
      winningSeat: winner.seatIndex,
      cards: [...trick],
      points: TRICK_POINTS,
    };
  }

  // ── Scoring ──

  calculateRoundScores(): number[] {
    const seats = this.state.players.length;
    const scores = new Array(seats).fill(0);
    const taken = this.teams().map(() => 0);
    for (const player of this.state.players)
      taken[this.teamOf(player.seatIndex)] += player.tricksWon * TRICK_POINTS;
    if (this.highTrump)
      taken[this.teamOf(this.highTrump.seatIndex)] += HIGH_TRUMP_BONUS;

    const declaringTeam = this.teamOf(this.declarer);
    for (const team of this.teams()) {
      const made = taken[team];
      // A side that bid and fell short loses its bid instead of scoring.
      const points =
        team === declaringTeam && made < this.contract ? -this.contract : made;
      for (const seat of this.teamSeats(team)) scores[seat] = points;
    }
    return scores;
  }

  private leaders(scores: number[], delta = this.state.roundScores): number[] {
    const sides = this.state.playoffTeams ?? this.teams();
    const bidder = this.teamOf(this.declarer);
    if (sides.includes(bidder) && delta[bidder] >= 0 && scores[bidder] >= this.state.config.targetScore) return [bidder];
    const high = Math.max(...sides.map(t => scores[t]));
    return sides.filter(t => scores[t] === high);
  }

  protected endRound(): void {
    const s = this.state;
    const delta = this.calculateRoundScores();
    const stats = s.auctionStats ??= s.players.map(() => ({ tricks: 0, high: 0, contracts: 0, made: 0 }));
    for (const p of this.getActivePlayers()) {
      const i = p.seatIndex, row = stats[i];
      row.tricks += p.tricksWon;
      if (i === this.highTrump?.seatIndex) row.high++;
      if (i === this.declarer) {
        row.contracts++;
        if (delta[i] > 0) row.made++;
      }
    }
    const totals = s.scores.map((score, i) => score + delta[i]);
    const tied = this.leaders(totals, delta);
    if (this.auction120 && tied.length > 1 && totals[tied[0]] >= s.config.targetScore)
      s.playoffTeams = tied;
    super.endRound();
  }

  isGameOver(): boolean {
    const leaders = this.leaders(this.state.scores);
    return (!this.auction120 || leaders.length === 1) &&
      this.state.scores[leaders[0]] >= this.state.config.targetScore;
  }

  getWinnerSeat(): number {
    const leaders = this.leaders(this.state.scores);
    return this.auction120 && leaders.length > 1 ? -1 : leaders[0];
  }

  startNextRound(): void {
    if (this.state.phase !== GamePhase.RoundScoring)
      throw new Error("The hand is not ready for another deal");
    const active = this.getActivePlayers();
    this.dealerSeat = (active.find(p => p.seatIndex > this.dealerSeat) ?? active[0]).seatIndex;
    super.startNextRound();
  }

  // ── Visible state ──

  getVisibleState(seatIndex: number): VisibleGameState {
    const base = super.getVisibleState(seatIndex);
    return {
      ...base,
      playoffTeams: this.state.playoffTeams,
      auctionStats: this.state.auctionStats,
      ...(base.phase === GamePhase.Drawing
        ? {
            keptSeats: Object.keys(this.keeps).map(Number),
            myKeep: this.keeps[seatIndex],
            kitty: seatIndex === this.declarer ? this.kitty : undefined,
            minKeep: this.minKeep,
          }
        : {}),
      dealerSeat: this.dealerSeat,
      handSize: HAND_SIZE,
      winnerSeat:
        base.phase === GamePhase.GameOver ? this.getWinnerSeat() : undefined,
      highTrumpSeat: this.highTrump?.seatIndex,
      highTrumpCard: this.highTrump?.card,
      legalBids: this.getLegalBids(seatIndex),
      legalTrumpCalls: this.getLegalTrumpCalls(seatIndex),
      declarerSeat: this.declarer >= 0 ? this.declarer : undefined,
      contract: this.contract || undefined,
    };
  }

  // ── Persistence ──

  serialize(): Record<string, unknown> {
    return {
      ...super.serialize(),
      stock: this.stock,
      kitty: this.kitty,
      keeps: this.keeps,
      botDiscards: this.botDiscards,
      dealerSeat: this.dealerSeat,
      declarer: this.declarer,
      contract: this.contract,
      highTrump: this.highTrump,
    };
  }

  restore(data: Record<string, unknown>): void {
    super.restore(data);
    // Old active tables have already scored alternating teams. Keep that
    // grouping on reconnect, even when totals happen to be identical.
    this.state.config.teamCount ??= auctionTeamCount(this.state.players.length, 2);
    this.botDiscards = (data.botDiscards as Record<number, Card[]>) ?? {};
    this.stock = (data.stock as Card[]) ?? [];
    this.kitty = (data.kitty as Card[]) ?? [];
    this.keeps = (data.keeps as Record<number, Card[]>) ?? {};
    this.dealerSeat = (data.dealerSeat as number) ?? 0;
    this.declarer = (data.declarer as number) ?? -1;
    this.contract = (data.contract as number) ?? 0;
    this.highTrump = data.highTrump as PlayedCard | undefined;
    const { trumpSuit, phase, playedCards = [], currentTrick } = this.state;
    if (this.highTrump || !trumpSuit || !playedCards.length) return;
    // Older snapshots stored a ranking-dependent number. Keep the awarded
    // bonus for settled hands. For live hands only count completed tricks.
    if (phase === GamePhase.RoundScoring || phase === GamePhase.GameOver) {
      this.highTrump = playedCards.find(
        (play) =>
          play.seatIndex === data.highTrumpSeat &&
          strength(play.card, trumpSuit) === data.highTrumpStrength,
      );
    } else {
      this.trackHighTrump(
        playedCards.slice(0, playedCards.length - currentTrick.length),
        trumpSuit,
      );
    }
  }

  getDealerSeat(): number {
    return this.dealerSeat;
  }
  getDeclarerSeat(): number {
    return this.declarer;
  }
  getContract(): number {
    return this.contract;
  }
  getHighTrumpSeat(): number {
    return this.highTrump?.seatIndex ?? -1;
  }
}
