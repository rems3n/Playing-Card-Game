import type { FastifyInstance } from "fastify";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { GameType } from "@card-game/shared-types";
import { db } from "../config/database.js";
import { limited } from "./accounts.js";

// Inherits the signed account requirement of the friends plugin.
export function clubRoutes(app: FastifyInstance) {
  app.post("/api/club", async (req, reply) => {
    const me = req.user.id;
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (await limited("club:" + me, 60, 60))
      return reply.code(429).send({ error: "Try again in a minute." });
    if (
      b.action === "lesson" &&
      Object.values(GameType).includes(b.game as GameType) &&
      typeof b.correct === "boolean"
    ) {
      await db.execute(sql`insert into lesson_progress(player,game,attempts,correct) values(${me},${b.game},1,${Number(b.correct)})
        on conflict(player,game) do update set attempts=lesson_progress.attempts+1, correct=lesson_progress.correct+excluded.correct`);
    } else if (
      b.action === "create" &&
      typeof b.title === "string" &&
      b.title.trim() &&
      b.title.length <= 48
    ) {
      const code = randomBytes(8).toString("hex");
      await db.execute(sql`with new_group as (insert into play_groups(title,code,owner) values(${b.title.trim()},${code},${me}) returning id)
        insert into play_members(group_id,player) select id,${me} from new_group`);
    } else if (b.action === "join" && typeof b.code === "string") {
      const code = b.code.trim().toLowerCase();
      const [group] = await db.execute(
        sql`select id from play_groups where code=${code}`,
      );
      if (!group)
        return reply.code(404).send({ error: "Check the group code." });
      await db.execute(
        sql`insert into play_members(group_id,player) values(${group.id},${me}) on conflict do nothing`,
      );
    } else if (b.action === "leave" && typeof b.group === "string") {
      await db.execute(
        sql`delete from play_members using play_groups g where group_id=g.id and player=${me} and g.owner<>${me} and g.id::text=${b.group}`,
      );
    } else
      return reply
        .code(400)
        .send({ error: "Check the details and try again." });
    return { success: true };
  });
  app.get("/api/club", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const me = req.user.id;
    const { group, game } = req.query as Record<string, string>;
    const groups =
      await db.execute(sql`select g.id,g.title,case when g.owner=${me} then g.code end as code
      from play_groups g join play_members m on m.group_id=g.id where m.player=${me} order by title`);
    if (group && !groups.some((g) => g.id === group))
      return reply.code(403).send({ error: "Join the group first." });
    const progress = await db.execute(
      sql`select game,attempts,correct from lesson_progress where player=${me} order by game`,
    );
    const members = group
      ? sql`select player from play_members where group_id=${group}`
      : sql`select ${me}::uuid as player union select case when user_a_id=${me} then user_b_id else user_a_id end
        from friendships where status='accepted' and ${me} in (user_a_id,user_b_id)`;
    const standings =
      await db.execute(sql`with roster as (${members}), results as (
      select p.user_id, g.id, case when g.winner_seat<0 then 0
        when g.game_type in ('forty-fives','bridge','spades') then
          (p.seat_position % coalesce(nullif((g.config->>'teamCount')::int,0),2)
           = g.winner_seat % coalesce(nullif((g.config->>'teamCount')::int,0),2))::int
        else (g.winner_seat=p.seat_position)::int end as won
      from game_players p join games g on p.game_id=g.id join roster r on p.user_id=r.player
      where g.status='completed' and coalesce(g.config->>'tutorial','false') <> 'true'
      and g.winner_seat is not null ${game ? sql`and g.game_type=${game}` : sql``}
    ) select u.id,u.display_name as name, u.id=${me} as mine, count(results.id)::int as played, coalesce(sum(won),0)::int as wins
      from roster r join users u on u.id=r.player left join results on results.user_id=u.id
      group by u.id order by wins desc,played asc,name`);
    return { success: true, groups, progress, standings };
  });
}
