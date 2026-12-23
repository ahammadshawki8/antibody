"use client";

import { useEffect, useRef } from "react";
import { reducedMotion } from "@/lib/go";

/** Where the spotlight stands this frame, in viewport pixels. The Guide reads it to keep out of the way. */
export const spot: { rect: DOMRect | null } = { rect: null };

const PAD = 8;
/** How long a new target holds the room's attention before the dim relaxes and only the frame stays. */
const FOCUS_MS = 1900;

/** The first selector with something showing on screen wins; within it, the first that shows. */
export function findShown(selectors: string[]): HTMLElement | null {
  for (const sel of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth) return el;
    }
  }
  return null;
}

/**
 * The guide pointing (Plan 7.5): the room dims around one thing, a frame locks onto it, then the dim
 * relaxes so the rest of the screen stays readable. It follows its target as it moves (a speech
 * bubble over the Hive, a row that slides) and never takes a click: the whole screen stays usable.
 */
export function Spotlight({ selectors, el, focus }: { selectors: string[]; el: HTMLElement | null; focus: number }) {
  const root = useRef<HTMLDivElement>(null);
  const key = selectors.join("|");

  // Each new target (or a hint, or Show me) brings the dim up again, then lets it go.
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    node.dataset.focus = "on";
    node.dataset.lock = String(focus);
    const t = window.setTimeout(() => (node.dataset.focus = "off"), FOCUS_MS);
    return () => window.clearTimeout(t);
  }, [key, el, focus]);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const still = reducedMotion();
    let raf = 0;
    let last = performance.now();
    let cur: { x: number; y: number; w: number; h: number } | null = null;
    let target: HTMLElement | null = null;
    let frame = 0;
    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      // Looking the target up is the costly part; a few times a second is enough to notice a new one.
      if (el) target = el;
      else if (frame++ % 6 === 0 || !target?.isConnected) target = findShown(selectors);
      const r = target?.isConnected ? target.getBoundingClientRect() : null;
      if (!r || r.width === 0) {
        node.dataset.shown = "false";
        spot.rect = null;
        cur = null;
      } else {
        const goal = { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 };
        // A fresh target irises in from a wider frame; a moving one is followed, critically damped.
        if (!cur) cur = still ? goal : { x: goal.x - 48, y: goal.y - 48, w: goal.w + 96, h: goal.h + 96 };
        const k = still ? 1 : 1 - Math.exp(-dt / 70);
        cur = { x: cur.x + (goal.x - cur.x) * k, y: cur.y + (goal.y - cur.y) * k, w: cur.w + (goal.w - cur.w) * k, h: cur.h + (goal.h - cur.h) * k };
        node.style.setProperty("--sx", `${cur.x}px`);
        node.style.setProperty("--sy", `${cur.y}px`);
        node.style.setProperty("--sw", `${cur.w}px`);
        node.style.setProperty("--sh", `${cur.h}px`);
        node.dataset.shown = "true";
        spot.rect = new DOMRect(goal.x, goal.y, goal.w, goal.h);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      spot.rect = null;
    };
    // The selectors are compared by value: a new array with the same targets is the same spotlight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, el]);

  return (
    <div ref={root} className="spot" data-shown="false" data-focus="off" aria-hidden>
      <div className="spot-hole" />
      <div className="spot-frame" key={`${key}-${focus}`}>
        <i data-c="tl" />
        <i data-c="tr" />
        <i data-c="bl" />
        <i data-c="br" />
      </div>
    </div>
  );
}
