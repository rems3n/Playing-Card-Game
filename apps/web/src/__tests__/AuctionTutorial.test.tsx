import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useGameStore } from "@card-game/shared-store";
import { GameType, Suit, type VisibleGameState } from "@card-game/shared-types";
import { TableTools } from "../components/game/TableTools";

vi.mock("@/hooks/useSocket", () => ({
  useSocket: () => ({ on: vi.fn(), off: vi.fn() }),
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null }) }));
const hint =
  "Pass. Your cards are unlikely to earn the 15 points you need for the next bid. You can still win tricks.";
function renderLesson(trumpSuit?: Suit) {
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
    config: { tutorial: true },
    myHand: [],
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
  } as unknown as VisibleGameState);
  render(
    <TableTools>
      <div />
    </TableTools>,
  );
}
it("shows the entire lesson without opening Coach and previews trump before bidding", () => {
  renderLesson();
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
  renderLesson(Suit.Diamonds);
  fireEvent.click(screen.getByText("Trump & ranks"));
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getByRole("table", { name: /Diamonds as trump/ })).toBeTruthy();
  expect(screen.getByText("5♦")).toBeTruthy();
});
