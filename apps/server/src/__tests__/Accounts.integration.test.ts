import { afterAll, beforeAll, describe, it, expect } from "vitest";
import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { SignJWT } from "jose";
import { GameType } from "@card-game/shared-types";
import { env } from "../config/env.js";
import { db } from "../config/database.js";
import { redis } from "../config/redis.js";
import { users, games, gamePlayers } from "../db/schema.js";
import { RoomService } from "../services/RoomService.js";
import { authRoutes } from "../routes/auth.js";
import { friendRoutes } from "../routes/friends.js";
import { gameRoutes } from "../routes/games.js";
import { userRoutes } from "../routes/users.js";
import { issueSession } from "../middleware/auth.js";

describe.skipIf(process.env.RUN_DURABILITY_TESTS !== "1")(
  "optional player accounts (isolated Postgres and Redis)",
  () => {
    const app = Fastify();
    app.register(authRoutes);
    app.register(friendRoutes);
    app.register(userRoutes);
    app.register(gameRoutes);
    const password = randomUUID(),
      code = randomUUID().replaceAll("-", ""),
      gameId = randomUUID();
    const accounts: { id: string; token: string; username: string }[] = [];
    let roomId = "",
      guestToken = "";
    const send = (url: string, token = "", body?: object) =>
      app.inject({
        method: body ? "POST" : "GET",
        url: "/api/" + url,
        headers: { authorization: "Bearer " + token },
        payload: body,
      });
    const exchange = async (id: string, version = 1) => {
      const assertion = await new SignJWT({ provider: "local", version })
        .setSubject(id)
        .setAudience("cardarena-session")
        .setIssuer("cardarena-web")
        .setIssuedAt()
        .setExpirationTime("60s")
        .setProtectedHeader({ alg: "HS256" })
        .sign(new TextEncoder().encode(env.SESSION_EXCHANGE_SECRET));
      return send("auth/session", assertion, {});
    };
    beforeAll(async () => {
      for (const displayName of ["One", "Two", "Three"]) {
        const username = "test_" + randomUUID().slice(0, 8);
        const result = await send("auth/player", "", {
          mode: "create",
          username,
          password,
          displayName,
          newCode: code,
        });
        expect(result.statusCode).toBe(200);
        const { id } = result.json();
        const login = await exchange(id);
        expect(login.json().userId).toBe(id);
        accounts.push({ id, username, token: login.json().token });
      }
      accounts.sort((x, y) => x.id.localeCompare(y.id));
      guestToken = (
        await issueSession({ id: randomUUID(), name: "Guest", user: null })
      ).token;
    });
    afterAll(async () => {
      if (roomId) await redis.del("family-room:" + roomId);
      await db.delete(games).where(eq(games.id, gameId));
      if (accounts.length)
        await db.delete(users).where(
          inArray(
            users.id,
            accounts.map((a) => a.id),
          ),
        );
      await app.close();
      await redis.quit();
      await db.$client.end();
    });
    it("requires the password, keeps credentials private and normalizes usernames", async () => {
      const { username, id, token } = accounts[0];
      expect(
        (
          await send("auth/player", "", {
            mode: "create",
            displayName: "Another",
            username: username.toUpperCase(),
            password,
            newCode: code,
          })
        ).statusCode,
      ).toBe(409);
      expect(
        (
          await send("auth/player", "", {
            mode: "login",
            username,
            password: randomUUID(),
          })
        ).statusCode,
      ).toBe(401);
      expect(
        (
          await send("auth/player", "", {
            mode: "login",
            username: username.toUpperCase(),
            password,
          })
        ).json().id,
      ).toBe(id);
      expect((await send("users/me", token)).body).not.toMatch(
        /passwordHash|recoveryHash/,
      );
      expect((await send("friends", guestToken)).statusCode).toBe(401);
    });
    it("only lets the recipient confirm, even when sender sorts last, and only invites friends into open rooms", async () => {
      const [a, b, c] = accounts;
      const rooms = new RoomService();
      const room = await rooms.create(
        GameType.FortyFives,
        { maxPlayers: 2 },
        {
          id: b.id,
          userId: b.id,
          socketId: "host",
          displayName: "Host",
          connected: true,
        },
      );
      roomId = room.id;
      const invite = { roomId, friendId: a.id };
      expect((await send("friends/invite", b.token, invite)).statusCode).toBe(
        403,
      );
      expect(
        (await send("friends/request", b.token, { targetUsername: a.username }))
          .statusCode,
      ).toBe(200);
      expect((await send("friends", b.token)).json().requests).toHaveLength(0);
      const [{ friendshipId, from }] = (await send("friends", a.token)).json()
        .requests;
      expect(from.id).toBe(b.id);
      for (const actor of [b, c])
        expect(
          (
            await send("friends/respond", actor.token, {
              friendshipId,
              accept: true,
            })
          ).statusCode,
        ).toBe(404);
      expect(
        (await send("friends/respond", a.token, { friendshipId, accept: true }))
          .statusCode,
      ).toBe(200);
      expect(
        (await send("friends/invite", a.token, { roomId, friendId: b.id }))
          .statusCode,
      ).toBe(409);
      for (let i = 0; i < 2; i++)
        expect((await send("friends/invite", b.token, invite)).statusCode).toBe(
          200,
        );
      expect((await send("friends", a.token)).json().invites).toMatchObject([
        { roomId },
      ]);
      expect((await send("friends", c.token)).json().invites).toHaveLength(0);
      await rooms.save({ ...room, gameId });
      expect((await send("friends", a.token)).json().invites).toHaveLength(0);
    });
    it("moves completed guest results once, by explicit choice, and counts team wins", async () => {
      const [a, b] = accounts;
      const guest = randomUUID();
      const pass = (
        await issueSession({ id: guest, name: "Guest", user: null })
      ).token;
      await db
        .insert(games)
        .values({
          id: gameId,
          gameType: "forty-fives",
          config: {},
          status: "completed",
          winnerSeat: 2,
          finalScores: [120, 125, 120, 125],
          completedAt: new Date(),
        });
      await db
        .insert(gamePlayers)
        .values({
          gameId,
          participantId: guest,
          seatPosition: 0,
          finalScore: 120,
        });
      expect(
        (await send("games/import", a.token, { guestToken: pass })).json()
          .count,
      ).toBe(1);
      expect((await send("games/history", a.token)).json().games).toHaveLength(
        0,
      );
      expect(
        (
          await send("games/import", a.token, {
            guestToken: b.token,
            confirm: true,
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await send("games/import", a.token, {
            guestToken: pass,
            confirm: true,
          })
        ).json().count,
      ).toBe(1);
      expect(
        (
          await send("games/import", b.token, {
            guestToken: pass,
            confirm: true,
          })
        ).json().count,
      ).toBe(0);
      expect((await send("games/history", pass)).json().games).toHaveLength(0);
      expect(
        (
          await send("games/history", (await exchange(a.id)).json().token)
        ).json().games[0].id,
      ).toBe(gameId);
      expect(
        (await send("users/me", a.token)).json().profile.gameStats[
          "forty-fives"
        ].wins,
      ).toBe(1);
    });
    it("rotates recovery codes and invalidates previous player sessions", async () => {
      const { username, id, token } = accounts[2];
      const reset = {
        mode: "recover",
        username,
        password: randomUUID(),
        recoveryCode: code,
        newCode: randomUUID().replaceAll("-", ""),
      };
      expect((await send("auth/player", "", reset)).json().version).toBe(2);
      expect((await send("auth/player", "", reset)).statusCode).toBe(401);
      expect(
        (await send("auth/player", "", { mode: "login", username, password }))
          .statusCode,
      ).toBe(401);
      expect((await exchange(id)).statusCode).toBe(401);
      expect((await send("users/me", token)).statusCode).toBe(401);
      expect((await exchange(id, 2)).statusCode).toBe(200);
    });
  },
);
