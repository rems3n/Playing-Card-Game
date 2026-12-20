import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { db } from "../config/database.js";
import { redis } from "../config/redis.js";
import { playerCredentials, users } from "../db/schema.js";

// Version the stored format so work factors can change independently.
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
function digest(code: string) {
  return createHash("sha256")
    .update(code.replace(/[-\s]/g, "").toLowerCase())
    .digest("hex");
}
export async function limited(key: string, max: number, seconds: number) {
  const bucket =
    "limits:" + key + ":" + Math.floor(Date.now() / 1000 / seconds);
  const attempts = await redis.incr(bucket);
  if (attempts === 1) await redis.expire(bucket, seconds * 2);
  return attempts > max;
}

export async function accountRoutes(app: FastifyInstance) {
  app.post("/api/auth/player", { bodyLimit: 4096 }, async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const {
      mode,
      username: raw,
      password,
      displayName,
      recoveryCode,
      newCode,
    } = (req.body ?? {}) as Record<string, unknown>;
    const username = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    const name = typeof displayName === "string" ? displayName.trim() : "";
    if (
      !["login", "create", "recover"].includes(String(mode)) ||
      typeof mode !== "string" ||
      !/^[a-z0-9_]{3,30}$/.test(username) ||
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 128 ||
      (mode === "create" && (!name || name.length > 50)) ||
      (mode !== "login" &&
        (typeof newCode !== "string" || !/^[a-f0-9]{32}$/.test(newCode))) ||
      (mode === "recover" &&
        (typeof recoveryCode !== "string" ||
          digest(recoveryCode) === digest(newCode as string)))
    )
      return reply.code(400).send({ error: "invalid" });
    if (
      (await limited("auth:" + username, 12, 600)) ||
      (await limited("auth-global", 100, 60))
    )
      return reply.code(429).send({ error: "slow" });
    const invalid = () => reply.code(401).send({ error: "credentials" });
    if (mode === "create") {
      const salt = randomBytes(16).toString("hex");
      const passwordHash =
        "s1:" + salt + ":" + (await derive(password, salt)).toString("hex");
      const id = randomUUID();
      const created = await db.transaction(async (tx) => {
        // The legacy user table requires a unique email. No mail is sent.
        const [user] = await tx
          .insert(users)
          .values({
            id,
            username,
            displayName: name,
            email: id + "@player.invalid",
            authProvider: "local",
            authProviderId: id,
          })
          .onConflictDoNothing()
          .returning({ id: users.id });
        if (!user) return false;
        await tx
          .insert(playerCredentials)
          .values({
            userId: id,
            passwordHash,
            recoveryHash: digest(newCode as string),
          });
        return true;
      });
      if (!created) return reply.code(409).send({ error: "taken" });
      return { id, name, version: 1 };
    }
    const [player] = await db
      .select({
        id: users.id,
        name: users.displayName,
        secret: playerCredentials,
      })
      .from(users)
      .innerJoin(playerCredentials, eq(users.id, playerCredentials.userId))
      .where(eq(users.username, username));
    if (mode === "recover") {
      const previous = digest(recoveryCode as string);
      if (!player || player.secret.recoveryHash !== previous) return invalid();
      const salt = randomBytes(16).toString("hex");
      const passwordHash =
        "s1:" + salt + ":" + (await derive(password, salt)).toString("hex");
      const [updated] = await db
        .update(playerCredentials)
        .set({
          passwordHash,
          recoveryHash: digest(newCode as string),
          version: sql`${playerCredentials.version}+1`,
        })
        .where(
          and(
            eq(playerCredentials.userId, player.id),
            eq(playerCredentials.recoveryHash, previous),
          ),
        )
        .returning({ version: playerCredentials.version });
      if (!updated) return invalid();
      return { id: player.id, name: player.name, version: updated.version };
    }
    const [format, salt, hash] = player?.secret.passwordHash.split(":") ?? [];
    const key = await derive(password, salt ?? randomBytes(16).toString("hex"));
    if (
      !player ||
      format !== "s1" ||
      !timingSafeEqual(key, Buffer.from(hash, "hex"))
    )
      return invalid();
    return { id: player.id, name: player.name, version: player.secret.version };
  });
}
