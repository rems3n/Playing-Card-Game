import { randomUUID } from "node:crypto";
import type { Server, Socket } from "socket.io";
import type {
  ClientToServerEvents as C,
  ServerToClientEvents as S,
  TableMessage,
} from "@card-game/shared-types";
import { redis } from "../config/redis.js";
import type { GameService } from "../services/GameService.js";

// Store audio separately so a reconnect never downloads every recording.
// 20 seconds of mono signed 16-bit PCM at 12 kHz. Clients make a WAV locally.
export function attachTableChat(
  io: Server<C, S>,
  socket: Socket<C, S>,
  service: GameService,
) {
  const ttl = 4 * 3600;
  const seatFor = async (id: string) =>
    typeof id === "string" && socket.rooms.has(id)
      ? service.getSeatForSocket(id, socket.id)
      : undefined;
  let nextText = 0,
    nextVoice = 0;
  async function send(
    data: Parameters<C["chat:send"]>[0],
    reply?: (e: string | null) => void,
  ) {
    const ack = typeof reply === "function" ? reply : () => {};
    try {
      const id = data?.gameId,
        seat = await seatFor(id);
      if (seat === undefined) return ack("Rejoin the table first.");
      const audio: unknown = data.audio,
        text =
          typeof data.text === "string" ? data.text.trim().slice(0, 500) : "";
      if (
        audio !== undefined &&
        (!Buffer.isBuffer(audio) ||
          audio.length < 2400 ||
          audio.length > 480000 ||
          audio.length % 2)
      )
        return ack("Record a note of up to 20 seconds.");
      if (!audio && !text) return ack("Enter a message.");
      const now = Date.now();
      if (now < nextText || (audio && now < nextVoice))
        return ack("Wait a moment and send again.");
      nextText = now + 350;
      if (audio) nextVoice = now + 3000;
      const msg: TableMessage = {
        gameId: id,
        id: randomUUID(),
        seatIndex: seat,
        displayName: socket.data.displayName,
        text: audio ? "Voice note" : text,
        timestamp: now,
      };
      const key = "table-chat:" + id;
      if (audio) msg.seconds = Math.ceil(audio.byteLength / 24000);
      const tx = redis.multi();
      if (audio)
        tx.set(key + ":" + msg.id, Buffer.from(audio), "EX", ttl)
          .lpush(key + ":clips", msg.id)
          .expire(key + ":clips", ttl);
      tx.rpush(key, JSON.stringify(msg)).ltrim(key, -60, -1).expire(key, ttl);
      const results = await tx.exec();
      if (!results || results.some(([error]) => error))
        throw Error("Chat storage failed");
      if (audio) {
        const expired = await redis.lrange(key + ":clips", 12, -1);
        if (expired.length)
          await redis
            .multi()
            .ltrim(key + ":clips", 0, 11)
            .del(...expired.map((i) => key + ":" + i))
            .exec();
      }
      io.to(id).emit("chat:message", msg);
      ack(null);
    } catch {
      ack("Message not sent. Try again.");
    }
  }
  socket.on("chat:send", send);
  socket.on("chat:message", (data) => void send(data));
  socket.on("chat:history", async (data, reply) => {
    if (typeof reply !== "function") return;
    try {
      if ((await seatFor(data?.gameId)) === undefined) return reply([]);
      const rows = await redis.lrange("table-chat:" + data.gameId, -60, -1);
      reply(
        rows
          .map((x) => JSON.parse(x))
          .filter((x) => x.timestamp > Date.now() - ttl * 1000),
      );
    } catch {
      reply([]);
    }
  });
  socket.on("chat:voice", async (data, reply) => {
    if (typeof reply !== "function") return;
    try {
      if (
        (await seatFor(data?.gameId)) === undefined ||
        !/^[-a-f0-9]{36}$/.test(data.id)
      )
        return reply(null);
      const buf = await redis.getBuffer(
        "table-chat:" + data.gameId + ":" + data.id,
      );
      reply(buf ? new Uint8Array(buf).buffer : null);
    } catch {
      reply(null);
    }
  });
}
