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
  it("restores each bot's own discards privately and forgets them next hand", () => {
    const game = table(4);
    const owner = bid(game);
    const human = (owner + 1) % 4;
    game.setPlayer(human, null, "Alex", false);
    const state = game.getState();
    const hands = state.players.map(p => p.hand.slice());
    for (const p of state.players)
      game.keep(p.seatIndex, p.hand.slice(0, 2), state.roundNumber);
    const restored = table(4);
    restored.restore(JSON.parse(JSON.stringify(game.serialize())));
    for (const p of state.players) {
      const i = p.seatIndex;
      expect(restored.getBotDiscards(i)).toEqual(i === human ? [] : hands[i].slice(2));
      expect(restored.getVisibleState(i)).not.toHaveProperty("botDiscards");
    }
    while (restored.getState().phase === Phase.Playing) {
      const i = restored.getState().currentPlayerSeat;
      restored.playCard(i, restored.getLegalMoves(i)[0]);
    }
    restored.startNextRound();
    for (const p of state.players)
      expect(restored.getBotDiscards(p.seatIndex)).toEqual([]);
  });

  describe.each([Suit.Clubs, Suit.Spades])("black suit %s", (suit) => {
    const two: Card = { rank: 2, suit };
    const three: Card = { rank: 3, suit };

    it("reverses black numbers in and out of trump and keeps the special trumps on top", () => {
      const plain = [13, 12, 11, 14, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((rank) =>
        strength({ rank, suit }, Suit.Hearts, true),
      );
      const trump = [5, 11, 14, 13, 12, 2, 3, 4, 6, 7, 8, 9, 10].map((rank) =>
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
        const winner = leader;
        expect(s.players[winner].tricksWon).toBe(1);
        const restored = table(2);
        restored.restore(JSON.parse(JSON.stringify(game.serialize())));
        const view = restored.getVisibleState(leader);
        expect(view.highTrumpSeat).toBe(isTrump ? leader : undefined);
        expect(view.highTrumpCard).toEqual(isTrump ? two : undefined);
        expect(view.roundScores[other]).toBe(0);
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
      game.playCard(leader, { rank: 4, suit });
      const old = {
        ...game.serialize(),
        highTrump: undefined,
        highTrumpSeat: leader,
        highTrumpStrength: strength(two, suit),
      };
      const restored = table(2);
      restored.restore(JSON.parse(JSON.stringify(old)));
      expect(restored.getVisibleState(leader).highTrumpCard).toEqual(two);
      restored.playCard(other, ten);
      expect(restored.getVisibleState(leader).highTrumpCard).toEqual(two);
    });
  });
  it.each([2, 3, 4, 5, 6, 7])(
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
          min = Math.max(1, count - 4),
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
    expect(game.isGameOver()).toBe(false);
    expect(game.getWinnerSeat()).toBe(-1);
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

it("only the lead controls reneging, even after the five is played", () => {
  const game = table(), state = game.getState(), off = { suit: Suit.Spades, rank: 9 };
  state.trumpSuit = Suit.Clubs;
  const club = (rank:number) => ({ suit: Suit.Clubs, rank });
  for (const special of [club(5), club(11), { suit: Suit.Hearts, rank: 14 }]) {
    state.players[2].hand = [special, off];
    state.currentTrick = [{seatIndex:0, card:club(2)}];
    expect(game.isLegalMove(2,off)).toBe(true);
    if (special.rank !== 5) {
      state.currentTrick.push({seatIndex:1,card:club(5)});
      expect(game.isLegalMove(2,off)).toBe(true);
      state.currentTrick.reverse();
      expect(game.isLegalMove(2,off)).toBe(false);
    }
  }
});
it("ties two defenders, restores the playoff and deals only to the finalists", () => {
  const game = table(6), state = game.getState(), bidder = bid(game);
  for (const p of state.players) game.keep(p.seatIndex,p.hand.slice(0,5),0);
  const out = bidder % 3;
  const finalists = [0,1,2].filter(i => i !== out);
  state.players.forEach((p,i) => {
    p.hand = [{suit: Suit.Clubs,rank: [5,2,3,4,6,7][i]}];
    state.scores[i] = i % 3 === out ? 0 : i % 3 === 0 ? 110 : 120;
  });
  while (state.phase === Phase.Playing) game.playCard(state.currentPlayerSeat, state.players[state.currentPlayerSeat].hand[0]);
  expect(state.phase).toBe(Phase.RoundScoring);
  expect(state.playoffTeams).toEqual(finalists);
  const restored = table(6);
  restored.restore(JSON.parse(JSON.stringify(game.serialize())));
  restored.startNextRound();
  const s = restored.getState(), next = bid(restored);
  expect(next % 3).not.toBe(out);
  expect(s.players[out].hand).toHaveLength(0);
  expect(() => restored.keep(out, [], 1)).toThrow();
  for (const p of s.players) if (p.hand.length) restored.keep(p.seatIndex,p.hand.slice(0,5),1);
  for (let i=0;i<20;i++) {
    expect(s.currentPlayerSeat%3).not.toBe(out);
    restored.playCard(s.currentPlayerSeat,restored.getLegalMoves(s.currentPlayerSeat)[0]);
  }
  expect(s.phase).toBe(Phase.GameOver);
  expect(s.scores[out]).toBe(-15);
  expect(s.auctionStats?.reduce((n,p)=>n+p.tricks,0)).toBe(6);
  expect(s.auctionStats?.[bidder].contracts).toBe(1);
});
