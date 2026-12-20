import Credentials from "next-auth/providers/credentials";
import NextAuth, { CredentialsSignin, type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

class AccountError extends CredentialsSignin {
  constructor(public code: string) {
    super();
  }
}
const providers: NextAuthConfig["providers"] = [
  Credentials({
    credentials: {
      mode: {},
      username: {},
      displayName: {},
      password: { type: "password" },
      recoveryCode: {},
      newCode: {},
    },
    async authorize({
      mode,
      username,
      password,
      displayName,
      recoveryCode,
      newCode,
    }) {
      const base =
        process.env.SERVER_INTERNAL_URL ??
        process.env.NEXT_PUBLIC_SERVER_URL ??
        "http://localhost:3001";
      const res = await fetch(base + "/api/auth/player", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          username,
          password,
          displayName,
          recoveryCode,
          newCode,
        }),
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
      });
      if (!res.ok)
        throw new AccountError(
          (
            {
              409: "taken",
              429: "slow",
              400: "invalid",
              401: "credentials",
            } as Record<number, string>
          )[res.status] ?? "service",
        );
      const player = await res.json();
      return { id: player.id, name: player.name, version: player.version };
    },
  }),
];

// Only add Google provider if credentials are configured
if (
  process.env.GOOGLE_CLIENT_ID &&
  process.env.GOOGLE_CLIENT_ID !== "placeholder"
) {
  providers.push(
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  );
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers,
  secret: process.env.NEXTAUTH_SECRET,
  callbacks: {
    async jwt({ token, account, profile, user }) {
      if (account?.provider === "credentials") {
        token.provider = "local";
        token.providerId = user.id;
        token.version = (user as { version?: number }).version;
      }
      if (account && profile) {
        token.provider = account.provider;
        token.providerId = account.providerAccountId;
        token.emailVerified =
          (profile as { email_verified?: boolean }).email_verified === true;
        token.picture = (profile as any).picture ?? (profile as any).image;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub!;
        (session.user as any).provider = token.provider;
        (session.user as any).version = token.version;
        (session.user as any).providerId = token.providerId;
        (session.user as any).emailVerified = token.emailVerified;
      }
      return session;
    },
  },
  pages: {
    signIn: "/auth/login",
  },
  session: {
    strategy: "jwt",
  },
});
