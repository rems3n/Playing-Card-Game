"use client";
import { useState, type ReactNode, type CSSProperties } from "react";
import {
  GamePhase as Phase,
  type VisibleGameState as State,
  type Card,
} from "@card-game/shared-types";
import { Dialog } from "../Dialog";
import { ReadingSize } from "../ReadingSize";
import { RulesModal } from "../RulesModal";
import { TableChat } from "./TableChat";
import { BiddingPanel } from "./BiddingPanel";
import { Face, rank, suitName, Pip, id, cardName } from "./TableCards";
import { useTable } from "./useTable";

// Clockwise from the viewer. Keep seats in place even before cards arrive.
const places: Record<number, string[]> = {
  2: ["south", "north"],
  3: ["south", "north-west", "north-east"],
  4: ["south", "west", "north", "east"],
  5: ["south", "south-west", "north-west", "north-east", "south-east"],
  6: ["south", "south-west", "north-west", "north", "north-east", "south-east"],
  7: [
    "south",
    "south-west",
    "north-1",
    "north-2",
    "north-3",
    "north-4",
    "south-east",
  ],
};

export function SevenSixTable({
  state: s,
  saved,
  call,
  callOpen,
  toggleCall,
}: {
  state: State;
  saved?: boolean;
  call: ReactNode;
  callOpen: boolean;
  toggleCall: () => void;
}) {
  const {
    gameId,
    players,
    mySeat: me,
    phase,
    roundNumber,
    trumpSuit: trump,
    currentPlayerSeat: turn,
    lastTrick: last,
    scores,
    myHand: hand,
  } = s;
  const bidding = phase === Phase.Bidding,
    play = phase === Phase.Playing,
    review = phase === Phase.TrickResolution,
    over = phase === Phase.GameOver,
    finished = over || phase === Phase.RoundScoring;
  const mine = turn === me && (play || bidding);
  const votes = s.rematchSeats ?? [],
    voted = votes.includes(me);
  const key = [
    roundNumber,
    phase,
    turn,
    s.trickNumber,
    s.currentTrick.length,
    voted,
  ].join("/");
  const { router, socket, locked, sending, send, name, seatName, warnings } =
    useTable(s, key);
  const [panel, setPanel] = useState<"menu" | "scores" | "rules">();
  const [previous, setPrevious] = useState<State["lastTrick"]>();
  const [choice, setChoice] = useState<{ key: string; card: string }>();
  const legal = (c: Card) =>
    mine && play && s.legalMoves.some((k) => id(k) === id(c));
  const selected =
    choice?.key === key
      ? hand.find((c) => id(c) === choice.card && legal(c))
      : undefined;
  const n = players.length;
  const size = s.handSize ?? Math.abs(6 - roundNumber) + 1;
  const bids = s.bids ?? [];
  const bidTotal = bids.reduce<number>((a, b) => a + (b ?? 0), 0);
  const cards = review && last ? last.cards : s.currentTrick;
  const led = cards[0]?.card.suit;
  const top = Math.max(...scores);
  const leaders = players.filter((p) => scores[p.seatIndex] === top);
  const winner = leaders[0].seatIndex;
  const dealControl = !over && (
    <label>
      <input
        type="checkbox"
        checked={s.autoDeal ?? false}
        disabled={locked}
        onChange={(e) =>
          socket.emit("game:set_auto_deal", {
            gameId,
            enabled: e.target.checked,
          })
        }
      />{" "}
      Automatically deal next hand
    </label>
  );
  function cue() {
    if (review && last)
      return last.winningSeat === me
        ? "You win this trick"
        : seatName(last.winningSeat) + " wins this trick";
    if (!mine) return seatName(turn) + " to play";
    if (!led)
      return hand.some((c) => !legal(c))
        ? "Lead a non-trump card"
        : "Lead a card";
    return s.legalMoves.some((c) => c.suit === led)
      ? "Follow " + suitName[led].toLowerCase()
      : "Play any card";
  }
  function scoresTable(fullNames = false) {
    return (
      <table className="ss-scores" aria-label="Scores by player">
        <thead>
          <tr>
            <th>Player</th>
            <th>Bid</th>
            <th>Tricks</th>
            {finished && <th>Gain</th>}
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {[...players]
            .sort((a, b) => scores[b.seatIndex] - scores[a.seatIndex])
            .map(({ seatIndex: i, tricksWon }) => (
              <tr key={i} data-me={i === me}>
                <th scope="row" title={name(i)}>
                  {fullNames ? name(i) : seatName(i)}
                </th>
                <td>{bids[i] ?? "–"}</td>
                <td>{tricksWon}</td>
                {finished && (
                  <td>{s.roundScores[i] > 0 ? "+" + s.roundScores[i] : 0}</td>
                )}
                <td>
                  <b>{scores[i]}</b>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    );
  }
  function reviewButton() {
    return (
      last && (
        <button
          className="ca-last"
          onClick={() => {
            setPanel(undefined);
            setPrevious(last);
          }}
        >
          Last trick
        </button>
      )
    );
  }
  return (
    <div
      className="auction seven"
      data-phase={phase}
      data-round={roundNumber + 1}
    >
      <div className="ca-table">
        <header>
          <button
            aria-label="Table menu: scores and settings"
            onClick={() => setPanel("menu")}
          >
            Menu
          </button>
          <button
            className="ca-score"
            aria-haspopup="dialog"
            aria-label={"Scores, you have " + scores[me] + " points"}
            onClick={() => setPanel("scores")}
          >
            Scores · {scores[me]} pts <span aria-hidden>⌄</span>
          </button>
          {call && (
            <button
              aria-label={
                callOpen ? "Hide the table call" : "Join the table call"
              }
              aria-expanded={callOpen}
              onClick={toggleCall}
            >
              Call
            </button>
          )}
          <TableChat gameId={gameId} me={me} yourTurn={mine} />
        </header>
        {call && <div className="ss-call">{call}</div>}
        {!finished && (
          <div className="ca-info">
            <span>
              Hand {roundNumber + 1}/{s.totalRounds ?? 13}
            </span>
            <span>
              {bidding
                ? bidTotal +
                  " bid · " +
                  size +
                  (size === 1 ? " trick" : " tricks")
                : "Trick " +
                  ((review && last ? last.trickNumber : s.trickNumber) + 1) +
                  "/" +
                  size}
            </span>
            {trump && (
              <section aria-label="Trump for this hand">
                <strong
                  role="img"
                  aria-label={
                    s.trumpCard
                      ? "Trump card: " + cardName(s.trumpCard)
                      : "Trump " + suitName[trump]
                  }
                >
                  Trump {s.trumpCard && rank(s.trumpCard)}
                  <Pip suit={trump} />
                </strong>
              </section>
            )}
          </div>
        )}
        {warnings}
        <div className="ca-body" data-finished={finished}>
          <div className="ca-center">
            {finished ? (
              <section className="ss-result" aria-label="Hand results">
                <h1 role="status">
                  {!over
                    ? "Hand " + (roundNumber + 1) + " complete"
                    : leaders.length > 1
                      ? "Tie at " + top + " points"
                      : winner === me
                        ? "You win!"
                        : name(winner) + " wins"}
                </h1>
                <p>
                  {over ? "Final scores · " : ""}
                  {s.roundScores[me]
                    ? "You made your bid · +" + s.roundScores[me]
                    : "You bid " +
                      bids[me] +
                      " and took " +
                      players[me].tricksWon +
                      " · 0 points"}
                </p>
                {scoresTable()}
                {over && saved === false && (
                  <button
                    className="ca-last"
                    onClick={() => socket.emit("game:join", { gameId })}
                  >
                    Save failed · Retry
                  </button>
                )}
                {reviewButton()}
                {s.autoDeal && dealControl}
              </section>
            ) : bidding ? (
              <section className="ss-auction" aria-label="Bidding">
                <div
                  className="ss-bids"
                  data-count={n}
                  aria-label="Bids in order"
                  role="list"
                >
                  {players.map((_, j) => {
                    const i = ((s.dealerSeat ?? n - 1) + 1 + j) % n;
                    return (
                      <div
                        key={i}
                        role="listitem"
                        data-current={i === turn}
                        aria-label={
                          name(i) +
                          (i === s.dealerSeat ? ", dealer" : "") +
                          ", " +
                          (bids[i] === null ? "no bid" : "bid " + bids[i])
                        }
                      >
                        <span>
                          {seatName(i)}
                          {i === s.dealerSeat && <small> · Dealer</small>}
                        </span>
                        <b>{bids[i] ?? "–"}</b>
                      </div>
                    );
                  })}
                </div>
                <BiddingPanel
                  key={roundNumber}
                  gameState={s}
                  pending={locked}
                  onBid={(bid) =>
                    send(() => socket.emit("game:bid", { gameId, bid }))
                  }
                  onCallTrump={() => {}}
                />
              </section>
            ) : (
              <div
                className="ca-trick"
                data-seats={n}
                role="group"
                aria-label="Cards played in this trick"
              >
                {players.map(({ seatIndex: i, tricksWon: count }) => {
                  const played = cards.find((c) => c.seatIndex === i);
                  const wins = review && last?.winningSeat === i;
                  const active = play && turn === i;
                  return (
                    <div
                      key={i}
                      data-seat={places[n][(i - me + n) % n]}
                      data-active={active}
                      data-team={i === me}
                      className={wins ? "ca-seat-card ca-won" : "ca-seat-card"}
                      role="img"
                      aria-label={[
                        name(i),
                        played
                          ? cardName(played.card)
                          : active
                            ? "to play"
                            : "waiting",
                        cards[0]?.seatIndex === i ? "led" : "",
                        wins ? "winning card" : "",
                        count + (count === 1 ? " trick" : " tricks"),
                        "bid " + bids[i],
                        scores[i] + " points",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    >
                      <span className="ca-seat-label">
                        <span className="ca-name">{seatName(i)}</span>
                        <span className="ca-seat-tally">
                          {count}/{bids[i]} · {scores[i]} pts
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
            )}
          </div>
          <div className="ca-dock">
            {!finished && (
              <>
                {!bidding && (
                  <div className="ss-key">
                    <span>Tricks / bid · points</span>
                    {led && <span>{suitName[led]} led</span>}
                  </div>
                )}
                {hand.length > 0 && (
                  <div
                    className="ca-hand"
                    style={
                      { "--cards": Math.max(4, hand.length) } as CSSProperties
                    }
                    role="group"
                    aria-label="Your hand"
                  >
                    {hand.map((c) => {
                      const chosen = selected === c;
                      return (
                        <button
                          key={id(c)}
                          aria-label={
                            cardName(c) + (c.suit === trump ? ", trump" : "")
                          }
                          aria-pressed={chosen}
                          disabled={!legal(c) || locked}
                          data-illegal={mine && play && !legal(c)}
                          onClick={() =>
                            setChoice(chosen ? undefined : { key, card: id(c) })
                          }
                        >
                          <Face card={c} />
                          {c.suit === trump && <span className="ca-gold" />}
                        </button>
                      );
                    })}
                  </div>
                )}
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
                <button
                  className="ca-home"
                  onClick={() => router.push("/?game=seven-six")}
                >
                  Back to games
                </button>
              </>
            ) : finished ? (
              <button
                className="ca-submit"
                disabled={locked}
                onClick={() =>
                  send(() =>
                    socket.emit("game:deal_next", { gameId, roundNumber }),
                  )
                }
              >
                {sending ? "Dealing…" : "Deal next hand"}
              </button>
            ) : selected ? (
              <button
                className="ca-submit"
                disabled={locked}
                onClick={() =>
                  send(() =>
                    socket.emit("game:play_card", { gameId, card: selected }),
                  )
                }
              >
                {sending ? "Sending…" : "Play " + cardName(selected)}
              </button>
            ) : !bidding ? (
              <div className="ca-status" data-highlight={mine || review}>
                <span role="status">{cue()}</span>
                {reviewButton()}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      <Dialog
        open={panel === "menu" || panel === "scores"}
        onClose={() => setPanel(undefined)}
        titleId="ss-heading"
      >
        {(panel === "menu" || panel === "scores") && (
          <section className="ca-sheet">
            <header>
              <h2 id="ss-heading">
                {panel === "menu" ? "Table" : "Scoreboard"}
              </h2>
              <button onClick={() => setPanel(undefined)}>Back to game</button>
            </header>
            {panel === "menu" && <ReadingSize />}
            {panel === "menu" && <h3>Scoreboard</h3>}
            {scoresTable(true)}
            <p>
              Hand {roundNumber + 1} of {s.totalRounds ?? 13} · Dealer{" "}
              {name(s.dealerSeat ?? 0)}
            </p>
            {s.trumpCard && (
              <p>
                {cardName(s.trumpCard)} is set aside for trump. No player can
                hold it.
              </p>
            )}
            {panel === "scores" && (
              <p>
                Match your bid exactly to score 10 plus your bid. Otherwise you
                get zero.
              </p>
            )}
            {reviewButton()}
            {panel === "menu" && (
              <>
                {dealControl}
                {call && (
                  <button
                    onClick={() => {
                      setPanel(undefined);
                      toggleCall();
                    }}
                  >
                    Call
                  </button>
                )}
                <button onClick={() => setPanel("rules")}>
                  How to play Seven-Six
                </button>
                <button
                  onClick={() => {
                    if (
                      over ||
                      confirm(
                        "Leave the table? You can return until someone replaces you.",
                      )
                    )
                      router.push("/?game=seven-six");
                  }}
                >
                  Leave table
                </button>
              </>
            )}
          </section>
        )}
      </Dialog>
      <Dialog
        open={!!previous}
        onClose={() => setPrevious(undefined)}
        titleId="ss-last"
      >
        {previous && (
          <section className="ca-sheet">
            <header>
              <h2 id="ss-last">Last trick</h2>
              <button onClick={() => setPrevious(undefined)}>Close</button>
            </header>
            <p>
              Hand {previous.roundNumber + 1} · Trick {previous.trickNumber + 1}
            </p>
            <div
              role="group"
              aria-label="Cards in play order"
              className="ss-review"
            >
              {previous.cards.map(({ seatIndex: i, card }, j) => (
                <div key={i}>
                  <span
                    role="img"
                    aria-label={
                      cardName(card) +
                      (i === previous.winningSeat ? ", winning card" : "")
                    }
                  >
                    <Face card={card} />
                  </span>
                  <b>
                    {name(i)}
                    {j === 0 ? " (led)" : ""}
                  </b>
                  {i === previous.winningSeat && <strong>Won</strong>}
                </div>
              ))}
            </div>
          </section>
        )}
      </Dialog>
      <RulesModal
        gameType="seven-six"
        open={panel === "rules"}
        onClose={() => setPanel(undefined)}
      />
    </div>
  );
}
