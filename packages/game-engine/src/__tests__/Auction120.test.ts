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
function bid(game: FortyFivesEngine, trump = Suit.Clubs) {
  const state = game.getState(),
    dealer = game.getDealerSeat();
  while (state.currentPlayerSeat !== dealer)
    game.placeBid(state.currentPlayerSeat, PASS);
  expect(game.getLegalBids(dealer)).toEqual([15]);
  game.placeBid(dealer, 15);
  expect(game.getVisibleState(dealer).kitty).toBeUndefined();
  game.callTrump(dealer, trump);
  return dealer;
}
describe("Auction to 120", () => {
  describe.each([Suit.Clubs, Suit.Spades])("black suit %s", (suit) => {
    const two: Card = { rank: 2, suit };
    const three: Card = { rank: 3, suit };

    it("reverses only the plain numbers and keeps the special trumps on top", () => {
      const plain = [13, 12, 11, 14, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((rank) =>
        strength({ rank, suit }, Suit.Hearts, true),
      );
      const trump = [5, 11, 14, 13, 12, 10, 9, 8, 7, 6, 4, 3, 2].map((rank) =>
        strength({ rank, suit }, suit, true),
      );
      trump.splice(2, 0, strength({ rank: 14, suit: Suit.Hearts }, suit, true));
      for (const powers of [plain, trump]) {
        for (let i = 1; i < powers.length; i++)
          expect(powers[i - 1]).toBeGreaterThan(powers[i]);
      }
    });

    it.each([false, true])(
      "awards the trick and the bonus with trump status %s",
      (isTrump) => {
        const game = table(2);
        const leader = bid(game, isTrump ? suit : Suit.Diamonds);
        const other = 1 - leader;
        const s = game.getState();
        for (const p of s.players)
          game.keep(p.seatIndex, p.hand.slice(0, 5), 0);
        s.players[leader].hand = [two];
        s.players[other].hand = [three];
        game.playCard(leader, two);
        game.playCard(other, three);
        const winner = isTrump ? other : leader;
        expect(s.players[winner].tricksWon).toBe(1);
        const restored = table(2);
        restored.restore(JSON.parse(JSON.stringify(game.serialize())));
        const view = restored.getVisibleState(leader);
        expect(view.highTrumpSeat).toBe(isTrump ? other : undefined);
        expect(view.highTrumpCard).toEqual(isTrump ? three : undefined);
        expect(view.roundScores[other]).toBe(isTrump ? 10 : 0);
      },
    );
    it("rebuilds a live bonus from an older save without awarding the current trick early", () => {
      const game = table(2);
      const leader = bid(game, suit),
        other = 1 - leader;
      const s = game.getState();
      for (const p of s.players) game.keep(p.seatIndex, p.hand.slice(0, 5), 0);
      const ten: Card = { rank: 10, suit };
      s.players[leader].hand = [two, { rank: 4, suit }];
      s.players[other].hand = [three, ten];
      game.playCard(leader, two);
      game.playCard(other, three);
      game.playCard(other, ten);
      const old = {
        ...game.serialize(),
        highTrump: undefined,
        highTrumpSeat: leader,
        highTrumpStrength: strength(two, suit),
      };
      const restored = table(2);
      restored.restore(JSON.parse(JSON.stringify(old)));
      expect(restored.getVisibleState(leader).highTrumpCard).toEqual(three);
      restored.playCard(leader, { rank: 4, suit });
      expect(restored.getVisibleState(leader).highTrumpCard).toEqual(ten);
    });
  });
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
  it("scores three independent pairs and assigns the contract and high trump once", () => {
    const game = table(6);
    expect(game.getVisibleState(5).config.teamCount).toBe(3);
    expect([0,1,2,3,4,5].map(i => game.teamOf(i))).toEqual([0,1,2,0,1,2]);
    const snapshot = structuredClone(game.serialize());
    const bonus = { seatIndex: 3, card: { suit: Suit.Clubs, rank: 5 } };
    game.restore({ ...snapshot, declarer: 5, contract: 15, highTrump: bonus });
    game.getState().players.forEach((p,i) => p.tricksWon = [1,0,1,0,1,2][i]);
    expect(game.calculateRoundScores()).toEqual([10,5,15,10,5,15]);
    game.restore({ ...game.serialize(), contract: 20 });
    expect(game.calculateRoundScores()).toEqual([10,5,-20,10,5,-20]);
    game.getState().scores = [125,130,120,125,130,120];
    expect(game.getWinnerSeat()).toBe(2);
    game.getState().scores = [125,130,100,125,130,100];
    expect(game.getWinnerSeat()).toBe(1);
    game.getState().scores = [125,125,100,125,125,100];
    expect(game.getWinnerSeat()).toBe(0);
  });

  it("keeps six-seat score ownership through reconnects, including older games", () => {
    const game = table(6);
    const saved = JSON.parse(JSON.stringify(game.serialize()));
    const restored = table(6);
    restored.restore(structuredClone(saved));
    expect(restored.teamOf(5)).toBe(2);
    delete saved.state.config.teamCount;
    restored.restore(saved);
    expect(restored.getVisibleState(0).config.teamCount).toBe(2);
    expect(restored.teamOf(5)).toBe(1);
    expect(restored.teamOf(4)).toBe(0);
  });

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
