import type { Card, VisibleGameState } from '@card-game/shared-types';
import { AIDifficulty, GameType, Suit } from '@card-game/shared-types';
import type { AIPlayer } from '../AIPlayer.js';

export class RandomStrategy implements AIPlayer {
  readonly difficulty = AIDifficulty.Beginner;
  readonly displayName: string;

  constructor(displayName: string) {
    this.displayName = displayName;
  }

  chooseCard(state: VisibleGameState): Card {
    const moves = state.legalMoves;
    if (moves.length === 0) {
      throw new Error('No legal moves available');
    }
    return moves[Math.floor(Math.random() * moves.length)];
  }

  choosePassCards(state: VisibleGameState, count: number): Card[] {
    // Randomly select cards to pass
    const hand = [...state.myHand];
    const selected: Card[] = [];
    for (let i = 0; i < count; i++) {
      const idx = Math.floor(Math.random() * hand.length);
      selected.push(hand.splice(idx, 1)[0]);
    }
    return selected;
  }

  chooseBid(state: VisibleGameState): number | 'pass' {
    let legal = state.legalBids ?? [];
    // A random raise to 30 on a weak hand can keep both teams below zero.
    // Beginners may try 20 with three of a suit, otherwise only 15 or pass.
    if (state.gameType === GameType.FortyFives) {
      const longSuit = state.myHand.some(card =>
        state.myHand.filter(other => other.suit === card.suit).length >= 3);
      const options = legal.filter(bid => bid <= (longSuit ? 20 : 15));
      if (options.length) legal = options;
    }
    if (legal.length) {
      const pick = legal[Math.floor(Math.random() * legal.length)];
      return pick < 0 ? 'pass' : pick;
    }
    return Math.floor(Math.random() * 4) + 1;
  }

  chooseTrump(state: VisibleGameState): Suit {
    const suits = (state.legalTrumpCalls ?? []).filter(
      (call): call is Suit => call !== 'pass',
    );
    if (state.gameType === GameType.FortyFives) {
      // Pick a suit from the actual hand. Longer suits are more likely.
      const held = state.myHand.map(card => card.suit).filter(suit => suits.includes(suit));
      if (held.length) return held[Math.floor(Math.random() * held.length)];
    }
    return suits[Math.floor(Math.random() * suits.length)] ?? Suit.Hearts;
  }
}
