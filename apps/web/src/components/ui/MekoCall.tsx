"use client";

import { useEffect, useId, useRef, type ToggleEvent } from "react";
import { usePlayback } from "@/lib/store";

type Arg = string | number | boolean | null | string[] | Record<string, unknown>;

/**
 * One mark for every place Meko did the work. It names the tool; clicking shows the call, so what a
 * judge sees on screen can be checked against the integration. Uses the native popover, which closes
 * on Escape or a click outside.
 */
/**
 * On whichever side of the mark has room for all of it, and never past an edge of the window. Too tall for
 * either side, it goes beside the mark so it never covers it; a very short window scrolls inside it.
 */
function position(el: HTMLElement, mark: HTMLElement) {
  const r = mark.getBoundingClientRect();
  const M = 12;
  const GAP = 8;
  const H = window.innerHeight;
  const W = window.innerWidth;
  el.style.maxHeight = `${H - M * 2}px`;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const below = H - r.bottom - GAP - M;
  const above = r.top - GAP - M;
  const fits = h <= below || h <= above;
  const beside = r.right + GAP + w + M <= W ? r.right + GAP : r.left - GAP - w;
  const top = h <= below && (below >= above || h > above) ? r.bottom + GAP : h <= above ? r.top - GAP - h : Math.max(M, Math.min(H - h - M, r.top + r.height / 2 - h / 2));
  el.style.left = `${Math.max(M, Math.min(W - w - M, fits ? r.left : beside))}px`;
  el.style.top = `${top}px`;
  el.style.bottom = "auto";
  el.dataset.side = !fits ? "beside" : top >= r.bottom ? "below" : "above";
}

export function MekoCall({ tool, args, returns, label }: { tool: string; args: Record<string, Arg>; returns?: string; label?: string }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const mock = usePlayback((s) => s.story.source === "mock");
  // Placed beside the mark once it is open and can be measured, before it is painted, and kept there if
  // the page under it scrolls or the window changes size.
  const follow = useRef<(() => void) | null>(null);
  useEffect(() => () => follow.current?.(), []);
  const place = (e: ToggleEvent<HTMLDivElement>) => {
    follow.current?.();
    follow.current = null;
    if (e.newState !== "open" || !button.current) return;
    const el = e.currentTarget;
    const mark = button.current;
    const again = () => position(el, mark);
    requestAnimationFrame(again);
    window.addEventListener("scroll", again, { capture: true, passive: true });
    window.addEventListener("resize", again);
    follow.current = () => {
      window.removeEventListener("scroll", again, { capture: true });
      window.removeEventListener("resize", again);
    };
  };
  return (
    <>
      <button ref={button} type="button" className="meko" data-cue="query" popoverTarget={id} onClick={(e) => e.stopPropagation()} title={`Show the Meko call: ${tool}`}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          <path d="M6 0.8 10.6 3.4v5.2L6 11.2 1.4 8.6V3.4z" fill="none" stroke="currentColor" strokeWidth="1.1" />
          <circle cx="6" cy="6" r="1.7" fill="currentColor" />
        </svg>
        {label ?? "Meko"}
      </button>
      <div id={id} popover="auto" className="meko-pop" onBeforeToggle={place} onClick={(e) => e.stopPropagation()}>
        <p className="meko-tool">{tool}</p>
        <dl className="meko-args">
          {Object.entries(args).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{typeof v === "string" ? v : JSON.stringify(v)}</dd>
            </div>
          ))}
        </dl>
        {returns && <p className="meko-returns">{returns}</p>}
        {mock && <p className="meko-mock">This screen runs on mock data. The live build makes this call to Meko.</p>}
      </div>
    </>
  );
}
