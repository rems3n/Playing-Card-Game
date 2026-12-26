"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MediaParticipant } from "@card-game/shared-types";
import type { MediaController } from "@/hooks/useMedia";
import { Dialog } from "../Dialog";

type Size = "Minimize" | "Small" | "Regular" | "Large" | "Maximize";
type Position = { x: number; y: number };
type Placement = { size?: Size; custom?: { width: number; height: number }; position?: Position };
export type VideoLayout = Record<string, Placement>;
type Area = { width: number; height: number; row: number; focusWidth?: number; focusLeft?: number; rowWidth?: number; rowLeft?: number; origin?: number; shelfTop?: number };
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
    Regular: [slot.width, area.row], Large: [204, 150], Maximize: [area.focusWidth ?? area.width, area.height],
  }[placement.size ?? "Regular"];
  if (placement.size === "Maximize") return { width: w, height: h, left: area.focusLeft ?? 0, top: 0 };
  const custom = placement.size === "Minimize" ? undefined : placement.custom;
  const width = Math.min(custom?.width ?? w, area.width);
  const height = Math.min(custom?.height ?? h, area.height);
  const dx = area.width - width, dy = area.height - height;
  const left = placement.position ? placement.position.x * dx : slot.left + (slot.width - width) / 2;
  return { width, height, left: clamp(left, dx), top: clamp((placement.position?.y ?? 0) * dy, dy) };
}

export function resizeVideo(area: Area, start: ReturnType<typeof videoRect>, dx: number, dy: number): Placement {
  const width = Math.min(area.width, Math.max(76, start.width + dx));
  const height = Math.min(area.height, Math.max(56, start.height + dy));
  return {
    custom: { width, height },
    position: {
      x: clamp(start.left / Math.max(1, area.width - width), 1),
      y: clamp(start.top / Math.max(1, area.height - height), 1),
    },
  };
}

function WindowTile({ person, area, slot, placement, update, focus, front, attach }: {
  person: MediaParticipant; area: Area; slot: { left: number; width: number };
  placement: Placement; update: (next: Placement) => void;
  focus: () => void; front: boolean; attach: MediaController["attachVideo"];
}) {
  const [menu, setMenu] = useState(false);
  const drag = useRef<{id: number; x: number; y: number; left: number; top: number; resize?: typeof frame} | null>(null);
  const moved = useRef(false);
  const name = person.isLocal ? "You" : person.displayName;
  const mini = placement.size === "Minimize", full = placement.size === "Maximize";
  const frame = videoRect(area, slot, placement);
  function choose(next: Placement) { update(next); setMenu(false); }
  const pendingTap = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pendingTap.current), []);
  function activate() {
    focus();
    if (mini || full) choose({ ...placement, size: undefined });
    else setMenu(true);
  }
  const title = "video-options-" + person.seatIndex;
  return <>
    <button type="button" aria-haspopup="dialog" data-size={placement.size ?? (placement.custom ? "Custom" : "Regular")}
      className={"vc-tile" + (person.speaking ? " vc-speaking" : "")}
      style={{ ...frame, top: frame.top + (area.shelfTop ?? 0), left: frame.left + (area.origin ?? 0), zIndex: front ? 4 : 1 }}
      aria-label={name + " video, " + (mini || full ? "restore" : "move or resize")}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        window.clearTimeout(pendingTap.current);
        moved.current = false;
        focus();
        if (full) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: frame.left, top: frame.top,
          resize: e.target instanceof Element && e.target.closest(".vc-grip") ? frame : undefined };
      }}
      onPointerMove={e => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (!moved.current && Math.hypot(dx, dy) < 5) return;
        moved.current = true;
        if (start.resize) {
          update(resizeVideo(area, start.resize, dx, dy));
          return;
        }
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
      <span className="vc-caption"><b>{name}</b><span aria-hidden>{mini ? "+" : full ? "↙" : ""}</span></span>
      {!mini && !full && <span className="vc-grip" aria-hidden="true" title="Drag to resize">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
          <path d="M4 16 16 4M11 16l5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>}
    </button>
    {menu && <Dialog open onClose={() => setMenu(false)} titleId={title}>
      <section className="vc-sheet">
        <h2 id={title}>{name} · Video size</h2>
        <p>Drag the corner to resize or the video to move. Tap a minimized or maximized video to restore it.</p>
        <div className="vc-grid">
          {(["Small", "Regular", "Large", "Maximize", "Minimize"] as Size[]).map(size =>
            <button key={size} aria-pressed={(placement.size ?? (placement.custom ? "Custom" : "Regular")) === size}
              onClick={() => choose({ position: placement.position, size, custom: size === "Minimize" || size === "Maximize" ? placement.custom : undefined })}>{size}</button>)}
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
    const body = table?.querySelector(".bg-frame") ?? table?.querySelector(".ca-body, .felt-table");
    const hand = table?.querySelector(".ca-dock, .hand-panel");
    const measure = () => {
      const r = shelf.getBoundingClientRect();
      const box = body?.getBoundingClientRect();
      const cards = hand?.getBoundingClientRect();
      // Keep the initial slots and Maximize over the table. Drag and resize
      // use the whole safe window width, even outside a clipped table.
      const styles = getComputedStyle(shelf);
      const origin = parseFloat(styles.getPropertyValue("--vc-left")) || 0;
      const right = parseFloat(styles.getPropertyValue("--vc-right")) || 0;
      const width = (document.documentElement.clientWidth || window.innerWidth) - origin - right;
      // On short screens the Backgammon row is above the controls,
      // alongside the board. Keep the full board available for movement.
      const besideBoard = !!box && box.width > 0 && box.right <= r.left;
      const sideBySide = !!cards && !!box && cards.left > r.left + r.width / 3;
      const bottom = sideBySide || besideBoard ? box.bottom : Math.min(cards?.top ?? Infinity, box?.bottom ?? r.bottom);
      const focusHeight = Math.max(r.height, Math.min(bottom, window.innerHeight) - r.top - 5);
      setArea({
        origin, width, shelfTop: r.top,
        rowLeft: r.left - origin,
        rowWidth: sideBySide ? Math.min(r.width, cards.left - r.left - 6) : r.width,
        focusLeft: (besideBoard ? box.left : r.left) - origin,
        focusWidth: besideBoard ? box.width : undefined,
        row: r.height, height: focusHeight,
      });
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    for (const el of [shelf, table, body, hand]) if (el) observer?.observe(el);
    const watch = new MutationObserver(measure);
    const game = shelf.closest("[data-phase]");
    if (game) watch.observe(game, { attributes: true, attributeFilter: ["data-phase"] });
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    return () => { observer?.disconnect(); watch.disconnect(); window.removeEventListener("scroll", measure); window.removeEventListener("resize", measure); };
  }, [ids]);
  if (!cameras.length) return null;
  const shelfWidth = area.rowWidth ?? 0;
  const paging = cameras.length * 90 > shelfWidth;
  const width = Math.max(0, shelfWidth - (paging ? 50 : 0));
  const capacity = Math.max(1, Math.floor(width / 90));
  const pages = Math.ceil(cameras.length / capacity);
  const index = Math.min(page, pages - 1);
  const group = cameras.slice(index * capacity, (index + 1) * capacity);
  const step = Math.min(148, Math.max(90, area.row * 1.55), width / group.length);
  const start = (area.rowLeft ?? 0) + (width - group.length * step) / 2;
  return <div className="vc-row" ref={row} role="group" aria-label="Table videos">
    {width > 0 && group.map((p, i) => <WindowTile key={p.identity} person={p} area={{ ...area, focusWidth: area.focusWidth ?? width }}
      slot={{ left: start + step * i + 2, width: step - 4 }} placement={layout[p.identity] ?? {}}
      update={next => change(p.identity, next)} focus={() => setFront(p.identity)}
      front={front === p.identity} attach={media.attachVideo} />)}
    {paging && <button className="vc-next" aria-label={"Next videos, page " + (index + 1) + " of " + pages}
      onClick={() => setPage((index + 1) % pages)}>›<small>{index + 1}/{pages}</small></button>}
  </div>;
}
