"use client";
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { GameType } from "@card-game/shared-types";
import { playerApi } from "@/lib/game-session";
import { useConnection } from "../ConnectionProvider";
import { useSocket } from "@/hooks/useSocket";

type Person = { id: string; displayName: string; username: string | null };
type Contacts = {
  friends: Person[];
  requests: { friendshipId: string; from: Person }[];
  sent: Person[];
  invites: { id: string; from: Person; roomId: string; gameType: string }[];
};
const empty: Contacts = { friends: [], requests: [], sent: [], invites: [] };
const Context = createContext({
  data: empty,
  error: "",
  loaded: false,
  refresh: async () => {},
});
export const useFriends = () => useContext(Context);
export function FriendsProvider({ children }: { children: ReactNode }) {
  const { data: session } = useSession();
  const id = session?.user?.id;
  const { connected } = useConnection();
  const path = usePathname();
  const active = !!id && connected && !path.startsWith("/game/");
  const [snapshot, setSnapshot] = useState<{ id: string; data: Contacts }>();
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    if (!id || !active || document.hidden) return;
    const seq = ++sequence.current;
    try {
      const result = await playerApi<Contacts>("friends");
      if (sequence.current === seq) {
        setSnapshot({ id, data: result });
        setError("");
      }
    } catch {
      if (sequence.current === seq) setError("Couldn’t refresh your friends.");
    }
  }, [id, active]);
  useEffect(() => {
    if (!active) return;
    void refresh();
    const timer = setInterval(refresh, 8000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      sequence.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh, active, path]);
  const current = snapshot && snapshot.id === id ? snapshot.data : undefined;
  return (
    <Context.Provider
      value={{ data: current ?? empty, loaded: !!current, error, refresh }}
    >
      {children}
    </Context.Provider>
  );
}
const gameNames: Record<string, string> = {
  "forty-fives": "45s",
  "seven-six": "Seven-Six",
  hearts: "Hearts",
  spades: "Spades",
  rummy: "Rummy",
};
export function Invitations({ home = false }: { home?: boolean }) {
  const { data, refresh } = useFriends();
  const [error, setError] = useState("");
  if (!data.invites.length && (!home || !data.requests.length)) return null;
  return (
    <div className="friend-notices" aria-live="polite">
      {data.invites.map((i) => (
        <div className="player-line" key={i.id}>
          <span>
            <b>{i.from.displayName}</b> invited you to{" "}
            {gameNames[i.gameType] ?? "play"}
          </span>
          <Link className="button primary" href={"/room/" + i.roomId}>
            Join table
          </Link>
          <button
            className="player-link"
            onClick={async () => {
              try {
                await playerApi("friends/dismiss", { id: i.id });
                await refresh();
              } catch {
                setError("Couldn’t dismiss that invite.");
              }
            }}
          >
            Dismiss
          </button>
        </div>
      ))}
      {home && !!data.requests.length && (
        <Link href="/friends" className="player-link">
          {data.requests.length === 1
            ? data.requests[0].from.displayName + " sent you a friend request"
            : data.requests.length + " friend requests"}{" "}
          →
        </Link>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
function Name({ p }: { p: Person }) {
  return (
    <span className="friend-name">
      <b>{p.displayName}</b>
      {p.username && <small>@{p.username}</small>}
    </span>
  );
}
const invite = (roomId: string, friendId: string) =>
  playerApi("friends/invite", { roomId, friendId });
export function RoomFriends({ roomId }: { roomId: string }) {
  const { data, error, loaded, refresh } = useFriends();
  const [sent, setSent] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (!loaded && !error) return null;
  if (!error && !data.friends.length) return null;
  return (
    <details className="room-friends">
      <summary>Invite from friends ({data.friends.length})</summary>
      {error && <button onClick={refresh}>{error} Retry</button>}
      {data.friends.map((p) => (
        <div className="player-line" key={p.id}>
          <Name p={p} />
          <button
            className="button secondary"
            disabled={busy || sent.includes(p.id)}
            onClick={async () => {
              setBusy(true);
              try {
                await invite(roomId, p.id);
                setSent((prev) => [...prev, p.id]);
                setMessage(
                  "Invite sent. Ask " + p.displayName + " to open CardArena.",
                );
              } catch (e) {
                setMessage((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {sent.includes(p.id) ? "Sent ✓" : "Invite"}
          </button>
        </div>
      ))}
      {message && <p role="status">{message}</p>}
    </details>
  );
}

export function FriendsList() {
  const { data, refresh, loaded, error } = useFriends();
  const socket = useSocket(),
    router = useRouter();
  const { connected } = useConnection();
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [game, setGame] = useState(GameType.FortyFives);
  const [starting, setStarting] = useState<Person>();
  useEffect(() => {
    if (!starting) return;
    let current = true;
    const timer = setTimeout(() => {
      setStarting(undefined);
      setMessage("Couldn’t open a table. Please try again.");
    }, 15000);
    async function created({ roomId }: { roomId: string }) {
      clearTimeout(timer);
      try {
        await invite(roomId, starting!.id);
        sessionStorage.setItem("sent:" + roomId, starting!.displayName);
      } catch {
        sessionStorage.setItem("sent:" + roomId, "");
      }
      if (current) router.push("/room/" + roomId);
    }
    function failed({ message }: { message: string }) {
      setStarting(undefined);
      setMessage(message);
    }
    socket.once("room:created", created);
    socket.once("room:error", failed);
    socket.emit("room:create", {
      gameType: game,
      config: {
        maxPlayers: 2,
        targetScore: game === GameType.SevenSix ? 0 : 120,
      },
    });
    return () => {
      current = false;
      clearTimeout(timer);
      socket.off("room:created", created);
      socket.off("room:error", failed);
    };
  }, [starting, socket, router, game]);
  async function change(path: string, success: string, body?: object) {
    setBusy(true);
    setMessage("");
    try {
      await playerApi("friends/" + path, body, body ? "POST" : "DELETE");
      setMessage(success);
      if (path === "request") setUsername("");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  const locked = busy || !!starting || !connected;
  return (
    <>
      <Invitations />
      <section className="player-panel">
        <h1>Friends</h1>
        <form
          className="player-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!locked)
              void change("request", "Friend request sent.", {
                targetUsername: username,
              });
          }}
        >
          <label>
            Friend’s username
            <input
              required
              value={username}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="@username"
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <button
            disabled={locked || !username.trim()}
            className="button primary"
          >
            Send friend request
          </button>
        </form>
        {error && (
          <button className="player-link" onClick={refresh}>
            {error} Retry
          </button>
        )}
        {message && <p role="status">{message}</p>}
        {!!data.requests.length && <h2>Friend requests</h2>}
        {data.requests.map(({ from, friendshipId }) => (
          <div className="person-row" key={friendshipId}>
            <Name p={from} />
            <div className="player-line">
              {[true, false].map((accept) => (
                <button
                  className={"button " + (accept ? "primary" : "secondary")}
                  key={String(accept)}
                  disabled={locked}
                  onClick={() =>
                    change(
                      "respond",
                      accept ? "Friend added." : "Request declined.",
                      { friendshipId, accept },
                    )
                  }
                >
                  {accept ? "Accept" : "Decline"}
                </button>
              ))}
            </div>
          </div>
        ))}
        {data.sent.map((p) => (
          <div className="player-line" key={p.id}>
            <Name p={p} />
            <small>Pending</small>
            <button
              className="player-link"
              disabled={locked}
              onClick={() => change(p.id, "Request canceled.")}
            >
              Cancel
            </button>
          </div>
        ))}
        <h2>Your friends</h2>
        {!loaded && !error ? (
          <p>Loading friends…</p>
        ) : !data.friends.length ? (
          <p>Once someone accepts, you can invite them here.</p>
        ) : (
          <>
            <label className="friend-game">
              Game
              <select
                disabled={locked}
                value={game}
                onChange={(e) => setGame(e.target.value as GameType)}
              >
                <option value={GameType.FortyFives}>Auction 45s</option>
                <option value={GameType.SevenSix}>Seven-Six</option>
              </select>
            </label>
            <p>Play opens a two-player table and sends an invite.</p>
          </>
        )}
        {data.friends.map((p) => (
          <div key={p.id} className="person-row">
            <div className="player-line">
              <Name p={p} />
              <button
                disabled={locked}
                className="button primary"
                onClick={() => setStarting(p)}
              >
                {starting?.id === p.id
                  ? "Opening…"
                  : game === GameType.SevenSix
                    ? "Play 7/6"
                    : "Play 45s"}
              </button>
            </div>
            <button
              disabled={locked}
              className="player-link remove-friend"
              onClick={() => {
                if (confirm("Remove " + p.displayName + " from your friends?"))
                  void change(p.id, "Friend removed.");
              }}
            >
              Remove
            </button>
          </div>
        ))}
        <Link className="button secondary" href="/">
          Host a group game →
        </Link>
      </section>
    </>
  );
}
