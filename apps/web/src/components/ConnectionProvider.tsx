"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { getWebSocket } from "@/lib/socket";
import { clearPlayerSession, getPlayerSession } from "@/lib/game-session";
import { useGameStore } from "@card-game/shared-store";

let activeParticipant = "";
let activeName = "";
const Context = createContext({
  connected: false,
  message: "",
  retry: () => {},
});
export const useConnection = () => useContext(Context);

export async function connectPlayer(name?: string) {
  const socket = getWebSocket();
  const session = await getPlayerSession(name);
  if (
    socket.connected &&
    (!name || name === session.displayName) &&
    activeParticipant === session.participantId &&
    activeName === session.displayName
  )
    return;
  socket.disconnect();
  socket.auth = (callback) => {
    getPlayerSession()
      .then((player) => {
        activeParticipant = player.participantId;
        activeName = player.displayName;
        callback({ token: player.token });
      })
      .catch(() => callback({}));
  };
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => finish(new Error("Connection timed out. Please try again.")),
      12000,
    );
    function finish(error?: Error) {
      clearTimeout(timer);
      socket.off("connect", ready);
      socket.off("connect_error", failed);
      error ? reject(error) : resolve();
    }
    function ready() {
      finish();
    }
    function failed(error: Error) {
      finish(error);
    }
    socket.once("connect", ready);
    socket.once("connect_error", failed);
    socket.connect();
  });
}

export function ConnectionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session, status } = useSession();
  // A guest socket can still be connected for a render after sign-in.
  // Never use it for a different player's requests.
  const identity = session?.user?.id ?? session?.user?.email ?? "guest";
  const [connectedAs, setConnectedAs] = useState<string | null>(null);
  const connected = status !== "loading" && connectedAs === identity;
  const [message, setMessage] = useState("");
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const expired = () => setExpired(true);
    window.addEventListener("guest-expired", expired);
    return () => window.removeEventListener("guest-expired", expired);
  }, []);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (status === "loading") return;
    let cancelled = false;
    const socket = getWebSocket();
    setConnectedAs(null);
    clearPlayerSession();
    useGameStore.getState().reset();
    function ready() {
      setConnectedAs(identity);
      setMessage("");
    }
    function lost() {
      setConnectedAs(null);
      setMessage("Connection interrupted. Reconnecting…");
    }
    function failed(error: Error) {
      setConnectedAs(null);
      setMessage(error.message);
    }
    socket.on("connect", ready);
    socket.on("disconnect", lost);
    socket.on("connect_error", failed);
    socket.auth = (callback) => {
      getPlayerSession()
        .then((player) => {
          if (!cancelled) {
            activeParticipant = player.participantId;
            activeName = player.displayName;
            callback({ token: player.token });
          }
        })
        .catch((error) => {
          if (!cancelled) {
            failed(error);
            callback({});
          }
        });
    };
    socket.connect();
    return () => {
      cancelled = true;
      socket.off("connect", ready);
      socket.off("disconnect", lost);
      socket.off("connect_error", failed);
      socket.disconnect();
    };
  }, [status, identity, attempt]);
  return (
    <Context.Provider
      value={{ connected, message, retry: () => setAttempt((n) => n + 1) }}
    >
      {expired && !connected && !session?.user && (
        <div className="ca-expired" role="alert">
          Your guest pass expired. Starting fresh loses your old seat.{" "}
          <button
            className="button primary"
            onClick={() => {
              localStorage.removeItem("cardarena-guest-token");
              localStorage.removeItem("cardarena-last-game");
              location.assign("/");
            }}
          >
            Start as a new guest
          </button>
        </div>
      )}
      {children}
    </Context.Provider>
  );
}
