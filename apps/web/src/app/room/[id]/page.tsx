"use client";
import { RoomFriends } from "@/components/lobby/FriendsList";
import { RulesModal } from "@/components/RulesModal";
import { ReadingSize } from "@/components/ReadingSize";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useSocket } from "@/hooks/useSocket";
import { connectPlayer, useConnection } from "@/components/ConnectionProvider";
import { auctionTeamCount, type WaitingRoomState } from "@card-game/shared-types";
import { InvitePanel, useInviteConfig } from "@/components/lobby/InvitePanel";

export default function WaitingRoom() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const socket = useSocket();
  const connection = useConnection();
  const { data: session } = useSession();
  const [name, setName] = useState("");
  const [room, setRoom] = useState<WaitingRoomState | null>(null);
  const botLevel =
    {
      beginner: "beginner",
      novice: "novice",
      intermediate: room?.gameType === "forty-fives" ? "intermediate" : "medium",
      advanced: "medium",
      expert: "expert",
      master: "master",
    }[room?.config?.aiDifficulty ?? "intermediate"] ?? "medium";
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [edit, setEdit] = useState(false);
  const [swap, setSwap] = useState<number | null>(null);
  const [copy, setCopy] = useState(false);
  const [rules, setRules] = useState(false);
  const [manage, setManage] = useState(false);
  const [joining, setJoining] = useState(false);
  const pendingName = useRef<{ name: string; ready: boolean } | null>(null);
  const invites = useInviteConfig();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const sent = sessionStorage.getItem("sent:" + id);
    if (sent !== null)
      setNotice(
        sent
          ? "Invite sent to " + sent + ". They can join from CardArena."
          : "Invite failed. Try again below or share the link.",
      );
    sessionStorage.removeItem("sent:" + id);
  }, [id]);
  useEffect(() => {
    const update = (state: WaitingRoomState) => {
      if (state.roomId === id) {
        setRoom(state);
        const mine = state.players.find((p) => p.seatIndex === state.mySeat);
        if (
          pendingName.current &&
          mine?.displayName === pendingName.current.name
        ) {
          const { ready } = pendingName.current;
          pendingName.current = null;
          setJoining(false);
          setEdit(false);
          if (ready && !mine.isHost && !mine.ready)
            socket.emit("room:set_ready", { roomId: id, ready: true });
        }
        setError("");
      }
    };
    const started = ({ gameId }: { gameId: string }) =>
      router.replace(`/game/${gameId}`);
    const failed = ({ message }: { message: string }) => {
      pendingName.current = null;
      setJoining(false);
      setError(message);
      setStarting(false);
      if (message.includes("freed your seat")) setRoom(null);
    };
    const join = () => socket.emit("room:join", { roomId: id });
    socket.on("room:update", update);
    socket.on("room:started", started);
    socket.on("room:error", failed);
    socket.on("connect", join);
    if (socket.connected) join();
    return () => {
      socket.off("room:update", update);
      socket.off("room:started", started);
      socket.off("room:error", failed);
      socket.off("connect", join);
      if (socket.connected) socket.emit("room:leave", { roomId: id });
    };
  }, [id, router, socket]);
  useEffect(() => {
    if (!starting) return;
    const timer = setTimeout(() => {
      setStarting(false);
      setError("Starting took too long. Rejoin the room to check its status.");
    }, 15000);
    return () => clearTimeout(timer);
  }, [starting]);
  const me = room?.players.find((p) => p.seatIndex === room.mySeat);
  const host = me?.isHost;
  useEffect(() => {
    if (!joining) return;
    const timer = setTimeout(() => {
      pendingName.current = null;
      setJoining(false);
      setError("We couldn’t confirm your seat. Please try again.");
    }, 15000);
    return () => clearTimeout(timer);
  }, [joining]);
  const needsName =
    !!me && !session?.user && (edit || me.displayName === "Guest");
  const waiting =
    room?.players.filter(
      (p) => (!p.isHost && !p.ready) || p.connected === false,
    ) ?? [];
  const empty = (room?.maxPlayers ?? 0) - (room?.players.length ?? 0);
  const canStart = !!room && room.players.length >= 2 && waiting.length === 0;
  const gameName =
    (
      {
        bridge:"Bridge",
        "forty-fives": "Auction 45s",
        "seven-six": "Seven-Six",
        hearts: "Hearts",
        spades: "Spades",
        backgammon: "Backgammon",
        rummy: "Rummy",
      } as Record<string, string>
    )[room?.gameType ?? ""] ?? "CardArena";
  async function invite() {
    try {
      if (navigator.share)
        await navigator.share({
          title: "CardArena",
          text: "Join my " + gameName + " table",
          url: location.href,
        });
      else {
        await navigator.clipboard.writeText(location.href);
        setCopy(true);
        setTimeout(() => setCopy(false), 3000);
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setError(
          "Share the room code or copy the link under More invite options.",
        );
    }
  }
  const status = host
    ? room!.players.length < 2
      ? "Invite at least one person to start."
      : waiting.length
        ? "Waiting for " +
          (waiting.length > 2
            ? waiting.length + " players"
            : waiting
                .map(
                  (p) =>
                    p.displayName +
                    (p.connected === false ? " to reconnect" : ""),
                )
                .join(", ")) +
          "."
        : "Everyone is ready."
    : me?.ready
      ? "You’re ready. " + room?.host + " will start the game."
      : "Tap I’m ready when you want to play.";
  return (
    <div className="waiting-page">
      <div className="room-tools">
        <Link
          href="/"
          onClick={(e) => {
            if (
              room &&
              !confirm(
                "Leave this room? You can rejoin with your invitation if a seat is open.",
              )
            )
              e.preventDefault();
          }}
        >
          ← {room ? "Leave" : "Back to games"}
        </Link>
        {room && (
          <button className="room-rule" onClick={() => setRules(true)}>
            Rules
          </button>
        )}
        <ReadingSize />
      </div>
      {room && rules && (
        <RulesModal
          gameType={room.gameType}
          open={rules}
          onClose={() => setRules(false)}
        />
      )}
      {!connection.connected && (
        <p className="notice" role="status">
          {joining ? "Joining…" : connection.message || "Connecting…"}{" "}
          {!joining && <button onClick={connection.retry}>Retry</button>}
        </p>
      )}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {!room || !me ? (
        !error && <p role="status">Finding your table…</p>
      ) : needsName ? (
        <form
          className="panel welcome"
          onSubmit={async (e) => {
            e.preventDefault();
            if (joining) return;
            const next = name.trim();
            if (!next || next === "Guest") {
              setError("Enter a name so the others know who you are.");
              return;
            }
            if (me.displayName === next) {
              setError("");
              setEdit(false);
              return;
            }
            setError("");
            pendingName.current = { name: next, ready: !edit };
            setJoining(true);
            try {
              await connectPlayer(next);
            } catch (e) {
              pendingName.current = null;
              setJoining(false);
              setError(e instanceof Error ? e.message : "Please try again.");
            }
          }}
        >
          <h1>{edit ? "Change your name" : gameName}</h1>
          {!edit && (
            <p>
              {host
                ? "You’re hosting this table."
                : room.host + " invited you to play."}{" "}
              Enter the name you want everyone to see.
            </p>
          )}
          <label>
            Your name
            <input
              value={name}
              maxLength={50}
              placeholder="First name or nickname"
              autoComplete="nickname"
              disabled={joining}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button
            className="button primary"
            disabled={joining || !connection.connected}
          >
            {joining
              ? "Joining…"
              : edit || host
                ? "Save name"
                : "Join and mark me ready"}
          </button>
          {edit && (
            <button
              type="button"
              disabled={joining}
              onClick={() => {
                setError("");
                setEdit(false);
              }}
            >
              Cancel
            </button>
          )}
          {!edit && !host && (
            <p>You can change your ready status before the game starts.</p>
          )}
        </form>
      ) : (
        <>
          <div className="ca-invite">
            <div>
              <h1>{gameName}</h1>
              <span>Room code </span>
              <strong>{id}</strong>
            </div>
            <button className="button primary" onClick={invite}>
              {copy
                ? "Link copied"
                : session?.user
                  ? "Share link"
                  : "Invite friends"}
            </button>
          </div>
          <div className="room-tools">
            {!session?.user ? (
              <button
                className="ca-rename"
                onClick={() => {
                  setEdit(true);
                  setName(me.displayName);
                }}
              >
                {me.displayName} · Edit name
              </button>
            ) : (
              <span>{me.displayName}</span>
            )}
            {host && (
              <button
                onClick={() => {
                  setManage(!manage);
                  setSwap(null);
                }}
                aria-pressed={manage}
              >
                {manage ? "Done" : "Manage seats"}
              </button>
            )}
          </div>
          {notice && empty > 0 && (
            <p role="status" className="notice">
              {notice}
            </p>
          )}
          {session?.user && empty > 0 && <RoomFriends roomId={id} />}
          <div className="waiting-grid">
            <section className="panel seats-panel">
              <div className="section-heading">
                <h2>Players</h2>
                <span>
                  {room.players.length} of {room.maxPlayers} seats taken
                </span>
              </div>
              {manage && host && ["forty-fives","bridge","spades"].includes(room.gameType) && (
                <p className="ca-help">
                  {swap === null
                    ? "Change teams by tapping two seat numbers. Everyone will need to confirm again."
                    : "Choose a second seat, or tap the same number to cancel."}
                </p>
              )}
              {Array.from({ length: room.maxPlayers }, (_, i) => {
                const p = room.players.find((p) => p.seatIndex === i);
                const teamCount = auctionTeamCount(room.maxPlayers);
                return (
                  <div
                    className={"waiting-seat " + (!p ? "empty" : "")}
                    key={i}
                  >
                    {manage && host && ["forty-fives","bridge","spades"].includes(room.gameType) && (
                      <button
                        className="ca-seat"
                        disabled={
                          !connection.connected || (!p && swap === null)
                        }
                        aria-label={"Move seat " + (i + 1)}
                        aria-pressed={swap === i}
                        onClick={() => {
                          if (swap === null) setSwap(i);
                          else {
                            if (i !== swap)
                              socket.emit("room:swap", {
                                roomId: id,
                                from: swap,
                                to: i,
                              });
                            setSwap(null);
                          }
                        }}
                      >
                        {swap === i ? "✓" : i + 1}
                      </button>
                    )}
                    <div>
                      <strong>
                        {p
                          ? p.displayName + (i === room.mySeat ? " (you)" : "")
                          : "Open seat"}
                      </strong>
                      <small>
                        {["forty-fives","bridge","spades"].includes(room.gameType) && room.maxPlayers > teamCount
                          ? "Team " + "ABC"[i % teamCount] +
                            (i % teamCount === me.seatIndex % teamCount ? " · Your team" : "")
                          : room.gameType === "forty-fives" && room.maxPlayers % 2 ? "Cut-throat · Solo" : "Seat " + (i + 1)}
                      </small>
                    </div>
                    {p && (
                      <span className={p.ready ? "ready-tag" : ""}>
                        {p.connected === false
                          ? "Reconnecting"
                          : p.isHost
                            ? "Host"
                            : p.ready
                              ? "✓ Ready"
                              : "Waiting"}
                      </span>
                    )}
                    {manage && host && p && i !== room.mySeat && (
                      <button
                        className="button secondary seat-action"
                        onClick={() => {
                          if (
                            confirm(
                              "Remove " + p.displayName + " from this room?",
                            )
                          )
                            socket.emit("room:remove_player", {
                              roomId: id,
                              seatIndex: i,
                            });
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
              {empty > 0 && (
                <p className="ca-help">
                  The computer will fill empty seats on {botLevel} difficulty.
                </p>
              )}
            </section>
            <div className="waiting-actions">
              <p role="status">{status}</p>
              {host ? (
                <button
                  className="button primary"
                  disabled={
                    !connection.connected || !canStart || starting || manage
                  }
                  onClick={() => {
                    if (
                      empty > 0 &&
                      !confirm(
                        "Start now with " +
                          empty +
                          " computer " +
                          (empty === 1 ? "player" : "players") +
                          "? Friends can’t join after the deal.",
                      )
                    )
                      return;
                    setStarting(true);
                    if (!me.ready)
                      socket.emit("room:set_ready", {
                        roomId: id,
                        ready: true,
                      });
                    socket.emit("room:start", { roomId: id });
                  }}
                >
                  {starting
                    ? "Dealing…"
                    : manage
                      ? "Finish managing seats first"
                      : "Start game"}
                </button>
              ) : (
                <button
                  className={
                    "button ready-toggle " +
                    (me.ready ? "secondary" : "primary")
                  }
                  disabled={!connection.connected}
                  onClick={() =>
                    socket.emit("room:set_ready", {
                      roomId: id,
                      ready: !me.ready,
                    })
                  }
                >
                  {me.ready ? "I need more time" : "I’m ready"}
                </button>
              )}
            </div>
            <details className="ca-more">
              <summary>More invite options</summary>
              <InvitePanel
                roomId={id}
                gameName={gameName}
                myName={me.displayName}
                canSend={invites?.channels ?? []}
              />
            </details>
          </div>
        </>
      )}
    </div>
  );
}
