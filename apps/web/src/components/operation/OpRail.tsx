"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ACTS, actOf, useOperation } from "@/lib/operation";

/**
 * The top bar during the operation (Plan 7.6): the operation's name and its acts in place of the screen tabs,
 * which belong to the blue team. The way to the other side and the way back to the start are the journey's
 * own controls at the far end of the bar (Switch sides, Restart), the same on every screen.
 */
export function OpRail() {
  const stage = useOperation((s) => s.stage);
  const act = actOf(stage);
  const over = stage === "record";
  return (
    <nav className="op-rail" aria-label="Operation Quiet Code">
      <span className="op-rail-name pixel">Operation Quiet Code</span>
      <ol className="op-rail-acts">
        {ACTS.map((a) => {
          const state = over || a.n < act ? "done" : a.n === act ? "now" : "next";
          return (
            <li key={a.n} data-state={state} aria-current={state === "now" ? "step" : undefined}>
              <b className="pixel">{a.n}</b>
              <span>{a.name}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The top bar on the Open range: where you are, and the way back to the operation it came from. */
export function RangeRail() {
  const router = useRouter();
  const over = useOperation((s) => s.stage === "record");
  return (
    <nav className="op-rail" aria-label="Open range">
      <span className="op-rail-name pixel">Open range</span>
      <button type="button" className="op-rail-range" onClick={() => router.push("/operation")}>
        <ArrowLeft size={13} aria-hidden />
        {over ? "War record" : "The operation"}
      </button>
    </nav>
  );
}
