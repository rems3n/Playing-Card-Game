"use client";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { FriendsList } from "@/components/lobby/FriendsList";
import { ReadingSize } from "@/components/ReadingSize";
export default function FriendsPage() {
  const { status } = useSession();
  return (
    <div className="account-page">
      <div className="room-tools">
        <Link href="/">← Play</Link>
        <ReadingSize />
      </div>
      {status === "authenticated" ? (
        <><Link className="button secondary" href="/leaderboard">Groups & leaderboards</Link><FriendsList /></>
      ) : status === "loading" ? (
        <p>Loading…</p>
      ) : (
        <section className="player-panel">
          <h1>Play with friends</h1>
          <p>
            Anyone can join with a room link or code. Sign in to save a friends
            list.
          </p>
          <Link href="/" className="button primary">
            Host as a guest
          </Link>
          <Link href="/auth/login" className="button secondary">
            Sign in or create account
          </Link>
        </section>
      )}
    </div>
  );
}
