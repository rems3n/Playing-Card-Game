import type { FastifyInstance } from "fastify";
import { eq, and, desc, or, sql } from "drizzle-orm";
import { db } from "../config/database.js";
import { games, gamePlayers, gameEvents } from "../db/schema.js";
import {
  requireParticipant,
  requireAuth,
  verifySession,
} from "../middleware/auth.js";

export async function gameRoutes(fastify: FastifyInstance): Promise<void> {
  // Possession of the guest pass and an explicit confirmation are both
  // required. Move the history so a shared browser cannot claim it twice.
  fastify.post(
    "/api/games/import",
    { preHandler: requireAuth },
    async (req, reply) => {
      const body = req.body as { guestToken?: string; confirm?: boolean };
      const guest = await verifySession(body?.guestToken);
      if (!guest || guest.user)
        return reply
          .code(400)
          .send({ error: "Guest pass expired or invalid." });
      const account = req.user.id;
      const eligible = sql`participant_id=${guest.id} AND user_id IS NULL AND NOT is_ai
      AND game_id IN (SELECT id FROM games WHERE status='completed')
      AND game_id NOT IN (SELECT game_id FROM game_players WHERE user_id=${account} OR participant_id=${account})`;
      if (body.confirm !== true) {
        const [row] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(gamePlayers)
          .where(eligible);
        return { count: row.count };
      }
      const rows = await db
        .update(gamePlayers)
        .set({ userId: account, participantId: account })
        .where(eligible)
        .returning({ id: gamePlayers.id });
      return { count: rows.length };
    },
  );
  /**
   * GET /api/games/history
   * Get the current user's game history.
   */
  fastify.get(
    "/api/games/history",
    {
      preHandler: requireParticipant,
    },
    async (request) => {
      const participant = request.participant;
      const query = request.query as { limit?: string; offset?: string };
      const limit = Math.max(
        1,
        Math.min(Math.floor(Number(query.limit)) || 20, 50),
      );
      const offset = Math.max(0, Math.floor(Number(query.offset) || 0));

      // Find games this user participated in
      const playerGames = await db
        .select({
          gameId: gamePlayers.gameId,
          seatPosition: gamePlayers.seatPosition,
          finalScore: gamePlayers.finalScore,
          game: {
            id: games.id,
            gameType: games.gameType,
            status: games.status,
            config: games.config,
            finalScores: games.finalScores,
            winnerSeat: games.winnerSeat,
            winnerId: games.winnerId,
            createdAt: games.createdAt,
            completedAt: games.completedAt,
          },
        })
        .from(gamePlayers)
        .innerJoin(games, eq(gamePlayers.gameId, games.id))
        .where(
          and(
            or(
              eq(gamePlayers.participantId, participant.id),
              participant.user
                ? eq(gamePlayers.userId, participant.user.id)
                : undefined,
            ),
            eq(games.status, "completed"),
          ),
        )
        .orderBy(desc(games.completedAt))
        .limit(limit)
        .offset(offset);

      // For each game, get all players
      const gameIds = playerGames.map((pg) => pg.gameId);
      const allPlayers =
        gameIds.length > 0
          ? await db.query.gamePlayers.findMany({
              where: (gp, { inArray }) => inArray(gp.gameId, gameIds),
            })
          : [];

      const history = playerGames.map((pg) => ({
        ...pg.game,
        myScore: pg.finalScore,
        mySeat: pg.seatPosition,
        players: allPlayers
          .filter((p) => p.gameId === pg.gameId)
          .map((p) => ({
            seatPosition: p.seatPosition,
            displayName: p.displayName ?? p.aiPersona ?? "Player",
            isAi: p.isAi,
            aiPersona: p.aiPersona,
            finalScore: p.finalScore,
          })),
      }));

      return { success: true, games: history };
    },
  );

  /**
   * GET /api/games/:id/events
   * Get game events for replay.
   */
  fastify.get(
    "/api/games/:id/events",
    { preHandler: requireParticipant },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const membership = await db.query.gamePlayers.findFirst({
        where: and(
          eq(gamePlayers.gameId, id),
          or(
            eq(gamePlayers.participantId, request.participant.id),
            request.participant.user
              ? eq(gamePlayers.userId, request.participant.id)
              : undefined,
          ),
        ),
      });
      if (!membership)
        return reply.code(403).send({ error: "This game is private" });
      const events = await db.query.gameEvents.findMany({
        where: eq(gameEvents.gameId, id),
        orderBy: (ge, { asc }) => [asc(ge.sequenceNum)],
      });

      return { success: true, events };
    },
  );
}
