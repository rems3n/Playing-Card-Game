import {
  auctionTeamCount,
  GamePhase as Phase,
  Suit,
  type Card,
  type Guide,
  type VisibleGameState as View,
} from "@card-game/shared-types";
import {
  effectiveSuit,
  isTrump,
  plainOrder,
  strength,
  trumpOrder,
} from "@card-game/game-engine";
import {
  fortyFivesBid,
  fortyFivesPlayCard,
  fortyFivesTrump,
} from "@card-game/ai";

const names = { C: "clubs", D: "diamonds", H: "hearts", S: "spades" };
const icons = { C: "♣", D: "♦", H: "♥", S: "♠" };
const label = (c: Card) =>
  (["J", "Q", "K", "A"][c.rank - 11] ?? String(c.rank)) + icons[c.suit];

// The ace of hearts belongs to the trump column only. Sort each other
// suit against a different trump suit so none of its cards become trumps.
function ranks(suit: Suit) {
  const other = suit === Suit.Hearts ? Suit.Clubs : Suit.Hearts;
  return {
    trump: trumpOrder(suit, true).map(label),
    plain: plainOrder(suit)
      .sort((a, b) => strength(b, other, true) - strength(a, other, true))
      .map(label),
  };
}
export const auctionRanks = {
  C: ranks(Suit.Clubs),
  D: ranks(Suit.Diamonds),
  H: ranks(Suit.Hearts),
  S: ranks(Suit.Spades),
};

export const auctionRules = [
  "A hand has five tricks. In each trick, everyone plays one card. Each trick you win earns 5 points. If you play the strongest trump in the hand, you earn 5 more points.",
  "Your bid is the number of points you expect to earn, including your partner’s points if you have one. Each player bids once, starting to the dealer’s left. Pass or raise the bid to 15, 20, 25 or 30. If everyone else passes, the dealer must bid 15.",
  "The highest bidder chooses the trump suit. Every trump beats every non-trump card. The 5 of trump ranks first, the jack of trump ranks second, and the ace of hearts ranks third. The ace of hearts always counts as trump.",
  "The bidder gets three extra cards called the kitty. Select the cards you want to keep. Keep at least one card. With six players, keep at least two. With seven players, keep at least three. You can keep up to five. Everyone draws enough cards to finish with five.",
  "The bidder plays first. If the first card is not a trump, play the same suit or a trump. If you have no cards in the first suit, you can play any card.",
  "If the first card is a trump, play a trump if you have one. You can play a different suit only if every trump you hold is one of the top three and beats the first card.",
  "For example, suppose spades are trump and J♠ is your only trump. If someone starts with K♠, you can save J♠. If someone starts with 5♠, you must play J♠.",
  "The strongest trump wins the trick. If no one plays a trump, the strongest card in the first suit wins. The winner plays first in the next trick.",
  "If you bid 20 and earn 25 points, you add 25 to your score. If you earn only 15, you lose 20 points instead. The opponents keep the points they earn.",
  "If the bidder or the bidder’s team reaches 120 points, they win. Otherwise, the highest score of 120 or more wins. If the leaders tie, only they keep playing.",
];

function bidding(v: View) {
  if (v.currentPlayerSeat !== v.mySeat)
    return v.declarerSeat !== undefined
      ? "The highest bidder chooses trump. Every trump beats every non-trump card."
      : "Watch the bids. Each bid is the number of points a player expects to earn in this hand.";
  if (v.legalTrumpCalls?.length) {
    const suit = fortyFivesTrump(v);
    const cards = v.myHand.filter((c) => isTrump(c, suit)).map(label);
    return (
      "Choose " +
      names[suit] +
      " as trump. " +
      (cards.length > 1
        ? "You will have " +
          cards.length +
          " trumps. Each one beats every non-trump card."
        : cards.length
          ? cards[0] + " will count as a trump."
          : "You will get three more cards after you choose.")
    );
  }
  const legal = v.legalBids ?? [];
  const bid = fortyFivesBid(v);
  const minimum = Math.min(...legal.filter((n) => n > 0));
  if (!Number.isFinite(minimum))
    return "Pass. The highest bid is already 30, and you cannot bid more.";
  if (!legal.includes(-1))
    return "Bid 15. Everyone else passed, so the dealer must bid 15. You get to choose trump.";

  const target = bid === "pass" ? minimum : bid;
  const action = bid === "pass" ? "Pass." : "Bid " + bid + ".";
  if (target === 30)
    return "Pass. A bid of 30 requires all five tricks and the trump bonus. One lost trick would cost you 30 points.";

  // Show what the player can already count on before the draw. Only an
  // unbroken run from the top guarantees tricks, even in a long suit.
  const held = new Set(v.myHand.map(label));
  const preferred = fortyFivesTrump({
    ...v,
    legalTrumpCalls: Object.values(Suit),
  });
  const five = v.myHand.find((c) => c.rank === 5);
  const suit = bid === "pass" && five ? five.suit : preferred;
  const order = auctionRanks[suit].trump;
  const cards = order.filter((c) => held.has(c));
  const sure = order.findIndex((c) => !held.has(c));
  if (sure > 0) {
    const points = (sure + 1) * 5;
    const need = (target - points) / 5;
    if (bid === "pass" && cards.length === 1 && need > 0) {
      return (
        "Pass. With " +
        names[suit] +
        " as trump, " +
        cards[0] +
        " wins 5 points plus the 5-point bonus. You need " +
        (need === 1 ? "one more trick" : need + " more tricks") +
        " for " +
        target +
        ", but you have no other trumps."
      );
    }
    const winners = new Intl.ListFormat("en").format(cards.slice(0, sure));
    const why =
      sure === 1
        ? winners + " wins a trick and the bonus for 10 points."
        : winners +
          " win " +
          sure +
          " tricks plus the bonus for " +
          points +
          " points.";
    return (
      action +
      " With " +
      names[suit] +
      " as trump, " +
      why +
      (need > 0
        ? " You need " +
          (need === 1 ? "one more trick" : need + " more tricks") +
          " for " +
          target +
          (bid === "pass"
            ? ", but " + order[sure] + " can beat your remaining cards."
            : ".")
        : " That covers the bid.")
    );
  }
  if (!cards.length)
    return action + " You need " + target + " points to make this bid.";
  const high = order.indexOf(cards[0]);
  const risk =
    high === 1
      ? "Only " + order[0] + " beats " + cards[0] + "."
      : high + " trumps beat your best card, " + cards[0] + ".";
  return (
    action +
    " With " +
    names[suit] +
    " as trump, you have " +
    cards.length +
    (cards.length === 1 ? " trump. " : " trumps. ") +
    (bid === "pass"
      ? risk + " You need " + target + " points."
      : "You need " + target / 5 + " tricks without the bonus.")
  );
}

function draw(v: View, t: Suit, g: Guide) {
  if (v.myKeep)
    return "You have saved your cards. Everyone will have five cards when the draw ends.";
  const trumps = v.myHand
    .filter((c) => isTrump(c, t))
    .sort((a, b) => strength(b, t, true) - strength(a, t, true))
    .slice(0, 5);
  g.moves = v.myHand.map((c) => ({
    label: label(c),
    why: trumps.includes(c)
      ? "Keep this trump. It beats every non-trump card."
      : isTrump(c, t)
        ? "You already have five stronger trumps."
        : "This card can win only if the first player plays this suit and no one plays a trump.",
  }));
  const extra = (v.minKeep ?? 1) - trumps.length;
  if (extra > 0) {
    const kept = trumps.length
      ? "Keep " + trumps.map(label).join(" and ") + ". "
      : "You have no trumps. ";
    return (
      kept +
      "Select " +
      extra +
      (trumps.length ? " more" : "") +
      (extra === 1 ? " card" : " cards") +
      " to keep. Choose your strongest cards."
    );
  }
  return trumps.length === 5
    ? "Keep your five strongest trumps. Each one beats every non-trump card."
    : "Keep " +
        trumps.map(label).join(", ") +
        ". " +
        (trumps.length === 1 ? "This trump beats" : "These trumps beat") +
        " all non-trump cards.";
}

function play(v: View, t: Suit, g: Guide) {
  const first = v.currentTrick[0]?.card;
  const led = first && effectiveSuit(first, t);
  const value = (c: Card) =>
    isTrump(c, t) || c.suit === led ? strength(c, t, true) : -1;
  const best = [...v.currentTrick].sort(
    (a, b) => value(b.card) - value(a.card),
  )[0];
  if (!v.legalMoves.length || v.currentPlayerSeat !== v.mySeat)
    return best
      ? label(best.card) +
          " is winning this trick. The winner plays first in the next trick."
      : "Watch the first card. Its suit determines which cards you can play.";
  const pick = v.suggestedCard ?? fortyFivesPlayCard(v);
  const teams = auctionTeamCount(v.players.length, v.config.teamCount);
  const partner = best && best.seatIndex % teams === v.mySeat % teams;
  const legal = v.legalMoves.map(label);
  function explain(c: Card) {
    if (!legal.includes(label(c)))
      return led === t
        ? "You must play a trump because " +
            label(first) +
            " started this trick and you cannot save all your trumps."
        : "You must play " +
            names[led] +
            " or a trump because " +
            label(first) +
            " started this trick.";
    if (!best) {
      if (!isTrump(c, t))
        return v.myHand.some((k) => isTrump(k, t))
          ? "This lets you save your trumps for later tricks."
          : "Only a stronger card in this suit or a trump can beat it.";
      if (c.rank === 5)
        return "The 5 of trump beats every other card. It also earns 5 bonus points.";
      return "If another player has a lower trump, that player must play a trump.";
    }
    const top = label(best.card);
    if (value(c) > value(best.card))
      return partner
        ? "This card beats your partner’s " + top + "."
        : isTrump(c, t) && !isTrump(best.card, t)
          ? "It beats " + top + " because it is a trump."
          : "It beats " + top + ", the strongest card on the table.";
    if (partner)
      return (
        "Your partner is winning with " +
        top +
        ". You can save your stronger cards."
      );
    if (led === t && !isTrump(c, t) && v.myHand.some((k) => isTrump(k, t)))
      return (
        "You can save your top trumps because they all beat " +
        label(first) +
        ", the first card."
      );
    return "This card cannot beat " + top + ".";
  }
  g.moves = v.myHand.map((c) => ({ label: label(c), why: explain(c) }));
  const action = (first ? "Play " : "Start with ") + label(pick) + ". ";
  if (legal.length === 1)
    return (
      action +
      (v.myHand.length === 1
        ? "It is your last card."
        : "The first card was " +
          label(first) +
          ". This is the only card you can play.")
    );
  if (
    best &&
    !partner &&
    !v.legalMoves.some((c) => value(c) > value(best.card)) &&
    !(led === t && !isTrump(pick, t) && v.myHand.some((k) => isTrump(k, t)))
  )
    return (
      action +
      "None of your cards can beat " +
      label(best.card) +
      ". Save your stronger cards for later."
    );
  return action + explain(pick);
}

export function auctionLesson(v: View, g: Guide): string {
  const teams = auctionTeamCount(v.players.length, v.config.teamCount);
  if (v.phase === Phase.GameOver)
    return "The game is over. Check the final scores to see who reached 120 points.";
  if (v.phase === Phase.RoundScoring) {
    if (
      v.declarerSeat !== undefined &&
      v.roundScores[v.declarerSeat % teams] < 0
    )
      return (
        "The bidder did not earn enough points. The bidding side loses " +
        v.contract +
        " points."
      );
    return "The bidder met the target. Everyone keeps the points they earned, including any points above the bid.";
  }
  if (v.playoffTeams && !v.playoffTeams.includes(v.mySeat % teams))
    return "The leaders tied. Only the tied players continue, so you can watch this hand.";
  if (v.phase === Phase.Bidding) return bidding(v);
  if (v.trumpSuit && v.phase === Phase.Drawing) return draw(v, v.trumpSuit, g);
  if (v.trumpSuit && v.phase === Phase.Playing) return play(v, v.trumpSuit, g);
  if (v.phase === Phase.TrickResolution && v.lastTrick) {
    const trick = v.lastTrick;
    const winner = trick.cards.find((p) => p.seatIndex === trick.winningSeat);
    if (winner && v.trumpSuit)
      return (
        label(winner.card) +
        " won 5 points because it was the strongest " +
        (isTrump(winner.card, v.trumpSuit)
          ? "trump."
          : "card in the first suit. No one played a trump.")
      );
  }
  return "Each player plays one card per trick. Each trick you win earns 5 points.";
}
