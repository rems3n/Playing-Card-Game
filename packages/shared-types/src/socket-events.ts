import type {
  AIDifficulty,
  Card,
  GameConfig,
  GameType,
  RatingChange,
  VisibleGameState,
} from "./game.js";
import type { MediaCredentials, MediaErrorCode } from "./media.js";
import type { InviteChannel } from "./invite.js";

// ── Waiting room types ──

export interface WaitingRoomPlayer {
  connected?: boolean;
  displayName: string;
  avatarUrl: string | null;
  isHost: boolean;
  /** Set by the player themselves. The host cannot start until all are ready. */
  ready: boolean;
  seatIndex: number;
}

export interface WaitingRoomState {
  roomId: string;
  gameType: GameType;
  host: string; // display name
  mySeat?: number; // personalized by the server; display names are not identities
  players: WaitingRoomPlayer[];
  maxPlayers: number;
  fillWithAI: boolean;
  config?: Partial<GameConfig>;
}

// ── Client → Server events ──

export interface TableMessage {
  gameId: string;
  id: string;
  seatIndex: number;
  displayName: string;
  text: string;
  timestamp: number;
  seconds?: number;
}
export interface ClientToServerEvents {
  "room:swap": (data: { roomId: string; from: number; to: number }) => void;
  "game:rematch": (data: { gameId: string; ready: boolean }) => void;
  "chat:history": (
    data: { gameId: string },
    reply: (messages: TableMessage[]) => void,
  ) => void;
  "chat:voice": (
    data: { gameId: string; id: string },
    reply: (audio: ArrayBuffer | null) => void,
  ) => void;
  "chat:send": (
    data: { gameId: string; text?: string; audio?: ArrayBuffer },
    reply: (error: string | null) => void,
  ) => void;
  "game:keep": (data: {
    gameId: string;
    roundNumber: number;
    cards: Card[];
  }) => void;
  "game:pause": (data: {gameId:string; paused:boolean}) => void;
  "game:ask": (data:{gameId:string; question:string; cards?:string[]}) => void;
  "game:join": (data: { gameId: string }) => void;
  "game:leave": (data: { gameId: string }) => void;
  "game:board": (data: {gameId: string; action: import("./game.js").BoardAction}) => void;
  "game:play_card": (data: { gameId: string; card: Card }) => void;
  "game:bid": (data: { gameId: string; bid: number | "pass" }) => void;
  "game:deal_next": (data: { gameId: string; roundNumber: number }) => void;
  "game:set_auto_deal": (data: { gameId: string; enabled: boolean }) => void;
  "game:pass_cards": (data: { gameId: string; cards: Card[] }) => void;
  /** Rummy: lay one card off on a meld already on the table. */
  "game:lay_off": (data: {
    gameId: string;
    card: Card;
    ownerSeat: number;
    meldIndex: number;
  }) => void;
  "game:call_trump": (data: { gameId: string; suit: string | "pass" }) => void;
  "game:go_alone": (data: { gameId: string }) => void;
  "game:draw_card": (data: {
    gameId: string;
    source: "stock" | "discard";
  }) => void;
  "game:lay_meld": (data: { gameId: string; cards: Card[] }) => void;
  "game:discard": (data: { gameId: string; card: Card }) => void;
  "game:replace_with_ai": (data: { gameId: string; seatIndex: number }) => void;
  "game:end": (data: { gameId: string }) => void;

  /** Ask for call credentials for a table this socket already holds a seat at. */
  "media:token": (data: { gameId: string }) => void;

  "matchmaking:join": (data: {
    gameType: GameType;
    config?: Partial<GameConfig>;
  }) => void;
  "matchmaking:cancel": () => void;
  "matchmaking:accept": (data: { matchId: string }) => void;
  "matchmaking:decline": (data: { matchId: string }) => void;

  "lobby:create_game": (data: {
    gameType: GameType;
    config?: Partial<GameConfig>;
    aiDifficulty?: AIDifficulty;
    fillWithAI?: boolean;
  }) => void;

  // Waiting room
  "room:create": (data: {
    gameType: GameType;
    config?: Partial<GameConfig>;
  }) => void;
  "room:join": (data: { roomId: string }) => void;
  "room:leave": (data: { roomId: string }) => void;
  "room:start": (data: { roomId: string }) => void;
  "room:set_ready": (data: { roomId: string; ready: boolean }) => void;
  /** Host only: free a seat held by someone who has stepped away. */
  "room:remove_player": (data: { roomId: string; seatIndex: number }) => void;
  /** Ask the server to send an invitation. Refused unless a sender is set up. */
  "room:send_invite": (data: {
    roomId: string;
    channel: InviteChannel;
    to: string;
  }) => void;

  "invite:send": (data: {
    toUserId: string;
    gameType: GameType;
    config?: Partial<GameConfig>;
  }) => void;
  "invite:respond": (data: { invitationId: string; accept: boolean }) => void;

  "chat:message": (data: { gameId: string; text: string }) => void;
}

// ── Server → Client events ──

export interface ServerToClientEvents {
  "game:answer": (data:{gameId:string; answer:string})=>void;
  "game:state": (state: VisibleGameState) => void;
  "game:card_played": (data: {
    seatIndex: number;
    card: Card;
    nextSeat: number;
  }) => void;
  "game:trick_complete": (data: {
    winningSeat: number;
    cards: Array<{ seatIndex: number; card: Card }>;
    points: number;
  }) => void;
  "game:round_end": (data: {
    roundScores: number[];
    totalScores: number[];
  }) => void;
  "game:phase_change": (data: {
    phase: string;
    data?: Record<string, unknown>;
  }) => void;
  "game:over": (data: {
    gameId?: string;
    saved?: boolean;
    finalScores: number[];
    winnerSeat: number;
    ratingChanges?: RatingChange[];
  }) => void;
  "game:player_reconnected": (data: { seatIndex: number }) => void;
  "game:player_disconnected": (data: {
    seatIndex: number;
    timeoutSeconds: number;
  }) => void;
  "game:error": (data: { code: string; message: string }) => void;

  "matchmaking:found": (data: {
    gameId: string;
    opponents: Array<{ displayName: string; seatIndex: number }>;
  }) => void;
  "matchmaking:waiting": (data: { position: number }) => void;
  "matchmaking:proposed": (data: {
    matchId: string;
    gameType: GameType;
    players: Array<{ displayName: string }>;
    expiresIn: number;
  }) => void;
  "matchmaking:accepted": (data: {
    matchId: string;
    acceptedCount: number;
    totalCount: number;
  }) => void;
  "matchmaking:declined": (data: { matchId: string; reason: string }) => void;

  "lobby:game_created": (data: { gameId: string }) => void;

  // Waiting room
  "room:created": (data: { roomId: string }) => void;
  "room:update": (state: WaitingRoomState) => void;
  "room:started": (data: { gameId: string }) => void;
  "room:error": (data: { message: string }) => void;
  "room:invite_sent": (data: { channel: InviteChannel; to: string }) => void;

  "invite:received": (data: {
    invitationId: string;
    fromDisplayName: string;
    gameType: GameType;
  }) => void;

  "chat:message": (data: TableMessage) => void;

  "presence:update": (data: { userId: string; online: boolean }) => void;

  "media:credentials": (credentials: MediaCredentials) => void;
  "media:error": (data: { code: MediaErrorCode; message: string }) => void;
}
