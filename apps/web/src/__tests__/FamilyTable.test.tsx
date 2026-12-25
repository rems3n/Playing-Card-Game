import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  GamePhase,
  GameType,
  Suit,
  type VisibleGameState,
} from "@card-game/shared-types";
import { useGameStore } from "@card-game/shared-store";
import { GameBoard } from "../components/game/GameBoard";
const transport = vi.hoisted(() => {
  const handlers = new Map<string, Set<(value: any) => void>>();
  return {
    handlers,
    connected: true,
    timeout() {
      return this;
    },
    emit: vi.fn(),
    on: (event: string, callback: (value: any) => void) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(callback);
    },
    off: (event: string, callback: (value: any) => void) => {
      handlers.get(event)?.delete(callback);
    },
  };
});
vi.mock("@/hooks/useSocket", () => ({ useSocket: () => transport }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../components/ConnectionProvider", () => ({
  useConnection: () => ({ connected: true }),
}));
vi.mock("../components/game/ChatPanel", () => ({ ChatPanel: () => null }));
vi.mock("../components/game/RummyBoard", () => ({ RummyBoard: () => null }));
// The table asks the server whether calls exist; in tests they do not.
const mediaEnabled = vi.hoisted(() => ({ value: false }));
vi.mock("@/hooks/useMedia", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useMedia")>()),
  useMediaConfig: () => ({
    enabled: mediaEnabled.value,
    provider: mediaEnabled.value ? "test" : "none",
  }),
}));
const card = { rank: 14, suit: Suit.Spades };
function initial(): VisibleGameState {
  return {
    gameId: "test-game",
    gameType: GameType.SevenSix,
    phase: GamePhase.Playing,
    config: { gameType: GameType.SevenSix, maxPlayers: 4, targetScore: 0 },
    mySeat: 0,
    currentPlayerSeat: 0,
    leadSeat: 1,
    roundNumber: 0,
    trickNumber: 0,
    heartsBroken: false,
    myHand: [card],
    legalMoves: [card],
    trumpSuit: Suit.Spades,
    scores: [20, 10, 10, 0],
    roundScores: [0, 0, 0, 0],
    bids: [1, 0, 0, 0],
    currentTrick: [1, 2, 3].map((seatIndex) => ({
      seatIndex,
      card: { rank: seatIndex + 2, suit: Suit.Spades },
    })),
    players: [0, 1, 2, 3].map((seatIndex) => ({
      seatIndex,
      displayName: `Player ${seatIndex}`,
      cardCount: seatIndex === 0 ? 1 : 0,
      tricksWon: 0,
      score: 0,
      isAI: seatIndex !== 0,
      isConnected: true,
    })),
  };
}
function receive(state: VisibleGameState) {
  act(() => transport.handlers.get("game:state")?.forEach((fn) => fn(state)));
}
beforeEach(() => {
  transport.handlers.clear();
  transport.emit.mockClear();
  useGameStore.getState().reset();
  useGameStore.getState().setGameId("test-game");
  useGameStore.getState().setGameState(initial());
});
describe("family table interactions", () => {
  it("selects then plays once and disables repeated submissions until confirmed", () => {
    render(<GameBoard />);
    transport.emit.mockClear(); // Initial chat history request is separate from moves.
    fireEvent.click(
      screen.getByRole("button", { name: "Ace of Spades, trump" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Play Ace of Spades" }));
    fireEvent.click(screen.getByRole("button", { name: "Sending…" }));
    expect(transport.emit).toHaveBeenCalledExactlyOnceWith("game:play_card", {
      gameId: "test-game",
      card,
    });
  });
  it("shows every card, winning card/player, and updated trick count; keeps last trick after the next round", () => {
    render(<GameBoard />);
    const review = initial();
    review.phase = GamePhase.TrickResolution;
    review.myHand = [];
    review.legalMoves = [];
    review.currentTrick.push({ seatIndex: 0, card });
    review.players[0].tricksWon = 1;
    review.players[0].cardCount = 0;
    review.lastTrick = {
      sequence: 10,
      roundNumber: 0,
      trickNumber: 0,
      winningSeat: 0,
      cards: review.currentTrick,
      points: 1,
    };
    receive(review);
    expect(
      screen.getByRole("group", { name: "Cards played in this trick" })
        .children,
    ).toHaveLength(4);
    expect(
      screen.getByRole("img", { name: /You, Ace of Spades, winning card/ }),
    ).toBeTruthy();
    expect(screen.getByText("You win this trick")).toBeTruthy();
    expect(screen.getByText("1/1 · 20 pts")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Play / })).toBeNull();
    expect(
      screen.getByLabelText(
        /You, Ace of Spades, winning card, 1 trick, bid 1, 20 points/,
      ),
    ).toBeTruthy();
    const next = initial();
    next.roundNumber = 1;
    next.lastTrick = review.lastTrick;
    next.currentTrick = [];
    receive(next);
    fireEvent.click(screen.getByRole("button", { name: "Last trick" }));
    const dialog = screen.getByRole("dialog", { name: "Last trick" });
    expect(within(dialog).getByText("Hand 1 · Trick 1")).toBeTruthy();
    expect(
      within(dialog).getByLabelText("Ace of Spades, winning card"),
    ).toBeTruthy();
    expect(within(dialog).getByRole("group").children).toHaveLength(4);
  });
  it("labels opponent tricks separately from points and renders a pass as a word", () => {
    const state = initial();
    state.gameType = GameType.FortyFives;
    state.players[1].tricksWon = 3;
    state.bids = [null, -1, null, null];
    useGameStore.getState().setGameState(state);
    render(<GameBoard />);
    expect(
      screen.getByLabelText("Player 1: 3 tricks, 10 points").textContent,
    ).toContain("3 tricks");
    expect(screen.getByRole("cell", { name: "Pass" })).toBeTruthy();
    expect(screen.queryByText("-1")).toBeNull();
  });
  it("keeps a pending play locked on unrelated updates and clears it on the next trick", () => {
    render(<GameBoard />);
    fireEvent.click(
      screen.getByRole("button", { name: "Ace of Spades, trump" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Play Ace of Spades" }));
    receive({ ...initial(), autoDeal: true });
    expect(
      screen.getByRole("button", { name: "Sending…" }).hasAttribute("disabled"),
    ).toBe(true);
    receive({ ...initial(), trickNumber: 1 });
    expect(screen.queryByRole("button", { name: "Sending…" })).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Ace of Spades, trump" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
  });
  it("shows tied scores and lets each player vote for a rematch", () => {
    useGameStore
      .getState()
      .setGameState({
        ...initial(),
        phase: GamePhase.GameOver,
        roundNumber: 12,
        scores: [80, 80, 60, 50],
      });
    render(<GameBoard />);
    expect(screen.getByText("Tie at 80 points")).toBeTruthy();
    transport.emit.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Play again/ }));
    expect(transport.emit).toHaveBeenCalledExactlyOnceWith("game:rematch", {
      gameId: "test-game",
      ready: true,
    });
  });
  it("ignores delayed state from a different game", () => {
    render(<GameBoard />);
    receive({ ...initial(), gameId: "old-game", scores: [999, 999, 999, 999] });
    expect(screen.queryByText("999")).toBeNull();
    expect(useGameStore.getState().gameState!.gameId).toBe("test-game");
  });
});

describe("Hearts passing", () => {
  function hearts(): VisibleGameState {
    const state = initial();
    state.gameType = GameType.Hearts;
    state.config = {
      gameType: GameType.Hearts,
      maxPlayers: 4,
      targetScore: 100,
    };
    state.phase = GamePhase.Passing;
    state.passDirection = "left" as VisibleGameState["passDirection"];
    state.trumpSuit = undefined;
    state.currentTrick = [];
    state.legalMoves = [];
    state.bids = undefined;
    state.myHand = [
      { rank: 2, suit: Suit.Clubs },
      { rank: 12, suit: Suit.Spades },
      { rank: 14, suit: Suit.Hearts },
      { rank: 10, suit: Suit.Diamonds },
    ];
    state.players.forEach((p) => (p.cardCount = 4));
    return state;
  }

  it("lets the player pick exactly three cards and pass them once", () => {
    useGameStore.getState().setGameState(hearts());
    render(<GameBoard />);
    expect(screen.getByText("Choose 3 cards to pass")).toBeTruthy();
    const pass = screen.getByRole("button", { name: "Pass these 3 cards" });
    expect((pass as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "2 of clubs" }));
    fireEvent.click(screen.getByRole("button", { name: "Q of spades" }));
    fireEvent.click(screen.getByRole("button", { name: "A of hearts" }));
    // A fourth pick is refused; the choice must be changed, not extended.
    fireEvent.click(screen.getByRole("button", { name: "10 of diamonds" }));
    expect(screen.getByText(/3 of 3 chosen/).textContent).not.toContain(
      "10 of diamonds",
    );
    // Tapping a chosen card un-chooses it.
    fireEvent.click(screen.getByRole("button", { name: "A of hearts" }));
    expect(screen.getByText(/2 of 3 chosen/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "10 of diamonds" }));
    expect((pass as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(pass);
    fireEvent.click(pass);
    expect(transport.emit).toHaveBeenCalledExactlyOnceWith("game:pass_cards", {
      gameId: "test-game",
      cards: [
        { rank: 2, suit: Suit.Clubs },
        { rank: 12, suit: Suit.Spades },
        { rank: 10, suit: Suit.Diamonds },
      ],
    });
  });

  it("says so once the pass is in, and keeps the hand visible", () => {
    const state = hearts();
    state.passed = true;
    useGameStore.getState().setGameState(state);
    render(<GameBoard />);
    expect(screen.getByText("Waiting for the others to pass")).toBeTruthy();
    expect(screen.getByText(/Your pass is in/)).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Pass these 3 cards" }),
    ).toBeNull();
    expect(
      screen.getAllByRole("button", {
        name: /of (clubs|spades|hearts|diamonds)$/,
      }),
    ).toHaveLength(4);
  });

  it("names the game and shows whether hearts are broken", () => {
    const state = hearts();
    state.phase = GamePhase.Playing;
    state.heartsBroken = false;
    state.legalMoves = [state.myHand[0]];
    useGameStore.getState().setGameState(state);
    render(<GameBoard />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Hearts",
    );
    expect(screen.getByText(/Hearts not yet broken/)).toBeTruthy();
  });
});

describe("trump and next-hand controls", () => {
  it("shows the actual trump card separately from playable cards", () => {
    const state = initial();
    state.trumpCard = { rank: 12, suit: Suit.Spades };
    useGameStore.getState().setGameState(state);
    render(<GameBoard />);
    const trump = screen.getByRole("region", { name: "Trump for this hand" });
    expect(trump.querySelector(".ca-face")?.textContent).toContain("Q");
    expect(trump.textContent).toContain("Spades");
    expect(
      within(trump).getByRole("img", { name: "Trump card: Queen of Spades" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Scores/ }));
    expect(screen.getByRole("dialog").textContent).toContain(
      "No player can hold it",
    );
    expect(
      screen.queryByRole("button", { name: "Queen of Spades" }),
    ).toBeNull();
  });
  it("describes 45s trump by the auction, never by a turned-up card", () => {
    const state = initial();
    state.gameType = GameType.FortyFives;
    state.trumpSuit = Suit.Hearts;
    state.declarerSeat = 1;
    state.contract = 25;
    state.trumpCard = undefined;
    useGameStore.getState().setGameState(state);
    render(<GameBoard />);
    const trump = screen.getByRole("region", { name: "Trump for this hand" });
    expect(trump.textContent).toContain("Player 1 won the auction at 25");
    expect(trump.textContent).not.toMatch(/turned-up/i);
    expect(trump.textContent).not.toMatch(/bidding round/i);
    // No card is turned up in 45s, so nothing should be shown as one.
    expect(within(trump).queryByRole("img")).toBeNull();
  });
  it("labels the 45s header Bidding until the auction produces a declarer", () => {
    const state = initial();
    state.gameType = GameType.FortyFives;
    state.phase = GamePhase.Bidding;
    state.trumpSuit = undefined;
    state.legalBids = [15, 20, 25, 30, -1];
    useGameStore.getState().setGameState(state);
    render(<GameBoard />);
    expect(screen.getByText(/Round 1/).textContent).toContain("Bidding");
    expect(screen.getByText(/Round 1/).textContent).not.toContain(
      "Choosing trump",
    );
  });
  it("shows hand scores and requires an explicit deal without duplicate submissions", () => {
    const state = initial();
    state.phase = GamePhase.RoundScoring;
    state.roundScores = [11, 0, 10, 0];
    state.myHand = [];
    state.autoDeal = false;
    useGameStore.getState().setGameState(state);
    render(<GameBoard />);
    expect(transport.emit).toHaveBeenCalledWith(
      "chat:history",
      { gameId: "test-game" },
      expect.any(Function),
    );
    transport.emit.mockClear();
    expect(
      screen.getByRole("region", { name: "Hand results" }).textContent,
    ).toContain("You made your bid · +11");
    expect(screen.queryByRole("button", { name: "Play card" })).toBeNull();
    expect(transport.emit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Deal next hand" }));
    fireEvent.click(screen.getByRole("button", { name: "Dealing…" }));
    expect(transport.emit).toHaveBeenCalledExactlyOnceWith("game:deal_next", {
      gameId: "test-game",
      roundNumber: 0,
    });
  });
  it("can toggle auto-deal on and off during play", () => {
    render(<GameBoard />);
    fireEvent.click(screen.getByRole("button", { name: /Table menu/ }));
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Automatically deal/ }),
    );
    expect(transport.emit).toHaveBeenLastCalledWith("game:set_auto_deal", {
      gameId: "test-game",
      enabled: true,
    });
    receive({ ...initial(), autoDeal: true });
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("checkbox"));
    expect(transport.emit).toHaveBeenLastCalledWith("game:set_auto_deal", {
      gameId: "test-game",
      enabled: false,
    });
  });
});

describe("compact table menu", () => {
  it("opens scores and auto-deal settings and returns to the game", () => {
    render(<GameBoard />);
    fireEvent.click(
      screen.getByRole("button", { name: "Table menu: scores and settings" }),
    );
    const dialog = screen.getByRole("dialog", { name: /^Table$/ });
    expect(
      within(dialog).getByRole("heading", { name: "Scoreboard" }),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("checkbox"));
    expect(transport.emit).toHaveBeenLastCalledWith("game:set_auto_deal", {
      gameId: "test-game",
      enabled: true,
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Back to game" }),
    );
    expect(screen.queryByRole("dialog", { name: /^Table$/ })).toBeNull();
  });
  it("offers the call from the table itself, not only from the menu", async () => {
    const user = userEvent.setup();
    mediaEnabled.value = true;
    render(<GameBoard />);
    // A phone never draws the call panel until it is opened, so the entry has
    // to be on the table or nobody finds it.
    const call = screen.getByRole("button", { name: "Video and audio call" });
    expect(call.getAttribute("aria-expanded")).toBe("false");
    await user.click(call);
    expect(call.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("dialog", {name: "Video & audio"})).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    cleanup();
    mediaEnabled.value = false;
    render(<GameBoard />);
    expect(screen.queryByRole("button", { name: /Video and audio call/i })).toBeNull();
    mediaEnabled.value = false;
  });
  it("offers a call from the table menu only where the server has one", async () => {
    const user = userEvent.setup();
    mediaEnabled.value = false;
    render(<GameBoard />);
    await user.click(screen.getByRole("button", { name: /Table menu/i }));
    expect(screen.queryByRole("button", { name: /^Video & audio call$/ })).toBeNull();
    expect(screen.queryByLabelText("Video and audio call")).toBeNull();

    cleanup();
    mediaEnabled.value = true;
    render(<GameBoard />);
    await user.click(screen.getByRole("button", { name: /Table menu/i }));
    const menu = screen.getByRole("dialog");
    expect(within(menu).getByRole("button", { name: /^Video & audio call$/ })).toBeTruthy();
    expect(screen.getByLabelText("Video and audio call")).toBeTruthy();
    mediaEnabled.value = false;
  });
});

describe("Auction 45s on a phone", () => {
  function showTable(changes: Partial<VisibleGameState> = {}) {
    useGameStore.getState().setGameState({
      ...initial(),
      gameType: GameType.FortyFives,
      config: {
        gameType: GameType.FortyFives,
        maxPlayers: 4,
        targetScore: 120,
      },
      ...changes,
    });
    const view = render(<GameBoard />);
    transport.emit.mockClear();
    return view;
  }

  it("defaults to no markers and only marks the server suggestion when enabled", () => {
    const low = {rank:10, suit:Suit.Spades};
    showTable({myHand:[card,low], legalMoves:[card,low], suggestedCard:low});
    expect(document.querySelector(".ca-gold")).toBeNull();
    fireEvent.click(screen.getByRole("button", {name:"Table menu"}));
    const toggle = screen.getByLabelText(/Show suggested play/);
    fireEvent.click(toggle);
    expect(document.querySelectorAll(".ca-gold")).toHaveLength(1);
    expect(document.querySelector(".ca-gold")?.parentElement?.getAttribute("aria-label")).toContain("10 of Spades");
    fireEvent.click(toggle);
  });
  it("keeps the playable hand available while chat is docked", () => {
    showTable();
    fireEvent.click(screen.getByRole("button", {name:"Chat"}));
    expect(document.querySelector(".ca-chat-slot .ca-log")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Ace of Spades, trump"}));
    expect(screen.getByRole("button",{name:"Play Ace of Spades"})).toBeTruthy();
  });
  it("names the actual solo winner and shows per-player results", () => {
    const players = initial().players.slice(0,3);
    showTable({players, phase: GamePhase.GameOver, winnerSeat:2, scores:[45,125,120],
      auctionStats:players.map(()=>({tricks:13, high:2, contracts:6, made:4}))});
    expect(screen.getByRole("heading",{name:/2 won/})).toBeTruthy();
    expect(screen.getAllByText("4/6")).toHaveLength(3);
  });

  function sixSeats(): Partial<VisibleGameState> {
    return {
      config: { gameType: GameType.FortyFives, maxPlayers: 6, teamCount: 3, targetScore: 120 },
      mySeat: 5,
      players: Array.from({ length: 6 }, (_, seatIndex) => ({
        ...initial().players[0], seatIndex, displayName: "Guest " + (seatIndex + 1),
        tricksWon: [0, 1, 1, 2, 0, 1][seatIndex],
      })),
      scores: [10, 20, 30, 10, 20, 30],
      roundScores: [10, 5, 15, 10, 5, 15],
      highTrumpSeat: 2,
      currentTrick: [],
      declarerSeat: 2, contract: 15,
    };
  }

  it("shows all three scores and groups opposite seats, including the high trump bonus", () => {
    showTable(sixSeats());
    fireEvent.click(screen.getByRole("button", {
      name: /Scores, Us C hand 15 game 30, A hand 10 game 10, B hand 5 game 20/,
    }));
    const groups = screen.getByRole("dialog").querySelectorAll("tbody");
    expect(groups).toHaveLength(3);
    expect(groups[0].textContent).toMatch(/Us C.*Guest 3.*Guest 6/);
    expect(groups[1].textContent).toMatch(/Guest 1.*Guest 4/);
    expect(groups[2].textContent).toMatch(/Guest 2.*Guest 5/);
  });

  it("credits the partner opposite the winning bidder and shows both defending results", () => {
    showTable({ ...sixSeats(), phase: GamePhase.GameOver, winnerSeat: 2,
      scores: [80, 110, 120, 80, 110, 120] });
    const result = within(screen.getByRole("region", { name: "Hand results" }));
    expect(result.getByText("Your team won!")).toBeTruthy();
    for (const gain of ["+5", "+10", "+15"]) expect(result.getByText(gain)).toBeTruthy();
  });

  it("marks selections without treating any discard as an illegal card", () => {
    showTable({ ...sixSeats(), phase: GamePhase.Drawing, minKeep: 2,
      myHand: [card, {rank: 5, suit: Suit.Clubs}, {rank: 6, suit: Suit.Diamonds},
        {rank: 2, suit: Suit.Hearts}, {rank: 7, suit: Suit.Clubs}] });
    expect(screen.getByRole("img", { name: "Trump Spades" }).textContent).toContain("Spades");
    const hand = screen.getByRole("group", { name: "Your hand" });
    expect(hand.querySelectorAll('[data-illegal="true"]')).toHaveLength(0);
    const toggle = within(hand).getByRole("button", { name: "2 of Hearts, discard" });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(hand.querySelectorAll('[data-illegal="true"]')).toHaveLength(0);
  });

  it("names the only legal card and waits for a separate confirmation", () => {
    showTable({ myHand: [card, { rank: 9, suit: Suit.Clubs }] });
    expect(screen.getByText("Tap the Ace of Spades")).toBeTruthy();
    const other = screen.getByRole("button", { name: "9 of Clubs" });
    expect((other as HTMLButtonElement).disabled).toBe(true);
    const ace = screen.getByRole("button", { name: "Ace of Spades, trump" });
    fireEvent.click(ace);
    fireEvent.click(ace);
    expect(screen.queryByText("Play Ace of Spades")).toBeNull();
    fireEvent.click(ace);
    expect(transport.emit).not.toHaveBeenCalled();
    const play = screen.getByRole("button", { name: "Play Ace of Spades" });
    fireEvent.click(play);
    fireEvent.click(play);
    expect(transport.emit).toHaveBeenCalledExactlyOnceWith("game:play_card", {
      gameId: "test-game",
      card,
    });
  });

  it("moves the high-trump bonus between players without changing game totals", () => {
    const players = initial().players;
    players[0].tricksWon = 1;
    players[1].tricksWon = 1;
    players[3].tricksWon = 1;
    showTable({
      players,
      mySeat: 3,
      highTrumpSeat: 0,
      highTrumpCard: card,
      scores: [50, 60, 50, 60],
    });
    const scores = screen.getByRole("button", {
      name: /^Scores, Us B hand 10 game 60, A hand 10 game 50/,
    });
    expect(
      screen.getByRole("img", {
        name: "Player 0, to play, 1 trick, 10 points",
      }),
    ).toBeTruthy();
    fireEvent.click(scores);
    const table = within(
      screen.getByRole("table", { name: "Hand points by player" }),
    );
    expect(table.getByRole("row", { name: "Us B 2 10" })).toBeTruthy();
    expect(table.getByRole("row", { name: /Player 0 .*1 10/ })).toBeTruthy();
    const state = useGameStore.getState().gameState!;
    receive({
      ...state,
      players: players.map((p) =>
        p.seatIndex === 3 ? { ...p, tricksWon: 2 } : p,
      ),
      highTrumpSeat: 3,
      highTrumpCard: { ...card, rank: 5 },
    });
    expect(table.getByRole("row", { name: "Us B 3 20" })).toBeTruthy();
    expect(table.getByRole("row", { name: /Player 0 .*1 5/ })).toBeTruthy();
    expect(table.getByRole("row", { name: /Player 3 .*2 15/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back to table" }));
    expect(scores.getAttribute("aria-label")).toContain(
      "Us B hand 20 game 60, A hand 5 game 50",
    );
    receive({
      ...state,
      roundNumber: 1,
      players: initial().players,
      highTrumpSeat: undefined,
      highTrumpCard: undefined,
    });
    expect(scores.getAttribute("aria-label")).toContain(
      "Us B hand 0 game 60, A hand 0 game 50",
    );
  });

  it("keeps the viewer at the bottom, the partner across and each card in its seat", () => {
    const cards = initial().currentTrick.concat([{ seatIndex: 0, card }]);
    showTable({
      mySeat: 3,
      phase: GamePhase.TrickResolution,
      currentTrick: [],
      lastTrick: {
        sequence: 1,
        roundNumber: 0,
        trickNumber: 0,
        winningSeat: 3,
        cards,
        points: 5,
      },
    });
    const trick = within(screen.getByRole("group", { name: "Current trick" }));
    expect(trick.getAllByRole("img")).toHaveLength(4);
    for (const [label, place] of [
      ["You, 5 of Spades, winner", "south"],
      ["Player 1, 3 of Spades, led", "north"],
      ["Player 2, 4 of Spades", "east"],
      ["Player 0, Ace of Spades", "west"],
    ]) {
      expect(
        trick
          .getByRole("img", { name: label + ", 0 tricks, 0 points" })
          .getAttribute("data-seat"),
      ).toBe(place);
    }
    expect(screen.getByRole("status").textContent).toBe("You won the trick");
    fireEvent.click(screen.getByRole("button", { name: /^Scores,/ }));
    expect(
      within(screen.getByRole("dialog")).getByText(/First to 120/),
    ).toBeTruthy();
  });
  it("shows the missed bid and net points without repeating the roster", () => {
    const players = initial().players;
    players[0].tricksWon = 3;
    players[1].tricksWon = 2;
    showTable({
      phase: GamePhase.RoundScoring,
      players,
      declarerSeat: 0,
      contract: 30,
      roundScores: [-30, 10, -30, 10],
      highTrumpSeat: 0,
      highTrumpCard: card,
    });
    const recap = within(screen.getByRole("region", { name: "Hand results" }));
    expect(recap.getByText("Bid missed")).toBeTruthy();
    expect(recap.getByText("You bid 30 · Took 20")).toBeTruthy();
    expect(recap.getByText("-30")).toBeTruthy();
    expect(recap.getByText("+10")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Current trick" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Players" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Deal next hand/ }));
    expect(transport.emit).toHaveBeenCalledExactlyOnceWith("game:deal_next", {
      gameId: "test-game",
      roundNumber: 0,
    });
  });

  it("suggests the strongest five black trumps after picking up the kitty", () => {
    showTable({
      phase: GamePhase.Drawing,
      currentTrick: [],
      legalMoves: [],
      trumpSuit: Suit.Spades,
      myHand: [2, 3, 4, 5, 6, 7, 8, 10].map((rank) => ({
        rank,
        suit: Suit.Spades,
      })),
    });
    fireEvent.click(screen.getByRole("button", { name: "Keep 5 cards" }));
    expect(transport.emit).toHaveBeenCalledExactlyOnceWith("game:keep", {
      gameId: "test-game",
      roundNumber: 0,
      cards: [5, 2, 3, 4, 6].map((rank) => ({ rank, suit: Suit.Spades })),
    });
  });

  it("marks kept cards and prevents submitting an empty draw", () => {
    const other = { rank: 9, suit: Suit.Clubs };
    showTable({
      phase: GamePhase.Drawing,
      myHand: [
        card,
        other,
        ...[2, 3, 4].map((rank) => ({ rank, suit: Suit.Diamonds })),
      ],
      legalMoves: [],
      currentTrick: [],
      minKeep: 1,
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Ace of Spades, keep, trump" }),
    );
    const submit = screen.getByRole("button", { name: "Keep at least 1" });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(
      screen.getByRole("button", { name: "9 of Clubs, discard" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Keep 1 and draw 4" }));
    expect(transport.emit).toHaveBeenCalledExactlyOnceWith("game:keep", {
      gameId: "test-game",
      roundNumber: 0,
      cards: [other],
    });
  });

  it("saves larger text on this device without sending a table action", () => {
    const view = showTable();
    fireEvent.click(screen.getByRole("button", { name: "Table menu" }));
    const size = screen.getByRole("button", { name: "Larger text" });
    fireEvent.click(size);
    expect(size.getAttribute("aria-pressed")).toBe("true");
    expect(transport.emit).not.toHaveBeenCalled();
    view.unmount();
    delete document.documentElement.dataset.reading;
    showTable();
    expect(document.documentElement.dataset.reading).toBe("large");
    fireEvent.click(screen.getByRole("button", { name: "Table menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Larger text" }));
    expect(document.documentElement.dataset.reading).toBe("normal");
    localStorage.removeItem("cardarena-large-text");
  });
});
