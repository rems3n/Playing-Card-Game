import { describe, expect, it } from "vitest";
import {
  GamePhase,
  GameType,
  Suit,
  type VisibleGameState,
} from "@card-game/shared-types";
import { guideFor, answer } from "../services/Coach.js";

const jack = { suit: Suit.Spades, rank: 11 };
const low = { suit: Suit.Clubs, rank: 10 };
const five = { suit: Suit.Spades, rank: 5 };
const king = { suit: Suit.Spades, rank: 13 };
function table(change: Partial<VisibleGameState> = {}): VisibleGameState {
  return {
    gameType: GameType.FortyFives,
    config: {
      tutorial: true,
      gameType: GameType.FortyFives,
      maxPlayers: 4,
      targetScore: 120,
    },
    players: [0, 1, 2, 3].map((seatIndex) => ({ seatIndex })),
    phase: GamePhase.Bidding,
    roundNumber: 0,
    trickNumber: 0,
    mySeat: 0,
    currentPlayerSeat: 0,
    currentTrick: [],
    myHand: [low],
    legalMoves: [],
    legalBids: [15, 20, 25, 30, -1],
    ...change,
  } as VisibleGameState;
}
describe("Auction 45s lessons", () => {
  it("shows every card once for every possible trump suit, including hearts", () => {
    const ranks = guideFor(table()).auctionRanks!;
    expect(ranks.H.plain.slice(0, 4)).toEqual(["K♥", "Q♥", "J♥", "10♥"]);
    expect(ranks.D.plain.at(-1)).toBe("A♦");
    expect(ranks.S.plain.slice(3, 6)).toEqual(["A♠", "2♠", "3♠"]);
    for (const suit of Object.values(Suit)) {
      const trumps = ranks[suit].trump;
      expect(trumps[2]).toBe("A♥");
      expect(trumps).toEqual(guideFor(table({ trumpSuit: suit })).trump);
      const cards = Object.values(Suit).flatMap((s) =>
        s === suit ? trumps : ranks[s].plain,
      );
      expect(cards).toHaveLength(52);
      expect(new Set(cards).size).toBe(52);
    }
  });
  it("explains passing, a forced bid, a raise and choosing trump", () => {
    expect(guideFor(table({ legalBids: [20, 25, 30, -1] })).tip).toMatch(
      /^Pass\. .*20 points/,
    );
    expect(guideFor(table({ legalBids: [15] })).tip).toMatch(
      /^Bid 15\. .*dealer/,
    );
    expect(guideFor(table({ legalBids: [-1] })).tip).toContain("already 30");
    expect(guideFor(table({ myHand: [five, jack, king] })).tip).toMatch(
      /^Bid 15\. .*5♠ and J♠ win 2 tricks plus the bonus for 15 points/,
    );
    expect(
      guideFor(
        table({ myHand: [five, jack], legalTrumpCalls: Object.values(Suit) }),
      ).tip,
    ).toMatch(/^Choose spades/);
  });
  it("explains the lone five, the missing trick and the risk of passing or bidding", () => {
    const v = table({
      myHand: [
        { suit: Suit.Diamonds, rank: 10 },
        { suit: Suit.Spades, rank: 2 },
        { suit: Suit.Spades, rank: 4 },
        { suit: Suit.Spades, rank: 14 },
        { suit: Suit.Hearts, rank: 5 },
      ],
    });
    v.guide = guideFor(v);
    expect(v.guide.tip).toMatch(
      /^Pass\. With hearts as trump, 5♥ wins 5 points plus the 5-point bonus.*one more trick for 15.*no other trumps/,
    );
    expect(answer(v, "What is bidding?", [])).toMatch(
      /promise.*highest bidder chooses trump.*lose 15.*Passing.*still play/,
    );
    expect(guideFor({ ...v, legalBids: [20, 25, 30, -1] }).tip).toContain(
      "2 more tricks for 20",
    );
    expect(guideFor({ ...v, legalBids: [30, -1] }).tip).toContain(
      "all five tricks",
    );
  });
  it("respects the minimum number of cards to keep", () => {
    const g = guideFor(
      table({
        phase: GamePhase.Drawing,
        trumpSuit: Suit.Spades,
        myHand: [jack, low],
        minKeep: 2,
      }),
    );
    expect(g.tip).toContain("Select 1 more card");
  });
  it("explains when the first card lets you save the jack", () => {
    const v = table({
      phase: GamePhase.Playing,
      trumpSuit: Suit.Spades,
      myHand: [jack, low],
      legalMoves: [jack, low],
      currentTrick: [
        { seatIndex: 2, card: king },
        { seatIndex: 3, card: five },
      ],
    });
    v.guide = guideFor(v);
    expect(v.guide.tip).toContain("save your top trumps");
    expect(answer(v, "Can I hold back the jack?", [])).toContain("K♠");
    v.currentTrick.reverse();
    v.legalMoves = [jack];
    expect(guideFor(v).tip).toMatch(/^Play J♠\. .*5♠/);
  });
  it("explains trick results and missed bids", () => {
    expect(
      guideFor(
        table({
          phase: GamePhase.TrickResolution,
          trumpSuit: Suit.Spades,
          lastTrick: {
            winningSeat: 0,
            cards: [{ seatIndex: 0, card: jack }],
            points: 5,
            sequence: 1,
            roundNumber: 0,
            trickNumber: 0,
          },
        }),
      ).tip,
    ).toContain("J♠ won 5 points");
    expect(
      guideFor(
        table({
          phase: GamePhase.RoundScoring,
          contract: 20,
          declarerSeat: 2,
          roundScores: [-20, 15],
        }),
      ).tip,
    ).toContain("loses 20 points");
  });
});
