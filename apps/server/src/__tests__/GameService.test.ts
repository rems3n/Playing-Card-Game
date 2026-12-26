import { describe, expect, it, vi } from "vitest";
import {
  AIDifficulty,
  GameEventType,
  GamePhase,
  GameType,
} from "@card-game/shared-types";
import { GameService } from "../services/GameService.js";
import type { SerializedGame } from "../services/GameStateStore.js";

function memoryStore() {
  const data = new Map<string, SerializedGame>();
  return {
    save: vi.fn(async (id: string, value: SerializedGame) => {
      data.set(id, structuredClone(value));
    }),
    load: vi.fn(async (id: string) => structuredClone(data.get(id) ?? null)),
    remove: vi.fn(async (id: string) => {
      data.delete(id);
    }),
  };
}

describe("GameService bot scheduler", () => {
  it.each([
    { gameType: GameType.FortyFives, config: { targetScore: 45 } },
    { gameType: GameType.FortyFives, config: { targetScore: 120 } },
    { gameType: GameType.SevenSix, config: undefined },
  ])(
    "finishes an all-bot $gameType game with $config across round and bidding boundaries",
    async ({ gameType, config }) => {
      const store = memoryStore();
      const service = new GameService(store, async () => {});
      const id = service.createGame(gameType, config);
      await service.fillWithAI(id, AIDifficulty.Beginner);
      await service.startGame(id);
      const run = service.executeAITurns(id);
      expect(service.executeAITurns(id)).toBe(run);
      await run;
      const room = (await service.getRoom(id))!;
      expect(room.engine.getState().phase).toBe(GamePhase.GameOver);
      const events = room.engine.getEvents();
      expect(
        events.filter((e) => e.type === GameEventType.GameEnded),
      ).toHaveLength(1);
      expect(new Set(events.map((e) => e.sequenceNum)).size).toBe(
        events.length,
      );
      expect((await store.load(id))!.engineData.state).toEqual(
        room.engine.getState(),
      );
    },
  );

  it("stops at a human turn and rejects a stranger joining an active game", async () => {
    const service = new GameService(memoryStore(), async () => {});
    const id = service.createGame(GameType.FortyFives);
    await service.joinGame(id, "human", "Alex", "user-1");
    await service.fillWithAI(id, AIDifficulty.Beginner);
    await service.startGame(id);
    await service.executeAITurns(id);
    expect(await service.getCurrentSeat(id)).toBe(0);
    await expect(service.joinGame(id, "stranger", "Alex")).rejects.toThrow(
      "already started",
    );
    expect(await service.joinGame(id, "human", "Alex", "user-1")).toBe(0);
  });

  it("cancels a delayed bot action when its game is removed", async () => {
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const service = new GameService(memoryStore(), () => {
      entered();
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    const id = service.createGame(GameType.FortyFives);
    await service.fillWithAI(id, AIDifficulty.Beginner);
    await service.startGame(id);
    const room = (await service.getRoom(id))!;
    const count = room.engine.getEvents().length;
    const run = service.executeAITurns(id);
    await waiting;
    await service.removeGame(id);
    release();
    await run;
    expect(room.engine.getEvents()).toHaveLength(count);
  });

  it("restores one shared engine for simultaneous requests", async () => {
    const store = memoryStore();
    const first = new GameService(store);
    const id = first.createGame(GameType.FortyFives);
    await first.joinGame(id, "before", "Alex", "user-1");
    const restored = new GameService(store);
    const [one, two] = await Promise.all([
      restored.getRoom(id),
      restored.getRoom(id),
    ]);
    expect(one).toBe(two);
    expect(store.load).toHaveBeenCalledTimes(1);
    await restored.joinGame(id, "after", "Alex", "user-1");
    expect(one!.socketSeats.has("before")).toBe(false);
    expect(one!.socketSeats.get("after")).toBe(0);
  });

  it("restores signed guest identity and rejects commands from the previous connection", async () => {
    const store = memoryStore();
    const service = new GameService(store);
    const id = service.createGame(GameType.SevenSix, { maxPlayers: 2 });
    await service.joinGame(id, "before", "Alex", undefined, "signed-guest");
    service.handlePlayerDisconnect(id, "before");
    expect(await service.getSeatForSocket(id, "before")).toBeUndefined();
    const restored = new GameService(store);
    expect(
      await restored.joinGame(id, "after", "Alex", undefined, "signed-guest"),
    ).toBe(0);
    expect(await restored.getSeatForSocket(id, "before")).toBeUndefined();
    expect(await restored.getSeatForSocket(id, "after")).toBe(0);
  });

  it("only replaces a valid disconnected player and counts connected humans", async () => {
    const service = new GameService(memoryStore());
    const id = service.createGame(GameType.FortyFives);
    await service.joinGame(id, "human", "Alex");
    await expect(service.replaceWithAI(id, 9)).rejects.toThrow("Invalid seat");
    await expect(service.replaceWithAI(id, 0)).rejects.toThrow(
      "still connected",
    );
    expect(service.getConnectedHumanCount(id)).toBe(1);
    service.handlePlayerDisconnect(id, "human");
    expect(service.getConnectedHumanCount(id)).toBe(0);
    await service.replaceWithAI(id, 0);
    expect((await service.getRoom(id))!.aiPlayers.has(0)).toBe(true);
  });
});

describe("Auction 45s trained computer seats", () => {
  it.each([
    AIDifficulty.Beginner,
    AIDifficulty.Novice,
    AIDifficulty.Intermediate,
    AIDifficulty.Expert,
    AIDifficulty.Master,
  ])(
    "keeps %s across saves, substitutions and rematches",
    async (level) => {
      const store = memoryStore();
      const service = new GameService(store, async () => {});
      const id = service.createGame(
        GameType.FortyFives,
        { targetScore: 120, maxPlayers: 4 },
        level,
      );
      await service.joinGame(id, "test", "Alex");
      await service.fillWithAI(id, level);
      await service.startGame(id);
      service.handlePlayerDisconnect(id, "test");
      await service.replaceWithAI(id, 0);
      const resumed = new GameService(store, async () => {});
      const room = (await resumed.getRoom(id))!;
      expect(room.aiPlayers.size).toBe(4);
      for (const ai of room.aiPlayers.values()) {
        expect(ai.difficulty).toBe(level);
        expect(ai.chooseKeep).toBeTypeOf("function");
      }
      const config = room.engine.getState().config;
      expect(config.aiDifficulty).toBe(level);
      const next = resumed.createGame(GameType.FortyFives, config);
      await resumed.fillWithAI(next, config.aiDifficulty!);
      expect(resumed.getRoomSync(next)?.aiPlayers.get(1)?.difficulty).toBe(
        level,
      );
      await resumed.executeAITurns(id);
      expect(room.engine.getState().phase).toBe(GamePhase.GameOver);
    },
    30000,
  );

  it("limits Auction-only levels to 120-point 45s", () => {
    const service = new GameService(memoryStore());
    expect(() =>
      service.createGame(GameType.SevenSix, {}, AIDifficulty.Master),
    ).toThrow("Invalid bot difficulty");
    expect(() =>
      service.createGame(
        GameType.FortyFives,
        { targetScore: 45 },
        AIDifficulty.Novice,
      ),
    ).toThrow("Invalid bot difficulty");
  });
});

it("pauses bridge across reload, locks dummy to declarer",async()=>{
  const store=memoryStore();
  const svc=new GameService(store,async()=>{});
  const id=svc.createGame(GameType.Bridge,{tutorial:true});
  for(let i=0;i<4;i++)await svc.joinGame(id,"socket"+i,"Player"+i,undefined,"p"+i);
  await svc.startGame(id);
  await svc.pause(id,0,true);
  await expect(svc.placeFamilyBid(id,0,1)).rejects.toThrow("Resume");
  const loaded=new GameService(store,async()=>{});
  expect((await loaded.getVisibleState(id,0)).pausedBy).toBe(0);
  await svc.pause(id,3,false);
  for(const [i,b] of [5,0,0,0].entries())await svc.placeFamilyBid(id,i,b);
  const lead=(await svc.getVisibleState(id,1)).legalMoves[0];
  await svc.playCard(id,1,lead);
  const view=await svc.getVisibleState(id,0);
  expect(view.guide?.moves.length).toBe(13);
  await expect(svc.playCard(id,2,view.legalMoves[0])).rejects.toThrow("control");
  await svc.playCard(id,0,view.legalMoves[0]);
  expect((await svc.getVisibleState(id,1)).dummyHand).toHaveLength(12);
});
it("finishes an all-bot Bridge game and respects pause before the computer call",async()=>{
  const svc=new GameService(memoryStore(),async()=>{});
  const id=svc.createGame(GameType.Bridge);
  await svc.fillWithAI(id,AIDifficulty.Intermediate);
  await svc.startGame(id);
  const room=svc.getRoomSync(id)!;
  room.engine.getState().pausedBy=0;
  await svc.executeAITurns(id);
  expect(room.engine.getState().bridge!.calls).toHaveLength(0);
  room.engine.getState().pausedBy=undefined;
  await svc.executeAITurns(id);
  expect(room.engine.getState().phase).toBe(GamePhase.GameOver);
});
