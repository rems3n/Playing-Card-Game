import { useState } from "react";
import { resizeVideo, videoRect } from "../components/game/VideoDock";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  MediaCredentials,
  MediaParticipant,
} from "@card-game/shared-types";
import type { MediaSession, MediaSnapshot } from "@/lib/media/types";
import { useMedia } from "@/hooks/useMedia";
import { MediaPanel } from "../components/game/MediaPanel";

const transport = vi.hoisted(() => {
  const handlers = new Map<string, Set<(value: any) => void>>();
  return {
    handlers,
    emit: vi.fn(),
    on: (event: string, callback: (value: any) => void) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(callback);
    },
    off: (event: string, callback: (value: any) => void) => {
      handlers.get(event)?.delete(callback);
    },
    deliver(event: string, value: any) {
      for (const callback of handlers.get(event) ?? []) callback(value);
    },
    reset() {
      handlers.clear();
      this.emit.mockClear();
    },
  };
});
vi.mock("@/hooks/useSocket", () => ({ useSocket: () => transport }));

const credentials: MediaCredentials = {
  provider: "test",
  url: "wss://media.example",
  token: "token",
  roomName: "table-1",
  identity: "seat-0",
  displayName: "You",
  seatIndex: 0,
  expiresAt: Date.now() + 60_000,
};

function person(
  seatIndex: number,
  overrides: Partial<MediaParticipant> = {},
): MediaParticipant {
  return {
    identity: `seat-${seatIndex}`,
    seatIndex,
    displayName: `Player ${seatIndex}`,
    isLocal: seatIndex === 0,
    microphoneOn: false,
    cameraOn: false,
    speaking: false,
    connection: "connected",
    mutedForMe: false,
    ...overrides,
  };
}

/** A call with no browser, no camera and no server. */
function fakeSession() {
  const listeners = new Set<(snapshot: MediaSnapshot) => void>();
  const calls = {
    connect: 0,
    disconnect: 0,
    microphone: [] as boolean[],
    camera: [] as boolean[],
    attached: [] as Array<[string, boolean]>,
    outputs: [] as string[],
    mutedForMe: [] as Array<[string, boolean]>,
    startAudio: 0,
  };
  let outputs = [
    { deviceId: "default", label: "Phone speaker" },
    { deviceId: "bt", label: "Headphones" },
  ];
  let snapshot: MediaSnapshot = {
    participants: [],
    error: null,
    notice: null,
    connected: false,
    reconnecting: false,
    audioBlocked: false,
  };
  // The real session refuses to switch the speaker on browsers without
  // setSinkId, which is what a phone does.
  let outputFails = false;
  const publish = (next: Partial<MediaSnapshot>) => {
    // A notice is delivered once, exactly as the LiveKit session does it.
    snapshot = { ...snapshot, notice: null, ...next };
    for (const listener of listeners) listener(snapshot);
  };
  const session: MediaSession = {
    async connect() {
      calls.connect++;
      publish({ connected: true, participants: [person(0)] });
    },
    async disconnect() {
      calls.disconnect++;
      publish({ connected: false, reconnecting: false, participants: [], error: null });
    },
    async setMicrophone(on) {
      calls.microphone.push(on);
      publish({
        participants: snapshot.participants.map((p) =>
          p.isLocal ? { ...p, microphoneOn: on } : p,
        ),
      });
    },
    async setCamera(on) {
      calls.camera.push(on);
      publish({
        participants: snapshot.participants.map((p) =>
          p.isLocal ? { ...p, cameraOn: on } : p,
        ),
      });
    },
    async listAudioOutputs() {
      return outputs;
    },
    async setAudioOutput(deviceId) {
      calls.outputs.push(deviceId);
      if (outputFails)
        publish({ notice: "Could not switch the speaker: not supported." });
    },
    async startAudio() {
      calls.startAudio++;
      publish({ audioBlocked: false });
    },
    async setMutedForMe(identity, muted) {
      calls.mutedForMe.push([identity, muted]);
      publish({
        participants: snapshot.participants.map((p) =>
          p.identity === identity ? { ...p, mutedForMe: muted } : p,
        ),
      });
    },
    attachVideo(identity, element) {
      calls.attached.push([identity, !!element]);
    },
    onChange(listener) {
      listeners.add(listener);
      listener(snapshot);
      return () => listeners.delete(listener);
    },
  };
  return {
    session,
    calls,
    publish,
    withoutOutputs() {
      outputs = [];
      return this;
    },
    withFailingOutput() {
      outputFails = true;
      return this;
    },
    get connected() {
      return snapshot.connected;
    },
  };
}

function Harness({
  create,
  enabled = true,
  currentPlayerSeat = 0,
}: {
  create: () => Promise<MediaSession>;
  enabled?: boolean;
  currentPlayerSeat?: number;
}) {
  const media = useMedia({ gameId: "game-1", enabled, createSession: create });
  return (
    <MediaPanel
      media={media}
      currentPlayerSeat={currentPlayerSeat}
      open
      onOpenChange={() => {}}
    />
  );
}

async function joinCall(fake: ReturnType<typeof fakeSession>) {
  const user = userEvent.setup();
  render(<Harness create={async () => fake.session} />);
  await user.click(screen.getByRole("button", { name: "Join to listen" }));
  expect(transport.emit).toHaveBeenCalledWith("media:token", {
    gameId: "game-1",
  });
  await act(async () => {
    transport.deliver("media:credentials", credentials);
  });
  await waitFor(() => expect(fake.calls.connect).toBe(1));
  return user;
}

describe("the table call", () => {
  beforeEach(() => transport.reset());

  it("bounds each size above the hand after a drag or rotation", () => {
    for (const area of [{width: 315, height: 298, row: 60}, {width: 700, height: 56, row: 56}]) {
      for (const size of ["Small", "Regular", "Large", "Minimize", "Maximize"] as const) {
        const r = videoRect(area, {left: 226, width: 98}, {size, position: {x: -2, y: 3}});
        expect(r.left).toBe(0);
        expect(r.top + r.height).toBe(area.height);
        expect(r.width).toBeLessThanOrEqual(area.width);
        expect(r.height).toBeGreaterThanOrEqual(44);
      }
    }
  });

  it("resizes from the original corner and stays above the hand", () => {
    const area = { width: 320, height: 240, row: 80 };
    const slot = { left: 64, width: 120 };
    const start = videoRect(area, slot, {});
    const resized = resizeVideo(area, start, 40, -10);
    expect(videoRect(area, slot, resized)).toEqual({ left: 64, top: 0, width: 160, height: 70 });
    expect(videoRect(area, slot, resizeVideo(area, start, 500, 500)))
      .toEqual({ left: 0, top: 0, width: 320, height: 240 });
    expect(videoRect({ ...area, height: 60 }, slot, resized).height).toBe(60);
  });

  it.each(["ca-table", "bg-table table-main"])("keeps both feeds on %s with independent view controls", async (tableClass) => {
    const fake = fakeSession();
    const create = async () => fake.session;
    const user = userEvent.setup();
    function Table() {
      const [open, setOpen] = useState(true);
      const media = useMedia({ gameId: "game-1", enabled: true, createSession: create });
      return <div className={tableClass} data-phase="bidding">
        <MediaPanel media={media} currentPlayerSeat={0} open={open} onOpenChange={setOpen} />
        <div data-video-slot="" />
        {tableClass.includes("bg-table")
          ? <><div className="felt-table" /><div className="hand-panel" /></>
          : <div className="ca-body"><div className="ca-dock" /></div>}
      </div>;
    }
    const bounds = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function(this: HTMLElement) {
      return new DOMRect(250, ["ca-dock","hand-panel"].includes(this.className) ? 350 : 0, 350, ["ca-body","felt-table"].includes(this.className) ? 500 : 68);
    });
    try {
      render(<Table />);
      const press = async (name: string | RegExp) => user.click(await screen.findByRole("button", { name }));
      await user.click(screen.getByRole("checkbox", {name: "Camera"}));
      await press("Join with video");
      await act(async () => transport.deliver("media:credentials", credentials));
      await waitFor(() => expect(fake.calls.camera).toEqual([true]));
      act(() => fake.publish({ participants: [person(0, {cameraOn: true}), person(1, {cameraOn: true})] }));
      await press("Back to table");
      expect(document.querySelectorAll(".vc-row video")).toHaveLength(2);
      expect(document.querySelector("video.vc-self")).toBeTruthy();
      await press(/You video, move/);
      await press("Move right");
      const self = () => document.querySelector<HTMLButtonElement>(".vc-tile:has(.vc-self)")!.style;
      expect(parseFloat(self().left) + parseFloat(self().width)).toBeCloseTo(window.innerWidth);
      await press(/You video, move/);
      await press("Move left");
      expect(self().left).toBe("0px");
      await press(/You video, move/);
      await press("Return to row");
      expect(parseFloat(self().left)).toBeGreaterThan(250);
      expect(parseFloat(self().left) + parseFloat(self().width)).toBeLessThan(600);
      await press(/You video, move/);
      await press("Minimize");
      expect(document.querySelectorAll(".vc-row video")).toHaveLength(1);
      await press("You video, restore");
      await press(/Player 1 video, move/);
      await press("Large");
      expect(document.querySelector<HTMLButtonElement>('[data-size="Large"]')?.style.height).toBe("150px");
      await press(/Player 1 video, move/);
      await press("Maximize");
      const max = document.querySelector<HTMLButtonElement>('[data-size="Maximize"]')!.style;
      expect([max.left, max.width, max.height]).toEqual(["250px", "350px", "345px"]);
      await press(/Video and audio call/);
      await press("Hide table videos");
      await press("Back to table");
      expect(document.querySelector(".vc-row")).toBeNull();
      await press(/Video and audio call/);
      await press("Reset video layout");
      await press("Back to table");
      expect(document.querySelectorAll('[data-size="Regular"] video')).toHaveLength(2);
      act(() => fake.publish({ participants: [person(0)] }));
      expect(document.querySelector(".vc-row")).toBeNull();
      expect(fake.calls.camera).toEqual([true]);
      expect(fake.calls.microphone).toEqual([]);
      expect(fake.calls.disconnect).toBe(0);
    } finally {
      bounds.mockRestore();
    }
  });

  it("keeps the call running when the browser refuses to switch the speaker", async () => {
    const fake = fakeSession().withFailingOutput();
    const user = await joinCall(fake);
    await user.click(screen.getByRole("button", { name: "Start video" }));
    await waitFor(() => expect(fake.calls.camera).toEqual([true]));

    await user.selectOptions(screen.getByLabelText("Sound out"), "bt");

    // The message is said out loud...
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "Could not switch the speaker",
      ),
    );
    // ...and nothing else changes: the call is still up, the camera is still
    // publishing, and the player is not told they have left.
    expect(screen.getByRole("status").textContent).toContain("in the call");
    expect(screen.queryByText(/not connected/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Join to listen" })).toBeNull();
    expect(fake.calls.disconnect).toBe(0);
    expect(fake.connected).toBe(true);
    expect(fake.calls.camera).toEqual([true]);
  });

  it("offers to turn the sound on where the browser holds it back", async () => {
    const fake = fakeSession();
    const user = await joinCall(fake);
    expect(screen.queryByRole("button", { name: "Turn on sound" })).toBeNull();
    // Video can be up while a phone still refuses to play the audio.
    await act(async () => {
      fake.publish({ audioBlocked: true });
    });
    const button = await screen.findByRole("button", { name: "Turn on sound" });
    expect(screen.getByRole("status").textContent).toContain("in the call");
    await user.click(button);
    await waitFor(() => expect(fake.calls.startAudio).toBe(1));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Turn on sound" })).toBeNull(),
    );
  });

  it("really leaves the room whenever it says the call is not connected", async () => {
    const fake = fakeSession();
    const user = await joinCall(fake);
    await user.click(screen.getByRole("button", { name: "Start video" }));
    await waitFor(() => expect(fake.calls.camera).toEqual([true]));

    await act(async () => {
      fake.publish({ error: "The call ended. The game is unaffected." });
    });

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "The call is not connected",
      ),
    );
    // The screen said the call is over, so the room must be gone with it.
    await waitFor(() => expect(fake.calls.disconnect).toBe(1));
    expect(fake.connected).toBe(false);

    // And rejoining has to work, rather than silently doing nothing.
    transport.emit.mockClear();
    await user.click(screen.getByRole("button", { name: "Join to listen" }));
    expect(transport.emit).toHaveBeenCalledWith("media:token", {
      gameId: "game-1",
    });
    await act(async () => {
      transport.deliver("media:credentials", credentials);
    });
    await waitFor(() => expect(fake.calls.connect).toBe(2));
    expect(screen.getByRole("status").textContent).toContain("in the call");
  });

  it("publishes only the selected devices after joining and resets on leave", async () => {
    const fake = fakeSession();
    const user = userEvent.setup();
    render(<Harness create={async () => fake.session} />);
    await user.click(screen.getByRole("checkbox", { name: "Camera" }));
    await user.click(screen.getByRole("button", { name: "Join with video" }));
    expect(fake.calls.camera).toEqual([]);
    await act(async () => transport.deliver("media:credentials", credentials));
    await waitFor(() => expect(fake.calls.camera).toEqual([true]));
    expect(fake.calls.microphone).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Leave call" }));
    expect((screen.getByRole("checkbox", { name: "Camera" }) as HTMLInputElement).checked).toBe(false);
    await user.click(screen.getByRole("checkbox", { name: "Microphone" }));
    await user.click(screen.getByRole("button", { name: "Join with audio" }));
    await act(async () => transport.deliver("media:credentials", credentials));
    await waitFor(() => expect(fake.calls.microphone).toEqual([true]));
    expect(fake.calls.camera).toEqual([true]);
  });

  it("asks the server for credentials and starts with the microphone and camera off", async () => {
    const fake = fakeSession();
    await joinCall(fake);
    expect(await screen.findByText("1 in the call")).toBeTruthy();
    expect(fake.calls.microphone).toEqual([]);
    expect(fake.calls.camera).toEqual([]);
    expect(
      (screen.getByRole("button", { name: "Unmute" }) as HTMLButtonElement)
        .ariaPressed,
    ).toBe("false");
    expect(
      (screen.getByRole("button", { name: "Start video" }) as HTMLButtonElement)
        .ariaPressed,
    ).toBe("false");
  });

  it("turns the microphone and camera on and off again", async () => {
    const fake = fakeSession();
    const user = await joinCall(fake);
    await user.click(screen.getByRole("button", { name: "Unmute" }));
    await waitFor(() => expect(fake.calls.microphone).toEqual([true]));
    await user.click(await screen.findByRole("button", { name: "Mute" }));
    await waitFor(() => expect(fake.calls.microphone).toEqual([true, false]));
    await user.click(screen.getByRole("button", { name: "Start video" }));
    await waitFor(() => expect(fake.calls.camera).toEqual([true]));
    await user.click(await screen.findByRole("button", { name: "Stop video" }));
    await waitFor(() => expect(fake.calls.camera).toEqual([true, false]));
  });

  it("lists everyone with their names and connection state", async () => {
    const fake = fakeSession();
    await joinCall(fake);
    await act(async () => {
      fake.publish({
        participants: [
          person(0, { microphoneOn: true }),
          person(1, { displayName: "Ada", speaking: true }),
          person(2, { displayName: "Bo", connection: "reconnecting" }),
        ],
      });
    });
    expect(await screen.findByText("3 in the call")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Player 0 \(you\)\. Microphone on/ }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /Ada\. Microphone off/ })).toBeTruthy();
    const reconnecting = screen.getByRole("button", { name: /Bo\. Reconnecting/ });
    expect(reconnecting.textContent).toContain("Reconnecting");
  });

  it("shows the caller whose turn it is and lets one person be pinned", async () => {
    const fake = fakeSession();
    const user = userEvent.setup();
    render(<Harness create={async () => fake.session} currentPlayerSeat={1} />);
    await user.click(screen.getByRole("button", { name: "Join to listen" }));
    await act(async () => {
      transport.deliver("media:credentials", credentials);
    });
    await act(async () => {
      fake.publish({ participants: [person(0), person(1, { displayName: "Ada" })] });
    });
    const ada = await screen.findByRole("button", { name: /Ada\./ });
    expect(ada.className).toContain("their-turn");
    expect(ada.getAttribute("aria-pressed")).toBe("false");
    await user.click(ada);
    expect(ada.getAttribute("aria-pressed")).toBe("true");
    expect(ada.className).toContain("pinned");
    await user.click(ada);
    expect(ada.getAttribute("aria-pressed")).toBe("false");
  });

  it("leaves the call without touching the game socket", async () => {
    const fake = fakeSession();
    const user = await joinCall(fake);
    transport.emit.mockClear();
    await user.click(screen.getByRole("button", { name: "Leave call" }));
    await waitFor(() => expect(fake.calls.disconnect).toBe(1));
    expect(transport.emit).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("button", { name: "Join to listen" }),
    ).toBeTruthy();
    expect(screen.getByText("You are not in the call")).toBeTruthy();
  });

  it("reports a refusal from the server and offers to try again", async () => {
    const user = userEvent.setup();
    render(<Harness create={async () => fakeSession().session} />);
    await user.click(screen.getByRole("button", { name: "Join to listen" }));
    await act(async () => {
      transport.deliver("media:error", {
        code: "MEDIA_NOT_SEATED",
        message: "You are not at this table",
      });
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("You are not at this table");
    expect(alert.textContent).toContain("You can keep playing");
    expect(screen.getByRole("button", { name: "Join to listen" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("survives a provider that cannot be loaded at all", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        create={async () => {
          throw new Error("network down");
        }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Join to listen" }));
    await act(async () => {
      transport.deliver("media:credentials", credentials);
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("network down");
    expect(screen.getByRole("button", { name: "Join to listen" })).toBeTruthy();
  });

  it("shows a dropped call as an error and keeps the join control", async () => {
    const fake = fakeSession();
    await joinCall(fake);
    await act(async () => {
      fake.publish({ connected: false, error: "The call ended." });
    });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "The call ended.",
    );
    expect(screen.getByText("The call is not connected")).toBeTruthy();
  });

  it("offers an output choice only where the browser has one", async () => {
    const fake = fakeSession();
    const user = await joinCall(fake);
    const output = await screen.findByLabelText("Sound out");
    await user.selectOptions(output, "bt");
    expect(fake.calls.outputs).toEqual(["bt"]);

    cleanup();
    transport.reset();
    const bare = fakeSession().withoutOutputs();
    await joinCall(bare);
    expect(screen.queryByLabelText("Sound out")).toBeNull();
  });

  it("silences one person for this listener only", async () => {
    const fake = fakeSession();
    const user = await joinCall(fake);
    await act(async () => {
      fake.publish({
        participants: [person(0), person(1, { displayName: "Ada" })],
      });
    });
    const ada = await screen.findByRole("button", { name: /Ada\./ });
    // Local mute belongs to the person being looked at, so pin them first.
    expect(screen.queryByRole("button", { name: /Silence Ada/ })).toBeNull();
    await user.click(ada);
    await user.click(
      await screen.findByRole("button", { name: "Silence Ada for me" }),
    );
    expect(fake.calls.mutedForMe).toEqual([["seat-1", true]]);
    const restore = await screen.findByRole("button", {
      name: "Hear Ada again",
    });
    expect(restore.getAttribute("aria-pressed")).toBe("true");
    expect(
      screen.getByRole("button", { name: /Ada\. Silenced for you/ }),
    ).toBeTruthy();
    await user.click(restore);
    expect(fake.calls.mutedForMe).toEqual([
      ["seat-1", true],
      ["seat-1", false],
    ]);
  });

  it("does not offer to silence yourself", async () => {
    const fake = fakeSession();
    const user = await joinCall(fake);
    const me = await screen.findByRole("button", { name: /Player 0 \(you\)/ });
    await user.click(me);
    expect(screen.queryByRole("button", { name: /Silence/ })).toBeNull();
  });

  it("renders nothing when the server has no provider", () => {
    const { container } = render(
      <Harness create={async () => fakeSession().session} enabled={false} />,
    );
    expect(container.firstChild).toBeNull();
    expect(transport.emit).not.toHaveBeenCalled();
  });
});
