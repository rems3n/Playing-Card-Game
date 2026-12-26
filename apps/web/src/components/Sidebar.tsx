"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useConnection } from "./ConnectionProvider";
import { useFriends } from "./lobby/FriendsList";

export function Sidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const { connected } = useConnection();
  const { data } = useFriends();
  const alerts = data.invites.length + data.requests.length;
  const signed = !!session?.user;
  return (
    <header className="site-header" data-member={signed}>
      <Link href="/" className="brand" aria-label="CardArena home">
        <span className="brand-mark" aria-hidden>
          ♠
        </span>
        <span className="brand-text">CardArena</span>
        <span className="brand-note">AUCTION 45s</span>
      </Link>
      <nav aria-label="Main navigation">
        {[
          ["/", "Play"],
          ["/rules", "How to play"],
          ["/history", "My games"],
          ...(signed
            ? [
                ["/friends", "Friends"],
                ["/leaderboard", "Standings"],
                ["/profile", "Profile"],
              ]
            : [["/auth/login", "Sign in"]]),
        ].map(([href, title]) => (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
          >
            {title}
            {href === "/friends" && alerts > 0 && (
              <span className="friend-count">{alerts}</span>
            )}
          </Link>
        ))}
      </nav>
      <div className="header-account">
        <span
          className={"connection-dot " + (connected ? "online" : "")}
          title={connected ? "Connected" : "Connecting"}
        />
      </div>
    </header>
  );
}
