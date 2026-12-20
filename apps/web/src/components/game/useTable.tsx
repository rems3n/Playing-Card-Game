"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  GamePhase,
  type VisibleGameState as State,
} from "@card-game/shared-types";
import { useGameStore } from "@card-game/shared-store";
import { useSocket } from "@/hooks/useSocket";
import { useConnection } from "../ConnectionProvider";

// Keep a pending move locked across unrelated state broadcasts until its turn changes.
export function useTable(s: State, key: string) {
  const { players, mySeat: me, gameId } = s;
  const over = s.phase === GamePhase.GameOver;
  const router = useRouter(),
    socket = useSocket(),
    connection = useConnection();
  const { error, setError } = useGameStore();

  const [elapsed, setElapsed] = useState(0);
  const [pending, setPending] = useState("");
  const locked = pending === key || !connection.connected;
  const name = (seat: number) =>
    seat === me ? "You" : players[seat]?.displayName;
  const offline = players.filter(
    (p) => !p.isAI && !p.isConnected && p.seatIndex !== me,
  );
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
  const warnings = (
    <>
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
    </>
  );
  return {
    router,
    socket,
    locked,
    sending: pending === key,
    send,
    name,
    seatName,
    warnings,
  };
}
