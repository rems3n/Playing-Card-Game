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
const red = (s: string) => s === "H" || s === "D";
const signed = (n: number) => (n > 0 ? "+" + n : n);
function Face({ card }: { card: Card }) {
  return (
    <span className={"ca-face " + (red(card.suit) ? "ca-red" : "")}>
      <b>{rank(card)}</b>
      <span>{symbol[card.suit]}</span>
    </span>
  );
}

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
    [rules, setRules] = useState(false);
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
  const top = (c: Card) =>
    id(c) === "A♥"
      ? 2
      : !isTrump(c)
        ? 8
        : c.rank === 5
          ? 0
          : c.rank === 11
            ? 1
            : c.rank === 14
              ? 3
              : c.rank === 13
                ? 4
                : c.rank === 12
                  ? 5
                  : 6;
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
    if (over) localStorage.removeItem("cardarena-last-game");
  }, [over]);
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
    } else setChoice({ key, value: id(c) });
  }
  function trick(cards: PlayedCard[], winner?: number) {
    return (
      <div className="ca-trick">
        {cards.map(({ seatIndex: i, card }, index) => (
          <div key={i} className={i === winner ? "ca-won" : ""}>
            <Face card={card} />
            <small>
              {i === winner ? "★ " : index === 0 ? "1·" : ""}
              {name(i)}
            </small>
          </div>
        ))}
      </div>
    );
  }
  const won = over && s.winnerSeat !== undefined && mySide(s.winnerSeat);
  const title = over
    ? won
      ? teams
        ? "Your team won"
        : "You won"
      : teams
        ? "Other team won"
        : name(them) + " won"
    : scoring
      ? "Hand complete"
      : draw
        ? s.myKeep
          ? "Cards locked"
          : "Choose cards to keep"
        : review && last
          ? name(last.winningSeat) + " won the trick"
          : mine
            ? auction
              ? bidder === undefined
                ? "Your bid"
                : "Choose trump"
              : s.currentTrick.length
                ? "Your play"
                : "Your lead"
            : name(turn) +
              (auction
                ? bidder === undefined
                  ? " to bid"
                  : " to name trump"
                : s.currentTrick.length
                  ? " to play"
                  : " to lead");
  const hint = draw
    ? s.myKeep
      ? "Waiting for " +
        players
          .filter((p) => !s.keptSeats?.includes(p.seatIndex))
          .map((p) => p.displayName)
          .join(", ")
      : "Keep " +
        min +
        "–5 · " +
        (s.kitty ? "Kitty marked + · Tap to change" : "Tap cards to change")
    : auction
      ? bidder !== undefined
        ? "The bidder takes the kitty after calling trump."
        : s.legalBids?.length === 1 && s.legalBids[0] === 15
          ? "Everyone passed. Dealer takes 15."
          : high
            ? "High bid " + high
            : "Bid 15–30 or pass"
      : review
        ? "Winner leads next"
        : play
          ? s.currentTrick.length
            ? "Trick " +
              (s.trickNumber + 1) +
              " of 5 · " +
              (isTrump(s.currentTrick[0].card)
                ? "Trump led"
                : suitName[s.currentTrick[0].card.suit] + " led")
            : "Trick " + (s.trickNumber + 1) + " of 5 · Lead any card"
          : "";
  const options =
    bidder === undefined
      ? (s.legalBids ?? [])
      : (s.legalTrumpCalls ?? []).filter((x) => x !== "pass");
  return (
    <div className="auction" data-phase={phase} data-round={roundNumber + 1}>
      <div className="ca-table">
        <header>
          <button onClick={() => setMenu(true)} aria-label="Table menu">
            ☰
          </button>
          <div className="ca-score">
            <span>
              {label(us)} <b>{s.scores[us]}</b>
            </span>
            <small>/ 120</small>
            <span>
              <b>{s.scores[them]}</b> {label(them)}
            </span>
          </div>
          <TableChat gameId={gameId} me={me} />
        </header>
        <div className="ca-info">
          <span>Hand {roundNumber + 1}</span>
          <span>
            {bidder !== undefined
              ? name(bidder) + " bid " + s.contract
              : "Auction 45s"}
          </span>
          <strong>
            {trump ? symbol[trump] + " " + suitName[trump] : "No trump yet"}
          </strong>
        </div>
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
        <div className="ca-body">
          <div className="ca-felt">
            <div
              className="ca-players"
              style={{
                gridTemplateColumns:
                  "repeat(" +
                  (players.length === 6 ? 3 : 2) +
                  ",minmax(0,1fr))",
              }}
            >
              {players.map(({ seatIndex: i, isAI, tricksWon: t }) => {
                const bid = s.bids?.[i],
                  active = draw
                    ? !s.keptSeats?.includes(i)
                    : (auction || play) && i === turn;
                return (
                  <div
                    key={i}
                    className={
                      (active ? "ca-active " : "") + (mySide(i) ? "ca-us" : "")
                    }
                  >
                    <b>
                      {name(i)}
                      {s.dealerSeat === i ? " · D" : ""}
                    </b>
                    <small>
                      {i === me
                        ? ""
                        : (teams && mySide(i)
                            ? "Partner"
                            : isAI
                              ? "Bot"
                              : "Rival") + " · "}
                      {auction
                        ? bid == null
                          ? active
                            ? "Bidding"
                            : "Waiting"
                          : bid < 0
                            ? "Pass"
                            : bid
                        : draw
                          ? active
                            ? "Picking"
                            : "Ready"
                          : t + (t === 1 ? " trick" : " tricks")}
                    </small>
                  </div>
                );
              })}
            </div>
            <div className="ca-center" data-mine={mine || (draw && !s.myKeep)}>
              <div role="status">
                <h1>{title}</h1>
                {hint && <p>{hint}</p>}
              </div>
              {scoring || over ? (
                <div className="ca-results">
                  <div>
                    {[us, them].map((i) => (
                      <span key={i}>
                        {label(i)} <b>{signed(s.roundScores[i])}</b>
                        <small>
                          {players
                            .filter((p) => p.seatIndex % 2 === i)
                            .reduce((n, p) => n + p.tricksWon, 0)}{" "}
                          × 5
                        </small>{" "}
                        {s.roundScores[i] < 0 ? "Set" : ""}
                      </span>
                    ))}
                  </div>
                  <p>
                    {s.highTrumpCard && s.highTrumpSeat !== undefined
                      ? "High trump · " +
                        id(s.highTrumpCard) +
                        " · " +
                        name(s.highTrumpSeat) +
                        " +5"
                      : "No trump played"}
                  </p>
                  {over && s.scores.every((n) => n >= 120) && (
                    <p>Both sides reached 120. The bidding side wins.</p>
                  )}
                  {over && saved === false && (
                    <button
                      onClick={() => socket.emit("game:join", { gameId })}
                    >
                      Save failed · Retry
                    </button>
                  )}
                  {over && saved && <p>Saved to My games</p>}
                  {last && (
                    <button onClick={() => setMenu(true)}>
                      Review last trick
                    </button>
                  )}
                </div>
              ) : review && last ? (
                trick(last.cards, last.winningSeat)
              ) : play && s.currentTrick.length ? (
                trick(s.currentTrick)
              ) : auction && mine ? (
                <div className="ca-options">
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
                      onClick={() => setChoice({ key, value: o })}
                    >
                      {typeof o === "number"
                        ? o === -1
                          ? "Pass"
                          : o
                        : symbol[o]}
                    </button>
                  ))}
                </div>
              ) : draw ? (
                <span className="ca-count">
                  {s.keptSeats?.length ?? 0} / {players.length} ready
                </span>
              ) : (
                <span className="ca-mark" aria-hidden>
                  {trump ? symbol[trump] : "♠"}
                </span>
              )}
            </div>
          </div>
          <div className="ca-dock">
            {!scoring && !over && (
              <>
                <div className="ca-caption">
                  <span>
                    {draw
                      ? "Keep " +
                        keep.length +
                        " · Draw " +
                        Math.max(0, 5 - keep.length)
                      : "Your hand"}
                  </span>
                  <button onClick={() => setRules(true)}>
                    {trump
                      ? "5" +
                        symbol[trump] +
                        "  ›  J" +
                        symbol[trump] +
                        "  ›  A♥"
                      : "Card order"}{" "}
                    ⓘ
                  </button>
                </div>
                <div
                  className={
                    "ca-hand " + (s.myHand.length > 5 ? "ca-eight" : "")
                  }
                >
                  {s.myHand.map((c, i) => {
                    const chosen = draw
                      ? keep.some((k) => id(k) === id(c))
                      : value === id(c);
                    const legal = draw
                      ? !s.myKeep
                      : mine &&
                        play &&
                        s.legalMoves.some((k) => id(c) === id(k));
                    return (
                      <button
                        key={id(c)}
                        aria-label={
                          rank(c) +
                          " of " +
                          suitName[c.suit] +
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
                        {chosen && <i>✓</i>}
                        {isTrump(c) && <span className="ca-gold" />}
                      </button>
                    );
                  })}
                </div>
              </>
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
                    : "Keep " + keep.length + " · Draw " + (5 - keep.length)}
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
            ) : mine && play ? (
              <button
                className="ca-submit"
                disabled={locked || !selected}
                onClick={() =>
                  selected &&
                  send(() =>
                    socket.emit("game:play_card", { gameId, card: selected }),
                  )
                }
              >
                {selected ? "Play " + id(selected) : "Select a card"}
              </button>
            ) : (
              <div className="ca-rest">
                {last ? (
                  <button onClick={() => setMenu(true)}>
                    Last trick · {name(last.winningSeat)} won ›
                  </button>
                ) : (
                  <button onClick={() => setRules(true)}>
                    How to play Auction 45s
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <Dialog open={menu} onClose={() => setMenu(false)} titleId="ca-menu">
        <section className="ca-sheet">
          <header>
            <h2 id="ca-menu">Auction 45s</h2>
            <button onClick={() => setMenu(false)}>Close</button>
          </header>
          {last && (
            <>
              <p>
                Hand {last.roundNumber + 1} · {name(last.winningSeat)} won
              </p>
              {trick(last.cards, last.winningSeat)}
            </>
          )}
          {[us, them].map((i) => (
            <p key={i}>
              <b>
                {label(i)} · {s.scores[i]}
              </b>
              <br />
              {players
                .filter((p) => p.seatIndex % 2 === i)
                .map((p) => p.displayName + (p.isAI ? " (bot)" : ""))
                .join(", ")}
            </p>
          ))}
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
