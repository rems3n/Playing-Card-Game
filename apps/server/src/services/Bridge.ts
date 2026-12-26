import {
  GameEngine,
  StateMachine,
  createStandardDeck,
  shuffleDeck,
  dealCards,
  sortCards,
  cardInArray,
} from "@card-game/game-engine";
import {
  GameType,
  GamePhase as P,
  GameEventType as E,
  Suit,
  type GameConfig,
  type GameState,
  type Card,
  type VisibleGameState,
} from "@card-game/shared-types";

// Contracts 1..35 in ascending auction order. Pass, double, redouble are 0, -1, -2.
const strains = [
  Suit.Clubs,
  Suit.Diamonds,
  Suit.Hearts,
  Suit.Spades,
  undefined,
];
const level = (bid: number) => Math.ceil(bid / 5);
const strain = (bid: number) => (bid - 1) % 5;
export function callName(bid: number) {
  return bid === 0
    ? "Pass"
    : bid === -1
      ? "Double"
      : bid === -2
        ? "Redouble"
        : level(bid) + ["♣", "♦", "♥", "♠", "NT"][strain(bid)];
}
// Signed from declarer's perspective. Duplicate scoring, no carry of part scores.
export function bridgeScore(
  bid: number,
  x: number,
  vul: boolean,
  tricks: number,
) {
  if (!bid) return 0;
  const n = level(bid),
    delta = tricks - 6 - n,
    unit = strain(bid) < 2 ? 20 : 30;
  if (delta < 0) {
    const down = -delta;
    if (x === 1) return -down * (vul ? 100 : 50);
    const loss = vul
      ? 200 + (down - 1) * 300
      : 100 + Math.min(2, down - 1) * 200 + Math.max(0, down - 3) * 300;
    return (-loss * x) / 2;
  }
  const contract = (unit * n + (strain(bid) === 4 ? 10 : 0)) * x;
  const bonus = contract >= 100 ? (vul ? 500 : 300) : 50;
  const slam = n === 7 ? (vul ? 1500 : 1000) : n === 6 ? (vul ? 750 : 500) : 0;
  return (
    contract +
    bonus +
    slam +
    25 * (x === 1 ? 0 : x) +
    delta * (x === 1 ? unit : x * (vul ? 100 : 50))
  );
}

export class Bridge extends GameEngine {
  constructor(id: string, config?: Partial<GameConfig>) {
    super(id, {
      ...config,
      gameType: GameType.Bridge,
      maxPlayers: 4,
      targetScore: 0,
      teamCount: 2,
    });
  }
  protected createInitialState(gameId: string, config: GameConfig): GameState {
    return {
      gameId,
      config,
      gameType: GameType.Bridge,
      phase: P.Waiting,
      roundNumber: 0,
      trickNumber: 0,
      heartsBroken: false,
      currentTrick: [],
      currentPlayerSeat: 0,
      leadSeat: 0,
      scores: [0, 0, 0, 0],
      roundScores: [0, 0, 0, 0],
      players: Array.from({ length: 4 }, (_, seatIndex) => ({
        seatIndex,
        displayName: "NESW"[seatIndex],
        userId: null,
        hand: [],
        tricksWon: 0,
        score: 0,
        isAI: true,
        isConnected: true,
      })),
    };
  }
  protected createStateMachine() {
    const pairs = [
      [P.Waiting, P.Dealing],
      [P.Dealing, P.Bidding],
      [P.Bidding, P.Playing],
      [P.Bidding, P.RoundScoring],
      [P.Playing, P.TrickResolution],
      [P.TrickResolution, P.Playing],
      [P.TrickResolution, P.RoundScoring],
      [P.RoundScoring, P.Dealing],
      [P.RoundScoring, P.GameOver],
    ];
    return new StateMachine(
      P.Waiting,
      pairs.map(([from, to]) => ({ from, to })),
    );
  }
  setPlayer(
    i: number,
    userId: string | null,
    displayName: string,
    isAI: boolean,
  ) {
    Object.assign(this.state.players[i], { userId, displayName, isAI });
  }
  startGame() {
    this.deal();
  }
  deal() {
    this.setPhase(P.Dealing);
    const s = this.state,
      n = s.roundNumber;
    s.currentPlayerSeat = s.dealerSeat = n % 4;
    s.bridge = {
      calls: [],
      bid: 0,
      bidder: -1,
      factor: 1,
      contract: "",
      vulnerable: [!!(n & 1), !!(n & 2)],
    };
    s.roundScores = [0, 0, 0, 0];
    s.playedCards = [];
    s.trumpSuit = undefined;
    const hands = dealCards(shuffleDeck(createStandardDeck()), 4, 13);
    s.players.forEach((p, i) => (p.hand = sortCards(hands[i])));
    this.addEvent(E.CardsDealt, undefined, { handSize: 13 });
    this.setPhase(P.Bidding);
  }
  getLegalBids(i: number) {
    const s = this.state,
      b = s.bridge!;
    if (s.phase !== P.Bidding || i !== s.currentPlayerSeat) return [];
    const legal = [0];
    if (b.bid && b.factor === 1 && b.bidder % 2 !== i % 2) legal.push(-1);
    if (b.factor === 2 && b.bidder % 2 === i % 2) legal.push(-2);
    for (let k = b.bid + 1; k <= 35; k++) legal.push(k);
    return legal;
  }
  placeBid(i: number, bid: number) {
    if (!this.getLegalBids(i).includes(bid))
      throw Error("Choose a legal bridge call on your turn.");
    const s = this.state,
      b = s.bridge!;
    b.calls.push({ seat: i, bid, label: callName(bid) });
    this.addEvent(E.BidPlaced, i, { bid });
    if (bid > 0) {
      b.bid = bid;
      b.bidder = i;
      b.factor = 1;
    }
    if (bid < 0) b.factor *= 2;
    if (b.bid)
      b.contract =
        callName(b.bid) + (b.factor === 1 ? "" : b.factor === 2 ? " X" : " XX");
    if (b.calls.length < 4 || b.calls.slice(-3).some((c) => c.bid !== 0)) {
      this.advanceToNextPlayer();
      return;
    }
    if (!b.bid) {
      b.contract = "Passed out";
      this.endRound();
      return;
    }
    b.declarer = b.calls.find(
      (c) =>
        c.bid > 0 &&
        c.seat % 2 === b.bidder % 2 &&
        strain(c.bid) === strain(b.bid),
    )!.seat;
    b.dummy = (b.declarer + 2) % 4;
    s.trumpSuit = strains[strain(b.bid)];
    s.currentPlayerSeat = s.leadSeat = (b.declarer + 1) % 4;
    this.setPhase(P.Playing);
  }
  controller() {
    const s = this.state,
      b = s.bridge!;
    return s.phase === P.Playing && s.currentPlayerSeat === b.dummy
      ? b.declarer!
      : s.currentPlayerSeat;
  }
  isLegalMove(i: number, c: Card) {
    const s = this.state,
      lead = s.currentTrick[0]?.card.suit,
      hand = s.players[i].hand;
    return (
      cardInArray(c, hand) &&
      (!lead || c.suit === lead || !hand.some((k) => k.suit === lead))
    );
  }
  getLegalMoves(i: number) {
    const s = this.state;
    return s.phase === P.Playing && i === s.currentPlayerSeat
      ? s.players[i].hand.filter((c) => this.isLegalMove(i, c))
      : [];
  }
  resolveTrick() {
    const s = this.state,
      cards = [...s.currentTrick];
    const win = cards.reduce((a, b) =>
      b.card.suit === a.card.suit
        ? b.card.rank > a.card.rank
          ? b
          : a
        : b.card.suit === s.trumpSuit
          ? b
          : a,
    );
    return { cards, winningSeat: win.seatIndex, points: 1 };
  }
  calculateRoundScores() {
    const s = this.state,
      b = s.bridge!,
      side = b.bidder % 2;
    if (!b.bid) return [0, 0, 0, 0];
    const score = bridgeScore(
      b.bid,
      b.factor,
      b.vulnerable[side],
      s.players[side].tricksWon + s.players[side + 2].tricksWon,
    );
    return s.players.map((p) =>
      Math.max(0, p.seatIndex % 2 === side ? score : -score),
    );
  }
  isGameOver() {
    return (
      this.state.roundNumber >= 3 &&
      [P.RoundScoring, P.GameOver].includes(this.state.phase)
    );
  }
  getWinnerSeat() {
    const [a, b] = this.state.scores;
    return a === b ? -1 : a > b ? 0 : 1;
  }
  getVisibleState(i: number): VisibleGameState {
    const s = this.state,
      b = s.bridge,
      controller = this.controller();
    return {
      ...super.getVisibleState(i),
      bridge: b,
      controller,
      dealerSeat: s.dealerSeat,
      legalBids: this.getLegalBids(i),
      legalMoves:
        i === controller ? this.getLegalMoves(s.currentPlayerSeat) : [],
      dummyHand:
        b?.dummy !== undefined && s.playedCards?.length
          ? [...s.players[b.dummy].hand]
          : undefined,
      handSize: 13,
      totalRounds: 4,
      declarerSeat: b?.declarer,
      contract: b?.bid ? 6 + level(b.bid) : undefined,
      winnerSeat: s.phase === P.GameOver ? this.getWinnerSeat() : undefined,
    };
  }
}

// Natural bidding with one response, a simple raise and a penalty double.
export function bridgeBid(v: VisibleGameState) {
  const hand = v.myHand,
    points = hand.reduce((a, c) => a + Math.max(0, c.rank - 10), 0);
  const b = v.bridge!,
    legal = v.legalBids ?? [];
  if (b.calls.some((c) => c.seat === v.mySeat && c.bid !== 0)) return 0;
  const lengths = strains
    .slice(0, 4)
    .map((s) => hand.filter((c) => c.suit === s).length);
  const balanced =
    Math.max(...lengths) <= 5 &&
    Math.min(...lengths) >= 2 &&
    lengths.filter((l) => l === 2).length <= 1;
  const suit = lengths.lastIndexOf(Math.max(...lengths));
  if (b.bid && b.bidder % 2 === v.mySeat % 2) {
    const fit = strain(b.bid),
      target = fit === 4 ? 15 : fit >= 2 ? 16 + fit : 21 + fit;
    if (fit === 4) return points >= 10 && legal.includes(15) ? 15 : 0;
    if (lengths[fit] >= 3 && points >= 6) {
      const raise = points >= 13 ? target : b.bid + 5;
      if (legal.includes(raise) && raise <= target) return raise;
    }
    return points >= 6 && legal.includes(5) ? 5 : 0;
  }
  if (points >= 17 && b.bid >= 11 && legal.includes(-1)) return -1;
  if (points < (b.bid ? 14 : 12)) return 0;
  if (balanced && points >= 15 && points <= 17 && legal.includes(5)) return 5;
  if (balanced && points >= 20 && legal.includes(10)) return 10;
  const opening = lengths[suit] >= 5 ? suit : lengths[1] > lengths[0] ? 1 : 0;
  return (
    legal.find(
      (k) =>
        k > 0 &&
        k <= 10 &&
        strain(k) === opening &&
        (!b.bid || lengths[opening] >= 5),
    ) ?? 0
  );
}
