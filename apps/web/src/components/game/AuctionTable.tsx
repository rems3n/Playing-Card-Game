"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  GamePhase as Phase,
  type VisibleGameState as State,
  type Card,
  type PlayedCard,
} from "@card-game/shared-types";
import { useGameStore } from "@card-game/shared-store";
import { useSocket } from "@/hooks/useSocket";
import { Dialog } from "../Dialog";
import { RulesModal } from "../RulesModal";
import { useConnection } from "../ConnectionProvider";
import { ReadingSize } from "../ReadingSize";
import { TableChat } from "./TableChat";

const symbol: Record<string, string> = { H: "♥", D: "♦", C: "♣", S: "♠" };
const suitName: Record<string, string> = {
  H: "Hearts",
  D: "Diamonds",
  C: "Clubs",
  S: "Spades",
};
const rank = (c: Card) => ["J", "Q", "K", "A"][c.rank - 11] ?? String(c.rank);
const id = (c: Card) => rank(c) + symbol[c.suit];
const cardName = (c: Card) =>
  (["Jack", "Queen", "King", "Ace"][c.rank - 11] ?? String(c.rank)) +
  " of " +
  suitName[c.suit];
const red = (s: string) => s === "H" || s === "D";
const signed = (n: number) => (n > 0 ? "+" + n : n);
// Vector pips avoid the emoji substitution and clipping of system suit fonts.
const pips: Record<string, string> = {
  H: "M20 36C16 31 2 22 2 12C2 1 15 -1 20 8C25 -1 38 1 38 12C38 22 24 31 20 36Z",
  D: "M20 0L35 20L20 40L5 20Z",
  C: "M18 27C12 35 1 31 1 22C1 16 7 12 13 14C6 2 24 -5 29 6Q31 10 27 14C33 12 39 16 39 22C39 31 28 35 22 27Q22 34 28 38H12Q18 34 18 27Z",
  S: "M20 1C17 7 2 15 2 23C2 32 13 35 18 27Q18 34 12 39H28Q22 34 22 27C27 35 38 32 38 23C38 15 23 7 20 1Z",
};
function Pip({ suit }: { suit: string }) {
  return (
    <svg
      className="ca-pip"
      viewBox="0 0 40 40"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={pips[suit]} />
    </svg>
  );
}
function Face({ card }: { card: Card }) {
  return (
    <span
      aria-hidden="true"
      className={"ca-face " + (red(card.suit) ? "ca-red" : "")}
    >
      <b>{rank(card)}</b>
      <Pip suit={card.suit} />
      <b>{rank(card)}</b>
    </span>
  );
}

// Clockwise from the viewer. In a four-player game the partner is across the table.
const seats: Record<number, string[]> = {
  2: ["south", "north"],
  4: ["south", "west", "north", "east"],
  6: ["south", "south-west", "north-west", "north", "north-east", "south-east"],
};
export function AuctionTable({
  state: s,
  saved,
  call,
}: {
  state: State;
  saved?: boolean;
  call: ReactNode;
}) {
  const {
    gameId,
    players,
    mySeat: me,
    phase,
    trumpSuit: trump,
    roundNumber,
    declarerSeat: bidder,
    currentPlayerSeat: turn,
    lastTrick: last,
  } = s;
  const router = useRouter(),
    socket = useSocket(),
    connection = useConnection();
  const { error, setError } = useGameStore();

  const [menu, setMenu] = useState(false),
    [scoresOpen, setScoresOpen] = useState(false),
    [rules, setRules] = useState(false);
  const [previous, setPrevious] = useState<State["lastTrick"]>();
  const [elapsed, setElapsed] = useState(0);
  const [pending, setPending] = useState("");
  const [choice, setChoice] = useState<{
    key: string;
    value: number | string;
  }>();
  const [picked, setPicked] = useState<{ round: number; cards: Card[] }>();
  const scoring = phase === Phase.RoundScoring,
    over = phase === Phase.GameOver,
    draw = phase === Phase.Drawing,
    review = phase === Phase.TrickResolution,
    play = phase === Phase.Playing,
    auction = phase === Phase.Bidding;
  const mine = me === turn && (play || auction);
  const key = [
    roundNumber,
    phase,
    turn,
    s.trickNumber,
    s.currentTrick.length,
    bidder,
    s.myKeep?.length,
    s.rematchSeats?.includes(me),
  ].join("/");
  const value = choice?.key === key ? choice.value : undefined;
  const locked = pending === key || !connection.connected;
  const name = (seat: number) =>
    seat === me ? "You" : players[seat]?.displayName;
  const mySide = (seat: number) => seat % 2 === me % 2;
  const teams = players.length > 2;
  const us = me % 2,
    them = 1 - us;
  const label = (seat: number) =>
    mySide(seat) ? (teams ? "Us" : "You") : teams ? "Them" : "Rival";
  const isTrump = (c: Card) => trump && (trump === c.suit || id(c) === "A♥");
  const min = s.minKeep ?? 1;
  const recommended = s.myHand.filter((c) => isTrump(c) || c.rank === 13);
  // Every suit uses this descending order when trump. A♥ always comes third.
  const trumpRanks = [5, 11, "A♥", 14, 13, 12, 10, 9, 8, 7, 6, 4, 3, 2];
  const top = (c: Card) => trumpRanks.indexOf(id(c) === "A♥" ? "A♥" : c.rank);
  const defaults = [
    ...recommended.filter(isTrump).sort((a, b) => top(a) - top(b)),
    ...recommended.filter((c) => !isTrump(c)),
    ...s.myHand.filter((c) => !recommended.includes(c)),
  ].slice(0, Math.min(5, Math.max(min, recommended.length)));
  const keep =
    s.myKeep ?? (picked?.round === roundNumber ? picked.cards : defaults);
  const selected = s.legalMoves.find((c) => id(c) === value);
  const offline = players.filter(
    (p) => !p.isAI && !p.isConnected && p.seatIndex !== me,
  );
  const votes = s.rematchSeats ?? [],
    voted = votes.includes(me);
  const high = Math.max(0, ...(s.bids ?? []).map((b) => b ?? 0));
  useEffect(() => {
    if (s.nextGameId) router.replace("/game/" + s.nextGameId);
  }, [s.nextGameId, router]);
  useEffect(() => {
    if (over)
      for (const k of Object.keys(localStorage))
        if (
          k.startsWith("cardarena-last-game") &&
          localStorage.getItem(k) === gameId
        )
          localStorage.removeItem(k);
  }, [over, gameId]);
  useEffect(() => {
    if (!offline.length) return;
    const start = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed(Date.now() - start), 500);
    return () => clearInterval(timer);
  }, [s.serverTime, offline.length]);
  useEffect(() => {
    if (error || !connection.connected || pending !== key) {
      setPending("");
      return;
    }
    if (!pending) return;
    const timer = setTimeout(() => {
      setPending("");
      setError("No confirmation. Refreshing the table…");
      socket.emit("game:join", { gameId });
    }, 8000);
    return () => clearTimeout(timer);
  }, [pending, key, error, connection.connected, socket, setError, gameId]);
  function send(action: () => void) {
    if (locked || !socket.connected) return;
    setPending(key);
    setError(null);
    action();
  }
  function pick(c: Card) {
    if (draw) {
      const next = keep.some((k) => id(k) === id(c))
        ? keep.filter((k) => id(k) !== id(c))
        : [...keep, c];
      setPicked({ round: roundNumber, cards: next });
    } else setChoice(value === id(c) ? undefined : { key, value: id(c) });
  }
  // Keep full names in the score sheet and accessible labels. Give long or
  // duplicate names stable short labels on the felt, even when a seat is empty.
  const shortNames = players.map(({ seatIndex: i, isAI }) => {
    const full = name(i).trim();
    if (Array.from(full).length <= 9) return full;
    const words = full.split(/\s+/);
    const short = isAI ? words.at(-1)! : words[0];
    return Array.from(short).length <= 9
      ? short
      : Array.from(full).slice(0, 7).join("") + "…";
  });
  function seatName(i: number) {
    const text = shortNames[i];
    if (i === me || shortNames.filter((x) => x === text).length === 1)
      return text;
    return Array.from(text).slice(0, 6).join("") + " " + (i + 1);
  }
  // Only completed tricks count. High trump is a single, transferable bonus.
  const playerPoints = (p: State["players"][number]) =>
    5 * p.tricksWon + (s.highTrumpSeat === p.seatIndex ? 5 : 0);
  function trick(cards: PlayedCard[], winner?: number) {
    return (
      <div
        className="ca-trick"
        data-seats={players.length}
        role="group"
        aria-label="Current trick"
      >
        {players.map((p) => {
          const { seatIndex: i, tricksWon: count } = p;
          const tricks = count === 1 ? "trick" : "tricks";
          const points = playerPoints(p);
          const played = cards.find((c) => c.seatIndex === i);
          const place =
            seats[players.length][(i - me + players.length) % players.length];
          const active = play && turn === i;
          const wins = i === winner;
          return (
            <div
              key={i}
              data-seat={place}
              data-team={mySide(i)}
              data-active={active}
              className={wins ? "ca-seat-card ca-won" : "ca-seat-card"}
              role="img"
              aria-label={[
                name(i),
                played ? cardName(played.card) : active ? "to play" : "waiting",
                cards[0]?.seatIndex === i ? "led" : "",
                wins ? "winner" : "",
                count + " " + tricks,
                points + " points",
              ]
                .filter(Boolean)
                .join(", ")}
            >
              <span className="ca-seat-label">
                <span className="ca-name">{seatName(i)}</span>
                <span className="ca-seat-tally" data-empty={points === 0}>
                  <svg
                    viewBox="0 0 18 18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    aria-hidden="true"
                  >
                    <path d="M5 14H2V2h9v2" />
                    <rect x="6" y="5" width="9" height="11" rx="1.5" />
                  </svg>
                  {count}
                  <span> {tricks}</span> · {points} pts
                </span>
              </span>
              {played ? (
                <Face card={played.card} />
              ) : (
                <span className="ca-place" aria-hidden />
              )}
            </div>
          );
        })}
      </div>
    );
  }
  const won = over && s.winnerSeat !== undefined && mySide(s.winnerSeat);
  const led = s.currentTrick[0]?.card;
  const forced = s.legalBids?.length === 1 && s.legalBids[0] === 15;
  const playedBy = bidder === undefined ? "" : seatName(bidder);
  const tricksWon = (side: number) =>
    players
      .filter((p) => p.seatIndex % 2 === side)
      .reduce((n, p) => n + p.tricksWon, 0);
  const pointsWon = (side: number) =>
    players
      .filter((p) => p.seatIndex % 2 === side)
      .reduce((n, p) => n + playerPoints(p), 0);
  const finished = over || scoring;
  const atTrick = play || review;
  const missed = bidder !== undefined && s.roundScores[bidder % 2] < 0;
  const outcome = won
    ? teams
      ? "Your team won!"
      : "You won!"
    : teams
      ? "Other team won"
      : seatName(them) + " won";
  function cue() {
    if (review && last) return seatName(last.winningSeat) + " won the trick";
    if (!mine) return seatName(turn) + " to play";
    if (selected) return "Play " + cardName(selected);
    if (!led) return "Your lead · Pick a card";
    if (s.legalMoves.length === 1)
      return "Tap the " + cardName(s.legalMoves[0]);
    return (
      "Your turn · " + (isTrump(led) ? "Trump" : suitName[led.suit]) + " led"
    );
  }
  function prompt() {
    if (draw) return s.myKeep ? "Cards saved" : "Choose cards to keep";
    if (bidder !== undefined)
      return mine ? "Choose trump" : seatName(turn) + " picks trump";
    if (!mine) return seatName(turn) + " to bid";
    if (forced) return "Dealer takes 15";
    if (s.legalBids?.length === 1) return "Only a pass is left";
    return high ? "Beat " + high + " or pass" : "Bid or pass";
  }
  const options =
    bidder === undefined
      ? (s.legalBids ?? [])
      : (s.legalTrumpCalls ?? []).filter((x) => x !== "pass");
  return (
    <div className="auction" data-phase={phase} data-round={roundNumber + 1}>
      <div className="ca-table">
        <header>
          <button onClick={() => setMenu(true)} aria-label="Table menu">
            Menu
          </button>
          <button
            className={atTrick ? "ca-live-score" : "ca-score"}
            aria-label={
              "Scores, " +
              [us, them]
                .map(
                  (side) =>
                    label(side) +
                    (atTrick ? " hand " + pointsWon(side) : "") +
                    " game " +
                    s.scores[side],
                )
                .join(", ") +
              ". Show details"
            }
            aria-haspopup="dialog"
            onClick={() => setScoresOpen(true)}
          >
            {atTrick ? (
              <>
                <span />
                <span>Hand</span>
                <span>Game</span>
                <strong>{label(us)}</strong>
                <b>{pointsWon(us)}</b>
                <b>{s.scores[us]}</b>
                <strong>{label(them)}</strong>
                <b>{pointsWon(them)}</b>
                <b>{s.scores[them]}</b>
              </>
            ) : (
              [us, them].map((side) => (
                <span key={side}>
                  {label(side)} <b>{s.scores[side]}</b>
                </span>
              ))
            )}
          </button>
          <TableChat
            gameId={gameId}
            me={me}
            yourTurn={mine || (draw && !s.myKeep)}
          />
        </header>
        {!finished && (
          <div className="ca-info">
            <span>
              {atTrick
                ? "Trick " +
                  ((review && last ? last.trickNumber : s.trickNumber) + 1) +
                  "/5"
                : "Hand " + (roundNumber + 1)}
            </span>
            {bidder !== undefined && (
              <span>
                {playedBy} bid {s.contract}
              </span>
            )}
            {trump ? (
              <strong role="img" aria-label={"Trump " + suitName[trump]}>
                Trump <Pip suit={trump} />
              </strong>
            ) : (
              <span>
                {high && bidder === undefined
                  ? "High bid " + high
                  : "Auction 45s"}
              </span>
            )}
          </div>
        )}
        {!connection.connected && (
          <div className="ca-warning" role="alert">
            {connection.message}{" "}
            <button onClick={connection.retry}>Reconnect</button>
          </div>
        )}
        {error && (
          <div className="ca-warning" role="alert">
            {error} <button onClick={() => setError(null)}>Dismiss</button>
          </div>
        )}
        {!over &&
          offline.map((p) => {
            const left = Math.ceil(
              ((s.replaceAfter?.[p.seatIndex] ?? 0) -
                (s.serverTime ?? Date.now()) -
                elapsed) /
                1000,
            );
            return (
              <div className="ca-warning" key={p.seatIndex}>
                {p.displayName} disconnected.{" "}
                {left > 0 ? (
                  "Bot available in " + left + "s"
                ) : (
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Replace " +
                            p.displayName +
                            " for the rest of this match?",
                        )
                      )
                        socket.emit("game:replace_with_ai", {
                          gameId,
                          seatIndex: p.seatIndex,
                        });
                    }}
                  >
                    Continue with a bot
                  </button>
                )}
              </div>
            );
          })}
        <div className="ca-body" data-finished={finished}>
          <div className="ca-center">
            {finished ? (
              <section className="ca-slip" aria-label="Hand results">
                <div className="ca-slip-title" role="status">
                  <small>
                    Hand {roundNumber + 1}
                    {over ? " · Final" : ""}
                  </small>
                  <h1>{over ? outcome : missed ? "Bid missed" : "Bid made"}</h1>
                  {bidder !== undefined && (
                    <p>
                      {playedBy} bid {s.contract} · Took {pointsWon(bidder % 2)}
                    </p>
                  )}
                </div>
                <div className="ca-changes">
                  {[us, them].map((i) => (
                    <div key={i}>
                      <strong>{label(i)}</strong>
                      <b data-loss={s.roundScores[i] < 0}>
                        {signed(s.roundScores[i])}
                      </b>
                      <span>
                        {tricksWon(i)} {tricksWon(i) === 1 ? "trick" : "tricks"}
                      </span>
                    </div>
                  ))}
                </div>
                {s.highTrumpCard && s.highTrumpSeat !== undefined && (
                  <div className="ca-bonus">
                    <strong
                      role="img"
                      aria-label={cardName(s.highTrumpCard)}
                      className={red(s.highTrumpCard.suit) ? "ca-red" : ""}
                    >
                      {rank(s.highTrumpCard)}
                      <Pip suit={s.highTrumpCard.suit} />
                    </strong>
                    <span>High trump · {seatName(s.highTrumpSeat)}</span>
                    <b>+5</b>
                  </div>
                )}
                {over && s.scores.every((n) => n >= 120) && (
                  <p>Both reached 120. The bidding side wins.</p>
                )}
                {over && saved === false && (
                  <button onClick={() => socket.emit("game:join", { gameId })}>
                    Save failed · Retry
                  </button>
                )}
                {last && (
                  <button className="ca-last" onClick={() => setPrevious(last)}>
                    Review last trick
                  </button>
                )}
              </section>
            ) : atTrick ? (
              review && last ? (
                trick(last.cards, last.winningSeat)
              ) : (
                trick(s.currentTrick)
              )
            ) : (
              <div className="ca-prompt">
                <h1 role="status">{prompt()}</h1>
                {auction && bidder === undefined && (
                  <div className="ca-bidders">
                    {players.map(({ seatIndex: i }) => {
                      const bid = s.bids?.[i];
                      return (
                        <span data-current={i === turn} key={i}>
                          {seatName(i)}{" "}
                          <b>{bid == null ? "…" : bid < 0 ? "Pass" : bid}</b>
                        </span>
                      );
                    })}
                  </div>
                )}
                {auction && mine && (
                  <div className="ca-options" data-suits={bidder !== undefined}>
                    {options.map((o) => (
                      <button
                        key={o}
                        aria-label={
                          typeof o === "number"
                            ? o === -1
                              ? "Pass"
                              : "Bid " + o
                            : suitName[o]
                        }
                        className={
                          typeof o === "string" && red(o) ? "ca-red" : ""
                        }
                        aria-pressed={value === o}
                        disabled={locked}
                        onClick={() => setChoice({ key, value: o })}
                      >
                        {typeof o === "number" ? (
                          o === -1 ? (
                            "Pass"
                          ) : (
                            o
                          )
                        ) : (
                          <>
                            <Pip suit={o} />
                            <small>{suitName[o]}</small>
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                )}
                {draw && (
                  <p>
                    {s.myKeep
                      ? (s.keptSeats?.length ?? 0) +
                        " of " +
                        players.length +
                        " ready"
                      : "Keep " +
                        min +
                        " to 5" +
                        (s.kitty ? " · + marks the kitty" : "")}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="ca-dock">
            {!finished && (
              <div
                className={"ca-hand " + (s.myHand.length > 5 ? "ca-eight" : "")}
                role="group"
                aria-label="Your hand"
              >
                {s.myHand.map((c, i) => {
                  const chosen = draw
                    ? keep.some((k) => id(k) === id(c))
                    : value === id(c);
                  const legal = draw
                    ? !s.myKeep
                    : mine && play && s.legalMoves.some((k) => id(c) === id(k));
                  return (
                    <button
                      key={id(c)}
                      aria-label={
                        cardName(c) +
                        (draw ? (chosen ? ", keep" : ", discard") : "") +
                        (isTrump(c) ? ", trump" : "") +
                        (i >= 5 ? ", kitty" : "")
                      }
                      disabled={!legal || locked}
                      aria-pressed={chosen}
                      data-illegal={mine && play && !legal}
                      onClick={() => pick(c)}
                    >
                      <Face card={c} />
                      {i >= 5 && <em>+</em>}
                      {draw && (
                        <span className="keep-label">
                          {chosen ? "✓ Keep" : "Out"}
                        </span>
                      )}
                      {isTrump(c) && <span className="ca-gold" />}
                    </button>
                  );
                })}
              </div>
            )}
            {over ? (
              <>
                <button
                  className="ca-submit"
                  disabled={locked}
                  onClick={() =>
                    send(() =>
                      socket.emit("game:rematch", { gameId, ready: !voted }),
                    )
                  }
                >
                  {voted ? "Cancel rematch" : "Play again"} · {votes.length}/
                  {players.filter((p) => !p.isAI).length}
                </button>
                <button className="ca-home" onClick={() => router.push("/")}>
                  Back to games
                </button>
              </>
            ) : scoring ? (
              <button
                className="ca-submit"
                disabled={locked}
                onClick={() =>
                  send(() =>
                    socket.emit("game:deal_next", { gameId, roundNumber }),
                  )
                }
              >
                Deal next hand →
              </button>
            ) : draw && !s.myKeep ? (
              <button
                className="ca-submit"
                aria-live="polite"
                disabled={locked || keep.length < min || keep.length > 5}
                onClick={() =>
                  send(() =>
                    socket.emit("game:keep", {
                      gameId,
                      roundNumber,
                      cards: keep,
                    }),
                  )
                }
              >
                {keep.length > 5
                  ? "Deselect " + (keep.length - 5) + " to continue"
                  : keep.length < min
                    ? "Keep at least " + min
                    : "Keep " +
                      keep.length +
                      (keep.length === 5
                        ? " cards"
                        : " and draw " + (5 - keep.length))}
              </button>
            ) : mine && auction ? (
              <button
                className="ca-submit"
                disabled={locked || value === undefined}
                onClick={() =>
                  send(() =>
                    typeof value === "number"
                      ? socket.emit("game:bid", { gameId, bid: value })
                      : socket.emit("game:call_trump", {
                          gameId,
                          suit: String(value),
                        }),
                  )
                }
              >
                {typeof value === "number"
                  ? value < 0
                    ? "Confirm pass"
                    : "Confirm bid of " + value
                  : value
                    ? "Call " + suitName[value]
                    : bidder === undefined
                      ? "Select a bid"
                      : "Select a suit"}
              </button>
            ) : mine && play && selected ? (
              <button
                className="ca-submit"
                disabled={locked}
                onClick={() =>
                  send(() =>
                    socket.emit("game:play_card", { gameId, card: selected }),
                  )
                }
              >
                {cue()}
              </button>
            ) : atTrick ? (
              <div className="ca-status" data-highlight={mine || review}>
                <span role="status">{cue()}</span>
                {last && (
                  <button className="ca-last" onClick={() => setPrevious(last)}>
                    Last trick
                  </button>
                )}
              </div>
            ) : (
              <button className="ca-home" onClick={() => setRules(true)}>
                Rules
              </button>
            )}
          </div>
        </div>
      </div>
      <Dialog
        open={!!previous}
        onClose={() => setPrevious(undefined)}
        titleId="last-trick-title"
      >
        {previous && (
          <section className="ca-sheet ca-replay">
            <header>
              <h2 id="last-trick-title">Last trick</h2>
              <button onClick={() => setPrevious(undefined)}>Close</button>
            </header>
            <p>
              Hand {previous.roundNumber + 1} · Trick {previous.trickNumber + 1}
            </p>
            <p>
              <strong>{name(previous.winningSeat)} won 5 points.</strong>
            </p>
            <ol>
              {previous.cards.map(({ seatIndex, card }, index) => (
                <li
                  key={seatIndex}
                  className={
                    previous.winningSeat === seatIndex ? "replay-winner" : ""
                  }
                >
                  <b>
                    {name(seatIndex)} {index === 0 ? " (led)" : ""}
                  </b>
                  <span>{cardName(card)}</span>
                </li>
              ))}
            </ol>
            <button onClick={() => setPrevious(undefined)}>
              Back to table
            </button>
          </section>
        )}
      </Dialog>
      <Dialog
        open={scoresOpen}
        onClose={() => setScoresOpen(false)}
        titleId="ca-scores"
      >
        {scoresOpen && (
          <section className="ca-sheet ca-scores">
            <header>
              <h2 id="ca-scores">Hand {roundNumber + 1}</h2>
              <button onClick={() => setScoresOpen(false)}>Close</button>
            </header>
            <p className="ca-game-totals">
              <span>First to 120</span>
              <span>
                {label(us)} <b>{s.scores[us]}</b> · {label(them)}{" "}
                <b>{s.scores[them]}</b>
              </span>
            </p>
            <table aria-label="Hand points by player">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Tricks</th>
                  <th>Points</th>
                </tr>
              </thead>
              {[us, them].map((side) => (
                <tbody key={side}>
                  {teams && (
                    <tr className="ca-team-total">
                      <th scope="rowgroup">{label(side)}</th>
                      <td>{tricksWon(side)}</td>
                      <td>{pointsWon(side)}</td>
                    </tr>
                  )}
                  {players
                    .filter((p) => p.seatIndex % 2 === side)
                    .map((p) => (
                      <tr key={p.seatIndex}>
                        <th scope="row">
                          {p.displayName}
                          {p.seatIndex === me
                            ? " (you)"
                            : p.isAI
                              ? " (bot)"
                              : ""}
                        </th>
                        <td>{p.tricksWon}</td>
                        <td>{playerPoints(p)}</td>
                      </tr>
                    ))}
                </tbody>
              ))}
            </table>
            {s.highTrumpSeat !== undefined && s.highTrumpCard && (
              <p>
                <b>High trump +5</b> · {name(s.highTrumpSeat)} ·{" "}
                {id(s.highTrumpCard)}
              </p>
            )}
            <p>
              {finished && missed
                ? playedBy +
                  " missed the bid. The game score includes the penalty."
                : "Each trick is worth 5 points. The highest trump played earns 5 extra."}
            </p>
            <button onClick={() => setScoresOpen(false)}>Back to table</button>
          </section>
        )}
      </Dialog>
      <Dialog open={menu} onClose={() => setMenu(false)} titleId="ca-menu">
        <section className="ca-sheet">
          <header>
            <h2 id="ca-menu">Auction 45s</h2>
            <button onClick={() => setMenu(false)}>Close</button>
          </header>
          <ReadingSize />
          {atTrick && (
            <p>
              {trump && (
                <>
                  Trump · {suitName[trump]}
                  <br />
                </>
              )}
              {mine
                ? "Choose a card, then tap Play. Gray cards can’t be played."
                : teams
                  ? "Your team is listed under Us."
                  : null}
            </p>
          )}
          <p>
            First to 120 · Hand {roundNumber + 1}
            <br /> Dealer — {name(s.dealerSeat ?? 0)}
          </p>
          {last && (
            <button
              onClick={() => {
                setMenu(false);
                setPrevious(last);
              }}
            >
              Review last trick
            </button>
          )}
          <button
            onClick={() => {
              setMenu(false);
              setScoresOpen(true);
            }}
          >
            Scores by player
          </button>
          {!over && (
            <label>
              <input
                type="checkbox"
                checked={s.autoDeal ?? false}
                onChange={(e) =>
                  socket.emit("game:set_auto_deal", {
                    gameId,
                    enabled: e.target.checked,
                  })
                }
              />{" "}
              Auto-deal next hand for everyone
            </label>
          )}
          {call}
          <button
            onClick={() => {
              setMenu(false);
              setRules(true);
            }}
          >
            How to play
          </button>
          <button
            onClick={() => {
              if (
                over ||
                confirm(
                  "Leave the table? You can return from this browser until someone replaces you.",
                )
              )
                router.push("/");
            }}
          >
            Leave table
          </button>
        </section>
      </Dialog>
      <RulesModal
        gameType="forty-fives"
        open={rules}
        onClose={() => setRules(false)}
      />
    </div>
  );
}
