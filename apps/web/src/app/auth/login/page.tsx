"use client";
import { useState, useEffect, type FormEvent } from "react";
import Link from "next/link";
import { getProviders, signIn, useSession } from "next-auth/react";
import { ReadingSize } from "@/components/ReadingSize";

type Mode = "login" | "create" | "recover";
const titles = {
  login: "Sign in",
  create: "Create account",
  recover: "Reset password",
};
export default function LoginPage() {
  const { data: session } = useSession();
  const [mode, setMode] = useState<Mode>("login"),
    [name, setName] = useState(""),
    [username, setUsername] = useState("");
  const [show, setShow] = useState(false),
    [google, setGoogle] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [backup, setBackup] = useState(""),
    [copied, setCopied] = useState(false);
  useEffect(() => {
    if (location.search.includes("create=1")) setMode("create");
    const saved = localStorage.getItem("cardarena-name");
    if (saved && saved !== "Guest") setName(saved);
    getProviders()
      .then((p) => setGoogle(!!p?.google))
      .catch(() => {});
  }, []);
  function change(next: Mode) {
    setMode(next);
    setError("");
    setShow(false);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const data = new FormData(e.currentTarget);
    try {
      const newCode =
        mode === "login" ? "" : crypto.randomUUID().replaceAll("-", "");
      const res = await signIn("credentials", {
        redirect: false,
        redirectTo: "/",
        mode,
        username: username.trim().replace(/^@/, ""),
        displayName: name.trim(),
        password: String(data.get("password")),
        recoveryCode: String(data.get("recoveryCode") ?? ""),
        newCode,
      });
      if (!res?.ok || res.error) {
        const messages: Record<string, string> = {
          taken: "That username is taken. Choose another or sign in.",
          slow: "Too many attempts. Wait a few minutes and try again.",
          credentials:
            mode === "recover"
              ? "Check your username and recovery code."
              : "Check your username and password.",
          invalid: "Check your name, username and password.",
        };
        setError(
          messages[res?.code ?? ""] ??
            "We couldn’t sign you in. Try again or play as a guest.",
        );
        return;
      }
      if (newCode) setBackup(newCode.match(/.{4}/g)!.join("-"));
      else location.replace("/");
    } catch {
      setError("Couldn’t reach CardArena. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="account-page">
      <div className="room-tools">
        <Link href="/">← Play</Link>
        <ReadingSize />
      </div>
      {backup ? (
        <section className="player-panel">
          <h1>{mode === "create" ? "Account created" : "Password changed"}</h1>
          <p>
            Save this recovery code for{" "}
            <b>@{username.trim().replace(/^@/, "").toLowerCase()}</b>. You’ll
            need it to reset your password. This is the only time it’s shown.
          </p>
          <code className="backup-code">{backup}</code>
          <button
            className="button secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(backup);
                setCopied(true);
              } catch {
                setError("Select and copy the code above.");
              }
            }}
          >
            {copied ? "Copied ✓" : "Copy recovery code"}
          </button>
          {error && <p role="alert">{error}</p>}
          <a className="button primary" href="/profile">
            Continue to profile →
          </a>
        </section>
      ) : session?.user && !busy ? (
        <section className="player-panel">
          <h1>Signed in</h1>
          <Link className="button primary" href="/profile">
            Your profile
          </Link>
        </section>
      ) : (
        <section className="player-panel">
          <h1>{titles[mode]}</h1>
          <p>
            {mode === "recover"
              ? "Enter the code you saved when you created your account."
              : "Save your games and invite friends by username."}
          </p>
          <form key={mode} onSubmit={submit} className="player-form">
            {mode === "create" && (
              <label>
                Your name
                <input
                  required
                  autoComplete="nickname"
                  maxLength={50}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Name at the table"
                />
              </label>
            )}
            <label>
              Username
              <input
                required
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="username"
                pattern="@?[a-zA-Z0-9_]{3,30}"
                title="3 to 30 letters, numbers or underscores"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              {mode === "create" && (
                <small>
                  3–30 letters, numbers or underscores. Friends use this to find
                  you.
                </small>
              )}
            </label>
            {mode === "recover" && (
              <label>
                Recovery code
                <input
                  name="recoveryCode"
                  required
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </label>
            )}
            <label>
              {mode === "login" ? "Password" : "Choose a password"}
              <span className="password-field">
                <input
                  name="password"
                  type={show ? "text" : "password"}
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                />
              </span>
              {mode !== "login" && <small>Use at least 12 characters.</small>}
            </label>
            <div className="player-line">
              <label className="show-password">
                <input
                  type="checkbox"
                  checked={show}
                  onChange={(e) => setShow(e.target.checked)}
                />{" "}
                Show password
              </label>
              {mode === "login" && (
                <button
                  type="button"
                  className="player-link"
                  onClick={() => change("recover")}
                >
                  Forgot password?
                </button>
              )}
            </div>
            {error && (
              <p className="notice error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary" type="submit" disabled={busy}>
              {busy ? "Please wait…" : titles[mode]}
            </button>
          </form>
          {google && mode !== "recover" && (
            <button
              className="button secondary"
              onClick={() => signIn("google", { redirectTo: "/profile" })}
            >
              Continue with Google
            </button>
          )}
          <button
            disabled={busy}
            className="button secondary"
            onClick={() => change(mode === "login" ? "create" : "login")}
          >
            {mode === "login" ? "Create account" : "Back to sign in"}
          </button>
        </section>
      )}
      {!session?.user && (
        <Link className="player-link" href="/">
          Play as a guest →
        </Link>
      )}
    </div>
  );
}
