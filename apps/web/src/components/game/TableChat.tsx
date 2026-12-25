"use client";
import { createPortal } from "react-dom";
import { useState, useRef, useEffect } from "react";
import type { TableMessage } from "@card-game/shared-types";
import { useSocket } from "@/hooks/useSocket";
import { Dialog } from "../Dialog";

// Normalize the platform's recording format before sending. Every browser
// receives the same small mono recording, independent of the sender's codec.
async function pcm(blob: Blob) {
  const ctx = new OfflineAudioContext(1, 1, 12000);
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  const samples = new Int16Array(Math.min(240000, buf.length));
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < samples.length; i++)
      samples[i] += Math.trunc(
        (Math.max(-1, Math.min(1, data[i])) * 32767) / buf.numberOfChannels,
      );
  }
  if (samples.length < 1200) throw Error();
  return samples.buffer;
}
function wav(raw: ArrayBuffer) {
  const bytes = new ArrayBuffer(44),
    view = new DataView(bytes);
  for (const [offset, text] of [
    [0, "RIFF"],
    [8, "WAVEfmt "],
    [36, "data"],
  ] as const)
    for (let i = 0; i < text.length; i++)
      view.setUint8(offset + i, text.charCodeAt(i));
  for (const [offset, value] of [
    [4, 36 + raw.byteLength],
    [16, 16],
    [24, 12000],
    [28, 24000],
    [40, raw.byteLength],
  ])
    view.setUint32(offset, value, true);
  for (const [offset, value] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    view.setUint16(offset, value, true);
  return new Blob([bytes, raw], { type: "audio/wav" });
}
function Player({ raw, play = false }: { raw: ArrayBuffer; play?: boolean }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(wav(raw));
    const el = ref.current!;
    el.src = url;
    if (play) void el.play().catch(() => {});
    return () => {
      el.pause();
      URL.revokeObjectURL(url);
    };
  }, [raw, play]);
  return <audio controls ref={ref} preload="metadata" />;
}
function Clip({ msg }: { msg: TableMessage }) {
  const socket = useSocket();
  const [audio, setAudio] = useState<ArrayBuffer>();
  const [label, setLabel] = useState("Play voice note · " + msg.seconds + "s");
  return audio ? (
    <Player raw={audio} play />
  ) : (
    <button
      onClick={() => {
        if (!socket.connected) return setLabel("Offline · Retry");
        setLabel("Loading…");
        socket
          .timeout(10000)
          .emit("chat:voice", { gameId: msg.gameId, id: msg.id }, (e, buf) => {
            if (e || !buf) setLabel(e ? "Retry" : "Note expired");
            else setAudio(buf);
          });
      }}
    >
      {label}
    </button>
  );
}
function Recorder({
  send,
  busy,
}: {
  send: (audio: ArrayBuffer) => Promise<boolean>;
  busy: boolean;
}) {
  const rec = useRef<MediaRecorder | null>(null);
  const generation = useRef(0);
  const [stage, setStage] = useState("idle");
  const [seconds, setSeconds] = useState(0);
  const [preview, setPreview] = useState<ArrayBuffer>();
  const [error, setError] = useState("");
  function release() {
    generation.current++;
    const r = rec.current;
    if (r && r.state !== "inactive") r.stop();
    r?.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
  }
  useEffect(() => () => release(), []);
  function cancel() {
    release();
    setPreview(undefined);
    setStage("idle");
  }
  useEffect(() => {
    if (stage !== "record") return;
    const start = Date.now();
    const timer = setInterval(() => {
      const n = Math.floor((Date.now() - start) / 1000);
      setSeconds(n);
      if (n >= 20 && rec.current?.state === "recording") rec.current.stop();
    }, 200);
    const hide = () => {
      if (document.hidden && rec.current?.state === "recording")
        rec.current.stop();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [stage]);
  async function start() {
    setStage("asking");
    setError("");
    setSeconds(0);
    let stream: MediaStream | undefined;
    const current = ++generation.current;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (current !== generation.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = new MediaRecorder(stream),
        chunks: Blob[] = [];
      rec.current = r;
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = async () => {
        r.stream.getTracks().forEach((t) => t.stop());
        if (current !== generation.current) return;
        setStage("encoding");
        try {
          const buf = await pcm(new Blob(chunks, { type: r.mimeType }));
          if (current === generation.current) {
            setPreview(buf);
            setStage("preview");
          }
        } catch {
          if (current === generation.current) {
            setError("Couldn’t read the recording. Try a longer note.");
            cancel();
          }
        }
      };
      r.onerror = () => {
        if (current === generation.current) {
          cancel();
          setError("Recording stopped. Please try again.");
        }
      };
      r.start();
      setStage("record");
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      if (current === generation.current) {
        cancel();
        setError(
          "Microphone unavailable. Allow access in browser settings or send text.",
        );
      }
    }
  }
  return (
    <div className="ca-rec">
      {stage === "idle" ? (
        <button disabled={busy} onClick={start}>
          ● Record voice note · 20s max
        </button>
      ) : (
        <>
          {stage === "record" ? (
            <button
              onClick={() => {
                if (rec.current?.state === "recording") rec.current.stop();
              }}
            >
              ■ Stop · {seconds}s
            </button>
          ) : preview ? (
            <>
              <Player raw={preview} />
              <button
                disabled={busy}
                onClick={async () => {
                  if (await send(preview)) cancel();
                }}
              >
                Send voice note
              </button>
            </>
          ) : (
            <span>
              {stage === "asking" ? "Allow microphone…" : "Preparing…"}
            </span>
          )}
          <button disabled={busy} onClick={cancel}>
            Cancel
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function TableChat({
  gameId,
  me,
  yourTurn,
  dock,
}: {
  gameId: string;
  me: number;
  yourTurn: boolean;
  dock?: HTMLElement | null;
}) {
  const socket = useSocket();
  const [open, setOpen] = useState(false),
    [unread, setUnread] = useState(0),
    [draft, setDraft] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [messages, setMessages] = useState<TableMessage[]>([]),
    [toast, setToast] = useState("");
  useEffect(() => {
    const screen = window.visualViewport;
    if (!open || !screen) return;
    const root = document.documentElement;
    const resize = () => {
      root.style.setProperty("--ca-view", screen.height + "px");
      root.style.setProperty("--ca-top", screen.offsetTop + "px");
    };
    resize();
    screen.addEventListener("resize", resize);
    screen.addEventListener("scroll", resize);
    return () => {
      screen.removeEventListener("resize", resize);
      screen.removeEventListener("scroll", resize);
      root.style.removeProperty("--ca-view");
      root.style.removeProperty("--ca-top");
    };
  }, [open]);
  const list = useRef<HTMLDivElement>(null);
  const showing = useRef(false);
  useEffect(() => {
    function merge(incoming: TableMessage[]) {
      setMessages((old) =>
        Array.from(
          new Map([...old, ...incoming].map((m) => [m.id, m])).values(),
        )
          .sort((a, b) => a.timestamp - b.timestamp)
          .slice(-60),
      );
    }
    function receive(msg: TableMessage) {
      if (msg.gameId !== gameId) return;
      merge([msg]);
      if (!showing.current && msg.seatIndex !== me) {
        setUnread((n) => n + 1);
        setToast(msg.displayName + " · " + msg.text);
      }
    }
    function load() {
      socket.timeout(8000).emit("chat:history", { gameId }, (e, m) => {
        if (!e && m) merge(m);
      });
    }
    socket.on("chat:message", receive);
    socket.on("connect", load);
    if (socket.connected) load();
    return () => {
      socket.off("chat:message", receive);
      socket.off("connect", load);
    };
  }, [gameId, socket, me]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (open && list.current)
      list.current.scrollTop = list.current.scrollHeight;
  }, [messages, open]);
  function show() {
    setUnread(0);
    setToast("");
    showing.current = true;
    setOpen(true);
    socket.timeout(6000).emit("chat:history", { gameId }, (e, m) => {
      if (!e && m?.length)
        setMessages((old) =>
          [...new Map([...m, ...old].map((x) => [x.id, x])).values()]
            .sort((a, b) => a.timestamp - b.timestamp)
            .slice(-60),
        );
    });
  }
  function close() {
    showing.current = false;
    setOpen(false);
  }
  async function send(content: { audio?: ArrayBuffer; text?: string }) {
    if (!socket.connected) {
      setError("Reconnect to send.");
      return false;
    }
    setBusy(true);
    setError("");
    return new Promise<boolean>((resolve) =>
      socket
        .timeout(12000)
        .emit("chat:send", { gameId, ...content }, (e, reason) => {
          setBusy(false);
          setError(
            e
              ? "Delivery unconfirmed. Check chat before retrying."
              : (reason ?? ""),
          );
          resolve(!e && !reason);
        }),
    );
  }
  useEffect(() => {
    if (dock && window.matchMedia?.("(min-width: 960px)").matches) {
      showing.current = true;
      setOpen(true);
      setUnread(0);
    }
  }, [dock]);
  const panel = (
          <section className="ca-sheet ca-chat">
            <header>
              <h2 id="ca-chat-title">Table chat</h2>
              <button onClick={close}>Close</button>
            </header>
            {yourTurn && !dock && (
              <button className="chat-turn" aria-live="polite" onClick={close}>
                Your turn · Back to table
              </button>
            )}
            <div className="ca-log" ref={list} role="log">
              {!messages.length && (
                <p>
                  Only players at this table can see your messages. Notes expire
                  after 4 hours or 12 newer recordings.
                </p>
              )}
              {messages.map((m) => (
                <div data-self={m.seatIndex === me} key={m.id}>
                  <small>
                    {m.seatIndex === me ? "You" : m.displayName} ·{" "}
                    {new Date(m.timestamp).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </small>
                  {m.seconds ? <Clip msg={m} /> : <p>{m.text}</p>}
                </div>
              ))}
            </div>
            <div className="ca-emoji">
              {["👏", "😂", "❤️", "🔥", "😱", "👍"].map((text) => (
                <button
                  aria-label={"Send " + text}
                  key={text}
                  disabled={busy}
                  onClick={() => send({ text })}
                >
                  {text}
                </button>
              ))}
            </div>
            {error && <p role="alert">{error}</p>}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (draft.trim() && (await send({ text: draft.trim() })))
                  setDraft("");
              }}
            >
              <input
                aria-label="Message"
                placeholder="Message the table"
                maxLength={500}
                value={draft}
                disabled={busy}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button disabled={busy || !draft.trim()}>Send</button>
            </form>
            <Recorder busy={busy} send={(audio) => send({ audio })} />
          </section>
  );
  return (
    <>
      <button
        className="ca-chat-open"
        aria-label={unread ? "Chat, " + unread + " unread" : "Chat"}
        aria-expanded={open}
        onClick={open ? close : show}
      >
        Chat{unread > 0 && <b>{unread}</b>}
      </button>
      {toast && (
        <button aria-live="polite" className="ca-toast" onClick={show}>
          {toast}
        </button>
      )}
      {dock ? open && createPortal(panel, dock) :
        <Dialog open={open} onClose={close} titleId="ca-chat-title">{open && panel}</Dialog>}
    </>
  );
}
