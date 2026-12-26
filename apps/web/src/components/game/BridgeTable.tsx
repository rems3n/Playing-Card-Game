"use client";
import { type ReactNode, useState, useEffect, useRef } from "react";
import {
  type VisibleGameState as View,
  type Card,
} from "@card-game/shared-types";
import { useSocket } from "@/hooks/useSocket";
import { useGameStore } from "@card-game/shared-store";
import { id, red, cardName } from "./TableCards";
import { TableChat } from "./TableChat";
import Link from "next/link";
const seat = "NESW",
  suits = ["♣", "♦", "♥", "♠", "NT"];
export function BridgeTable({ s, call }: { s: View; call: ReactNode }) {
  const b = s.bridge!,
    socket = useSocket(),
    err = useGameStore((x) => x.error);
  const me = s.mySeat,
    turn = s.currentPlayerSeat,
    mine = me === s.controller,
    gameId = s.gameId;
  const [bid, pick] = useState<number>(),
    [card, choose] = useState<Card>(),
    [dock, setDock] = useState<HTMLDivElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [b.calls.length]);
  const auction = s.phase === "bidding",
    over = s.phase === "game_over",
    done = over || s.phase === "round_scoring",
    review = s.phase === "trick_resolution";
  useEffect(() => {
    pick(undefined);
    choose(undefined);
  }, [s.roundNumber, s.phase, turn, b.calls.length]);
  const name = (i: number) =>
    seat[i] + " · " + (i === me ? "You" : s.players[i].displayName);
  const side = (i: number) => (i % 2 === 0 ? "N/S" : "E/W");
  const onDummy = b.dummy === turn && mine && s.phase === "playing";
  const hand = (cards: Card[], active: boolean) => (
    <div className="bridge-cards">
      {cards.map((c) => {
        const legal =
          active && mine && s.legalMoves.some((k) => id(k) === id(c));
        return (
          <button
            key={id(c)}
            aria-label={cardName(c)}
            disabled={!legal}
            aria-pressed={legal && !!card && id(c) === id(card)}
            data-red={red(c.suit)}
            onClick={() => choose(c)}
          >
            {id(c)}
          </button>
        );
      })}
    </div>
  );
  const totals = [0, 1].map(
    (i) => s.players[i].tricksWon + s.players[i + 2].tricksWon,
  );
  return (
    <div className="auction bridge">
      <div className="ca-table">
        <header>
          <Link href="/">← Games</Link>
          <b>Bridge · {s.roundNumber + 1}/4</b>
          {call}
          <TableChat dock={dock} gameId={gameId} me={me} yourTurn={mine} />
        </header>
        <div className="bridge-board">
          <b>
            N/S {s.scores[0]} · E/W {s.scores[1]}
          </b>
          <span>
            Vulnerable ·{" "}
            {b.vulnerable
              .map((v, i) => (v ? side(i) : ""))
              .filter(Boolean)
              .join(" + ") || "None"}
          </span>
        </div>
        <p>
          You are {seat[me]} · Partner {name((me + 2) % 4)}
        </p>
        <div data-video-slot="" />
        {err && <p role="alert">{err}</p>}
        {done ? (
          <>
            <h2>
              {over
                ? s.winnerSeat === -1
                  ? "Tie game"
                  : side(s.winnerSeat!) + " won"
                : "Board complete"}
            </h2>
            <p>
              {b.contract}
              {b.declarer !== undefined
                ? " by " +
                  name(b.declarer) +
                  " · " +
                  totals[b.declarer % 2] +
                  " tricks"
                : ""}
            </p>
            <p>
              N/S +{s.roundScores[0]} · E/W +{s.roundScores[1]}
            </p>
            {over ? (
              <button
                className="ca-submit"
                onClick={() =>
                  socket.emit("game:rematch", {
                    gameId,
                    ready: !s.rematchSeats?.includes(me),
                  })
                }
              >
                {s.rematchSeats?.includes(me) ? "Cancel rematch" : "Play again"}
              </button>
            ) : (
              <button
                className="ca-submit"
                onClick={() =>
                  socket.emit("game:deal_next", {
                    gameId,
                    roundNumber: s.roundNumber,
                  })
                }
              >
                Deal next board
              </button>
            )}
          </>
        ) : auction ? (
          <>
            <h2>{mine ? "Your call" : name(turn) + " to call"}</h2>
            <div ref={list} className="bridge-auction">
              <table>
                <thead>
                  <tr>
                    {[0, 1, 2, 3].map((i) => (
                      <th key={i}>
                        {seat[i]} {s.dealerSeat === i ? "· D" : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from(
                    {
                      length: Math.ceil(
                        (b.calls.length + s.dealerSeat! + 1) / 4,
                      ),
                    },
                    (_, r) => (
                      <tr key={r}>
                        {[0, 1, 2, 3].map((i) => {
                          const k = r * 4 + i - s.dealerSeat!;
                          return (
                            <td key={i}>
                              {b.calls[k]?.label ??
                                (k === b.calls.length ? "…" : "")}
                            </td>
                          );
                        })}
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
            {mine && (
              <div className="bridge-pick">
                {Array.from({ length: 35 }, (_, k) => k + 1).map((n) => (
                  <button
                    key={n}
                    disabled={!s.legalBids?.includes(n)}
                    aria-pressed={bid === n}
                    onClick={() => pick(n)}
                  >
                    {Math.ceil(n / 5)}
                    {suits[(n - 1) % 5]}
                  </button>
                ))}
                {[0, -1, -2]
                  .filter((n) => s.legalBids?.includes(n))
                  .map((n) => (
                    <button
                      key={n}
                      aria-pressed={bid === n}
                      onClick={() => pick(n)}
                    >
                      {["Pass", "Double", "Redouble"][-n]}
                    </button>
                  ))}
              </div>
            )}
          </>
        ) : (
          <>
            <h2>
              {b.contract} · {name(b.declarer!)}
            </h2>
            <p>
              Need {s.contract} · N/S {totals[0]} tricks · E/W {totals[1]}
            </p>
            {s.dummyHand && (
              <>
                <b>Dummy · {name(b.dummy!)}</b>
                {me !== b.dummy && hand(s.dummyHand, onDummy)}
              </>
            )}
            <div className="bridge-trick">
              {s.currentTrick.map((p) => (
                <div key={p.seatIndex}>
                  {seat[p.seatIndex]}
                  <strong data-red={red(p.card.suit)}>{id(p.card)}</strong>
                </div>
              ))}
            </div>
            <b>
              {review
                ? name(turn) + " won"
                : onDummy
                  ? "Play from dummy"
                  : mine
                    ? "Your play"
                    : name(s.controller ?? turn) +
                      (turn === b.dummy ? " plays dummy" : " to play")}
            </b>
          </>
        )}
        {!done && (
          <>
            {hand(s.myHand, !onDummy)}
            {mine && !review && (
              <button
                className="ca-submit"
                disabled={auction ? bid === undefined : !card}
                onClick={() => {
                  if (auction && bid !== undefined)
                    socket.emit("game:bid", { gameId, bid });
                  else if (card)
                    socket.emit("game:play_card", { gameId, card });
                }}
              >
                {auction
                  ? bid === undefined
                    ? "Choose a call"
                    : "Confirm " +
                      (bid <= 0
                        ? ["pass", "double", "redouble"][-bid]
                        : Math.ceil(bid / 5) + suits[(bid - 1) % 5])
                  : card
                    ? "Play " + id(card)
                    : "Choose a card"}
              </button>
            )}
          </>
        )}
      </div>
      <div className="ca-chat-slot" ref={setDock} />
    </div>
  );
}
