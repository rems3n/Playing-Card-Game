"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MediaParticipant } from "@card-game/shared-types";
import type { MediaController } from "@/hooks/useMedia";
import { Dialog } from "../Dialog";

type Size = "Minimize" | "Small" | "Regular" | "Large" | "Maximize";
type Position = { x: number; y: number };
type Placement = { size?: Size; position?: Position };
export type VideoLayout = Record<string, Placement>;
type Area = { width: number; height: number; row: number; focusWidth?: number; focusHeight?: number };
const clamp = (value: number, limit: number) => Math.max(0, Math.min(value, limit));

export function Feed({ person, attach }: { person: MediaParticipant; attach: MediaController["attachVideo"] }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!ref.current || !person.cameraOn) return;
    attach(person.identity, ref.current);
    return () => attach(person.identity, null);
  }, [attach, person.identity, person.cameraOn]);
  return <video ref={ref} muted autoPlay playsInline disablePictureInPicture
    className={person.isLocal ? "vc-self" : undefined} aria-hidden="true" />;
}

export function videoRect(area: Area, slot: { left: number; width: number }, placement: Placement) {
  const [w, h] = {
    Minimize: [Math.min(106, slot.width), 44], Small: [Math.min(80, slot.width), 56],
    Regular: [slot.width, area.row], Large: [204, 150], Maximize: [area.focusWidth ?? area.width, area.focusHeight ?? area.height],
  }[placement.size ?? "Regular"];
  if (placement.size === "Maximize") return { width: w, height: h, left: 0, top: 0 };
  const width = Math.min(w, area.width), height = Math.min(h, area.height);
  const dx = area.width - width, dy = area.height - height;
  const left = placement.position ? placement.position.x * dx : slot.left + (slot.width - width) / 2;
  return { width, height, left: clamp(left, dx), top: clamp((placement.position?.y ?? 0) * dy, dy) };
}

function WindowTile({ person, area, slot, placement, update, focus, front, attach }: {
  person: MediaParticipant; area: Area; slot: { left: number; width: number };
  placement: Placement; update: (next: Placement) => void;
  focus: () => void; front: boolean; attach: MediaController["attachVideo"];
}) {
  const [menu, setMenu] = useState(false);
  const drag = useRef<{id: number; x: number; y: number; left: number; top: number} | null>(null);
  const moved = useRef(false);
  const name = person.isLocal ? "You" : person.displayName;
  const mini = placement.size === "Minimize", full = placement.size === "Maximize";
  const frame = videoRect(area, slot, placement);
  function choose(next: Placement) { update(next); setMenu(false); }
  const pendingTap = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pendingTap.current), []);
  function activate() {
    focus();
    if (mini || full) choose({ ...placement, size: "Regular" });
    else setMenu(true);
  }
  const title = "video-options-" + person.seatIndex;
  return <>
    <button type="button" aria-haspopup="dialog" data-size={placement.size ?? "Regular"}
      className={"vc-tile" + (person.speaking ? " vc-speaking" : "")}
      style={{ ...frame, zIndex: front ? 4 : 1 }}
      aria-label={name + " video, " + (mini || full ? "restore" : "move or resize")}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        window.clearTimeout(pendingTap.current);
        moved.current = false;
        focus();
        if (full) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: frame.left, top: frame.top };
      }}
      onPointerMove={e => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (!moved.current && Math.hypot(dx, dy) < 5) return;
        moved.current = true;
        update({ ...placement, position: {
          x: clamp((start.left + dx) / Math.max(1, area.width - frame.width), 1),
          y: clamp((start.top + dy) / Math.max(1, area.height - frame.height), 1),
        } });
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; moved.current = true; }}
      onPointerUp={e => {
        drag.current = null;
        // A browser can suppress the synthesized click immediately after a drag.
        if (e.isPrimary && e.pointerType === "touch" && !moved.current) {
          pendingTap.current = window.setTimeout(activate, 220);
        }
      }}
      onClick={e => {
        window.clearTimeout(pendingTap.current);
        if (!e.detail || !moved.current) activate();
      }}>
      {!mini && <Feed person={person} attach={attach} />}
      <span className="vc-caption"><b>{name}</b><span aria-hidden>{mini ? "+" : full ? "↙" : "•••"}</span></span>
    </button>
    {menu && <Dialog open onClose={() => setMenu(false)} titleId={title}>
      <section className="vc-sheet">
        <h2 id={title}>{name} · Video size</h2>
        <p>Drag to move. Tap a minimized or maximized video to restore it.</p>
        <div className="vc-grid">
          {(["Small", "Regular", "Large", "Maximize", "Minimize"] as Size[]).map(size =>
            <button key={size} aria-pressed={(placement.size ?? "Regular") === size}
              onClick={() => choose({ ...placement, size })}>{size}</button>)}
          <button onClick={() => choose({})}>Return to row</button>
          <button onClick={() => choose({ ...placement, position: { x: 0, y: 0 } })}>Move left</button>
          <button onClick={() => choose({ ...placement, position: { x: 1, y: 0 } })}>Move right</button>
        </div>
        <p>Minimizing only changes your view. Your camera stays on if enabled.</p>
        <button onClick={() => setMenu(false)}>Back to table</button>
      </section>
    </Dialog>}
  </>;
}

export function VideoDock({ media, layout, change }: {
  media: MediaController; layout: VideoLayout;
  change: (id: string, next: Placement) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<Area>({ width: 0, height: 0, row: 0 });
  const [front, setFront] = useState("");
  const [page, setPage] = useState(0);
  const cameras = media.participants.filter(p => p.cameraOn)
    .sort((a, b) => Number(b.isLocal) - Number(a.isLocal) || a.seatIndex - b.seatIndex);
  const ids = cameras.map(p => p.identity).join(",");
  useEffect(() => setPage(0), [ids]);
  useLayoutEffect(() => {
    const shelf = row.current;
    if (!shelf) return;
    const table = shelf.closest(".ca-table, .table-main");
    const body = table?.querySelector(".ca-body, .felt-table");
    const hand = table?.querySelector(".ca-dock, .hand-panel");
    const measure = () => {
      const r = shelf.getBoundingClientRect();
      const box = body?.getBoundingClientRect();
      const cards = hand?.getBoundingClientRect();
      const phase = shelf.closest<HTMLElement>("[data-phase]")?.dataset.phase;
      const playing = !phase || phase === "playing" || phase === "trick_resolution";
      // The hand is beside the felt on short landscape displays. Keep
      // free dragging in the shelf there and enlarge into the left column.
      const sideBySide = !!cards && !!box && cards.left > r.left + r.width / 3;
      const bottom = sideBySide ? box.bottom : Math.min(cards?.top ?? Infinity, box?.bottom ?? r.bottom);
      const focusHeight = Math.max(r.height, Math.min(bottom, window.innerHeight) - r.top - 5);
      setArea({
        width: r.width, row: r.height,
        height: playing && !sideBySide ? focusHeight : r.height,
        focusHeight, focusWidth: sideBySide ? cards.left - r.left - 6 : r.width,
      });
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    for (const el of [shelf, table, body, hand]) if (el) observer?.observe(el);
    const watch = new MutationObserver(measure);
    const game = shelf.closest("[data-phase]");
    if (game) watch.observe(game, { attributes: true, attributeFilter: ["data-phase"] });
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); watch.disconnect(); window.removeEventListener("resize", measure); };
  }, [ids]);
  if (!cameras.length) return null;
  const paging = cameras.length * 90 > area.width;
  const width = Math.max(0, area.width - (paging ? 50 : 0));
  const capacity = Math.max(1, Math.floor(width / 90));
  const pages = Math.ceil(cameras.length / capacity);
  const index = Math.min(page, pages - 1);
  const group = cameras.slice(index * capacity, (index + 1) * capacity);
  const step = Math.min(148, Math.max(90, area.row * 1.55), width / group.length);
  const start = (width - group.length * step) / 2;
  return <div className="vc-row" ref={row} role="group" aria-label="Table videos">
    {area.width > 0 && group.map((p, i) => <WindowTile key={p.identity} person={p} area={area}
      slot={{ left: start + step * i + 2, width: step - 4 }} placement={layout[p.identity] ?? {}}
      update={next => change(p.identity, next)} focus={() => setFront(p.identity)}
      front={front === p.identity} attach={media.attachVideo} />)}
    {paging && <button className="vc-next" aria-label={"Next videos, page " + (index + 1) + " of " + pages}
      onClick={() => setPage((index + 1) % pages)}>›<small>{index + 1}/{pages}</small></button>}
  </div>;
}
