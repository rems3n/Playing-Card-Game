"use client";
import { useSyncExternalStore } from "react";

const key = "cardarena-large-text";
function current() {
  return document.documentElement.dataset.reading === "large";
}
function subscribe(update: () => void) {
  const root = document.documentElement;
  function load() {
    try {
      root.dataset.reading =
        localStorage.getItem(key) === "yes" ? "large" : "normal";
    } catch {}
    update();
  }
  load();
  window.addEventListener("storage", load);
  window.addEventListener(key, update);
  return () => {
    window.removeEventListener("storage", load);
    window.removeEventListener(key, update);
  };
}
export function ReadingSize() {
  const large = useSyncExternalStore(subscribe, current, () => false);
  return (
    <button
      type="button"
      className="reading-size"
      aria-pressed={large}
      onClick={() => {
        document.documentElement.dataset.reading = large ? "normal" : "large";
        try {
          localStorage.setItem(key, large ? "no" : "yes");
        } catch {}
        window.dispatchEvent(new Event(key));
      }}
    >
      <span aria-hidden>{large ? "✓" : "A+"}</span> Larger text
    </button>
  );
}
