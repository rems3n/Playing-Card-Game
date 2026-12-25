"use client";
import { useState, type ReactNode } from "react";
import { useSettingsStore } from "@card-game/shared-store";
import { useTable } from "./useTable";
import { suitName, rank, id, cardName, red, Pip, Face } from "./TableCards";
import {
  GamePhase as Phase,
  auctionTeamCount,
  type VisibleGameState as State,
  type Card,
  type PlayedCard,
} from "@card-game/shared-types";
import { Dialog } from "../Dialog";
import { RulesModal } from "../RulesModal";
import { ReadingSize } from "../ReadingSize";
import { TableChat } from "./TableChat";

const signed = (n: number) => (n > 0 ? "+" + n : n);
// Clockwise from the viewer. In a four-player game the partner is across the table.
const seats: Record<number, string[]> = {
  2: ["south", "north"],
  3: ["south", "north-west", "north-east"],
  5: ["south", "south-west", "north-west", "north-east", "south-east"],
  7: ["south", "south-west", "north-west", "north-left", "north-right", "north-east", "south-east"],
  4: ["south", "west", "north", "east"],
  6: ["south", "south-west", "north-west", "north", "north-east", "south-east"],
};
export function AuctionTable({
  state: s,
  saved,
  call,
  toggleCall,
}: {
  state: State;
  saved?: boolean;
  call: ReactNode;
  toggleCall: () => void;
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
  const [menu, setMenu] = useState(false),
    [scoresOpen, setScoresOpen] = useState(false),
    [rules, setRules] = useState(false);
  const [previous, setPrevious] = useState<State["lastTrick"]>();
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
  const { router, socket, locked, send, name, seatName, warnings } = useTable(
    s,
    key,
  );
  const value = choice?.key === key ? choice.value : undefined;
  const count = auctionTeamCount(players.length, s.config.teamCount);
  const team = (seat: number) => seat % count;
  const us = team(me);
  const sides = Array.from({ length: count }, (_, i) => team(us + i));
  const mySide = (seat: number) => team(seat) === us;
  const teams = players.length > count;
  const solo = !teams && count > 2;
  const stillIn = (i: number) => !s.playoffTeams || s.playoffTeams.includes(team(i));
  const watching = !stillIn(me);
  const label = (seat: number) => solo ? seatName(seat) : teams
    ? (mySide(seat) ? "Us " : "") + "ABC"[team(seat)]
    : mySide(seat) ? "You" : "Rival";
  const tableName = (i: number) => (teams ? "ABC"[team(i)] + " · " : "") + seatName(i);
  const partner = players.find(p => p.seatIndex !== me && mySide(p.seatIndex));
  const { auctionHints, setAuctionHints } = useSettingsStore();
  const [chatHost, setChatHost] = useState<HTMLDivElement | null>(null);
  const marker = trump && (
    <strong className="ca-called" role="img" aria-label={"Trump " + suitName[trump]}>
      <span className={red(trump) ? "ca-red" : ""}><Pip suit={trump} /></span>
      <span><small>Trump</small>{suitName[trump]}</span>
    </strong>
  );
  const isTrump = (c: Card) => trump && (trump === c.suit || id(c) === "A♥");
  const min = s.minKeep ?? 1;
  const recommended = s.myHand.filter((c) => isTrump(c) || c.rank === 13);
  const numbers = trump && !red(trump) ? [2,3,4,6,7,8,9,10] : [10,9,8,7,6,4,3,2];
  const trumpRanks = [5, 11, "A♥", 14, 13, 12, ...numbers];
  const top = (c: Card) => trumpRanks.indexOf(id(c) === "A♥" ? "A♥" : c.rank);
  const defaults = [
    ...recommended.filter(isTrump).sort((a, b) => top(a) - top(b)),
    ...recommended.filter((c) => !isTrump(c)),
    ...s.myHand.filter((c) => !recommended.includes(c)),
  ].slice(0, Math.min(5, Math.max(min, recommended.length)));
  const keep =
    s.myKeep ?? (picked?.round === roundNumber ? picked.cards : defaults);
  const selected = s.legalMoves.find((c) => id(c) === value);
  const votes = s.rematchSeats ?? [],
    voted = votes.includes(me);
  const high = Math.max(0, ...(s.bids ?? []).map((b) => b ?? 0));
  function pick(c: Card) {
    if (draw) {
      const next = keep.some((k) => id(k) === id(c))
        ? keep.filter((k) => id(k) !== id(c))
        : [...keep, c];
      setPicked({ round: roundNumber, cards: next });
    } else setChoice(value === id(c) ? undefined : { key, value: id(c) });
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
              data-team={mySide(i)} data-side={teams ? team(i) : undefined} data-out={!stillIn(i)}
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
                <span className="ca-name">{stillIn(i) ? tableName(i) : "Out · " + seatName(i)}</span>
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
      .filter((p) => team(p.seatIndex) === side)
      .reduce((n, p) => n + p.tricksWon, 0);
  const pointsWon = (side: number) =>
    players
      .filter((p) => team(p.seatIndex) === side)
      .reduce((n, p) => n + playerPoints(p), 0);
  const finished = over || scoring;
  const atTrick = play || review;
  const missed = bidder !== undefined && s.roundScores[team(bidder)] < 0;
  const outcome = won
    ? teams
      ? "Your team won!"
      : "You won!"
    : s.winnerSeat === undefined ? "Game over" :
      (teams ? "Team " + label(s.winnerSeat) : seatName(s.winnerSeat)) + " won";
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
    if (draw && watching) return "Playoff";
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
    <div className="auction" data-teams={count} data-solo={solo} data-phase={phase} data-round={roundNumber + 1}>
      <div className="ca-table">
        <header>
          <button onClick={() => setMenu(true)} aria-label="Table menu">
            Menu
          </button>
          <button
            className={count >= 3 ? "ca-pairs" : atTrick ? "ca-live-score" : "ca-score"}
            aria-label={
              "Scores, " +
              sides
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
            {solo ? <span>You {s.scores[me]} · Scores</span> : count === 3 ? sides.map(side => (
              <span key={side}>
                <b>{label(side)} {s.scores[side]}</b>
                {atTrick && <small>Hand {pointsWon(side)}</small>}
              </span>
            )) : atTrick ? (
              <>
                <span />
                <span>Hand</span>
                <span>Game</span>
                <strong>{label(us)}</strong>
                <b>{pointsWon(us)}</b>
                <b>{s.scores[us]}</b>
                <strong>{label(sides[1])}</strong>
                <b>{pointsWon(sides[1])}</b>
                <b>{s.scores[sides[1]]}</b>
              </>
            ) : (
              sides.map((side) => (
                <span key={side}>
                  {label(side)} <b>{s.scores[side]}</b>
                </span>
              ))
            )}
          </button>
          {call}
          <TableChat
            gameId={gameId}
            me={me}
            dock={chatHost}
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
            {trump ? (draw ? null : marker) : (
              <span>
                {high && bidder === undefined
                  ? "High bid " + high
                  : "Auction 45s"}
              </span>
            )}
          </div>
        )}
        {!finished && (s.playoffTeams || partner || solo) && (
          <div className="ca-roster" data-side={teams ? us : undefined}>
            {s.playoffTeams ? (watching ? "Watching playoff · " : "Playoff · ") + s.playoffTeams.map(label).join(" vs ") :
             partner ? "Team " + "ABC"[us] + " · You + " + name(partner.seatIndex) :
             "Cut-throat · " + players.length + " solo players"}
          </div>
        )}
        {warnings}
        <div data-video-slot="" />
        <div className="ca-body" data-finished={finished}>
          <div className="ca-center">
            {finished ? (
              <section className="ca-slip" aria-label="Hand results">
                {over && <div className="ca-confetti" aria-hidden="true">
                  {Array.from({length:36}, (_,i) => <i key={i} style={{left:(i*47%100)+"%", animationDelay:(i%9)*0.13+"s"}} />)}
                </div>}
                <div className="ca-slip-title" role="status">
                  <small>
                    Hand {roundNumber + 1}
                    {over ? " · Final" : ""}
                  </small>
                  <h1>{over ? outcome : missed ? "Bid missed" : "Bid made"}</h1>
                  {bidder !== undefined && (
                    <p>
                      {playedBy} bid {s.contract} · Took {pointsWon(team(bidder))}
                    </p>
                  )}
                </div>
                <div className="ca-changes">
                  {sides.map((i) => (
                    <div key={i}>
                      <strong>{label(i)} · {s.scores[i]}</strong>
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
                {over && bidder !== undefined && !missed && s.scores[bidder] >= 120 &&
                  sides.filter(side => s.scores[side] >= 120).length > 1 && (
                  <p>The bidding side reached 120 and wins the tiebreak.</p>
                )}
                {scoring && s.playoffTeams && <p>Tied at {s.scores[s.playoffTeams[0]]} · Only {s.playoffTeams.map(label).join(" and ")} play on.</p>}
                {over && s.auctionStats && (
                  <table className="ca-final">
                    <caption>Game summary · {roundNumber+1} hands</caption>
                    <thead><tr><th>Player</th><th>Tricks</th><th>High trump</th><th>Bids made</th></tr></thead>
                    <tbody>{sides.flatMap(side => players.filter(p => team(p.seatIndex) === side).map(p => {
                      const i = p.seatIndex, row = s.auctionStats![i];
                      return <tr key={i}><th>{tableName(i)}</th><td>{row.tricks}</td><td>{row.high}</td><td>{row.made}/{row.contracts}</td></tr>;
                    }))}</tbody>
                  </table>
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
                {draw && marker}
                <h1 role="status">{prompt()}</h1>
                {auction && bidder === undefined && (
                  <div className="ca-bidders">
                    {players.map(({ seatIndex: i }) => {
                      const bid = s.bids?.[i];
                      return (
                        <span data-current={i === turn} key={i}>
                          {tableName(i)}{" "}
                          <b>{!stillIn(i) ? "Out" : bid == null ? "…" : bid < 0 ? "Pass" : bid}</b>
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
                    {watching ? "Finalists are drawing" : s.myKeep
                      ? (s.keptSeats?.length ?? 0) +
                        " of " +
                        players.filter(p => stillIn(p.seatIndex)).length +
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
                  const hinted = auctionHints && mine && play && s.suggestedCard && id(s.suggestedCard) === id(c);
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
                        (i >= 5 ? ", kitty" : "") + (hinted ? ", suggested" : "")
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
                      {hinted && <span className="ca-gold" />}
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
            ) : draw && !watching && !s.myKeep ? (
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
      <div className="ca-chat-slot" ref={setChatHost} />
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
                {sides.map((side, i) => (
                  <span key={side}>{i > 0 && " · "}{label(side)} <b>{s.scores[side]}</b></span>
                ))}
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
              {sides.map((side) => (
                <tbody key={side}>
                  {teams && (
                    <tr className="ca-team-total">
                      <th scope="rowgroup">{label(side)}</th>
                      <td>{tricksWon(side)}</td>
                      <td>{pointsWon(side)}</td>
                    </tr>
                  )}
                  {players
                    .filter((p) => team(p.seatIndex) === side)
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
          <label><input type="checkbox" checked={auctionHints} onChange={e => setAuctionHints(e.target.checked)} />Show suggested play · Orange line</label>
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
          {call && <button onClick={() => { setMenu(false); toggleCall(); }}>Video &amp; audio call</button>}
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
