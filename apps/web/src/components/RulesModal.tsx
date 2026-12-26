"use client";

import { Dialog } from "./Dialog";

interface RulesModalProps {
  classic?: boolean;
  gameType: "hearts" | "spades" | "forty-fives" | "rummy" | "seven-six" | "backgammon" | "bridge";
  open: boolean;
  onClose: () => void;
}

const HEARTS_RULES = {
  title: "Hearts",
  overview:
    "A trick-taking game where the goal is to avoid taking hearts and the Queen of Spades. The player with the lowest score at the end wins.",
  players: "4 players",
  deck: "Standard 52-card deck",
  goal: "Have the fewest points when any player reaches 100.",
  sections: [
    {
      heading: "Dealing & Passing",
      items: [
        "Each player is dealt 13 cards.",
        "Before each round, pass 3 cards to another player: left, right, across, then no pass (repeating).",
      ],
    },
    {
      heading: "Playing Tricks",
      items: [
        "The player with the 2 of Clubs leads the first trick.",
        "Players must follow the lead suit if possible. If not, they may play any card.",
        "The highest card of the lead suit wins the trick.",
        "The trick winner leads the next trick.",
      ],
    },
    {
      heading: "Restrictions",
      items: [
        'Hearts cannot be led until a heart has been played on a previous trick ("breaking hearts").',
        "No points may be played on the first trick (no hearts or Queen of Spades).",
      ],
    },
    {
      heading: "Scoring",
      items: [
        "Each heart taken = 1 point.",
        "Queen of Spades = 13 points.",
        "Shooting the Moon: If one player takes ALL hearts and the Queen of Spades, they score 0 and everyone else gets 26 points.",
        "Game ends when a player reaches 100 points. Lowest score wins.",
      ],
    },
  ],
};

const SPADES_RULES = {
  title: "Spades",
  overview:
    "A partnership trick-taking game where spades are always trump. Bid the number of tricks you think your team will take, then try to hit your bid.",
  players: "4 players (2 teams of 2, partners sit across)",
  deck: "Standard 52-card deck",
  goal: "First team to reach 500 points wins.",
  sections: [
    {
      heading: "Dealing & Bidding",
      items: [
        "Each player is dealt 13 cards.",
        "Starting left of the dealer, each player bids the number of tricks they expect to take (1–13).",
        "Partners' bids are added together as the team's contract.",
        "Nil bid: Bid 0 tricks for a bonus — but if you take any trick, it's a penalty.",
      ],
    },
    {
      heading: "Playing Tricks",
      items: [
        "The player left of the dealer leads the first trick.",
        "Players must follow the lead suit if possible.",
        "If you can't follow suit, you may play any card (including a spade to trump).",
        "Spades beat all other suits. Highest card of the lead suit wins unless trumped.",
      ],
    },
    {
      heading: "Restrictions",
      items: [
        'Spades cannot be led until a spade has been used to trump another suit ("breaking spades").',
      ],
    },
    {
      heading: "Scoring",
      items: [
        "Making your bid: team scores 10 × bid. Each overtrick (bag) = 1 point.",
        "Failing your bid: team loses 10 × bid.",
        "Nil bonus: +100 for success, −100 for failure.",
        "Sandbagging: Every 10 accumulated bags = −100 point penalty.",
        "First team to 500 wins. If both reach 500 on the same round, highest score wins.",
      ],
    },
  ],
};

const CLASSIC_RULES = {
  title: "45s",
  overview:
    "Bid for the right to name trump, then take tricks. Each trick is worth 5 points and the highest trump played is worth 5 more, so 30 points are on the table every hand. A side that bids and falls short loses its bid instead of scoring.",
  players:
    "2, 4 or 6 players. Partners sit across from each other. Six play in three pairs.",
  deck: "All 52 cards",
  goal: "First side to 45 points wins.",
  sections: [
    {
      heading: "The auction",
      items: [
        "Everyone is dealt 5 cards. Bidding starts to the dealer's left.",
        "Bid 15, 20, 25 or 30, or pass. Each bid must beat the one before it.",
        "Only the dealer may take the bid at the standing level, and the dealer speaks last.",
        "If everyone passes to the dealer, the dealer must bid at least 15.",
        "The winner names any suit as trump and leads the first trick.",
      ],
    },
    {
      heading: "Trump, strongest first",
      items: [
        "The 5 of trump is the highest card in the game.",
        "Then the jack of trump.",
        "Then the ace of hearts — which is trump whatever the trump suit is.",
        "Then the ace of trump (unless hearts are trump), the king and the queen.",
        "Then the numbers: highest first in a red trump suit, lowest first in a black one. With clubs as trump the 2 beats the 10.",
      ],
    },
    {
      heading: "Plain suits",
      items: [
        "Red suits run ace, king, queen, jack, then 10 down to 2.",
        "Black suits run king, queen, jack, ace, then 2 up to 10 — the low cards are the strong ones.",
        "Hearts has no ace as a plain suit: the ace of hearts is always trump.",
      ],
    },
    {
      heading: "Playing tricks",
      items: [
        "Follow the suit led if you can. Any trump beats any plain card.",
        "Reneging: if a trump is led, you may hold back the 5 of trump, the jack of trump or the ace of hearts — but only if the card you hold outranks the one led.",
        "You must play a top trump if a higher trump is led, and ordinary trumps must always follow.",
        "Five tricks are played each hand.",
      ],
    },
    {
      heading: "Scoring",
      items: [
        "5 points for each trick you take.",
        "5 points to whoever played the highest trump in the hand.",
        "The side that won the auction must reach its bid. If it falls short it loses the bid instead of scoring.",
        "Each defending team scores what it takes.",
        "First side to 45 wins.",
      ],
    },
  ],
};

const FORTY_FIVES_RULES = {
  title: "Auction 45s",
  overview:
    "A trick is one card from each player. A hand lasts five tricks. Your bid is how many points you think your side can win in that hand.",
  players: "Two play head-to-head. Three, five or seven play cut-throat and score individually. Four or six play in pairs. With six players, partners sit in seats 1 and 4, 2 and 5, and 3 and 6.",
  deck: "52 cards",
  goal: "First side to 120 points",
  sections: [
    {
      heading: "Auction & kitty",
      items: [
        "Each player gets five cards. Starting left of the dealer, bid once or pass. Raise to 15, 20, 25 or 30. If everyone passes to the dealer, the dealer takes 15.",
        "The highest bidder picks trump, the suit that beats the others. They then take the kitty, three extra cards only they can see.",
      ],
    },
    {
      heading: "Discard & draw",
      items: [
        "Checked cards stay in your hand. Tap a card to change it. Keep one to five cards, or at least two with six players and three with seven. The rest are discarded.",
        "Once everyone confirms, you draw back to five cards. The bidder plays first.",
      ],
    },
    {
      heading: "Play a trick",
      items: [
        "The ace of hearts always counts as trump. If someone leads a different suit, match that suit or play trump. If you have none of the suit led, play any card.",
        "Reneging lets you save the 5 of trump, J of trump or A♥ when it outranks the trump led. You may discard off suit only if every trump you hold is protected. With just J as trump, follow a 5 lead. If a lower trump was led and the 5 came later, you may save J.",
        "The highest trump wins. If no one plays trump, the highest card of the first suit wins. The winner starts the next trick.",
      ],
    },
    {
      heading: "High to low",
      items: [
        "Top trumps are 5, J, A♥, ace of trump (if different), K, Q. Red numbers descend from 10 to 2, skipping 5.",
        "In clubs and spades, 2 beats 3 even in trump. Black trump numbers after Q go 2, 3, 4, 6, 7, 8, 9, 10.",
        "Plain suits start K, Q, J. Black numbers run 2 up to 10, red numbers 10 down to 2. A plain black ace sits below J. A plain A♦ ranks last.",
      ],
    },
    {
      heading: "Scoring",
      items: [
        "Each trick earns 5 points. Playing the highest trump of the hand earns 5 more.",
        "If you bid 20 and win 25, add 25 to your score. If you bid 20 and win only 15, subtract 20 from your score.",
        "Reach 120 to win. If the bidder’s side reaches 120 it wins even if another side finishes higher. Otherwise the highest score wins. Tied leaders at 120 or more keep playing with just those sides until one wins.",
      ],
    },
  ],
};
const RUMMY_RULES = {
  title: "Rummy",
  overview:
    "A classic card game where you draw and discard to form melds — sets of matching ranks or runs of consecutive cards in the same suit. Be the first to go out!",
  players: "2-6 players",
  deck: "Standard 52-card deck",
  goal: "Have the fewest points when any player reaches the target score.",
  sections: [
    {
      heading: "Dealing",
      items: [
        "2 players: 10 cards each.",
        "3-4 players: 7 cards each.",
        "5-6 players: 6 cards each.",
        "Remaining cards form a face-down draw pile. The top card is flipped to start the discard pile.",
      ],
    },
    {
      heading: "On Your Turn",
      items: [
        "Draw one card — either from the draw pile (face down) or the top of the discard pile (face up).",
        "Optionally lay down melds from your hand.",
        "Discard one card face up onto the discard pile to end your turn.",
      ],
    },
    {
      heading: "Melds",
      items: [
        "Set: 3 or 4 cards of the same rank (e.g., three Kings).",
        "Run: 3 or more consecutive cards of the same suit (e.g., 4-5-6 of Hearts).",
        "Aces can be low (A-2-3) but not wrap around (K-A-2).",
      ],
    },
    {
      heading: "Going Out & Scoring",
      items: [
        'A player "goes out" when they have no cards left (through melding and/or discarding).',
        "Other players score penalty points for cards left in hand: face cards = 10, Aces = 1, number cards = face value.",
        "The player who went out scores 0 for the round.",
        "Game ends when someone reaches the target score. Lowest total score wins.",
      ],
    },
  ],
};

const SEVEN_SIX_RULES = {
  title: "Seven-Six",
  overview: "Bid how many tricks you’ll take. Each player scores separately.",
  players: "2–7 players",
  deck: "52 cards, aces high",
  goal: "Have the most points after 13 hands.",
  sections: [
    {
      heading: "The deal",
      items: [
        "Start with seven cards each. Deal one fewer each hand down to one, then one more each hand back to seven.",
        "The high card in a draw picks the first dealer. The deal moves clockwise each hand.",
        "Turn up one extra card. Its suit is trump. Nobody can play that card.",
      ],
    },
    {
      heading: "Your bid",
      items: [
        "Start left of the dealer and go clockwise. Bid any number from zero to the number of cards in your hand.",
        "The dealer bids last. The total of all bids cannot equal the number of tricks available.",
      ],
    },
    {
      heading: "Each trick",
      items: [
        "The player to the dealer’s left leads first. Everyone plays one card clockwise. Follow the first suit if you can. Otherwise play any card.",
        "You can lead trump on the first trick of each hand. After that, lead trump if it has been played or you hold only trump.",
        "Highest trump wins. If nobody played trump, the highest card of the first suit wins. The winner leads next.",
      ],
    },
    {
      heading: "Scoring",
      items: [
        "Take exactly your bid to earn 10 points plus your bid. Take more or fewer and score zero.",
        "Bid zero and take no tricks to earn 10 points. Bid three and take three to earn 13.",
      ],
    },
  ],
};

const RULES: Record<string, typeof HEARTS_RULES> = {
  hearts: HEARTS_RULES,
  spades: SPADES_RULES,
  "forty-fives": FORTY_FIVES_RULES,
  bridge: {
    title:"Bridge",overview:"Partners sit opposite. Bid and play four boards with duplicate scoring.",
    players:"4 players in two pairs",deck:"52 cards, 13 each",goal:"Earn the most points across four deals.",
    sections:[
      {heading:"Auction",items:["The dealer calls first. Go clockwise. Bid higher in level or strain (♣ ♦ ♥ ♠ NT), pass, double an opposing bid or redouble a doubled contract. Three passes close the auction. Four opening passes score zero."]},
      {heading:"Play",items:["The first player on the declaring side to name the final strain is declarer. The player to their left leads. Declarer plays dummy after the opening lead. Follow suit if possible. Highest trump wins, otherwise the highest card in the led suit wins."]},
      {heading:"Scoring",items:["Take six plus the level. Contract points are 20 per minor, 30 per major and 40 then 30 in NT. Vulnerability, doubles, overtricks, games and slams affect the score."]}
    ]
  },
  backgammon: {
    title: "Backgammon", overview: "Your checkers travel from 24 toward 1. The other player moves the opposite way.",
    players: "2 players", deck: "30 checkers and 2 dice", goal: "Bear off all 15 checkers first.",
    sections: [
      {heading:"Roll and move", items:[
        "Each side starts with one die. Ties reroll. The higher roll starts using both dice.",
        "Tap a checker, then a highlighted destination. Each die is a separate move. Doubles give four moves.",
        "Use as many dice as possible. If only one can be played, use the higher one when possible. Undo changes a move before you end the turn."
      ]},
      {heading:"Hits and blocks",items:[
        "Two or more opposing checkers block a point. Land on one opposing checker to send it to the bar.",
        "Enter from the bar before moving anything else. A 1 enters on 24, a 6 on 19. Pass if blocked."
      ]},
      {heading:"Bear off",items:[
        "Get all your checkers to points 1–6. Select a checker, then tap your highlighted tray or Bear off to remove it with an exact roll, or use a larger die on your farthest checker.",
        "A win scores 1. If the opponent has none off, score 2 for a gammon, or 3 for a backgammon if they still have a checker on the bar or in your home. Each game stands alone without a doubling cube."
      ]}
    ]
  },
  rummy: RUMMY_RULES,
  "seven-six": SEVEN_SIX_RULES,
};

export function RulesModal({
  classic,
  gameType,
  open,
  onClose,
}: RulesModalProps) {
  const rules =
    classic && gameType === "forty-fives" ? CLASSIC_RULES : RULES[gameType];
  if (!rules) return null;

  return (
    <Dialog open={open} onClose={onClose} titleId="rules-title">
      <div className="bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col ">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] shrink-0">
          <h2 id="rules-title" className="text-base font-bold">
            {rules.title} — How to Play
          </h2>
          <button
            onClick={onClose}
            aria-label="Close rules"
            className="min-h-11 min-w-11 p-1 rounded-md hover:bg-white/[0.08] transition-colors text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-4">
          <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
            {rules.overview}
          </p>

          <div className="flex flex-wrap gap-4 text-[12px]">
            <div className="flex items-center gap-1.5">
              <span className="text-[var(--text-muted)]">Players:</span>
              <span className="text-[var(--text-primary)]">
                {rules.players}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[var(--text-muted)]">{gameType === "backgammon" ? "Equipment" : "Deck"}:</span>
              <span className="text-[var(--text-primary)]">{rules.deck}</span>
            </div>
          </div>

          <div className="px-3 py-2 rounded-lg bg-[var(--accent-gold)]/8 border border-[var(--accent-gold)]/15">
            <span className="text-[12px] font-semibold text-[var(--accent-gold)]">
              Goal:{" "}
            </span>
            <span className="text-[12px] text-[var(--text-secondary)]">
              {rules.goal}
            </span>
          </div>

          {rules.sections.map((section) => (
            <div key={section.heading}>
              <h3 className="text-[13px] font-semibold mb-1.5">
                {section.heading}
              </h3>
              <ul className="space-y-1">
                {section.items.map((item, i) => (
                  <li
                    key={i}
                    className="flex gap-2 text-[12px] text-[var(--text-secondary)] leading-relaxed"
                  >
                    <span className="text-[var(--text-muted)] shrink-0 mt-0.5">
                      •
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--border-subtle)] shrink-0">
          <button
            onClick={onClose}
            className="w-full min-h-[46px] py-2 text-[14px] font-medium bg-[var(--accent-green)] text-white rounded-lg hover:brightness-110 transition-all touch-manipulation"
          >
            Got it
          </button>
        </div>
      </div>
    </Dialog>
  );
}
