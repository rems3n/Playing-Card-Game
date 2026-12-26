"use client";
import { auctionTeamCount } from "@card-game/shared-types";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ReadingSize } from "@/components/ReadingSize";
import { useSession } from "next-auth/react";
import { apiFetch, playerApi } from "@/lib/game-session";
import { useConnection } from "@/components/ConnectionProvider";
interface Result {
  id: string;
  gameType: string;
  myScore: number;
  winnerSeat?: number | null;
  mySeat: number;
  config?: { tutorial?: boolean; teamCount?: number };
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
  const { data } = useSession();
  return <GameHistory key={data?.user?.id ?? "guest"} />;
}
function GameHistory() {
  const [games, setGames] = useState<Result[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const { connected, message, retry: reconnect } = useConnection();
  const { data: session, status } = useSession();
  const [available, setAvailable] = useState(0),
    [moving, setMoving] = useState(false),
    [moved, setMoved] = useState(false);
  useEffect(() => {
    const guestToken = localStorage.getItem("cardarena-guest-token");
    let active = true;
    if (session?.user && guestToken && connected)
      playerApi<{ count: number }>("games/import", { guestToken })
        .then((r) => {
          if (active) setAvailable(r.count);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.user?.id, connected]);
  async function transfer() {
    if (
      !window.confirm(
        "Move these completed guest games into your account? They will no longer appear in guest history on this browser.",
      )
    )
      return;
    setMoving(true);
    try {
      await playerApi("games/import", {
        guestToken: localStorage.getItem("cardarena-guest-token"),
        confirm: true,
      });
      setAvailable(0);
      setMoved(true);
      setRetry((n) => n + 1);
      setPage(0);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMoving(false);
    }
  }
  useEffect(() => {
    if (status === "loading" || !connected) return;
    let cancelled = false;
    setGames([]);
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
  }, [page, retry, connected, status, session?.user?.id]);
  return (
    <div className="history-page">
      <div className="room-tools">
        <Link href="/">← Play</Link>
        <ReadingSize />
      </div>
      <h1>Your games</h1>
      <p className="history-description">
        {session?.user
          ? "Saved to your account. Tap a game for scores."
          : "Guest games stay with this browser."}
      </p>
      {status === "unauthenticated" && (
        <Link className="player-link" href="/auth/login?create=1">
          Create an account to keep your games →
        </Link>
      )}
      {!!session?.user && available > 0 && (
        <section className="player-panel">
          <p>
            This browser has {available} completed guest{" "}
            {available === 1 ? "game" : "games"}. Only move games you played.
          </p>
          <button
            className="button secondary"
            disabled={moving}
            onClick={transfer}
          >
            Move guest games to my account
          </button>
        </section>
      )}
      {moved && <p role="status">Guest games moved to your account.</p>}
      {error && (
        <div className="notice error" role="alert">
          {error}{" "}
          <button onClick={() => setRetry((n) => n + 1)}>Try again</button>
        </div>
      )}
      {!connected && message && (
        <p role="alert">
          {message}{" "}
          <button className="player-link" onClick={reconnect}>
            Retry
          </button>
        </p>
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
            const tied =
              (game.gameType === "seven-six" || game.gameType === "bridge") &&
              game.myScore === best &&
              game.finalScores.filter((score) => score === best).length > 1;
            const teams = auctionTeamCount(game.finalScores.length, game.config?.teamCount ?? 2);
            const won =
              ["forty-fives","bridge","spades"].includes(game.gameType) && game.winnerSeat != null
                ? game.winnerSeat >= 0 &&
                  game.mySeat % teams === game.winnerSeat % teams
                : game.myScore === best;
            return (
              <details className="panel history-game" key={game.id}>
                <summary>
                  <span>
                    <strong>
                      {{
                        "seven-six": "Seven-Six",
                        "forty-fives": "45s",
                        bridge:"Bridge",backgammon:"Backgammon",hearts: "Hearts",
                        spades: "Spades",
                        rummy: "Rummy",
                      }[game.gameType] ?? game.gameType}{game.config?.tutorial ? " · Tutorial" : ""}
                    </strong>
                    <small>
                      {new Date(game.completedAt).toLocaleDateString(
                        undefined,
                        { month: "short", day: "numeric", year: "numeric" },
                      )}
                    </small>
                  </span>
                  <span className={won ? "won-badge" : "score-badge"}>
                    {tied ? "Tied" : won ? "Won" : "Finished"} · {game.myScore}{" "}
                    points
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
                          {(game.gameType === "forty-fives" && game.finalScores.length > teams) ||
                          game.gameType === "bridge" || game.gameType === "spades"
                            ? ` · Team ${"ABC"[p.seatPosition % teams]}`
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
