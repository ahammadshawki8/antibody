"use client";

import { useId, useRef, type ToggleEvent } from "react";
import { usePlayback } from "@/lib/store";

type Arg = string | number | boolean | null | string[] | Record<string, unknown>;

/**
 * One mark for every place Meko did the work. It names the tool; clicking shows the call, so what a
 * judge sees on screen can be checked against the integration. Uses the native popover, which closes
 * on Escape or a click outside.
 */
export function MekoCall({ tool, args, returns, label }: { tool: string; args: Record<string, Arg>; returns?: string; label?: string }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const mock = usePlayback((s) => s.story.source === "mock");
  // Place it beside the mark, kept inside the window.
  const place = (e: ToggleEvent<HTMLDivElement>) => {
    if (e.newState !== "open" || !button.current) return;
    const r = button.current.getBoundingClientRect();
    const W = 380;
    const el = e.currentTarget;
    el.style.left = `${Math.max(12, Math.min(window.innerWidth - W - 12, r.left))}px`;
    if (r.top > window.innerHeight / 2) {
      el.style.top = "auto";
      el.style.bottom = `${window.innerHeight - r.top + 8}px`;
    } else {
      el.style.top = `${r.bottom + 8}px`;
      el.style.bottom = "auto";
    }
  };
  return (
    <>
      <button ref={button} type="button" className="meko" popoverTarget={id} onClick={(e) => e.stopPropagation()} title={`Show the Meko call: ${tool}`}>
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
