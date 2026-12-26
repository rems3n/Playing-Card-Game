"use client";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useState, useEffect } from "react";
import { playerApi } from "@/lib/game-session";
const names: Record<string, string> = {
  "forty-fives": "Auction 45s",
  "seven-six": "Seven-Six",
  bridge: "Bridge",
  hearts: "Hearts",
  spades: "Spades",
  rummy: "Rummy",
  backgammon: "Backgammon",
};
type Club = {
  groups: { id: string; title: string; code: string | null }[];
  standings: {
    id: string;
    mine: boolean;
    name: string;
    wins: number;
    played: number;
  }[];
  progress: { game: string; correct: number; attempts: number }[];
};
export default function Standings() {
  const { status } = useSession();
  const [club, set] = useState<Club>(),
    [game, filter] = useState(""),
    [group, select] = useState(""),
    [title, name] = useState(""),
    [code, enter] = useState(""),
    [err, warn] = useState(""),
    [tick, reload] = useState(0);
  useEffect(() => {
    if (status !== "authenticated") return;
    let ok = true;
    set(undefined);
    playerApi<Club>("club?" + new URLSearchParams({ game, group }))
      .then((c) => {
        if (ok) set(c);
      })
      .catch((e) => {
        if (ok) warn(e.message);
      });
    return () => {
      ok = false;
    };
  }, [group, game, status, tick]);
  async function save(action: string) {
    try {
      warn("");
      await playerApi("club", { action, title, code, group });
      name("");
      enter("");
      select("");
      reload((t) => t + 1);
    } catch (e) {
      warn((e as Error).message);
    }
  }
  const selected = club?.groups.find((g) => g.id === group);
  return (
    <div className="account-page club-stats">
      <Link href="/">← Play</Link>
      <h1>Standings & groups</h1>
      {status !== "authenticated" ? (
        <Link href="/auth/login?create=1">
          Sign in or create an account to start tracking games
        </Link>
      ) : (
        <>
          <p>
            <Link href="/friends">Manage friends</Link> ·{" "}
            <Link href="/profile">My profile</Link>
          </p>
          <section className="player-panel">
            <h2>Leaderboard</h2>
            <p>
              Completed games by wins, excluding tutorials. Each group compares
              its members’ records across tables.
            </p>
            <div className="club-filter">
              <select
                aria-label="Group"
                value={group}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">Friends & me</option>
                {club?.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
              <select
                aria-label="Game"
                value={game}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="">All games</option>
                {Object.entries(names).map(([id, v]) => (
                  <option key={id} value={id}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            {selected &&
              (selected.code ? (
                <p>
                  Invite code · <code>{selected.code}</code>{" "}
                  <button
                    onClick={() =>
                      navigator.clipboard.writeText(selected.code!)
                    }
                  >
                    Copy
                  </button>
                </p>
              ) : (
                <button onClick={() => save("leave")}>Leave group</button>
              ))}
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Games</th>
                  <th>Wins</th>
                  <th>Win %</th>
                </tr>
              </thead>
              <tbody>
                {club?.standings.map((p, i) => (
                  <tr key={p.id}>
                    <td>
                      {i + 1}. {p.name}
                      {p.mine ? " (you)" : ""}
                    </td>
                    <td>{p.played}</td>
                    <td>{p.wins}</td>
                    <td>
                      {p.played
                        ? Math.round((100 * p.wins) / p.played) + "%"
                        : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="player-panel">
            <h2>Private groups</h2>
            <p>
              Create a group, then select it above to copy its invite code.
              Share the code with people you want to join.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save("create");
              }}
            >
              <input
                aria-label="Group name"
                placeholder="Group name"
                value={title}
                maxLength={48}
                required
                onChange={(e) => name(e.target.value)}
              />
              <button>Create group</button>
            </form>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save("join");
              }}
            >
              <input
                aria-label="Group code"
                placeholder="Invite code"
                value={code}
                required
                onChange={(e) => enter(e.target.value)}
              />
              <button>Join group</button>
            </form>
            {err && <p role="alert">{err}</p>}
          </section>
          <section className="player-panel">
            <h2>Your tutorial progress</h2>
            {club?.progress.length ? (
              club.progress.map((p) => (
                <p key={p.game}>
                  {names[p.game]} · {p.correct} of {p.attempts} correct
                </p>
              ))
            ) : (
              <p>
                Play a tutorial and tap Test me to record your first result.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
