import {
  GameType as G,
  GamePhase as P,
  Suit,
  type Card,
  type Guide,
  type VisibleGameState as View,
} from "@card-game/shared-types";
import {
  effectiveSuit,
  isTrump,
  strength,
  trumpOrder,
  plainOrder,
} from "@card-game/game-engine";
import {
  HeuristicStrategy,
  chooseDrawSource,
  chooseDiscard,
  findMelds,
} from "@card-game/ai";
import { bridgeBid, callName, bridgeScore } from "./Bridge.js";

const ai = new HeuristicStrategy("Coach");
const icons = { C: "♣", D: "♦", H: "♥", S: "♠" };
const high = "A K Q J 10 9 8 7 6 5 4 3 2";
const face = (n: number) => ["J", "Q", "K", "A"][n - 11] ?? String(n);
const label = (c: Card) => face(c.rank) + icons[c.suit];
const titles: Record<G, string> = {
  bridge: "Bridge",
  hearts: "Hearts",
  spades: "Spades",
  rummy: "Rummy",
  "seven-six": "Seven-Six",
  "forty-fives": "Auction 45s",
  backgammon: "Backgammon",
};
const rules: Record<G, string[]> = {
  bridge: [
    "Four deals, scored separately. North and South play East and West. The dealer opens the auction. Calls go clockwise. Raise the level or strain (♣ ♦ ♥ ♠ NT), pass, double an opposing contract or redouble your side’s doubled bid. Three passes end a contract auction. Four opening passes score zero.",
    "Win six tricks plus the bid level. The first player on the winning side to name the final strain declares. The opponent to their left leads. Dummy is then revealed and declarer plays both hands. Follow suit if possible. The highest trump, otherwise highest card led in suit, wins and leads next.",
    "Duplicate scoring. Clubs and diamonds pay 20 per contracted trick, hearts and spades 30, NT 40 then 30. A game needs 100 contract points before overtricks. Vulnerability increases bonuses and penalties. Highest total after four boards wins.",
    "Count A=4, K=3, Q=2, J=1. With a balanced 15–17 points consider 1NT. Look for eight trumps between you and partner. Count sure tricks before touching dummy.",
  ],
  "forty-fives": [
    "The player left of the dealer bids first, clockwise, once each. Pass or raise to 15, 20, 25 or 30. After all passes the dealer takes 15. The bidder calls trump, picks up the three-card kitty and leads after the draw.",
    "Keep up to five. Only trumps are preselected. Keep at least one card, two with six players or three with seven. On a plain lead follow suit or trump. When void you can play anything.",
    "Reneging protects the trump 5, trump J and A♥ above the original trump lead. You can discard off suit only if all trumps you hold are protected. A later 5 does not force your J. A led 5 does if J is your only trump.",
    "Five per trick plus five for the highest trump. Miss the bid and lose its value. At 120 the bidding side wins even if another side scores more. Otherwise highest wins and tied leaders play on alone. Three, five and seven play individually.",
    "If a partner already leads, keep your winners. If beaten, throw the least useful legal card. In black suits 2 beats 3 even in trump.",
  ],
  "seven-six": [
    "Bid clockwise from the dealer’s left. The dealer cannot make the total equal the number of tricks. The exposed trump card stays outside all hands. Play 7 down to 1 and back to 7.",
    "The player on the dealer’s left leads. Follow suit if possible. Trump can lead on the first trick. Later, break trump before leading it unless you hold only trump.",
    "Match your bid exactly for 10 plus the bid. Otherwise score zero. Highest total wins. Count your safe winners and preserve an exit card for after you hit the target.",
  ],
  hearts: [
    "Pass three cards in the indicated direction. Left, right, across, then keep. The 2♣ opens. Follow suit when possible. No trump. Highest card in the suit led wins.",
    "Avoid points on the first trick. Hearts must be broken before leading them unless you hold only hearts. Each heart costs one, Q♠ costs 13. Take all 26 and the others each get 26.",
    "Lowest score when anyone reaches 100 wins. Pass dangerous high spades or create a void so you can unload penalty cards later.",
  ],
  spades: [
    "Bid clockwise from the dealer’s left. Opposite seats are partners. The player left of the dealer leads. Follow suit if possible. Spades are always trump and must be broken before leading unless you hold only spades.",
    "Make your combined bid for 10 per bid trick plus 1 per extra trick. Miss and lose 10 per bid trick. A nil bid is worth +100 for zero tricks or −100 if you take one. Race to 500.",
    "Count sure winners, then short suits you can trump. When your partner bids nil, cover their dangerous cards.",
  ],
  rummy: [
    "Draw one from stock or the discard pile. Lay down sets of matching ranks or runs of at least three consecutive cards in one suit. Add a card to a compatible meld on the table.",
    "Discard one to end your turn. Empty your hand to go out. Cards left cost points. The lowest score wins when a player reaches 100.",
    "Keep connected cards that have multiple ways to meld. A high isolated card costs more if someone goes out. Avoid feeding an opponent’s visible run.",
  ],
  backgammon: [
    "Roll, then move toward point 1. Use both dice where legal. Enter from the bar first. Hit a lone checker, but two or more block the point.",
    "Bring all 15 home, then bear off first.",
  ],
};
function trick(v: View) {
  const t = v.gameType === G.Spades ? Suit.Spades : v.trumpSuit;
  const auction = v.gameType === G.FortyFives && t;
  const suit = (c: Card) => (auction ? effectiveSuit(c, auction) : c.suit);
  const lead = v.currentTrick[0]?.card;
  const rank = (c: Card) => (auction ? strength(c, auction, true) : c.rank);
  const value = (c: Card) =>
    rank(c) +
    (suit(c) === t ? 2000 : lead && suit(c) !== suit(lead) ? -2000 : 0);
  const best = v.currentTrick
    .slice()
    .sort((a, b) => value(b.card) - value(a.card))[0];
  const partner =
    best &&
    (v.gameType === G.Bridge || v.gameType === G.Spades || auction) &&
    best.seatIndex % (v.config.teamCount ?? 2) ===
      v.currentPlayerSeat % (v.config.teamCount ?? 2);
  return { lead, best, partner, value, suit, rank, t };
}
export function bridgePlay(v: View) {
  const { best, value, partner } = trick(v);
  const low = v.legalMoves.slice().sort((a, b) => value(a) - value(b));
  if (!best) return low.find((c) => c.rank === 14) ?? low[0];
  return (!partner && low.find((c) => value(c) > value(best.card))) || low[0];
}
const quizzes: Record<G, string[][]> = {
  "forty-fives": [
    [
      "A low trump leads, then the 5 appears. Your only trump is J. Can you save it?",
      "Yes",
      "No",
      "Only the lead sets protection.",
    ],
    [
      "Which black trump wins?",
      "2♠",
      "3♠",
      "Low black numbers beat higher numbers.",
    ],
    [
      "You make a bid to reach 120. Opponents reach 125. Who wins?",
      "Your side",
      "Opponents",
      "A successful bidder has priority at the target.",
    ],
  ],
  "seven-six": [
    [
      "You bid two and took two. Your next goal?",
      "Lose the rest",
      "Win one more",
      "Even one extra trick spoils the bid.",
    ],
    [
      "Three tricks are available. Earlier bids total two. What can the dealer bid?",
      "Zero",
      "One",
      "One would make the total three.",
    ],
  ],
  hearts: [
    [
      "You can safely discard Q♠ on a later trick. How many points does that move off your hand?",
      "13",
      "1",
      "The queen of spades carries 13 points.",
    ],
    [
      "Why create a void?",
      "Discard penalties later",
      "Win with trump",
      "There is no trump in Hearts.",
    ],
  ],
  spades: [
    [
      "Your partner bids nil and is winning. What helps?",
      "Overtake them",
      "Duck",
      "Protect the nil bonus by keeping their trick count at zero.",
    ],
    [
      "You bid 3 and partner bid 4. How many tricks do you need together?",
      "Seven",
      "Four",
      "Add your bids to find your target.",
    ],
  ],
  rummy: [
    [
      "Which starts a legal run?",
      "4♣ 5♣ 6♣",
      "4♣ 5♦ 6♣",
      "All cards in a run must share a suit.",
    ],
    [
      "Which card is generally safer to discard near the end?",
      "An isolated king",
      "A card in a run",
      "High deadwood is expensive.",
    ],
  ],
  bridge: [
    [
      "How many tricks does 3NT require?",
      "Nine",
      "Three",
      "Add six to the level.",
    ],
    [
      "Who leads against 4♠?",
      "Declarer’s left opponent",
      "Dummy",
      "Dummy appears after the opening lead.",
    ],
    [
      "Balanced 16 high-card points, no prior bid. A natural opening?",
      "1NT",
      "Pass",
      "A standard 1NT opening describes 15–17 balanced points.",
    ],
  ],
  backgammon: [
    [
      "Which point is blocked?",
      "Two opponents",
      "One opponent",
      "A lone checker can be hit.",
    ],
  ],
};
function inPlay(v: View, g: Guide) {
  const { best, partner, value, suit, lead, t } = trick(v);
  const s = v.gameType,
    seat = v.currentPlayerSeat;
  const hand = v.bridge?.dummy === seat ? (v.dummyHand ?? []) : v.myHand;
  const wins = (c: Card) => !!best && value(c) > value(best.card);
  let pick = s === G.Bridge ? bridgePlay(v) : ai.chooseCard(v);
  // Free a dangerous high card while there is still a higher card to hide it under.
  if (
    s === G.Hearts &&
    best &&
    lead &&
    v.legalMoves.some((c) => c.suit === lead.suit)
  ) {
    const duck = v.legalMoves
      .filter((c) => !wins(c))
      .sort((a, b) => b.rank - a.rank);
    const queen = duck.find((c) => c.suit === Suit.Spades && c.rank === 12);
    pick = queen ?? duck[0] ?? pick;
  }
  if (!pick) return;
  const made = v.players[seat].tricksWon,
    bid = v.bids?.[seat] ?? 0;
  const avoid =
    s === G.Hearts ||
    (s === G.SevenSix && made >= bid) ||
    (s === G.Spades && bid === 0);
  const objective =
    s === G.SevenSix
      ? "You have " +
        made +
        " of " +
        bid +
        " tricks. " +
        (avoid ? "Avoid another win." : "You still need " + (bid - made) + ".")
      : s === G.Hearts
        ? "Avoid taking penalties."
        : s === G.Spades && bid === 0
          ? "Keep your nil intact."
          : partner
            ? "Your partner is ahead."
            : s === G.Bridge
              ? "Count winners and preserve entries."
              : "Save stronger cards for later tricks.";
  g.moves = hand.map((c) => {
    const legal = v.legalMoves.some((m) => label(c) === label(m));

    let why = "";
    if (!legal)
      why = lead
        ? "Illegal here. " +
          (s === G.FortyFives
            ? "Follow the original lead " +
              label(lead) +
              " or use a permitted trump. Reneging depends on that lead."
            : "Follow " +
              icons[suit(lead)] +
              " if you can. Check first-trick restrictions.")
        : "This lead is restricted. " + g.rules[0];
    else if (best) {
      const taking = wins(c);
      const cost = value(c) > value(pick) && suit(c) === suit(pick);
      why =
        (taking ? "Beats " : "Cannot beat ") +
        label(best.card) +
        (taking && t && suit(c) === t && suit(best.card) !== t
          ? " by trumping"
          : "") +
        ". ";
      if (taking && avoid) why += "You risk an unwanted trick.";
      else if (taking && partner)
        why +=
          v.gameType === G.Spades && v.bids?.[best.seatIndex] === 0
            ? "Cover your partner’s nil."
            : "You overtake your partner.";
      else if (taking)
        why +=
          cost && wins(pick)
            ? "The cheaper " + label(pick) + " also wins for now."
            : "This puts you ahead for now.";
      else if (avoid)
        why +=
          s === G.Hearts && c.suit === Suit.Spades && c.rank === 12
            ? "You unload 13 points."
            : "This keeps you below the current winner.";
      else if (partner) why += "Leave your partner in front.";
      else if (wins(pick)) why += "You give up a chance to win.";
      else
        why += cost
          ? "Save it by throwing " + label(pick) + "."
          : "You cannot take this trick. Preserve your stronger cards.";
    }
    if (legal && !best) {
      const order =
        t && suit(c) === t
          ? g.trump
          : s === G.FortyFives
            ? plainOrder(c.suit)
                .filter((k) => strength(k, t!, true) > strength(c, t!, true))
                .map(label)
                .concat(label(c))
            : high.split(" ").map((r) => r + icons[c.suit]);
      const higher = order.slice(0, Math.max(0, order.indexOf(label(c))));
      const seen = new Set(
        [
          ...v.myHand,
          ...(v.dummyHand ?? []),
          ...(v.playedCards ?? []).map((x) => x.card),
          ...(v.trumpCard ? [v.trumpCard] : []),
        ].map(label),
      );
      const missing = higher.filter((id) => !seen.has(id));
      const top = !missing.length;
      const trump = t && suit(c) === t;
      const exposure = top
        ? trump || !t
          ? "No unseen higher card can beat it."
          : "No unseen higher card in this suit. A void player could still trump."
        : "Higher cards still unseen in this suit include " +
          missing.slice(0, 3).join(", ") +
          ".";
      why =
        exposure +
        " " +
        (avoid
          ? top
            ? "You risk taking the lead."
            : "A higher response could let you duck."
          : trump
            ? "A trump lead draws out opposing trumps."
            : t
              ? "A plain lead saves your trumps."
              : "Keep an entry to partner’s hand.");
    }
    return { label: label(c), why };
  });
  const good = g.moves.find((m) => m.label === label(pick))!;
  const alt = g.moves.find(
    (m) =>
      m.label !== good.label && v.legalMoves.some((k) => label(k) === m.label),
  );
  g.tip =
    objective +
    " Try " +
    good.label +
    ". " +
    good.why +
    (alt ? " Compare " + alt.label + ". " + alt.why : "");
  if (alt && v.trickNumber % 2 === 1) {
    const first = (pick.rank + v.roundNumber) % 2 === 0;
    const reason = g.tip;
    g.tip =
      objective +
      " Open Test me to choose between " +
      g.moves
        .filter((m) => m === good || m === alt)
        .map((m) => m.label)
        .join(" and ") +
      ", or ask the coach for a hint.";
    g.quiz = {
      question: "Which would the coach play here?",
      choices: first ? [good.label, alt.label] : [alt.label, good.label],
      answer: first ? 0 : 1,
      why: reason,
    };
  }
}
export function guideFor(v: View): Guide {
  const s = v.gameType,
    me = v.mySeat,
    hand = v.myHand;
  const t = s === G.Spades ? Suit.Spades : v.trumpSuit,
    is45 = s === G.FortyFives;
  const trump = t
    ? is45
      ? trumpOrder(t).map(label)
      : high.split(" ").map((r) => r + icons[t])
    : [];
  const ranks = is45
    ? Object.values(Suit)
        .filter((k) => k !== t)
        .map(
          (k) =>
            icons[k] +
            "  " +
            plainOrder(k)
              .sort(
                (a, b) =>
                  strength(b, t ?? Suit.Hearts, true) -
                  strength(a, t ?? Suit.Hearts, true),
              )
              .map((c) => face(c.rank))
              .join(" "),
        )
    : s === G.Rummy
      ? [
          "Runs · A 2 3 4 5 6 7 8 9 10 J Q K A",
          "Ace may be low or high. No wraparound.",
          "Deadwood · A 1, numbers at face value, J Q K 10",
        ]
      : s === G.Backgammon
        ? []
        : ["Each plain suit · " + high];
  const idx = v.roundNumber + v.trickNumber + (v.phase === P.Bidding ? 1 : 0);
  const [question, a, b, why] = quizzes[s][idx % quizzes[s].length];
  const g: Guide = {
    title: titles[s],
    rules: rules[s],
    ranks,
    trump,
    moves: [],
    tip: rules[s][0],
    quiz: {
      question,
      choices: idx % 2 ? [b, a] : [a, b],
      answer: idx % 2,
      why,
    },
  };
  if (!v.config.tutorial) return g;
  if (s === G.Backgammon && v.backgammon && v.phase === P.Playing) {
    const board = v.backgammon;
    const show = (n: number) =>
      n === 25 ? "Bar" : !n ? "Off" : String(me === 0 ? n : 25 - n);
    const count = (n: number) => board.points[n] * (me === 0 ? 1 : -1);
    const moves = board.moves
      .map((m) => {
        const hit = m.to !== 0 && count(m.to) === -1,
          cover = count(m.to) === 1;
        const risk = count(m.from) === 2;
        return {
          label: show(m.from) + " → " + show(m.to),
          value: (m.to === 0 ? 5 : hit ? 4 : cover ? 3 : 0) - (risk ? 1 : 0),
          why:
            (m.to === 0
              ? "Bear off a checker."
              : hit
                ? "Hit a lone checker. Your opponent must re-enter."
                : cover
                  ? "Make a point with two checkers to block this space."
                  : "Advance by " + m.die + " pips.") +
            (risk
              ? " This leaves one checker exposed on " + show(m.from) + "."
              : ""),
        };
      })
      .sort((a, b) => b.value - a.value);
    g.moves = moves.map(({ label, why }) => ({ label, why }));
    g.tip =
      me !== v.currentPlayerSeat
        ? "Watch for exposed checkers and count your opponent’s remaining dice."
        : !board.roll.length
          ? "Roll the dice to start your turn. Doubles give you four moves."
          : moves.length
            ? "Consider " + moves[0].label + ". " + moves[0].why
            : "No legal moves remain. End your turn.";
  } else if (v.phase === P.Passing && !v.passed) {
    const selected = ai.choosePassCards(v, 3);
    g.tip =
      "Pass " +
      selected.map(label).join(", ") +
      ". Shed high spades and high cards that could force you to take points.";
    g.moves = hand.map((c) => ({
      label: label(c),
      why:
        (selected.includes(c) ? "Pass · " : "Keep · ") +
        (c.rank >= 12
          ? "High ranks can trap you in the lead."
          : "Lower ranks help you duck."),
    }));
  } else if (v.phase === P.Bidding && v.currentPlayerSeat === me) {
    if (s === G.Bridge) {
      const hcp = hand.reduce((n, c) => n + Math.max(0, c.rank - 10), 0);
      g.tip =
        hcp +
        " high-card points. Try " +
        callName(bridgeBid(v)) +
        ". " +
        rules[s][3];
    } else if (is45 && v.legalTrumpCalls?.length)
      g.tip =
        "Call " +
        icons[ai.chooseTrump(v)] +
        ". Favor length and the protected top trumps before you see the kitty.";
    else
      g.tip =
        "Try " +
        ai.chooseBid(v) +
        ". " +
        (is45
          ? "Estimate five per winning trick plus five for the highest trump. A missed bid costs its full value."
          : rules[s].at(-1));
  } else if (v.phase === P.Drawing && t) {
    const kept = hand
      .filter((c) => isTrump(c, t))
      .sort((a, b) => strength(b, t, true) - strength(a, t, true))
      .slice(0, 5);
    g.tip =
      (kept.length
        ? "Keep " + kept.map(label).join(", ") + ". "
        : "No trump to recommend. ") +
      "Trump can beat any plain suit. You choose any extras needed to reach " +
      v.minKeep +
      ".";
    g.moves = hand.map((c) => ({
      label: label(c),
      why: kept.includes(c)
        ? "Keep this trump. It can win outside its suit."
        : isTrump(c, t)
          ? "Five stronger trumps already fill the hand."
          : "A plain card only wins in its own suit.",
    }));
  } else if (
    v.phase === P.Playing &&
    (v.controller ?? v.currentPlayerSeat) === me
  ) {
    if (s === G.Rummy && hand.length) {
      const sets = findMelds(hand),
        discard = chooseDiscard(v),
        fit = v.legalLayOffs?.[0];
      g.tip =
        v.rummyPhase === "draw"
          ? chooseDrawSource(v) === "stock"
            ? "Draw from stock. The visible discard has little connection to your hand."
            : "Take " +
              label(v.discardTop!) +
              ". It helps build a set or a run."
          : sets.length
            ? "Meld " +
              sets[0].map(label).join(" ") +
              ". Lock in a combination before discarding."
            : fit
              ? "Lay off " + label(fit.card) + " on the matching meld."
              : "Consider discarding " +
                label(discard) +
                ". Reduce isolated deadwood.";
      g.moves = hand.map((c) => ({
        label: label(c),
        why: sets.flat().some((k) => label(k) === label(c))
          ? "Part of a ready meld."
          : hand.some(
                (k) =>
                  k !== c &&
                  (k.rank === c.rank ||
                    (k.suit === c.suit && Math.abs(k.rank - c.rank) <= 2)),
              )
            ? "Connects with a potential meld."
            : "Isolated · " +
              (c.rank === 14 ? 1 : Math.min(c.rank, 10)) +
              " deadwood points.",
      }));
    } else if (v.legalMoves.length) inPlay(v, g);
  } else if (v.phase === P.TrickResolution)
    g.tip = "Review the winning card and the lead. " + rules[s].at(-1);
  else if (v.phase === P.GameOver || v.phase === P.RoundScoring)
    g.tip = "Review your score. " + rules[s].at(-1);
  else g.tip = rules[s].at(-1)!;
  return g;
}

// Interpret card names and the common intents locally. The coach only receives the viewer's state.
export function answer(v: View, question: string, cards: string[]) {
  const g = v.guide!,
    q = question
      .toLowerCase()
      .replace(/clubs?/g, "♣")
      .replace(/diamonds?/g, "♦")
      .replace(/hearts?/g, "♥")
      .replace(/spades?/g, "♠")
      .replace(/ace/g, "a")
      .replace(/king/g, "k")
      .replace(/queen/g, "q")
      .replace(/jack/g, "j")
      .replace(/ten/g, "10")
      .replace(/\s+of\s+|\s+/g, "");
  const hint =
    g.quiz.question === "Which would the coach play here?" ? g.quiz.why : g.tip;
  const matches = g.moves.filter(
    (m) =>
      cards.includes(m.label) ||
      q.includes(m.label.toLowerCase().replace(/\s/g, "")),
  );
  if (matches.length)
    return matches.map((m) => m.label + " · " + m.why).join("\n") + "\n" + hint;
  if (
    v.bridge &&
    /score|points|down|overtrick|need|make|contract/i.test(question) &&
    v.bridge.declarer !== undefined
  ) {
    const b = v.bridge,
      side = v.bridge.declarer % 2,
      need = v.contract!;
    const won = v.players[side].tricksWon + v.players[side + 2].tricksWon;
    return (
      b.contract +
      " needs " +
      need +
      " tricks. Declarer’s side has " +
      won +
      ". At " +
      (b.vulnerable[side] ? "vulnerable" : "non-vulnerable") +
      " scoring, making exactly earns " +
      bridgeScore(b.bid, b.factor, b.vulnerable[side], need) +
      " points. One down gives defenders " +
      -bridgeScore(b.bid, b.factor, b.vulnerable[side], need - 1) +
      "."
    );
  }
  if (/reneg|renege|hold back/i.test(question) && v.gameType === G.FortyFives)
    return g.rules[2];
  if (g.ranks.length && /rank|order|highest|beats|strongest/i.test(question))
    return [
      ...(g.trump.length ? ["Trump · " + g.trump.join(" ")] : []),
      ...g.ranks,
    ].join("\n");
  if (/score|point|penalt|win the game/i.test(question))
    return (
      g.rules
        .filter((x) => /score|point|penalt|bonus|100|120|bid trick/i.test(x))
        .join(" ") || g.rules.at(-1)!
    );
  if (/lead|dealer|clockwise|bid|double|dummy/i.test(question))
    return g.rules.slice(0, 2).join(" ") + " " + g.tip;
  if (/strateg|tactic|plan/i.test(question))
    return g.rules.at(-1) + " " + g.tip;
  if (/rules|how (do|to)|teach/i.test(question)) return g.rules.join("\n");
  if (
    /why|play|move|better|keep|discard|compare|should|card|pass|hint|trump/i.test(
      question,
    )
  )
    return hint;
  return "I can explain the current move, compare cards in your hand, or help with bidding, scoring and strategy. Try “What should I play?”";
}
