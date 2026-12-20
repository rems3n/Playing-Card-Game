"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { AIDifficulty, GameType } from "@card-game/shared-types";
import { useSocket } from "@/hooks/useSocket";
import { connectPlayer, useConnection } from "@/components/ConnectionProvider";

export default function Home() {
  const router = useRouter();
  const socket = useSocket();
  const { data: session } = useSession();
  const connection = useConnection();
  const [game, setGame] = useState(GameType.FortyFives);
  const [name, setName] = useState("");
  const [count, setCount] = useState(4);
  // 45s seats two, four or six; the nearest allowed size is used when the
  // player switches from a Seven-Six table of three, five or seven.
  const fortyFivesSeats = [2, 4, 6].includes(count)
    ? count
    : count < 3
      ? 2
      : count < 6
        ? 4
        : 6;
  // Hearts and Spades seat four; Rummy two to six; the rest as chosen.
  const seatChoices =
    game === GameType.FortyFives
      ? [2, 4, 6]
      : game === GameType.Hearts || game === GameType.Spades
        ? [4]
        : game === GameType.Rummy
          ? [2, 3, 4, 5, 6]
          : [2, 3, 4, 5, 6, 7];
  const seats =
    game === GameType.FortyFives
      ? fortyFivesSeats
      : seatChoices.includes(count)
        ? count
        : seatChoices.includes(4)
          ? 4
          : seatChoices[seatChoices.length - 1];
  const [difficulty, setDifficulty] = useState(AIDifficulty.Intermediate);
  const [mode, setMode] = useState<"friends" | "practice">("friends");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resume, setResume] = useState<string | null>(null);
  useEffect(() => {
    const saved = localStorage.getItem("cardarena-name");
    setName(saved === "Guest" ? "" : (saved ?? ""));
    setResume(localStorage.getItem("cardarena-last-game"));
  }, []);
  useEffect(() => {
    const room = ({ roomId }: { roomId: string }) =>
      router.push(`/room/${roomId}`);
    const created = ({ gameId }: { gameId: string }) =>
      router.push(`/game/${gameId}`);
    const failed = ({ message }: { message: string }) => {
      setBusy(false);
      setError(message);
    };
    socket.on("room:created", room);
    socket.on("lobby:game_created", created);
    socket.on("room:error", failed);
    socket.on("game:error", failed);
    return () => {
      socket.off("room:created", room);
      socket.off("lobby:game_created", created);
      socket.off("room:error", failed);
      socket.off("game:error", failed);
    };
  }, [socket, router]);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => {
      setBusy(false);
      setError("The request took too long. Please try again.");
    }, 15000);
    return () => clearTimeout(timer);
  }, [busy]);
  async function start(join = false) {
    if (!session?.user && !name.trim()) {
      setError("Enter your name so everyone knows who is playing.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await connectPlayer(name.trim() || undefined);
      if (join) {
        if (!/^[a-z0-9]{8}$/i.test(code.trim()))
          throw new Error("Enter the 8-character room code.");
        router.push(`/room/${code.trim().toLowerCase()}`);
        return;
      }
      const config = {
        maxPlayers: seats,
        targetScore:
          {
            [GameType.FortyFives]: 120,
            [GameType.Hearts]: 100,
            [GameType.Spades]: 500,
            [GameType.Rummy]: 100,
          }[game as string] ?? 0,
        // Bots take any seat nobody fills, in either mode, at this level.
        aiDifficulty: difficulty,
      };
      if (mode === "friends")
        socket.emit("room:create", { gameType: game, config });
      else
        socket.emit("lobby:create_game", {
          gameType: game,
          config,
          fillWithAI: true,
          aiDifficulty: difficulty,
        });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect");
      setBusy(false);
    }
  }
  const games = {
    [GameType.FortyFives]: "Auction 45s",
    [GameType.SevenSix]: "Seven-Six",
    [GameType.Hearts]: "Hearts",
    [GameType.Spades]: "Spades",
    [GameType.Rummy]: "Rummy",
  };
  return (
    <div className="club">
      <section className="ca-art">
        <div className="ca-fan" aria-hidden>
          {["A♥", "J♠", "5♠"].map((v) => (
            <span key={v}>
              {v}
              <b>{v[1]}</b>
            </span>
          ))}
        </div>
        <div>
          <p>PRIVATE TABLES</p>
          <h1>{games[game]}</h1>
          {game === GameType.FortyFives ? (
            <span>Kitty & draw · First to 120</span>
          ) : (
            <span>Play with friends or practice with bots</span>
          )}
        </div>
      </section>
      <section className="ca-form">
        {resume && <Link href={"/game/" + resume}>Resume your game →</Link>}
        <div className="mode-switch" role="group" aria-label="Play mode">
          {(["friends", "practice"] as const).map((m) => (
            <button
              key={m}
              aria-pressed={m === mode}
              onClick={() => {
                setMode(m);
                setError("");
              }}
            >
              {m === "friends" ? "With friends" : "Practice with bots"}
            </button>
          ))}
        </div>
        <label>
          Your name
          <input
            value={session?.user?.name ?? name}
            disabled={!!session?.user}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
            autoComplete="nickname"
            placeholder="Your name"
          />
        </label>
        <div className="ca-duo">
          <label>
            Game
            <select
              value={game}
              onChange={(e) => setGame(e.target.value as GameType)}
            >
              {Object.entries(games).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Seats at the table
            <select
              value={seats}
              disabled={seatChoices.length === 1}
              onChange={(e) => setCount(Number(e.target.value))}
            >
              {seatChoices.map((n) => (
                <option value={n} key={n}>
                  {n} players
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="ca-level">
          {mode === "friends" ? "Bots in open seats" : "Bot difficulty"}
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as AIDifficulty)}
          >
            <option value="beginner">Beginner</option>
            <option value="intermediate">Medium</option>
            <option value="expert">Expert</option>
          </select>
        </label>
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
        <button
          className="button primary full"
          disabled={busy}
          onClick={() => start()}
        >
          {busy
            ? "Connecting…"
            : mode === "friends"
              ? "Create a private table"
              : "Start practice"}{" "}
          <span aria-hidden>→</span>
        </button>
        {mode === "friends" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void start(true);
            }}
          >
            <input
              aria-label="Room code"
              placeholder="Room code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={8}
              autoCapitalize="none"
              spellCheck={false}
            />
            <button
              className="button secondary"
              disabled={busy || !code.trim()}
            >
              Join a table
            </button>
          </form>
        )}
        {!connection.connected && (
          <p role="status">
            {connection.message || "Connecting…"}{" "}
            <button onClick={connection.retry}>Retry</button>
          </p>
        )}
        <footer>
          No account needed <Link href="/rules">How to play →</Link>
        </footer>
      </section>
    </div>
  );
}
