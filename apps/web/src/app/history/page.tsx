"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ReadingSize } from "@/components/ReadingSize";
import { apiFetch } from "@/lib/game-session";
import { useConnection } from "@/components/ConnectionProvider";
interface Result {
  id: string;
  gameType: string;
  myScore: number;
  winnerSeat?: number | null;
  mySeat: number;
  finalScores: number[];
  completedAt: string;
  players: {
    seatPosition: number;
    displayName: string;
    finalScore: number;
    isAi: boolean;
  }[];
}
export default function HistoryPage() {
  const [games, setGames] = useState<Result[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const { connected } = useConnection();
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    apiFetch(
      `${process.env.NEXT_PUBLIC_SERVER_URL ?? "http://localhost:3001"}/api/games/history?limit=20&offset=${page * 20}`,
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success)
          throw new Error(data.error || "Could not load your games");
        if (!cancelled) setGames(data.games);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, retry, connected]);
  return (
    <div className="history-page">
      <div className="room-tools">
        <Link href="/">← Play</Link>
        <ReadingSize />
      </div>
      <h1>Your games</h1>
      <p className="history-description">
        Tap a game to see everyone’s score. Guest games are saved for this
        browser.
      </p>
      {error && (
        <div className="notice error" role="alert">
          {error}{" "}
          <button onClick={() => setRetry((n) => n + 1)}>Try again</button>
        </div>
      )}
      {loading ? (
        <p role="status">Loading your games…</p>
      ) : !games.length && !error ? (
        <section className="panel empty-history">
          <h2>No games yet</h2>
          <p>Finish a game and the final score will appear here.</p>
          <Link className="button primary" href="/">
            Let’s play →
          </Link>
        </section>
      ) : (
        <div className="history-list">
          {games.map((game) => {
            const best = ["hearts", "rummy"].includes(game.gameType)
              ? Math.min(...game.finalScores)
              : Math.max(...game.finalScores);
            const won =
              game.gameType === "forty-fives" && game.winnerSeat != null
                ? game.winnerSeat >= 0 &&
                  game.mySeat % 2 === game.winnerSeat % 2
                : game.myScore === best;
            return (
              <details className="panel history-game" key={game.id}>
                <summary>
                  <span>
                    <strong>
                      {{
                        "seven-six": "Seven-Six",
                        "forty-fives": "45s",
                        hearts: "Hearts",
                        spades: "Spades",
                        rummy: "Rummy",
                      }[game.gameType] ?? game.gameType}
                    </strong>
                    <small>
                      {new Date(game.completedAt).toLocaleDateString(
                        undefined,
                        { month: "short", day: "numeric", year: "numeric" },
                      )}
                    </small>
                  </span>
                  <span className={won ? "won-badge" : "score-badge"}>
                    {won ? "Won" : "Finished"} · {game.myScore} points
                  </span>
                  <span aria-hidden>⌄</span>
                </summary>
                <div className="history-scores">
                  {[...game.players]
                    .sort((a, b) => a.seatPosition - b.seatPosition)
                    .map((p) => (
                      <div key={p.seatPosition}>
                        <span>
                          {p.displayName}
                          {p.seatPosition === game.mySeat ? " (you)" : ""}
                          {p.isAi ? " · Bot" : ""}
                          {game.gameType === "forty-fives" ||
                          game.gameType === "spades"
                            ? ` · Team ${(p.seatPosition % 2) + 1}`
                            : ""}
                        </span>
                        <strong>{p.finalScore}</strong>
                      </div>
                    ))}
                </div>
              </details>
            );
          })}
        </div>
      )}
      {(games.length >= 20 || page > 0) && (
        <div className="history-pagination">
          <button
            className="button secondary"
            disabled={!page || loading}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span>Page {page + 1}</span>
          <button
            className="button secondary"
            disabled={games.length < 20 || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
