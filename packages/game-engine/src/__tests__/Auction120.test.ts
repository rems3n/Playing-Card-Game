import { describe, it, expect, vi, afterEach } from "vitest";
import { Suit, GamePhase as Phase, type Card } from "@card-game/shared-types";
import {
  FortyFivesEngine,
  PASS,
} from "../games/forty-fives/FortyFivesEngine.js";
import { strength } from "../games/forty-fives/ranking.js";
afterEach(() => {
  vi.restoreAllMocks();
});
function table(maxPlayers = 4) {
  const game = new FortyFivesEngine("family", { maxPlayers, targetScore: 120 });
  game.setRoundPause(true);
  game.startGame();
  return game;
}
function bid(game: FortyFivesEngine) {
  const state = game.getState(),
    dealer = game.getDealerSeat();
  while (state.currentPlayerSeat !== dealer)
    game.placeBid(state.currentPlayerSeat, PASS);
  expect(game.getLegalBids(dealer)).toEqual([15]);
  game.placeBid(dealer, 15);
  expect(game.getVisibleState(dealer).kitty).toBeUndefined();
  game.callTrump(dealer, Suit.Clubs);
  return dealer;
}
describe("Auction to 120", () => {
  it.each([2, 4, 6])(
    "completes a match at %i seats without duplicate cards or hidden information",
    (count) => {
      let seed = count;
      vi.spyOn(Math, "random").mockImplementation(
        () =>
          (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
      );
      const game = table(count),
        s = game.getState();
      for (let n = 0; n < 200; n++) {
        const dealer = bid(game),
          min = count === 6 ? 2 : 1,
          other = (dealer + 1) % count;
        expect(s.phase).toBe(Phase.Drawing);
        expect(game.getVisibleState(dealer).kitty).toEqual(
          s.players[dealer].hand.slice(5),
        );
        expect(game.getVisibleState(other).kitty).toBeUndefined();
        expect(
          new Set(
            s.players.flatMap((p) => p.hand.map((c) => JSON.stringify(c))),
          ).size,
        ).toBe(5 * count + 3);
        const dealt = s.players.flatMap((p) =>
          p.hand.map((c) => JSON.stringify(c)),
        );
        for (const p of s.players) {
          const cards = p.hand.slice(-min);
          game.keep(p.seatIndex, cards, n);
          expect(() => game.keep(p.seatIndex, cards, n)).toThrow();
        }
        expect(s.currentPlayerSeat).toBe(dealer);
        const fresh = s.players.flatMap((p) =>
          p.hand.map((c) => JSON.stringify(c)),
        );
        expect(new Set(fresh).size).toBe(count * 5);
        expect(fresh.filter((c) => dealt.includes(c))).toHaveLength(
          count * min,
        );
        for (let i = 0; i < count * 5; i++) {
          const seat = s.currentPlayerSeat;
          const moves = game.getLegalMoves(seat);
          game.playCard(seat, moves[0]);
        }
        expect(s.playedCards).toHaveLength(count * 5);
        expect(s.players.reduce((n, p) => n + p.tricksWon, 0)).toBe(5);
        if (s.phase === Phase.GameOver) break;
        expect(s.phase).toBe(Phase.RoundScoring);
        game.startNextRound();
      }
      expect(s.phase).toBe(Phase.GameOver);
      expect(s.scores[game.getWinnerSeat()]).toBeGreaterThanOrEqual(120);
    },
  );
  it("restores a locked draw privately and rejects invalid selections", () => {
    const game = table(6),
      i = bid(game),
      other = (i + 1) % 6;
    const cards = game.getVisibleState(i).myHand;
    for (const invalid of [
      [],
      cards.slice(0, 1),
      cards,
      [cards[0], cards[0]],
      [cards[0], game.getVisibleState(other).myHand[0]],
    ])
      expect(() => game.keep(i, invalid, 0)).toThrow();
    expect(() => game.keep(i, cards.slice(1, 3), 1)).toThrow();
    game.keep(i, cards.slice(1, 3), 0);
    const restored = table(6);
    restored.restore(JSON.parse(JSON.stringify(game.serialize())));
    expect(restored.getVisibleState(i).myKeep).toEqual(cards.slice(1, 3));
    expect(restored.getVisibleState(other).myKeep).toBeUndefined();
    for (const p of restored.getState().players)
      if (p.seatIndex !== i) restored.keep(p.seatIndex, p.hand.slice(0, 2), 0);
    expect(restored.getVisibleState(i).myHand).toEqual(
      expect.arrayContaining(cards.slice(1, 3)),
    );
  });
  it("allows trumping a plain lead and enforces the protected trump exception", () => {
    const game = table(),
      i = bid(game),
      s = game.getState();
    for (const p of s.players) game.keep(p.seatIndex, p.hand.slice(0, 5), 0);
    const c = (rank: number, suit = Suit.Clubs): Card => ({ rank, suit });
    const seat = (i + 1) % 4;
    s.currentTrick = [{ seatIndex: i, card: c(6, Suit.Spades) }];
    const off = c(8, Suit.Hearts);
    s.players[seat].hand = [c(9, Suit.Spades), c(5), off, c(14, Suit.Hearts)];
    expect(game.isLegalMove(seat, c(5))).toBe(true);
    expect(game.isLegalMove(seat, off)).toBe(false);
    s.currentTrick[0].card = c(9);
    expect(game.isLegalMove(seat, off)).toBe(true);
    s.currentTrick[0].card = c(11);
    expect(game.isLegalMove(seat, off)).toBe(false);
    expect(strength(c(14, Suit.Diamonds), Suit.Clubs, true)).toBeLessThan(
      strength(c(2, Suit.Diamonds), Suit.Clubs, true),
    );
  });
  it("awards the bidding team a simultaneous finish even if the other side scores more", () => {
    const game = table(),
      dealer = bid(game),
      s = game.getState();
    s.scores = s.players.map((p) =>
      p.seatIndex % 2 === dealer % 2 ? 120 : 130,
    );
    expect(game.getWinnerSeat()).toBe(dealer % 2);
  });
});
