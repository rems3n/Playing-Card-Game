"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  auctionTeamCount,
  GamePhase as Phase,
  type VisibleGameState as View,
} from "@card-game/shared-types";
import { Dialog } from "../Dialog";
import { id, suitName } from "./TableCards";

// Wait for a decision the player controls. A bot turn or a trick animation
// could end while the player is still reading.
export function lessonFor(s: View) {
  if (
    !s.config.tutorial ||
    s.gameType !== "forty-fives" ||
    s.config.targetScore !== 120
  )
    return;
  const teams = auctionTeamCount(s.players.length, s.config.teamCount);
  if (s.playoffTeams && !s.playoffTeams.includes(s.mySeat % teams)) return;
  if (s.phase === Phase.RoundScoring && !s.autoDeal) return "score";
  if (s.phase === Phase.Drawing && !s.myKeep && s.trumpSuit) return "draw";
  if (s.currentPlayerSeat !== s.mySeat) return;
  if (s.phase === Phase.Bidding) {
    if (s.legalTrumpCalls?.length) return "trump";
    if (s.legalBids?.length) return "bid";
  }
  if (
    s.phase === Phase.Playing &&
    s.trumpSuit &&
    s.legalMoves.length &&
    s.myHand.length > 1
  )
    return s.currentTrick.length ? "follow" : "lead";
}
type Topic = NonNullable<ReturnType<typeof lessonFor>>;

function Cards({ cards }: { cards: string[] }) {
  return (
    <div className="lesson-cards">
      {cards.map((c) => (
        <span key={c} data-red={/[♥♦]/.test(c)}>
          {c}
        </span>
      ))}
    </div>
  );
}

function BidExample() {
  const [bid, choose] = useState(15);
  return (
    <div className="lesson-example">
      <b>Try a practice bid</b>
      <p>You won three tricks for 15 points. An opponent earned the bonus.</p>
      <div role="group" aria-label="Example bids">
        {[15, 20, 25, 30].map((n) => (
          <button key={n} aria-pressed={n === bid} onClick={() => choose(n)}>
            {n}
          </button>
        ))}
      </div>
      <p aria-live="polite">
        {bid === 15
          ? "You met your bid. Add 15 points."
          : "You missed your bid of " + bid + ". Subtract " + bid + " points."}
      </p>
    </div>
  );
}

function bidPages(s: View, teams: number) {
  const team = teams < s.players.length;
  const bids = s.legalBids ?? [];
  const minimum = Math.min(...bids.filter((n) => n > 0));
  const high = Math.max(0, ...(s.bids ?? []).map((n) => n ?? 0));
  const forced = !bids.includes(-1);
  const partner = s.players.find(
    (p) => p.seatIndex !== s.mySeat && p.seatIndex % teams === s.mySeat % teams,
  );
  const goal = team
    ? "You and " +
      (partner?.displayName || "your partner") +
      " share a score. Work together to reach 120 points."
    : "Your goal is to reach 120 points. Each player scores separately.";
  return [
    {
      title: "How do you win?",
      next: "What is a bid?",
      body: (
        <>
          <p>{goal}</p>
          <p>
            Each hand has five <b>tricks</b>. In a trick, everyone plays one
            card. The winner earns <b>5 points</b>.
          </p>
          <p>
            One suit is special. It is called <b>trump</b>. The strongest trump
            wins. If no one plays trump, the strongest card in the first suit
            wins.
          </p>
          <div className="lesson-example">
            <b>Suppose hearts are trump.</b>
            <Cards cards={["K♠", "5♥"]} />
            <p>
              The 5♥ beats K♠ because any trump beats a non-trump. The strongest
              trump played in the whole hand earns <b>5 extra points</b>.
            </p>
          </div>
        </>
      ),
    },
    {
      title: "What is a bid?",
      next: "Look at my cards",
      body: (
        <>
          <p>
            A <b>bid</b> is the number of points you promise to earn this hand.
            {team && " Your partner’s points count too."}
          </p>
          <p>
            The highest bidder chooses trump. If you hold several hearts, you
            can make them all trumps.
          </p>
          <p>
            If you meet your winning bid, you keep every point you earn. If you
            miss, you lose the full bid.
          </p>
          <BidExample />
        </>
      ),
    },
    {
      title: forced
        ? "Why must you bid?"
        : !Number.isFinite(minimum)
          ? "Why must you pass?"
          : "Should you bid or pass?",
      body: (
        <>
          <p>
            Each player gets one turn to bid.{" "}
            {forced
              ? "If everyone else passes, the dealer must bid 15."
              : !Number.isFinite(minimum)
                ? "No one can beat 30, the maximum bid."
                : high
                  ? "The high bid is " +
                    high +
                    ". You must bid at least " +
                    minimum +
                    " to beat it."
                  : "Bids start at 15. Each new bid must be higher."}
          </p>
          {!forced && (
            <p>
              If you <b>pass</b>, someone else chooses trump. You still play and
              earn points.
            </p>
          )}
          <Cards cards={s.myHand.map(id)} />
          {Number.isFinite(minimum) && (
            <p>
              {minimum === 30
                ? "You need all five tricks and the bonus to make 30."
                : "To make " +
                  minimum +
                  ", you need " +
                  minimum / 5 +
                  " tricks, or " +
                  (minimum / 5 - 1) +
                  " tricks and the bonus."}{" "}
              The top trumps are the 5, the jack and A♥, in that order.
            </p>
          )}
        </>
      ),
    },
  ];
}

function score(s: View, teams: number) {
  const bidder = s.declarerSeat;
  if (bidder === undefined || !s.contract) return null;
  const side = bidder % teams;
  const tricks = s.players.reduce(
    (sum, p) => sum + (p.seatIndex % teams === side ? p.tricksWon : 0),
    0,
  );
  const bonus =
    s.highTrumpSeat !== undefined && s.highTrumpSeat % teams === side;
  const total = tricks * 5 + (bonus ? 5 : 0);
  const who =
    side === s.mySeat % teams
      ? teams < s.players.length
        ? "Your team"
        : "You"
      : teams < s.players.length
        ? "The bidding team"
        : s.players[bidder].displayName;
  return (
    <div className="lesson-example">
      <b>
        {who} bid {s.contract}.
      </b>
      <p>
        {tricks} {tricks === 1 ? "trick" : "tricks"} × 5 points
        {bonus ? " + 5 bonus points" : ""} = {total} points.
      </p>
      <p>
        {total < s.contract
          ? "That falls short, so " + s.contract + " points come off the score."
          : "That meets the bid, so all " + total + " points count."}
      </p>
    </div>
  );
}

function pagesFor(
  topic: Topic,
  s: View,
): { title: string; next?: string; body: ReactNode }[] {
  const teams = auctionTeamCount(s.players.length, s.config.teamCount);
  if (topic === "bid") return bidPages(s, teams);
  if (topic === "score")
    return [
      {
        title: "How did the bid turn out?",
        body: (
          <>
            <p>
              Each trick earns 5 points. The strongest trump played in the hand
              earns another 5.
            </p>
            {score(s, teams)}
            <p>
              Only the winning bidder{" "}
              {teams < s.players.length ? "and their partner risk" : "risks"}{" "}
              losing points. Everyone else keeps what they earned.
            </p>
          </>
        ),
      },
    ];
  if (topic === "trump")
    return [
      {
        title: "Which suit helps you most?",
        body: (
          <>
            <p>
              You won the bid of {s.contract}. Now choose trump. Every trump
              beats every non-trump card.
            </p>
            <Cards cards={s.myHand.map(id)} />
            <p>
              Look for the 5 and jack of the same suit. They become the two
              strongest cards if you choose that suit. The ace of hearts is
              always third, even if you choose another suit.
            </p>
            <p>
              Several trumps can help you win more tricks. Choose before you see
              the three extra cards.
            </p>
          </>
        ),
      },
    ];
  const trump = s.trumpSuit!;
  const suit = suitName[trump].toLowerCase();
  const isTrump = (card: View["myHand"][number]) =>
    card.suit === trump || id(card) === "A♥";
  if (topic === "draw")
    return [
      {
        title: "Which cards should you keep?",
        body: (
          <>
            <p>
              {s.declarerSeat === s.mySeat
                ? "You won the bid, so you get three extra cards. The + marks these cards, called the kitty."
                : "The highest bidder chose " +
                  suit +
                  " as trump and gets three extra cards, called the kitty."}
            </p>
            <p>
              Keep the cards most likely to win tricks. A weak card outside the
              trump suit can only win if someone starts with that suit and
              nobody plays trump.
            </p>
            <div className="lesson-example">
              <b>These are the strongest trumps, in order.</b>
              <Cards cards={s.guide?.trump.slice(0, 3) ?? []} />
              <p>The ace of hearts always counts as trump.</p>
            </div>
            <p>
              A check means you will keep that card. Keep {s.minKeep ?? 1} to 5
              cards. You draw enough new cards to finish with five.
            </p>
          </>
        ),
      },
    ];
  if (topic === "lead")
    return [
      {
        title: "Why does the first card matter?",
        body: (
          <>
            <p>
              Playing first is called <b>leading</b>. The highest bidder leads
              the first trick. After that, each winner leads the next trick.
            </p>
            <p>
              If you lead a trump, other players usually have to play one too.
              That can use up their trumps and help your other cards win later.
            </p>
            <p>
              If you lead another suit, you keep your trumps for later. Someone
              else can still beat your card with a trump.
            </p>
          </>
        ),
      },
    ];
  const first = s.currentTrick[0].card;
  const led = suitName[first.suit].toLowerCase();
  const follows = s.myHand.some((c) => !isTrump(c) && c.suit === first.suit);
  const canSave = s.legalMoves.some((c) => !isTrump(c));
  return [
    {
      title: "Which cards can you play?",
      body: (
        <>
          <p>
            The first card is <b>{id(first)}</b>.{" "}
            {isTrump(first)
              ? "It counts as trump."
              : "That makes " + led + " the suit to follow."}
          </p>
          <p>
            {isTrump(first)
              ? !s.myHand.some(isTrump)
                ? "You have no trumps, so you can play any card. Save cards that might win a later trick."
                : canSave
                  ? "You can save your trumps. Each one is among the top three and beats the first card, so you may play another suit."
                  : "You must play a trump. You can save all your trumps only when each is among the top three and beats the first card."
              : follows
                ? "You have " +
                  led +
                  ", so you can follow suit by playing one. You can also play a trump to beat every non-trump card."
                : "You have no cards in that suit, so you can play any card. Only a trump can win for you."}
          </p>
          <p>
            The strongest trump wins. If nobody plays one, the strongest card in
            the first suit wins. The winner earns 5 points and leads next.
          </p>
        </>
      ),
    },
  ];
}

export function AuctionLessons({
  s,
  topic,
  replay,
  close,
}: {
  s: View;
  topic: Topic;
  replay: boolean;
  close: () => void;
}) {
  const [step, setStep] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const pages = pagesFor(topic, s);
  const page = pages[step];
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [step]);
  return (
    <Dialog open onClose={close} titleId="auction-lesson-title">
      <section className="auction-lesson">
        <header>
          <span>
            Auction 45s
            {pages.length > 1 && " · " + (step + 1) + " of " + pages.length}
          </span>
          <button onClick={close}>{replay ? "Close" : "Skip lesson"}</button>
        </header>
        <div className="lesson-body" key={step}>
          <h2 ref={title} tabIndex={-1} id="auction-lesson-title">
            {page.title}
          </h2>
          {page.body}
          {!page.next && topic !== "score" && (
            <div className="lesson-advice">
              <b>Coach’s advice</b>
              <p>{s.guide?.tip}</p>
            </div>
          )}
        </div>
        <footer>
          {step > 0 && <button onClick={() => setStep(step - 1)}>Back</button>}
          <button
            className="lesson-next"
            onClick={page.next ? () => setStep(step + 1) : close}
          >
            {page.next ?? "Return to game"}
          </button>
        </footer>
      </section>
    </Dialog>
  );
}
