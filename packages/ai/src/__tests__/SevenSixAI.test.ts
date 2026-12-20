import { describe, expect, it } from "vitest";
import {
  Suit,
  type Card,
  type VisibleGameState,
} from "@card-game/shared-types";
import { sevenSixPlayCard } from "../games/SevenSixAI.js";

const heart = (rank: Card["rank"]): Card => ({ suit: Suit.Hearts, rank });
const spade = (rank: Card["rank"]): Card => ({ suit: Suit.Spades, rank });
function play(bid: number, cards: Card[], moves: Card[]) {
  const state = {
    trumpSuit: Suit.Spades,
    currentTrick: cards.map((card, i) => ({ card, seatIndex: i + 1 })),
    mySeat: 0,
    bids: [bid],
    players: [{ tricksWon: 0 }],
  } as VisibleGameState;
  return sevenSixPlayCard(state, moves);
}
describe("Seven-Six exact bid play", () => {
  it("saves the ace when someone has already trumped", () => {
    expect(play(1, [heart(10), spade(2)], [heart(2), heart(14)])).toEqual(
      heart(2),
    );
  });
  it("sheds the highest safe card after meeting a bid of zero", () => {
    expect(play(0, [heart(10)], [heart(2), heart(9), heart(14)])).toEqual(
      heart(9),
    );
  });
  it("overtrumps with the cheapest winner when void", () => {
    expect(
      play(1, [heart(14), spade(9)], [spade(10), spade(13), spade(8)]),
    ).toEqual(spade(10));
  });
});
