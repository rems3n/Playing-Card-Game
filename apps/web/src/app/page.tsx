"use client";
import { BackgammonArt } from "@/components/BackgammonArt";
import { useEffect, useState } from "react";
import { Invitations } from "@/components/lobby/FriendsList";
import { getPlayerSession } from "@/lib/game-session";
import { ReadingSize } from "@/components/ReadingSize";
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
  // Hearts and Spades seat four; Rummy two to six; the rest as chosen.
  const seatChoices = game === GameType.Backgammon ? [2] :
    game === GameType.FortyFives
      ? [2, 3, 4, 5, 6, 7]
      : game === GameType.Bridge || game === GameType.Hearts || game === GameType.Spades
        ? [4]
        : game === GameType.Rummy
          ? [2, 3, 4, 5, 6]
          : [2, 3, 4, 5, 6, 7];
  const seats =
    game === GameType.FortyFives
      ? count
      : seatChoices.includes(count)
        ? count
        : seatChoices.includes(4)
          ? 4
          : seatChoices[seatChoices.length - 1];
  const [selection, setDifficulty] = useState(AIDifficulty.Intermediate);
  const auction = game === GameType.FortyFives;
  const levels = auction
    ? [AIDifficulty.Beginner, AIDifficulty.Novice, AIDifficulty.Intermediate,
       AIDifficulty.Expert, AIDifficulty.Master]
    : [AIDifficulty.Beginner, AIDifficulty.Intermediate, AIDifficulty.Expert];
  const difficulty = levels.includes(selection) ? selection : AIDifficulty.Intermediate;
  const levelName = (level: AIDifficulty) =>
    !auction && level === AIDifficulty.Intermediate
      ? "Medium"
      : level[0].toUpperCase() + level.slice(1);
  const [mode, setMode] = useState<"friends" | "practice" | "join" | "learn">("friends");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resume, setResume] = useState<string | null>(null);
  useEffect(() => {
    const requested=new URLSearchParams(window.location.search).get("game");
    if(Object.values(GameType).includes(requested as GameType))setGame(requested as GameType);
  }, []);
  useEffect(() => {
    const saved = localStorage.getItem("cardarena-name");
    setName(saved === "Guest" ? "" : (saved ?? ""));
    setResume(
      localStorage.getItem(
        session?.user?.id
          ? "cardarena-last-game:" + session.user.id
          : "cardarena-last-game",
      ),
    );
    if (session?.user) setName(session.user.name ?? "");
  }, [session?.user?.id, session?.user?.name]);
  useEffect(() => {
    if (connection.connected && session?.user)
      getPlayerSession()
        .then((p) => setName(p.displayName))
        .catch(() => {});
  }, [connection.connected, session?.user?.id]);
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
    if (!session?.user && (!name.trim() || name.trim() === "Guest")) {
      setError("Enter a first name or nickname other than “Guest”.");
      return;
    }
    const cleanCode = code
      .trim()
      .replace(/^[^?]*\/room\//i, "")
      .split(/[?#]/)[0]
      .replace(/[\s-]/g, "")
      .toLowerCase();
    if (join && !/^[a-z0-9]{8}$/.test(cleanCode)) {
      setError(
        "Enter all 8 letters and numbers from the invitation, or paste the invitation link.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      await connectPlayer(name.trim() || undefined);
      if (join) {
        router.push("/room/" + cleanCode);
        return;
      }
      const config = {
        tutorial:mode==="learn",
        maxPlayers: seats,
        targetScore:
          {
            [GameType.FortyFives]: 120,
            [GameType.Backgammon]: 1,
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
    [GameType.Bridge]: "Bridge",
    [GameType.Hearts]: "Hearts",
    [GameType.Spades]: "Spades",
    [GameType.Rummy]: "Rummy",
    [GameType.Backgammon]: "Backgammon",
  };
  return (
    <div className="club">
      <section className="ca-art">
        {game === GameType.Backgammon ? <BackgammonArt /> : <div className="ca-fan" aria-hidden>
          {["A♥", "J♠", "5♠"].map((v) => (
            <span key={v}>
              {v}
              <b>{v[1]}</b>
            </span>
          ))}
        </div>}
        <div>
          <p>CARD ARENA</p>
          <h1>{mode === "join" ? "Join a game" : games[game]}</h1>
          {mode === "join" ? (
            <span>Use your invitation code</span>
          ) : game === GameType.Backgammon ? (
            <span>2 players · Bear off all 15 checkers first</span>
          ) : game === GameType.FortyFives ? (
            <span>{seats % 2 ? "Each player scores separately." : seats === 2 ? "Play one on one to 120 points." : (seats === 6 ? "Three pairs" : "Two pairs") + " · First to 120 points"}</span>
          ) : game === GameType.Bridge ? (<span>Two pairs · Four deals · Duplicate scoring</span>) : game === GameType.SevenSix ? (
            <span>7 cards down to 1 and back · 13 hands</span>
          ) : (
            <span>Play with friends or practice with bots</span>
          )}
        </div>
      </section>
      <section className="ca-form">
        {session?.user && <Invitations home />}
        {resume && (
          <Link className="resume-table" href={"/game/" + resume}>
            Return to your game →
          </Link>
        )}
        <div className="mode-switch" role="group" aria-label="Play mode">
          {(["friends", "join", "practice", "learn"] as const).map((m) => (
            <button
              key={m}
              disabled={busy}
              aria-pressed={m === mode}
              onClick={() => {
                setMode(m);
                setError("");
              }}
            >
              {m === "friends" ? "Host" : m === "join" ? "Join" : m==="learn"?"Tutorial":"Practice"}
            </button>
          ))}
        </div>
        <form
          className="start-game"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void start(mode === "join");
          }}
        >
          <p>
            {mode === "friends"
              ? "Create a table, then invite friends."
              : mode === "join"
                ? "Enter the code or paste the link from your host."
                : mode==="learn" ? (auction ? "Each player plays one card per trick. Win tricks to earn points. The coach will explain each step as you play." : "Play with a coach. Compare moves, ask why and test your strategy."):"Play against the computer at your own pace."}
          </p>
          {mode !== "join" && (
            <div className="ca-duo">
              <label>
                Game
                <select
                  aria-label="Game"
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
                Players
                <select
                  aria-label="Players"
                  value={seats}
                  disabled={seatChoices.length === 1}
                  onChange={(e) => setCount(Number(e.target.value))}
                >
                  {seatChoices.map((n) => (
                    <option value={n} key={n}>
                      {n} players{game === GameType.FortyFives && n % 2 ? " · Solo" : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <label className="player-name">
            Your name
            <input
              value={name}
              disabled={!!session?.user}
              onChange={(e) => setName(e.target.value)}
              maxLength={50}
              autoComplete="nickname"
              placeholder="Your name"
            />
          </label>
          {mode === "join" ? (
            <label>
              Room code or link
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="8-character code"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
          ) : (
            <>
              <details className="bot-options">
                <summary>
                  Computer players · {levelName(difficulty)}
                </summary>
                <label className="ca-level">
                  Difficulty
                  <select
                    value={difficulty}
                    onChange={(e) =>
                      setDifficulty(e.target.value as AIDifficulty)
                    }
                  >
                    {levels.map((level) => (
                      <option key={level} value={level}>{levelName(level)}</option>
                    ))}
                  </select>
                </label>
              </details>
            </>
          )}
          {error && (
            <p role="alert" className="notice error">
              {error}
            </p>
          )}
          <button className="button primary full" disabled={busy} type="submit">
            {busy
              ? "Connecting…"
              : mode === "friends"
                ? "Create a private table"
                : mode === "join"
                  ? "Join table"
                  : mode==="learn"?"Start tutorial":"Start practice"}{" "}
            <span aria-hidden>→</span>
          </button>
        </form>
        <div className="club-links">{session?.user?<Link href="/leaderboard">Groups & leaderboards →</Link>:<Link href="/auth/login?create=1">Create a free account to save scores and lessons →</Link>}</div>
        {!connection.connected && (
          <p role="status">
            {connection.message || "Connecting…"}{" "}
            <button onClick={connection.retry}>Retry</button>
          </p>
        )}
        <footer>
          <ReadingSize /> <Link href="/rules">How to play →</Link>
        </footer>
      </section>
    </div>
  );
}
