"use client";

import { useEffect, useRef } from "react";
import { MousePointer2 } from "lucide-react";
import { reducedMotion } from "@/lib/go";
import type { Gesture } from "@/lib/tour";
import { aimed } from "./aim";

const PAD = 10;
/** How long a new target holds the shade a little deeper before it settles. */
const FOCUS_MS = 1400;

/**
 * What the buddy points at (Plan 7.5). The rest of the screen sinks a shade, very slightly, for as long as it
 * points there, deeper for a moment when it first lands; the thing itself sits in a soft-edged pool of light
 * (round for a place in the Hive), with a frame that locks onto it. A ghost hand shows how: a tap on what to
 * click, a press and a pull on what to drag, a sweep across the Hive to turn it. It follows its target as it
 * moves, stays lighter on a step that is only to be watched (`soft`), steps back while the player's hand is down, and never takes a click.
 */
export function Spotlight({ target, focus, gesture, pull, soft = false }: { target: string; focus: number; gesture: Gesture | null; pull?: "left" | "right"; soft?: boolean }) {
  const root = useRef<HTMLDivElement>(null);

  // Each new target (or a nudge, or Show me) deepens the shade for a moment, then lets it settle.
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    node.dataset.focus = "on";
    const t = window.setTimeout(() => (node.dataset.focus = "off"), FOCUS_MS);
    return () => window.clearTimeout(t);
  }, [target, focus]);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const still = reducedMotion();
    let raf = 0;
    let last = performance.now();
    let cur: { x: number; y: number; w: number; h: number } | null = null;
    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const r = aimed.rect;
      if (!r || r.width === 0) {
        node.dataset.shown = "false";
        cur = null;
      } else {
        const goal = { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 };
        // A fresh target irises in from a wider frame; a moving one is followed, critically damped.
        if (!cur) cur = still ? goal : { x: goal.x - 56, y: goal.y - 56, w: goal.w + 112, h: goal.h + 112 };
        const k = still ? 1 : 1 - Math.exp(-dt / 90);
        cur = { x: cur.x + (goal.x - cur.x) * k, y: cur.y + (goal.y - cur.y) * k, w: cur.w + (goal.w - cur.w) * k, h: cur.h + (goal.h - cur.h) * k };
        node.style.setProperty("--sx", `${cur.x.toFixed(1)}px`);
        node.style.setProperty("--sy", `${cur.y.toFixed(1)}px`);
        node.style.setProperty("--sw", `${cur.w.toFixed(1)}px`);
        node.style.setProperty("--sh", `${cur.h.toFixed(1)}px`);
        node.dataset.shown = "true";
      }
      node.dataset.round = String(aimed.round);
      node.dataset.pressed = String(aimed.pressed);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Turning the Hive is about all of it: no shade and no frame, only the sweep.
  const framed = gesture !== "look";
  return (
    <div ref={root} className="spot" data-shown="false" data-focus="off" data-framed={framed} data-round="false" data-pressed="false" data-soft={soft} aria-hidden>
      {framed && <div className="spot-hole" />}
      <div className="spot-frame" key={`${target}-${focus}`}>
        {framed && (
          <>
            <i data-c="tl" />
            <i data-c="tr" />
            <i data-c="bl" />
            <i data-c="br" />
          </>
        )}
        {gesture && gesture !== "watch" && (
          <span className="ghost" data-kind={gesture} data-pull={pull ?? "left"}>
            <i className="ghost-trail" />
            <i className="ghost-ring" />
            <MousePointer2 className="ghost-hand" size={22} strokeWidth={1.6} />
          </span>
        )}
      </div>
    </div>
  );
}
