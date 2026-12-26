import { expect, it } from "vitest";
import { Bridge, bridgeScore, bridgeBid } from "../services/Bridge.js";
import { GamePhase as P } from "@card-game/shared-types";
import { guideFor, answer } from "../services/Coach.js";
it("scores contracts, game, slams, doubled and redoubled sets", () => {
  for (const [bid, x, vul, t, score] of [
    [15, 1, false, 9, 400],
    [19, 1, true, 11, 650],
    [21, 1, false, 11, 400],
    [5, 1, false, 8, 120],
    [30, 1, true, 12, 1440],
    [35, 1, false, 13, 1520],
    [9, 2, false, 9, 570],
    [4, 2, false, 3, -800],
    [19, 4, true, 8, -1000],
    [15, 2, true, 10, 950],
  ] as const)
    expect(bridgeScore(bid, x, vul, t)).toBe(score);
});
it("first partner to name strain declares, dummy stays hidden until lead", () => {
  const g = new Bridge("one");
  g.startGame();
  for (const [i, bid] of [3, -1, -2, 0, 8, 0, 13, 0, 0, 0].entries())
    g.placeBid(i % 4, bid);
  expect(g.getVisibleState(0).bridge).toMatchObject({
    declarer: 0,
    dummy: 2,
    factor: 1,
  });
  expect(g.getVisibleState(0).dummyHand).toBeUndefined();
  g.playCard(1, g.getLegalMoves(1)[0]);
  expect(g.controller()).toBe(0);
  expect(g.getVisibleState(1).dummyHand).toHaveLength(13);
  expect(g.getVisibleState(2).legalMoves).toHaveLength(0);
  expect(g.getVisibleState(0).legalMoves.length).toBeGreaterThan(0);
});
it("plays four boards with rotating dealer and a passed-out board", () => {
  const g = new Bridge("test", { tutorial: true });
  g.setRoundPause(true);
  g.startGame();
  for (let n = 0; n < 4; n++) {
    if (n) g.startNextRound();
    const s = g.getState();
    expect(s.currentPlayerSeat).toBe(n);
    while (s.phase === P.Bidding) {
      const view = g.getVisibleState(g.controller());
      g.placeBid(
        g.controller(),
        n === 1 ? 0 : !view.bridge!.calls.length ? 1 : bridgeBid(view),
      );
    }
    while (s.phase === P.Playing) {
      const v = g.getVisibleState(g.controller());
      v.guide = guideFor(v);
      expect(answer(v, "Why?", [])).toBeTruthy();
      g.playCard(s.currentPlayerSeat, v.legalMoves[0]);
    }
    expect(s.playedCards?.length).toBe(n === 1 ? 0 : 52);
    expect(s.scores[0]).toBe(s.scores[2]);
    expect(s.phase).toBe(n === 3 ? P.GameOver : P.RoundScoring);
  }
});
