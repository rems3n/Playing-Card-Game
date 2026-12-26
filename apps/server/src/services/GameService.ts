import { v4 as uuidv4 } from "uuid";
import {
  type Card,
  type CompletedTrick,
  GameEventType,
  type GameConfig,
  type VisibleGameState,
  AIDifficulty,
  validBotLevel,
  GamePhase,
  GameType,
  Suit,
} from "@card-game/shared-types";
import {
  HeartsEngine,
  SpadesEngine,
  FortyFivesEngine,
  RummyEngine,
  SevenSixEngine,
} from "@card-game/game-engine";
import {
  createAIPlayer,
  fortyFivesPlayCard,
  type AIPlayer,
  findMelds,
  chooseDrawSource,
} from "@card-game/ai";
import {
  GameStateStore,
  type SerializedGame,
  type TrickReview,
} from "./GameStateStore.js";

import {Bridge,bridgeBid} from "./Bridge.js";
import {guideFor,bridgePlay} from "./Coach.js";
import { Backgammon } from "./Backgammon.js";

type AnyEngine =
  | Bridge
  | Backgammon
  | HeartsEngine
  | SpadesEngine
  | FortyFivesEngine
  | RummyEngine
  | SevenSixEngine;

function seatBot(engine: AnyEngine, difficulty: AIDifficulty, name: string) {
  const { gameType, targetScore } = engine.getState().config;
  if (!validBotLevel(gameType, targetScore, difficulty))
    throw new Error("Invalid bot difficulty");
  return createAIPlayer(difficulty, name, {
    auction120: engine instanceof FortyFivesEngine && targetScore === 120,
  });
}

export const TRICK_REVIEW_MS = 3500;
export const ROUND_REVIEW_MS = 5000;

export interface GameRoom {
  roomCode?: string;
  nextGameId?: string;
  rematchSeats?: number[];
  replaceAfter?: Record<number, number>;

  autoDeal?: boolean;
  trickReview?: TrickReview;
  engine: AnyEngine;
  gameType: GameType;
  aiPlayers: Map<number, AIPlayer>;
  playerSockets: Map<number, string>;
  socketSeats: Map<string, number>;
  participants: Map<number, string>;
}

export class GameService {
  private games = new Map<string, GameRoom>(); // in-memory cache
  private aiRuns = new Map<string, Promise<void>>();
  private loads = new Map<string, Promise<GameRoom | undefined>>();

  constructor(
    private store: Pick<
      GameStateStore,
      "save" | "load" | "remove"
    > = new GameStateStore(),
    private delay: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  // ── Persistence helpers ──

  /** Save current game state to Redis. */
  private async persist(gameId: string): Promise<void> {
    const room = this.games.get(gameId);
    if (!room) return;

    const data: SerializedGame = {
      gameId,
      gameType: room.gameType,
      roomCode: room.roomCode,
      nextGameId: room.nextGameId,
      rematchSeats: room.rematchSeats,
      replaceAfter: room.replaceAfter,
      engineData: room.engine.serialize(),
      trickReview: room.trickReview,
      autoDeal: room.autoDeal ?? false,
      aiSeats: Array.from(room.aiPlayers.entries()).map(([seat, ai]) => ({
        seat,
        difficulty: ai.difficulty,
        displayName: ai.displayName,
      })),
      participants: [...room.participants],
      playerMappings: Array.from(room.playerSockets.entries()).map(
        ([seat, socketId]) => {
          const state = room.engine.getState();
          const player = state.players[seat];
          return {
            seat,
            socketId,
            userId: player?.userId ?? null,
            displayName: player?.displayName ?? "Player",
            participantId: room.participants.get(seat),
          };
        },
      ),
    };

    await this.store.save(gameId, data);
  }

  /** Load a game from Redis into memory if not already cached. */
  private async ensureLoaded(gameId: string): Promise<GameRoom | undefined> {
    // Check memory cache first
    const cached = this.games.get(gameId);
    if (cached) return cached;

    // Reconnecting clients must share one restored engine instance.
    const existingLoad = this.loads.get(gameId);
    if (existingLoad) return existingLoad;
    const pending = this.store
      .load(gameId)
      .then((data) => (data ? this.restoreFromData(data) : undefined));
    this.loads.set(gameId, pending);
    try {
      return await pending;
    } finally {
      this.loads.delete(gameId);
    }
  }

  /** Reconstruct a GameRoom from serialized data. */
  private restoreFromData(data: SerializedGame): GameRoom {
    let engine: AnyEngine;
    switch (data.gameType) {
      case GameType.Bridge: engine=new Bridge(data.gameId); break;
      case GameType.Backgammon:
        engine = new Backgammon(data.gameId);
        break;
      case GameType.Hearts:
        engine = new HeartsEngine(data.gameId);
        break;
      case GameType.Spades:
        engine = new SpadesEngine(data.gameId);
        break;
      case GameType.FortyFives: {
        // The table size is part of the saved state, and the constructor
        // validates it, so it has to be read back before restoring.
        const saved = (data.engineData as { state?: { config?: GameConfig } })
          .state?.config;
        engine = new FortyFivesEngine(data.gameId, saved);
        break;
      }
      case GameType.Rummy:
        engine = new RummyEngine(data.gameId);
        break;
      case GameType.SevenSix:
        engine = new SevenSixEngine(data.gameId);
        break;
      default:
        throw new Error(`Unknown game type: ${data.gameType}`);
    }
    engine.restore(data.engineData);
    engine.setRoundPause(
      engine instanceof SevenSixEngine || engine instanceof FortyFivesEngine || engine instanceof Bridge,
    );

    const aiPlayers = new Map<number, AIPlayer>();
    for (const ai of data.aiSeats) {
      aiPlayers.set(ai.seat, seatBot(engine, ai.difficulty, ai.displayName));
    }

    const playerSockets = new Map<number, string>();
    const socketSeats = new Map<string, number>();
    for (const mapping of data.playerMappings) {
      engine.getState().players[mapping.seat].isConnected = false;
      playerSockets.set(mapping.seat, mapping.socketId);
      socketSeats.set(mapping.socketId, mapping.seat);
    }

    const room: GameRoom = {
      engine,
      gameType: data.gameType,
      roomCode: data.roomCode,
      nextGameId: data.nextGameId,
      rematchSeats: data.rematchSeats ?? [],
      replaceAfter: Object.fromEntries(
        [...playerSockets.keys()].map((seat) => [
          seat,
          data.replaceAfter?.[seat] ?? Date.now() + 30000,
        ]),
      ),
      trickReview: data.trickReview,
      autoDeal: data.autoDeal ?? false,
      aiPlayers,
      playerSockets,
      socketSeats,
      participants: new Map(
        data.participants ??
          data.playerMappings.map((mapping) => [
            mapping.seat,
            mapping.participantId ?? `legacy:${mapping.socketId}`,
          ]),
      ),
    };

    this.games.set(data.gameId, room);
    return room;
  }

  // ── Public API ──

  createGame(
    gameType: GameType,
    config?: Partial<GameConfig>,
    aiDifficulty?: AIDifficulty,
  ): string {
    const level = aiDifficulty ?? config?.aiDifficulty;
    if (level !== undefined && !validBotLevel(gameType, config?.targetScore ?? 0, level))
      throw new Error("Invalid bot difficulty");
    if (gameType === GameType.FortyFives && level !== undefined)
      config = { ...config, aiDifficulty: level };
    const gameId = uuidv4();

    let engine: AnyEngine;
    switch (gameType) {
      case GameType.Bridge: engine=new Bridge(gameId,config); break;
      case GameType.Backgammon:
        engine = new Backgammon(gameId,config);
        break;
      case GameType.Hearts:
        engine = new HeartsEngine(gameId, config);
        break;
      case GameType.Spades:
        engine = new SpadesEngine(gameId, config);
        break;
      case GameType.FortyFives:
        engine = new FortyFivesEngine(gameId, config);
        break;
      case GameType.Rummy:
        engine = new RummyEngine(gameId, config);
        break;
      case GameType.SevenSix:
        engine = new SevenSixEngine(gameId, config);
        break;
      default:
        throw new Error(`Unknown game type: ${gameType}`);
    }

    if(config?.tutorial===true) engine.getState().config.tutorial=true;
    engine.setRoundPause(engine instanceof SevenSixEngine || engine instanceof FortyFivesEngine || engine instanceof Bridge);
    const room: GameRoom = {
      engine,
      gameType,
      autoDeal: false,
      aiPlayers: new Map(),
      playerSockets: new Map(),
      socketSeats: new Map(),
      participants: new Map(),
    };

    this.games.set(gameId, room);
    return gameId;
  }

  async getRoom(gameId: string): Promise<GameRoom | undefined> {
    return this.ensureLoaded(gameId);
  }

  // Sync version for backward compatibility in socket handlers
  getRoomSync(gameId: string): GameRoom | undefined {
    return this.games.get(gameId);
  }

  async joinGame(
    gameId: string,
    socketId: string,
    displayName: string,
    userId?: string,
    participantId = userId ?? socketId,
    preferredSeat?: number,
  ): Promise<number> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");

    // Check if this socket is already in the game
    const existingSeat = room.socketSeats.get(socketId);
    if (existingSeat !== undefined) {
      room.engine.getState().players[existingSeat].isConnected = true;
      if (room.replaceAfter?.[existingSeat]) {
        delete room.replaceAfter[existingSeat];
        await this.persist(gameId);
      }
      return existingSeat;
    }

    // Check if this user is already in the game (reconnecting with new socket)
    if (participantId) {
      for (const [seat] of room.playerSockets) {
        const state = room.engine.getState();
        if (room.participants.get(seat) === participantId) {
          const oldSid = room.playerSockets.get(seat);
          if (oldSid) room.socketSeats.delete(oldSid);
          room.playerSockets.set(seat, socketId);
          room.socketSeats.set(socketId, seat);
          state.players[seat].isConnected = true;
          if (room.replaceAfter) delete room.replaceAfter[seat];
          await this.persist(gameId);
          return seat;
        }
      }
    }

    if (room.engine.getState().phase !== GamePhase.Waiting) {
      throw new Error(
        "This game has already started; only existing players can rejoin",
      );
    }

    // Find first seat not occupied by a human or bot.
    const maxSeats = room.engine.getState().config.maxPlayers;
    let seat = -1;
    for (let i = 0; i < maxSeats; i++) {
      if (
        (preferredSeat === undefined || preferredSeat === i) &&
        !room.playerSockets.has(i) &&
        !room.aiPlayers.has(i)
      ) {
        seat = i;
        break;
      }
    }
    if (seat === -1) throw new Error("Game is full");

    room.engine.setPlayer(seat, userId ?? null, displayName, false);
    room.playerSockets.set(seat, socketId);
    room.socketSeats.set(socketId, seat);
    room.participants.set(seat, participantId);

    await this.persist(gameId);
    return seat;
  }

  async fillWithAI(gameId: string, difficulty: AIDifficulty): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");

    const botNames = [
      "Dealer Danny",
      "Lucky Lucy",
      "Card Shark Sally",
      "Steady Steve",
      "Professor Pip",
      "The Oracle",
    ];
    let botIdx = 0;
    const { config } = room.engine.getState();
    if (!validBotLevel(room.gameType, config.targetScore, difficulty))
      throw new Error("Invalid bot difficulty");
    if (room.engine instanceof FortyFivesEngine && config.targetScore === 120)
      config.aiDifficulty = difficulty;
    const maxSeats = config.maxPlayers;

    for (let seat = 0; seat < maxSeats; seat++) {
      if (!room.playerSockets.has(seat)) {
        const name = botNames[botIdx++ % botNames.length];
        const ai = seatBot(room.engine, difficulty, name);
        room.aiPlayers.set(seat, ai);
        room.engine.setPlayer(seat, null, ai.displayName, true);
      }
    }

    await this.persist(gameId);
  }

  async startGame(gameId: string): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    room.engine.startGame();
    await this.persist(gameId);
  }

  async pause(gameId:string,seat:number,paused:boolean){
    const room=await this.ensureLoaded(gameId);
    if(!room || !room.playerSockets.has(seat) || typeof paused!=="boolean") throw Error("Join this table first.");
    const s=room.engine.getState();
    if(s.phase===GamePhase.GameOver)throw Error("Game is over.");
    if(paused=== (s.pausedBy!==undefined))return;
    s.pausedBy=paused?seat:undefined;
    await this.persist(gameId);
  }
  private assertNotReviewing(room: GameRoom): void {
    if(room.engine.getState().pausedBy!==undefined)throw Error("Resume the game first.");
    if (room.trickReview && room.trickReview.until > Date.now())
      throw new Error(
        "Please wait for the completed trick to finish displaying.",
      );
  }

  async dealNextRound(gameId: string, roundNumber: number): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    this.assertNotReviewing(room);
    if (
      !(
        room.engine instanceof SevenSixEngine || room.engine instanceof Bridge ||
        room.engine instanceof FortyFivesEngine
      )
    )
      throw new Error("This game does not support manual dealing");
    if (
      !Number.isInteger(roundNumber) ||
      room.engine.getState().roundNumber !== roundNumber
    )
      throw new Error(
        "This hand has already advanced. Wait for the table to update.",
      );
    room.engine.startNextRound();
    await this.persist(gameId);
  }

  async setAutoDeal(gameId: string, enabled: boolean): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    if (typeof enabled !== "boolean")
      throw new Error("Choose on or off for automatic dealing");
    if (
      !(
        room.engine instanceof SevenSixEngine || room.engine instanceof Bridge ||
        room.engine instanceof FortyFivesEngine
      )
    )
      throw new Error("This game does not support automatic dealing");
    room.autoDeal = enabled;
    await this.persist(gameId);
  }

  async playCard(
    gameId: string,
    seatIndex: number,
    card: Card,
  ): Promise<CompletedTrick | undefined> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    this.assertNotReviewing(room);
    if(room.engine instanceof Bridge){
      if(room.engine.controller()!==seatIndex)throw Error("Only the player in control may play.");
      seatIndex=room.engine.getState().currentPlayerSeat;
    }
    // Engines resolve synchronously. Preserve the final public table before
    // scoring/advancement, including the last card and round's trick totals.
    const views = room.engine
      .getState()
      .players.map((_, seat) =>
        structuredClone(room.engine.getVisibleState(seat)),
      );
    const eventCount = room.engine.getEvents().length;
    room.engine.playCard(seatIndex, card);
    const event = room.engine
      .getEvents()
      .slice(eventCount)
      .find((event) => event.type === GameEventType.TrickCompleted);
    let trick: CompletedTrick | undefined;
    if (event) {
      trick = {
        sequence: event.sequenceNum,
        roundNumber: views[0].roundNumber,
        trickNumber: views[0].trickNumber,
        winningSeat: event.seatIndex!,
        cards: structuredClone(event.payload.cards) as CompletedTrick["cards"],
        points: event.payload.points as number,
      };
      // The final card can move the high-trump bonus. Keep game totals
      // frozen until the recap, but publish the bonus with the trick win.
      const scored =
        room.engine instanceof FortyFivesEngine
          ? room.engine.getVisibleState(0)
          : undefined;
      for (const view of views) {
        if (scored?.roundNumber === view.roundNumber) {
          view.highTrumpSeat = scored.highTrumpSeat;
          view.highTrumpCard = scored.highTrumpCard;
        }
        view.phase = GamePhase.TrickResolution;
        view.currentTrick = trick.cards;
        view.currentPlayerSeat = trick.winningSeat;
        view.legalMoves = [];
        view.lastTrick = trick;
        if(view.bridge?.dummy===seatIndex)
          view.dummyHand=view.dummyHand?.filter(c=>c.rank!==card.rank||c.suit!==card.suit);
        view.players[seatIndex].cardCount--;
        view.players[trick.winningSeat].tricksWon++;
        if (view.mySeat === seatIndex)
          view.myHand = view.myHand.filter(
            (c) => c.rank !== card.rank || c.suit !== card.suit,
          );
      }
      room.trickReview = {
        until:
          Date.now() +
          (room.gameType === GameType.FortyFives &&
          room.engine.getState().config.targetScore === 120
            ? 2500
            : TRICK_REVIEW_MS),
        trick,
        views,
      };
    }
    await this.persist(gameId);
    return trick;
  }

  /** The same hold applies to human/bot last cards, new rounds, and game over. */
  async waitForTrickReview(gameId: string): Promise<boolean> {
    const room = await this.ensureLoaded(gameId);
    const review = room?.trickReview;
    if (!room || !review || review.until <= Date.now()) return false;
    await this.delay(Math.max(0, review.until - Date.now()));
    if (this.games.get(gameId) !== room || room.trickReview !== review)
      return false;
    review.until = 0;
    await this.persist(gameId);
    return true;
  }

  async passCards(
    gameId: string,
    seatIndex: number,
    cards: Card[],
  ): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    if (!(room.engine instanceof HeartsEngine))
      throw new Error("Not a Hearts game");
    this.assertNotReviewing(room);
    room.engine.passCards(seatIndex, cards);
    await this.persist(gameId);
  }

  async placeBid(
    gameId: string,
    seatIndex: number,
    bid: number,
  ): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    if (!(room.engine instanceof SpadesEngine))
      throw new Error("Not a Spades game");
    this.assertNotReviewing(room);
    room.engine.placeBid(seatIndex, bid);
    await this.persist(gameId);
  }

  async rummyDraw(
    gameId: string,
    seatIndex: number,
    source: "stock" | "discard",
  ): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    if (!(room.engine instanceof RummyEngine))
      throw new Error("Not a Rummy game");
    this.assertNotReviewing(room);
    room.engine.drawCard(seatIndex, source);
    await this.persist(gameId);
  }

  async rummyLayOff(
    gameId: string,
    seatIndex: number,
    card: Card,
    ownerSeat: number,
    meldIndex: number,
  ): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    if (!(room.engine instanceof RummyEngine))
      throw new Error("Not a Rummy game");
    this.assertNotReviewing(room);
    room.engine.layOff(seatIndex, card, ownerSeat, meldIndex);
    await this.persist(gameId);
  }

  async rummyLayMeld(
    gameId: string,
    seatIndex: number,
    cards: Card[],
  ): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    if (!(room.engine instanceof RummyEngine))
      throw new Error("Not a Rummy game");
    this.assertNotReviewing(room);
    room.engine.layMeld(seatIndex, cards);
    await this.persist(gameId);
  }

  async rummyDiscard(
    gameId: string,
    seatIndex: number,
    card: Card,
  ): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    if (!(room.engine instanceof RummyEngine))
      throw new Error("Not a Rummy game");
    this.assertNotReviewing(room);
    room.engine.discardCard(seatIndex, card);
    await this.persist(gameId);
  }

  /** A numeric bid in either family game: tricks in Seven-Six, points in 45s. */
  async placeFamilyBid(
    gameId: string,
    seatIndex: number,
    bid: number,
  ): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    if (
      !(
        room.engine instanceof SevenSixEngine || room.engine instanceof Bridge ||
        room.engine instanceof FortyFivesEngine
      )
    )
      throw new Error("This game does not take a numeric bid");
    this.assertNotReviewing(room);
    room.engine.placeBid(seatIndex, bid);
    await this.persist(gameId);
  }

  async keepCards(gameId: string, seat: number, cards: Card[], round: number) {
    const room = await this.ensureLoaded(gameId);
    if (!room || !(room.engine instanceof FortyFivesEngine))
      throw Error("No draw available.");
    this.assertNotReviewing(room);
    room.engine.keep(seat, cards, round);
    await this.persist(gameId);
  }

  async callTrump(
    gameId: string,
    seatIndex: number,
    suit: Suit | "pass",
  ): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    if (!(room.engine instanceof FortyFivesEngine))
      throw new Error("This game does not name a trump suit");
    this.assertNotReviewing(room);
    room.engine.callTrump(seatIndex, suit);
    await this.persist(gameId);
  }

  async getVisibleState(
    gameId: string,
    seatIndex: number,
  ): Promise<VisibleGameState> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    const live = room.engine.getVisibleState(seatIndex);
    if (room.engine instanceof FortyFivesEngine && live.legalMoves.length && live.phase === GamePhase.Playing)
      live.suggestedCard = fortyFivesPlayCard(live);
    if(live.gameType===GameType.Spades){
      live.dealerSeat=live.roundNumber%4; live.trumpSuit=Suit.Spades;
    }
    if(live.phase===GamePhase.GameOver)live.winnerSeat=room.engine.getWinnerSeat();
    const meta = {
      pausedBy: room.engine.getState().pausedBy,
      replaceAfter: room.replaceAfter ?? {},
      serverTime: Date.now(),
      rematchSeats: room.rematchSeats,
      nextGameId: room.nextGameId,
    };
    const review = room.trickReview;
    if (review && review.until > Date.now()) {
      const view = structuredClone(review.views[seatIndex]);
      view.players.forEach((player, seat) => {
        player.isConnected = live.players[seat].isConnected;
        player.isAI = live.players[seat].isAI;
        player.displayName = live.players[seat].displayName;
      });
      return { ...view, ...meta, guide:guideFor(view), autoDeal: room.autoDeal ?? false };
    }
    return {
      ...live,
      ...meta,
      guide: guideFor(live),
      lastTrick: review?.trick,
      autoDeal: room.autoDeal ?? false,
    };
  }

  async getPhase(gameId: string): Promise<GamePhase> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    return room.engine.getState().phase;
  }

  async getCurrentSeat(gameId: string): Promise<number> {
    const room = await this.ensureLoaded(gameId);
    if (!room) throw new Error("Game not found");
    return room.engine.getState().currentPlayerSeat;
  }

  async getSeatForSocket(
    gameId: string,
    socketId: string,
  ): Promise<number | undefined> {
    const room = await this.ensureLoaded(gameId);
    if (!room) return undefined;
    const seat = room.socketSeats.get(socketId);
    return seat !== undefined &&
      room.engine.getState().players[seat].isConnected
      ? seat
      : undefined;
  }

  handlePlayerDisconnect(gameId: string, socketId: string): number {
    const room = this.games.get(gameId);
    if (!room) return -1;
    const seat = room.socketSeats.get(socketId);
    if (seat === undefined) return -1;
    const player = room.engine.getState().players[seat];
    if (!player.isConnected) return -1;
    player.isConnected = false;
    (room.replaceAfter ??= {})[seat] = Date.now() + 30000;
    room.rematchSeats = room.rematchSeats?.filter((s) => s !== seat);
    this.persist(gameId).catch(() => {});
    return seat;
  }

  async replaceWithAI(gameId: string, seatIndex: number): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) return;

    const player = room.engine.getState().players[seatIndex];
    if (!Number.isInteger(seatIndex) || !player)
      throw new Error("Invalid seat");
    if (player.isAI) return;
    if (player.isConnected) throw new Error("Player is still connected");
    const ai = seatBot(
      room.engine,
      room.engine instanceof FortyFivesEngine && room.engine.getState().config.targetScore === 120
        ? room.engine.getState().config.aiDifficulty ?? AIDifficulty.Intermediate
        : AIDifficulty.Intermediate,
      player.displayName + " (AI)",
    );
    if (room.replaceAfter) delete room.replaceAfter[seatIndex];
    room.aiPlayers.set(seatIndex, ai);
    room.engine.setPlayer(seatIndex, null, ai.displayName, true);

    const oldSocketId = room.playerSockets.get(seatIndex);
    if (oldSocketId) room.socketSeats.delete(oldSocketId);
    room.playerSockets.delete(seatIndex);

    await this.persist(gameId);
  }

  async saveRoom(gameId: string) {
    await this.persist(gameId);
  }

  gamesForSocket(socketId: string) {
    return [...this.games].flatMap(([gameId, room]) => {
      const seat = room.socketSeats.get(socketId);
      return seat !== undefined &&
        room.engine.getState().players[seat].isConnected
        ? [{ gameId, seat }]
        : [];
    });
  }

  findGameBySocket(socketId: string): { gameId: string; seat: number } | null {
    for (const [gameId, room] of this.games) {
      const seat = room.socketSeats.get(socketId);
      if (seat !== undefined) return { gameId, seat };
    }
    return null;
  }

  getConnectedHumanCount(gameId: string): number {
    const room = this.games.get(gameId);
    if (!room) return 0;
    return [...room.playerSockets.keys()].filter(
      (seat) => room.engine.getState().players[seat].isConnected,
    ).length;
  }

  /** One scheduler per game, continuing across bidding and round boundaries. */
  executeAITurns(
    gameId: string,
    onCardPlayed?: (seatIndex: number, card: Card) => void | Promise<void>,
    onStateChanged?: () => void | Promise<void>,
  ): Promise<void> {
    const running = this.aiRuns.get(gameId);
    if (running) return running;
    const pending = this.runAIUntilHumanTurn(
      gameId,
      onCardPlayed,
      onStateChanged,
    ).finally(() => this.aiRuns.delete(gameId));
    this.aiRuns.set(gameId, pending);
    return pending;
  }

  private async runAIUntilHumanTurn(
    gameId: string,
    onCardPlayed?: (seatIndex: number, card: Card) => void | Promise<void>,
    onStateChanged?: () => void | Promise<void>,
  ): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) return;
    while (this.games.get(gameId) === room) {
      if (await this.waitForTrickReview(gameId)) await onStateChanged?.();
      if (this.games.get(gameId) !== room) return;
      if (room.engine.getState().pausedBy!==undefined) return;
      if (room.engine.getState().phase === GamePhase.RoundScoring) {
        const allBots = room.engine.getState().players.every((p) => p.isAI);
        if (!room.autoDeal && !allBots) return;
        const round = room.engine.getState().roundNumber;
        // Leave a readable score summary, and recheck the preference after waiting.
        await this.delay(ROUND_REVIEW_MS);
        if(room.engine.getState().pausedBy!==undefined)return;
        if (this.games.get(gameId) !== room) return;
        if (
          room.engine.getState().phase !== GamePhase.RoundScoring ||
          room.engine.getState().roundNumber !== round
        )
          continue;
        if (
          !room.autoDeal &&
          !room.engine.getState().players.every((p) => p.isAI)
        )
          return;
        room.engine.startNextRound();
        await this.persist(gameId);
        await onStateChanged?.();
      }
      const eventCount = room.engine.getEvents().length;
      await this.executeAIPhase(gameId, onCardPlayed, onStateChanged);
      if (
        room.engine.getEvents().length === eventCount ||
        room.engine.getState().phase === GamePhase.GameOver
      )
        return;
    }
  }

  private async pauseForAI(
    gameId: string,
    room: GameRoom,
    seat: number,
    ms: number,
  ): Promise<boolean> {
    const ai = room.aiPlayers.get(seat);
    const eventCount = room.engine.getEvents().length;
    await this.delay(ms);
    return (
      this.games.get(gameId) === room &&
      room.engine.getState().pausedBy===undefined &&
      room.aiPlayers.get(seat) === ai &&
      room.engine.getEvents().length === eventCount
    );
  }

  private async executeAIPhase(
    gameId: string,
    onCardPlayed?: (seatIndex: number, card: Card) => void | Promise<void>,
    onStateChanged?: () => void | Promise<void>,
  ): Promise<void> {
    const room = await this.ensureLoaded(gameId);
    if (!room) return;

    const state = room.engine.getState();

    if(state.pausedBy!==undefined)return;
    if(room.engine instanceof Bridge){
      const bridge=room.engine, seat=bridge.controller();
      if(!room.aiPlayers.has(seat)||![GamePhase.Bidding,GamePhase.Playing].includes(state.phase))return;
      if(!await this.pauseForAI(gameId,room,seat,650))return;
      const view=bridge.getVisibleState(seat);
      if(state.phase===GamePhase.Bidding){
        bridge.placeBid(seat,bridgeBid(view));
        await this.persist(gameId);
        await onStateChanged?.();
      } else {
        const card=bridgePlay(view);
        const from=state.currentPlayerSeat;
        await this.playCard(gameId,seat,card);
        await onCardPlayed?.(from,card);
      }
      return;
    }
    if (room.engine instanceof Backgammon) {
      const seat = state.currentPlayerSeat;
      const ai = room.aiPlayers.get(seat);
      if (!ai || state.phase !== GamePhase.Playing || !(await this.pauseForAI(gameId,room,seat,580))) return;
      room.engine.bot(ai.difficulty);
      await this.persist(gameId);
      await onStateChanged?.();
      return;
    }
    if (
      state.phase === GamePhase.Drawing &&
      room.engine instanceof FortyFivesEngine
    ) {
      const engine = room.engine;
      for (const [seat, ai] of room.aiPlayers) {
        const view = engine.getVisibleState(seat);
        if (!view.myHand.length || view.myKeep || view.phase !== GamePhase.Drawing) continue;
        if (!ai.chooseKeep) throw new Error("Missing Auction 45s strategy");
        engine.keep(seat, ai.chooseKeep(view), state.roundNumber);
      }
      await this.persist(gameId);
      await onStateChanged?.();
      return;
    }

    // ── Hearts: AI passing ──
    if (
      state.phase === GamePhase.Passing &&
      room.engine instanceof HeartsEngine
    ) {
      for (const [seat, ai] of room.aiPlayers) {
        if (!room.engine.hasPlayerPassed(seat)) {
          const visibleState = room.engine.getVisibleState(seat);
          const cards = ai.choosePassCards(visibleState, 3);
          if (!(await this.pauseForAI(gameId, room, seat, 300))) return;
          room.engine.passCards(seat, cards);
        }
      }
      await this.persist(gameId);
      return;
    }

    // ── Spades: AI bidding ──
    if (
      state.phase === GamePhase.Bidding &&
      room.engine instanceof SpadesEngine
    ) {
      let currentSeat = state.currentPlayerSeat;
      let ai = room.aiPlayers.get(currentSeat);

      while (ai && room.engine.getState().phase === GamePhase.Bidding) {
        const visibleState = room.engine.getVisibleState(currentSeat);
        const bid = ai.chooseBid(visibleState);
        if (!(await this.pauseForAI(gameId, room, currentSeat, 500))) return;
        room.engine.placeBid(currentSeat, typeof bid === "number" ? bid : 2);
        await this.persist(gameId);
        await onStateChanged?.();

        const newState = room.engine.getState();
        if (newState.phase !== GamePhase.Bidding) break;
        currentSeat = newState.currentPlayerSeat;
        ai = room.aiPlayers.get(currentSeat);
      }
      await this.persist(gameId);
      return;
    }

    // ── Seven-Six: AI bidding ──
    if (
      state.phase === GamePhase.Bidding &&
      room.engine instanceof SevenSixEngine
    ) {
      let currentSeat = state.currentPlayerSeat;
      let ai = room.aiPlayers.get(currentSeat);

      while (ai && room.engine.getState().phase === GamePhase.Bidding) {
        const ssEngine = room.engine as SevenSixEngine;
        // The bot at this seat bids, at its own level: the difficulty a
        // player chose used to reach the cards but never the bidding.
        const legalBids = ssEngine.getLegalBids(currentSeat);
        const chosen = ai.chooseBid(ssEngine.getVisibleState(currentSeat));
        const bid =
          typeof chosen === "number" && legalBids.includes(chosen)
            ? chosen
            : legalBids[0];
        if (!(await this.pauseForAI(gameId, room, currentSeat, 500))) return;
        ssEngine.placeBid(currentSeat, bid);
        await this.persist(gameId);
        await onStateChanged?.();

        const newState = ssEngine.getState();
        if (newState.phase !== GamePhase.Bidding) break;
        currentSeat = newState.currentPlayerSeat;
        ai = room.aiPlayers.get(currentSeat);
      }
      await this.persist(gameId);
      return;
    }

    // ── Forty-Fives: AI bidding, then naming trump ──
    if (
      state.phase === GamePhase.Bidding &&
      room.engine instanceof FortyFivesEngine
    ) {
      const engine = room.engine;
      let currentSeat = state.currentPlayerSeat;
      let ai = room.aiPlayers.get(currentSeat);

      while (ai && engine.getState().phase === GamePhase.Bidding) {
        const visible = engine.getVisibleState(currentSeat);
        if (!(await this.pauseForAI(gameId, room, currentSeat, 500))) return;
        if (engine.getLegalTrumpCalls(currentSeat).length) {
          // This seat won the auction and now names trump, at its own level.
          engine.callTrump(currentSeat, ai.chooseTrump(visible));
        } else {
          const legal = engine.getLegalBids(currentSeat);
          const chosen = ai.chooseBid(visible);
          const bid = chosen === "pass" ? -1 : chosen;
          engine.placeBid(currentSeat, legal.includes(bid) ? bid : legal[0]);
        }
        await this.persist(gameId);
        await onStateChanged?.();

        const newState = engine.getState();
        if (newState.phase !== GamePhase.Bidding) break;
        currentSeat = newState.currentPlayerSeat;
        ai = room.aiPlayers.get(currentSeat);
      }
      await this.persist(gameId);
      return;
    }

    // ── Rummy: AI draw/meld/discard ──
    if (
      state.phase === GamePhase.Playing &&
      room.engine instanceof RummyEngine
    ) {
      let currentSeat = state.currentPlayerSeat;
      let ai = room.aiPlayers.get(currentSeat);

      while (ai && room.engine.getState().phase === GamePhase.Playing) {
        const rummyEngine = room.engine as RummyEngine;
        // Going out or exhausting the stock can deal a new hand immediately.
        // End this turn even when the next hand is already in Playing.
        const round = rummyEngine.getState().roundNumber;
        const changedHand = () =>
          rummyEngine.getState().roundNumber !== round ||
          rummyEngine.getState().phase !== GamePhase.Playing;
        const visibleState = rummyEngine.getVisibleState(currentSeat);

        // Draw
        if (rummyEngine.getRummyPhase() === "draw") {
          const source = chooseDrawSource(visibleState);
          if (!await this.pauseForAI(gameId,room,currentSeat,800)) return;
          rummyEngine.drawCard(currentSeat, source);
          await this.persist(gameId);
        }

        if (changedHand()) break;

        // Lay melds
        const hand = rummyEngine.getState().players[currentSeat].hand;
        const melds = findMelds(hand);
        for (const meld of melds) {
          try {
            if (!await this.pauseForAI(gameId,room,currentSeat,500)) return;
            rummyEngine.layMeld(currentSeat, meld);
            await this.persist(gameId);
            if (changedHand()) break;
          } catch {
            // Meld may fail if cards overlap between melds — skip
          }
        }

        if (changedHand()) break;

        // Lay off whatever fits a meld on the table. This is how a hand of
        // one or two cards goes out; a bounded loop, since each pass
        // shortens the hand.
        for (let guard = 0; guard < 20; guard++) {
          const fit = rummyEngine.getLegalLayOffs(currentSeat)[0];
          if (!fit) break;
          if (!await this.pauseForAI(gameId,room,currentSeat,400)) return;
          rummyEngine.layOff(
            currentSeat,
            fit.card,
            fit.ownerSeat,
            fit.meldIndex,
          );
          await this.persist(gameId);
          if (changedHand()) break;
        }

        if (changedHand()) break;

        // Discard (if hand is not empty — could be empty if last meld cleared it)
        if (rummyEngine.getState().players[currentSeat].hand.length > 0) {
          const updatedState = rummyEngine.getVisibleState(currentSeat);
          const discard = ai.chooseCard(updatedState);
          if (!await this.pauseForAI(gameId,room,currentSeat,1000)) return;
          rummyEngine.discardCard(currentSeat, discard);
          await this.persist(gameId);
        }

        if (changedHand()) break;

        currentSeat = rummyEngine.getState().currentPlayerSeat;
        ai = room.aiPlayers.get(currentSeat);
      }
      return;
    }

    // ── All games: AI card plays ──
    if (state.phase !== GamePhase.Playing) return;

    let currentSeat = state.currentPlayerSeat;
    let ai = room.aiPlayers.get(currentSeat);

    while (ai && room.engine.getState().phase === GamePhase.Playing) {
      const visibleState = room.engine.getVisibleState(currentSeat);
      const card = ai.chooseCard(
        visibleState,
        room.engine instanceof FortyFivesEngine
          ? room.engine.getBotDiscards(currentSeat)
          : undefined,
      );

      if (
        !(await this.pauseForAI(
          gameId,
          room,
          currentSeat,
          room.gameType === GameType.FortyFives || room.gameType === GameType.SevenSix
            ? 650 + Math.random() * 250
            : 1500 + Math.random() * 1000,
        ))
      )
        return;
      await this.playCard(gameId, currentSeat, card);
      await onCardPlayed?.(currentSeat, card);
      if (await this.waitForTrickReview(gameId)) await onStateChanged?.();
      if (this.games.get(gameId) !== room) return;

      const newState = room.engine.getState();
      if (newState.phase !== GamePhase.Playing) break;

      currentSeat = newState.currentPlayerSeat;
      ai = room.aiPlayers.get(currentSeat);
    }
  }

  async removeGame(gameId: string): Promise<void> {
    this.games.delete(gameId);
    await this.store.remove(gameId);
  }
}
