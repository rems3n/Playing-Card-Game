"use client";

import { ConnectionProvider } from "./ConnectionProvider";
import { FriendsProvider } from "./lobby/FriendsList";
import { SessionProvider } from "next-auth/react";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ConnectionProvider>
        <FriendsProvider>{children}</FriendsProvider>
      </ConnectionProvider>
    </SessionProvider>
  );
}
