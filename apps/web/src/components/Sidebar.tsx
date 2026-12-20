"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signIn, signOut, getProviders } from "next-auth/react";
import { useConnection } from "./ConnectionProvider";

export function Sidebar() {
  const [google, setGoogle] = useState(false);
  useEffect(() => {
    void getProviders()
      .then((p) => setGoogle(!!p?.google))
      .catch(() => {});
  }, []);
  const pathname = usePathname();
  const { data: session } = useSession();
  const { connected } = useConnection();
  return (
    <header className="site-header">
      <Link href="/" className="brand" aria-label="CardArena home">
        <span className="brand-mark" aria-hidden>
          ♠
        </span>{" "}
        CardArena<span className="brand-note">AUCTION 45s</span>
      </Link>
      <nav aria-label="Main navigation">
        {[
          ["/", "Play"],
          ["/rules", "How to play"],
          ["/history", "My games"],
        ].map(([href, title]) => (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
          >
            {title}
          </Link>
        ))}
      </nav>
      <div className="header-account">
        <span
          className={`connection-dot ${connected ? "online" : ""}`}
          title={connected ? "Connected" : "Connecting"}
        />
        {session?.user ? (
          <button onClick={() => signOut()}>Sign out</button>
        ) : google ? (
          <button onClick={() => signIn("google")}>Sign in</button>
        ) : (
          <span>Guest</span>
        )}
      </div>
    </header>
  );
}
