"use client";
import { playerApi, clearPlayerSession } from "@/lib/game-session";

import Link from "next/link";
import { ReadingSize } from "@/components/ReadingSize";
import { useConnection } from "@/components/ConnectionProvider";
import { useSession, signOut } from "next-auth/react";
import { useEffect, useState, useRef } from "react";
import { RatingChart } from "@/components/RatingChart";

const SERVER_URL =
  process.env.NEXT_PUBLIC_SERVER_URL ?? "http://localhost:3001";

/** Resize an image file to a square and return as a base64 data URL. */
function resizeImageToDataUrl(file: File, maxSize: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(img.src);
      const canvas = document.createElement("canvas");
      canvas.width = maxSize;
      canvas.height = maxSize;
      const ctx = canvas.getContext("2d")!;

      // Crop to square from center
      const size = Math.min(img.width, img.height);
      const sx = (img.width - size) / 2;
      const sy = (img.height - size) / 2;
      ctx.drawImage(img, sx, sy, size, size, 0, 0, maxSize, maxSize);

      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = URL.createObjectURL(file);
  });
}

interface DbProfile {
  id: string;
  authProvider: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
  ratings: Array<{
    gameType: string;
    rating: number;
    ratingDeviation: number;
    gamesPlayed: number;
  }>;
  gameStats: Record<string, { played: number; wins: number }>;
}

const games: Record<string, string> = {
  bridge:"Bridge",
  "forty-fives": "Auction 45s",
  "seven-six": "Seven-Six",
  hearts: "Hearts",
  spades: "Spades",
  rummy: "Rummy",
};
export default function ProfilePage() {
  const { data } = useSession();
  return <PlayerProfile key={data?.user?.id ?? "guest"} />;
}
function PlayerProfile() {
  const { data: session, status } = useSession();
  const { connected, retry } = useConnection();
  const [profile, setProfile] = useState<DbProfile>(),
    [name, setName] = useState(""),
    [username, setUsername] = useState(""),
    [photo, setPhoto] = useState("");
  const [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  const [history, setHistory] = useState<
    Record<string, { date: string; rating: number }[]>
  >({});
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  function populate(p: DbProfile) {
    setName(p.displayName);
    setUsername(p.username ?? "");
    setPhoto(p.avatarUrl ?? "");
  }
  useEffect(() => {
    let active = true;
    if (session?.user && connected) {
      playerApi<{ profile: DbProfile }>("users/me")
        .then(({ profile: p }) => {
          if (!active) return;
          setProfile(p);
          populate(p);
          for (const r of p.ratings) {
            playerApi<{ history: { date: string; rating: number }[] }>(
              "ratings/history?gameType=" +
                encodeURIComponent(r.gameType) +
                "&days=90",
            )
              .then((result) => {
                if (active)
                  setHistory((h) => ({ ...h, [r.gameType]: result.history }));
              })
              .catch(() => {});
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }
    return () => {
      active = false;
    };
  }, [session?.user?.id, connected]);
  const leave = () => {
    clearPlayerSession();
    void signOut({ redirectTo: "/" });
  };
  const avatar = photo.startsWith("/uploads/") ? SERVER_URL + photo : photo;
  return (
    <div className="account-page">
      <div className="room-tools">
        <Link href="/">← Play</Link>
        <ReadingSize />
      </div>
      {status === "unauthenticated" ? (
        <section className="player-panel">
          <h1>Your profile</h1>
          <p>Save games and friends across devices.</p>
          <Link className="button primary" href="/auth/login?create=1">
            Create account
          </Link>
          <Link className="button secondary" href="/auth/login">
            Sign in
          </Link>
        </section>
      ) : !profile ? (
        <section className="player-panel">
          <p role="status">{error || "Loading profile…"}</p>
          {(!connected || error) && (
            <>
              <button className="button secondary" onClick={retry}>
                Reconnect
              </button>
              <button className="player-link" onClick={leave}>
                Sign out
              </button>
            </>
          )}
        </section>
      ) : (
        <>
          <section className="player-panel">
            <div className="player-line">
              {avatar ? (
                <img className="player-photo" alt="" src={avatar} />
              ) : (
                <span className="player-photo" aria-hidden>
                  {(profile.displayName[0] ?? "♠").toUpperCase()}
                </span>
              )}
              <div className="friend-name">
                <h1>{profile.displayName}</h1>
                {profile.username && <span>@{profile.username}</span>}
              </div>
            </div>
            {error && (
              <p role="alert" className="notice error">
                {error}
              </p>
            )}
            {saved && !editing && <p role="status">Profile saved.</p>}
            {editing ? (
              <form
                className="player-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setError("");
                  try {
                    const result = await playerApi<{ profile: DbProfile }>(
                      "users/me",
                      {
                        displayName: name.trim(),
                        username: username.trim(),
                        avatarUrl: photo,
                      },
                      "PATCH",
                    );
                    const updated = { ...profile, ...result.profile };
                    setProfile(updated);
                    populate(updated);
                    setEditing(false);
                    setSaved(true);
                    clearPlayerSession();
                    retry();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label>
                  Name at the table
                  <input
                    required
                    maxLength={50}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                {profile.authProvider !== "local" && (
                  <label>
                    Username
                    <input
                      required
                      pattern="[A-Za-z0-9_]{3,30}"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                    />
                  </label>
                )}
                <input
                  ref={input}
                  type="file"
                  hidden
                  accept="image/jpeg,image/png,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    e.target.value = "";
                    if (file.size > 5 * 1024 * 1024)
                      return setError("Choose an image under 5 MB.");
                    setBusy(true);
                    try {
                      setPhoto(await resizeImageToDataUrl(file, 200));
                      setError("");
                    } catch {
                      setError("Choose a JPEG or PNG photo.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
                <div className="player-line">
                  <button
                    className="player-link"
                    type="button"
                    disabled={busy}
                    onClick={() => input.current?.click()}
                  >
                    Choose photo
                  </button>
                  {photo && (
                    <button
                      className="player-link"
                      type="button"
                      onClick={() => setPhoto("")}
                    >
                      Remove photo
                    </button>
                  )}
                </div>
                <button className="button primary" disabled={busy}>
                  Save profile
                </button>
                <button
                  className="button secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    populate(profile);
                    setEditing(false);
                    setError("");
                  }}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <div className="profile-links">
                  <Link className="button primary" href="/friends">
                    Friends
                  </Link>
                  <Link className="button secondary" href="/history">
                    My games
                  </Link>
                </div>
                <div className="player-line">
                  <button
                    className="player-link"
                    onClick={() => setEditing(true)}
                  >
                    Edit profile
                  </button>
                  {profile.username && (
                    <button
                      className="player-link"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            "@" + profile.username,
                          );
                          setCopied(true);
                          setTimeout(() => setCopied(false), 3000);
                        } catch {
                          setError("Select your username above to copy it.");
                        }
                      }}
                    >
                      {copied ? "Copied ✓" : "Copy username"}
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
          <section className="player-panel">
            <h2>Your record</h2>
            {Object.keys(profile.gameStats).length === 0 && (
              <p>Finish a game while signed in to see your results here.</p>
            )}
            {Object.entries(profile.gameStats).map(([type, r]) => (
              <div className="player-line" key={type}>
                <b>{games[type] ?? type}</b>
                <span>
                  {r.wins} won · {r.played} played
                </span>
              </div>
            ))}
            {profile.ratings.map((r) => (
              <div key={r.gameType}>
                <b>
                  {games[r.gameType]} rating · {Math.round(r.rating)}
                </b>
                <RatingChart data={history[r.gameType] ?? []} />
              </div>
            ))}
            <Link className="button primary" href="/">
              Play a game →
            </Link>
          </section>
          <button className="player-link" onClick={leave}>
            Sign out
          </button>
        </>
      )}
    </div>
  );
}
