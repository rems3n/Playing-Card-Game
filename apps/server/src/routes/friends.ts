import {clubRoutes} from "./club.js";
import { requireAuth } from "../middleware/auth.js";
import type { FastifyInstance } from "fastify";
import { and, eq, or, inArray, gt, desc, ne, isNull } from "drizzle-orm";
import { db } from "../config/database.js";
import { users, friendships, invitations } from "../db/schema.js";
import { RoomService } from "../services/RoomService.js";
import { limited } from "./accounts.js";

const rooms = new RoomService();
const uuid = (s: unknown): s is string =>
  typeof s === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const member = (me: string) =>
  or(eq(friendships.userAId, me), eq(friendships.userBId, me));
const pair = (a: string, b: string) =>
  and(
    eq(friendships.userAId, a < b ? a : b),
    eq(friendships.userBId, a < b ? b : a),
  );
const person = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
};
const open = async (roomId: string, from: string, to: string) => {
  const room = await rooms.load(roomId);
  if (
    room &&
    !room.gameId &&
    room.players.length < room.maxPlayers &&
    room.players.some((p) => p.userId === from && p.connected) &&
    !room.players.some((p) => p.userId === to)
  )
    return room;
};

async function list(me: string) {
  const rows = await db
    .select()
    .from(friendships)
    .where(and(member(me), ne(friendships.status, "blocked")));
  const other = (r: (typeof rows)[number]) =>
    r.userAId === me ? r.userBId : r.userAId;
  const people = rows.length
    ? await db
        .select(person)
        .from(users)
        .where(inArray(users.id, rows.map(other)))
        .orderBy(users.displayName)
    : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  const accepted = new Set(
    rows.filter((r) => r.status === "accepted").map(other),
  );
  const friends = people.filter((p) => accepted.has(p.id));
  const pending = rows.filter(
    (r) => r.status === "pending" && r.requestedBy && byId.has(other(r)),
  );
  const requests = pending
    .filter((r) => r.requestedBy !== me)
    .map((r) => ({
      friendshipId: r.id,
      from: byId.get(other(r)),
      createdAt: r.createdAt,
    }));
  const sent = pending
    .filter((r) => r.requestedBy === me)
    .map((r) => byId.get(other(r)));
  const inbox = friends.length
    ? await db
        .select()
        .from(invitations)
        .where(
          and(
            eq(invitations.toUserId, me),
            eq(invitations.status, "pending"),
            gt(invitations.expiresAt, new Date()),
            inArray(invitations.fromUserId, [...accepted]),
          ),
        )
        .orderBy(desc(invitations.createdAt))
        .limit(20)
    : [];
  const invites = await Promise.all(
    inbox.map(async (i) => {
      const roomId = (i.config as { roomId?: string })?.roomId;
      if (!roomId || !(await open(roomId, i.fromUserId, me))) return null;
      return {
        id: i.id,
        roomId,
        from: byId.get(i.fromUserId),
        gameType: i.gameType,
      };
    }),
  );
  return {
    success: true,
    friends,
    requests,
    sent,
    invites: invites.filter(Boolean),
  };
}
export async function friendRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);
  clubRoutes(app);
  app.get("/api/friends", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    return list(req.user.id);
  });
  app.get("/api/friends/requests", async (req) => ({
    success: true,
    requests: (await list(req.user.id)).requests,
  }));
  app.post("/api/friends/request", async (req, reply) => {
    const me = req.user.id;
    const value = (req.body as { targetUsername?: string })?.targetUsername;
    const username =
      typeof value === "string"
        ? value.trim().replace(/^@/, "").toLowerCase()
        : "";
    if (!/^[a-z0-9_]{3,30}$/.test(username))
      return reply.code(400).send({ error: "Enter your friend’s username." });
    if (await limited("friends:" + me, 30, 600))
      return reply.code(429).send({ error: "Try again in a few minutes." });
    const [target] = await db
      .select(person)
      .from(users)
      .where(eq(users.username, username));
    if (!target)
      return reply
        .code(404)
        .send({ error: "No player with that username. Check the spelling." });
    if (target.id === me)
      return reply.code(400).send({ error: "That’s your own username." });
    const [a, b] = [me, target.id].sort();
    // IDs stay sorted for uniqueness. Older pending rows have no known sender
    // and must be requested again before either side can accept.
    const [row] = await db
      .insert(friendships)
      .values({ userAId: a, userBId: b, requestedBy: me })
      .onConflictDoUpdate({
        target: [friendships.userAId, friendships.userBId],
        set: { requestedBy: me, createdAt: new Date() },
        setWhere: and(
          isNull(friendships.requestedBy),
          eq(friendships.status, "pending"),
        ),
      })
      .returning();
    if (!row)
      return reply
        .code(409)
        .send({
          error: "Already friends or a request is pending. Check your list.",
        });
    return { success: true };
  });
  app.post("/api/friends/respond", async (req, reply) => {
    const { friendshipId, accept } = (req.body ?? {}) as Record<
      string,
      unknown
    >;
    if (!uuid(friendshipId) || typeof accept !== "boolean")
      return reply.code(400).send({ error: "Choose Accept or Decline." });
    const where = and(
      eq(friendships.id, friendshipId),
      member(req.user.id),
      ne(friendships.requestedBy, req.user.id),
      eq(friendships.status, "pending"),
    );
    const changed = accept
      ? await db
          .update(friendships)
          .set({ status: "accepted" })
          .where(where)
          .returning()
      : await db.delete(friendships).where(where).returning();
    if (!changed.length)
      return reply
        .code(404)
        .send({ error: "That request is no longer available." });
    return { success: true };
  });
  app.delete("/api/friends/:friendId", async (req, reply) => {
    const { friendId } = req.params as { friendId: string };
    const me = req.user.id;
    if (!uuid(friendId))
      return reply.code(400).send({ error: "Invalid friend." });
    await db.transaction(async (tx) => {
      await tx
        .delete(friendships)
        .where(and(pair(me, friendId), ne(friendships.status, "blocked")));
      await tx
        .update(invitations)
        .set({ status: "expired" })
        .where(
          and(
            eq(invitations.status, "pending"),
            or(
              and(
                eq(invitations.fromUserId, me),
                eq(invitations.toUserId, friendId),
              ),
              and(
                eq(invitations.fromUserId, friendId),
                eq(invitations.toUserId, me),
              ),
            ),
          ),
        );
    });
    return { success: true };
  });
  app.post("/api/friends/invite", async (req, reply) => {
    const me = req.user.id;
    const { friendId, roomId } = (req.body ?? {}) as Record<string, unknown>;
    if (
      !uuid(friendId) ||
      typeof roomId !== "string" ||
      !/^[a-z0-9]{8}$/.test(roomId)
    )
      return reply.code(400).send({ error: "Choose a table and friend." });
    if (await limited("invites:" + me, 40, 600))
      return reply.code(429).send({ error: "Try again in a few minutes." });
    const room = await open(roomId, me, friendId);
    if (!room)
      return reply
        .code(409)
        .send({
          error: "Check the seats. Your friend may have joined already.",
        });
    const ok = await db.transaction(async (tx) => {
      const [friend] = await tx
        .select()
        .from(friendships)
        .where(and(pair(me, friendId), eq(friendships.status, "accepted")))
        .for("update");
      if (!friend) return false;
      const previous = and(
        eq(invitations.fromUserId, me),
        eq(invitations.toUserId, friendId),
        eq(invitations.status, "pending"),
      );
      await tx.update(invitations).set({ status: "expired" }).where(previous);
      await tx
        .insert(invitations)
        .values({
          fromUserId: me,
          toUserId: friendId,
          gameType: room.gameType,
          config: { roomId },
          expiresAt: new Date(Date.now() + 30 * 60_000),
        });
      return true;
    });
    if (!ok)
      return reply
        .code(403)
        .send({ error: "You need to be friends to send a table invite." });
    return { success: true };
  });
  app.post("/api/friends/dismiss", async (req, reply) => {
    const id = (req.body as { id?: string })?.id;
    if (!uuid(id))
      return reply.code(400).send({ error: "Invalid invitation." });
    await db
      .update(invitations)
      .set({ status: "declined" })
      .where(
        and(
          eq(invitations.id, id),
          eq(invitations.toUserId, req.user.id),
          eq(invitations.status, "pending"),
        ),
      );
    return { success: true };
  });
  app.get("/api/users/search", async (req) => {
    const username = (req.query as { q?: string }).q;
    if (typeof username !== "string") return { success: true, users: [] };
    return {
      success: true,
      users: await db
        .select(person)
        .from(users)
        .where(eq(users.username, username.trim().toLowerCase())),
    };
  });
}
