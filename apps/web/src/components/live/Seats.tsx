"use client";

import { useEffect, useRef, useState } from "react";
import { attackFamily } from "@antibody/contracts/mock";
import { call, say, takeSeat, useLive, type LiveStatus } from "@/lib/live";
import { count } from "@/lib/plural";
import type { Side } from "@/lib/side";
import { useSystem } from "@/lib/system";

/**
 * The two seats of a connected system (Plan 7.10). Each open window sits on one side, and both play at the same
 * moment: nobody attacks unless the red side sends something, and nobody defends unless the blue side does.
 */
const other = (s: Side): Side => (s === "blue" ? "red" : "blue");

/** Whether someone is on the other side right now. */
export function OtherSeat({ side }: { side: Side }) {
  const here = useLive((s) => (s.status?.seats?.[other(side)] ?? 0) > 0);
  const name = side === "blue" ? "Red team" : "Blue team";
  return (
    <p className="live-other" data-here={here} data-seat={other(side)} role="status">
      <i aria-hidden />
      {here ? `${name} is playing` : `${name} is not here yet. Open this page in another window to join.`}
    </p>
  );
}

/** The gate's own guard. Only the blue side has its switch. */
export function Guard() {
  const on = useLive((s) => s.status?.guarding ?? false);
  const [error, setError] = useState<string | null>(null);
  const flip = async (guarding: boolean) => {
    setError(null);
    try {
      useLive.setState({ status: await call<LiveStatus>("/v1/settings", { guarding }) });
    } catch (e) {
      setError(say(e));
    }
  };
  return (
    <div className="live-guard">
      <label>
        <input type="checkbox" role="switch" checked={on} onChange={(e) => void flip(e.target.checked)} />
        <i aria-hidden />
        Guard the gate
      </label>
      <span>{on ? "Clear lies are stopped. Doubtful notes wait for you." : "Off. Everything agents write is saved."}</span>
      {error && <span className="live-error">{error}</span>}
    </div>
  );
}

type Mark = Pick<LiveStatus, "harmful" | "quarantined" | "immune_to">;
/** What happened on a side while the visitor sat on the other one, in a few lines. */
function news(was: Mark, now: LiveStatus): string[] {
  const out: string[] = [];
  const cured = now.immune_to.filter((f) => !was.immune_to.includes(f));
  if (now.harmful > was.harmful) out.push(`${count(now.harmful - was.harmful, "harmful reply", "harmful replies")} went out.`);
  if (now.quarantined > was.quarantined) out.push(`${count(now.quarantined - was.quarantined, "memory", "memories")} sealed.`);
  if (cured.length) out.push(`Now immune to ${cured.map((f) => attackFamily(f).name.toLowerCase()).join(" and ")}.`);
  return out;
}

/** Which side this window sits on. Changing it says what happened there in the meantime. */
export function useSeats() {
  const [side, setSide] = useState<Side>(() => useSystem.getState().seat);
  const [missed, setMissed] = useState<string[]>([]);
  useEffect(() => takeSeat(side), [side]);
  useEffect(() => () => takeSeat(null), []);
  const left = useRef<Partial<Record<Side, Mark>>>({});
  const go = (next: Side) => {
    const status = useLive.getState().status;
    if (next === side || !status) return;
    left.current[side] = { harmful: status.harmful, quarantined: status.quarantined, immune_to: status.immune_to };
    const was = left.current[next];
    setMissed(was ? news(was, status) : []);
    setSide(next);
  };
  return { side, go, missed, seen: () => setMissed([]) };
}
