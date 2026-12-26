import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Home from "../app/page";

const socket = vi.hoisted(() => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn() }));
vi.mock("@/hooks/useSocket", () => ({ useSocket: () => socket }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null }) }));
vi.mock("@/components/lobby/FriendsList", () => ({ Invitations: () => null }));
vi.mock("@/components/ReadingSize", () => ({ ReadingSize: () => null }));
vi.mock("@/components/ConnectionProvider", () => ({
  useConnection: () => ({ connected: true }),
  connectPlayer: async () => {},
}));

it.each(["Host", "Practice"])(
  "sends all five Auction levels through %s without changing other games",
  async (mode) => {
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: mode }));
    fireEvent.change(screen.getByPlaceholderText("Your name"), {
      target: { value: "Alex" },
    });
    fireEvent.click(screen.getByText(/Computer players/));
    const select = screen.getByLabelText("Difficulty") as HTMLSelectElement;
    expect([...select.options].map((x) => x.text)).toEqual([
      "Beginner",
      "Novice",
      "Intermediate",
      "Expert",
      "Master",
    ]);
    fireEvent.change(select, { target: { value: "master" } });
    const game = screen.getByLabelText("Game");
    fireEvent.change(game, { target: { value: "seven-six" } });
    expect(select.value).toBe("intermediate");
    expect([...select.options].map((x) => x.text)).toEqual([
      "Beginner",
      "Medium",
      "Expert",
    ]);
    fireEvent.change(game, { target: { value: "forty-fives" } });
    expect(select.value).toBe("master");
    fireEvent.click(
      screen.getByRole("button", {
        name: mode === "Practice" ? /Start practice/ : /Create a private table/,
      }),
    );
    const sent = {
      gameType: "forty-fives",
      config: expect.objectContaining({
        aiDifficulty: "master",
        targetScore: 120,
      }),
    };
    await waitFor(() =>
      expect(socket.emit).toHaveBeenCalledWith(
        mode === "Practice" ? "lobby:create_game" : "room:create",
        mode === "Practice"
          ? { ...sent, aiDifficulty: "master", fillWithAI: true }
          : sent,
      ),
    );
  },
);
