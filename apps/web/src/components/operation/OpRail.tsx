"use client";

import { useRouter } from "next/navigation";
import { LogOut, RotateCcw } from "lucide-react";
import { ACTS, actOf, resetOperation, useOperation } from "@/lib/operation";
import { useShift } from "@/lib/shift";
import { leaveSide } from "@/lib/side";

/**
 * The top bar during the operation (Plan 7.6): the operation's name and its acts in place of the screen tabs,
 * which belong to the blue team. Leave goes back to the split, where every side starts.
 */
/** Leave goes back to the split, where every side starts. */
function useLeave() {
  const router = useRouter();
  return () => {
    leaveSide();
    useShift.setState({ intro: "boot" });
    router.push("/");
  };
}

export function OpRail() {
  const stage = useOperation((s) => s.stage);
  const act = actOf(stage);
  const over = stage === "record";
  const leave = useLeave();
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
      <button type="button" className="op-rail-leave" onClick={leave} title="Back to the split">
        <LogOut size={13} aria-hidden />
        Leave
      </button>
    </nav>
  );
}

/** The top bar on the Open range: where you are, a way back into the operation from the top, and Leave. */
export function RangeRail() {
  const router = useRouter();
  const leave = useLeave();
  const replay = () => {
    resetOperation();
    router.push("/operation");
  };
  return (
    <nav className="op-rail" aria-label="Open range">
      <span className="op-rail-name pixel">Open range</span>
      <button type="button" className="op-rail-range" onClick={replay}>
        <RotateCcw size={13} aria-hidden />
        Replay the operation
      </button>
      <button type="button" className="op-rail-leave" onClick={leave} title="Back to the split">
        <LogOut size={13} aria-hidden />
        Leave
      </button>
    </nav>
  );
}
