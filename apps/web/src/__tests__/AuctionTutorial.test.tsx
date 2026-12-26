import { expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useGameStore } from "@card-game/shared-store";
import {
  GamePhase,
  GameType,
  Suit,
  type VisibleGameState,
} from "@card-game/shared-types";
import { TableTools } from "../components/game/TableTools";

const emit = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useSocket", () => ({
  useSocket: () => ({ on: vi.fn(), off: vi.fn(), emit }),
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null }) }));
const hint =
  "Pass. With hearts as trump, 5♥ wins 5 points plus the 5-point bonus. You need one more trick for 15, but you have no other trumps.";
function renderLesson(
  trumpSuit?: Suit,
  change: Partial<VisibleGameState> = {},
) {
  const ranks = Object.fromEntries(
    Object.entries({ C: "♣", S: "♠", H: "♥", D: "♦" }).map(([s, symbol]) => [
      s,
      {
        trump: ["5" + symbol, "J" + symbol, "A♥"],
        plain: ["K" + symbol, "Q" + symbol, "J" + symbol],
      },
    ]),
  );
  useGameStore.getState().setGameState({
    gameId: "lesson",
    gameType: GameType.FortyFives,
    config: { tutorial: true, targetScore: 120 },
    players: ["You", "Danny", "Lucky Lucy", "Sally"].map(
      (displayName, seatIndex) => ({ displayName, seatIndex, tricksWon: 0 }),
    ),
    phase: GamePhase.Bidding,
    mySeat: 0,
    currentPlayerSeat: 0,
    legalBids: [15, 20, 25, 30, -1],
    currentTrick: [],
    myHand: [
      { rank: 10, suit: Suit.Diamonds },
      { rank: 2, suit: Suit.Spades },
      { rank: 4, suit: Suit.Spades },
      { rank: 14, suit: Suit.Spades },
      { rank: 5, suit: Suit.Hearts },
    ],
    trumpSuit,
    guide: {
      title: "Auction 45s",
      tip: hint,
      quiz: { question: "Which card wins?" },
      ranks: ["clubs"],
      trump: trumpSuit ? ranks[trumpSuit].trump : [],
      auctionRanks: ranks,
      moves: [],
      rules: [],
    },
    ...change,
  } as unknown as VisibleGameState);
  render(
    <TableTools>
      <div />
    </TableTools>,
  );
}
it("shows the entire lesson without opening Coach and previews trump before bidding", () => {
  renderLesson();
  fireEvent.click(screen.getByText("Skip lesson"));
  expect(screen.getByRole("status").textContent).toBe(hint);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByText("Card ranks"));
  fireEvent.change(screen.getByLabelText(/Preview trump/), {
    target: { value: "H" },
  });
  const table = screen.getByRole("table", { name: /Hearts as trump/ });
  expect(within(table).getAllByText("A♥")).toHaveLength(1);
  expect(within(table).getAllByRole("row")[3].children[1].textContent).toBe(
    "A♥",
  );
  expect(screen.getByText("Strongest")).toBeTruthy();
  expect(screen.getByText("Weakest")).toBeTruthy();
});
it("uses the real suit once trump is chosen", () => {
  renderLesson(Suit.Diamonds, { phase: GamePhase.Drawing, myKeep: [] });
  fireEvent.click(screen.getByText("Trump & ranks"));
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getByRole("table", { name: /Diamonds as trump/ })).toBeTruthy();
  expect(screen.getByText("5♦")).toBeTruthy();
});

function update(change: Partial<VisibleGameState>) {
  act(() =>
    useGameStore
      .getState()
      .setGameState({ ...useGameStore.getState().gameState!, ...change }),
  );
}
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

it("teaches the goal, bidding and risk before giving advice, without sending a game action", () => {
  renderLesson();
  const lesson = within(screen.getByRole("dialog"));
  expect(lesson.getByText(/Lucky Lucy.*120/)).toBeTruthy();
  expect(lesson.queryByText(hint)).toBeNull();
  click("What is a bid?");
  expect(lesson.getByText(/highest bidder chooses trump/)).toBeTruthy();
  expect(lesson.getByText(/Add 15/)).toBeTruthy();
  click("20");
  expect(lesson.getByText(/Subtract 20/)).toBeTruthy();
  click("Look at my cards");
  expect(lesson.getByText("5♥")).toBeTruthy();
  expect(lesson.getByText(hint)).toBeTruthy();
  click("Back");
  click("Look at my cards");
  click("Return to game");
  expect(emit).not.toHaveBeenCalled();
  update({ roundNumber: 1 });
  expect(screen.queryByRole("dialog")).toBeNull();
  click("Coach");
  click("Review this lesson");
  expect(screen.getByText(/How do you win/)).toBeTruthy();
  click("Close");
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("waits for the player and allows opting out of future lessons", () => {
  renderLesson(undefined, { currentPlayerSeat: 2 });
  expect(screen.queryByRole("dialog")).toBeNull();
  update({ currentPlayerSeat: 0, legalBids: [15] });
  click("What is a bid?");
  click("Look at my cards");
  expect(screen.getByText("Why must you bid?")).toBeTruthy();
  click("Skip lesson");
  click("Coach");
  fireEvent.click(screen.getByLabelText("Show new lessons automatically"));
  click("Close");
  update({ declarerSeat: 0, legalTrumpCalls: [Suit.Hearts] });
  expect(screen.queryByRole("dialog")).toBeNull();
  click("Coach");
  click("Review this lesson");
  expect(screen.getByText("Which suit helps you most?")).toBeTruthy();
});
it("explains the draw, lead, follow and actual score once each", () => {
  renderLesson(Suit.Spades, {
    phase: GamePhase.Drawing,
    declarerSeat: 1,
    contract: 20,
  });
  expect(screen.getByText("Which cards should you keep?")).toBeTruthy();
  click("Skip lesson");
  const card = { rank: 2, suit: Suit.Spades };
  update({ phase: GamePhase.Playing, legalMoves: [card] });
  expect(screen.getByText("Why does the first card matter?")).toBeTruthy();
  click("Return to game");
  update({
    currentTrick: [{ seatIndex: 3, card: { rank: 14, suit: Suit.Hearts } }],
  });
  expect(screen.getByText(/You must play a trump/)).toBeTruthy();
  click("Skip lesson");
  update({ trickNumber: 3 });
  expect(screen.queryByRole("dialog")).toBeNull();
  const players = useGameStore
    .getState()
    .gameState!.players.map((p) => ({
      ...p,
      tricksWon: p.seatIndex === 1 ? 2 : p.seatIndex === 0 ? 3 : 0,
    }));
  update({ phase: GamePhase.RoundScoring, highTrumpSeat: 3, players });
  expect(screen.getByText(/2 tricks × 5 points .* = 15 points/)).toBeTruthy();
  expect(screen.getByText(/20 points come off/)).toBeTruthy();
});
it("leaves practice tables alone", () => {
  renderLesson(undefined, {
    config: {
      tutorial: false,
      targetScore: 120,
      maxPlayers: 4,
      gameType: GameType.FortyFives,
    },
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText(hint)).toBeNull();
});
