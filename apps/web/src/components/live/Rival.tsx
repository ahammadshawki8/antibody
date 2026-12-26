"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { attackFamily } from "@antibody/contracts/mock";
import { call, say, useLive, type LiveStatus } from "@/lib/live";
import { count } from "@/lib/plural";

/** The other seat of a connected system: who plays it, what they did last, and what changed while you were away. */
type Seat = "blue" | "red";
const other = (s: Seat): Seat => (s === "blue" ? "red" : "blue");

export function Rival({ side }: { side: Seat }) {
  const rival = useLive((s) => s.status?.opponent);
  const [error, setError] = useState<string | null>(null);
  if (!rival) return null;
  const on = rival.seat === other(side);
  const sit = async (seat: Seat | null) => {
    setError(null);
    try {
      const opponent = await call<NonNullable<LiveStatus["opponent"]>>("/v1/opponent", { seat });
      useLive.setState((s) => ({ status: s.status && { ...s.status, opponent } }));
    } catch (e) {
      setError(say(e));
    }
  };
  return (
    <div className="live-rival" data-on={on} data-seat={other(side)}>
      <label>
        <input type="checkbox" role="switch" checked={on} onChange={(e) => void sit(e.target.checked ? other(side) : null)} />
        <i aria-hidden />
        {side === "blue" ? "Red crew attacks" : "Blue team defends"}
      </label>
      <AnimatePresence mode="wait" initial={false}>
        {on && (
          <motion.span key={rival.last ?? "wait"} role="status" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            {rival.last ?? "Getting ready."}
          </motion.span>
        )}
      </AnimatePresence>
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

/** Changing seats: the opponent moves to the one you left, and you hear what you missed. */
export function useSeats() {
  const [side, setSide] = useState<Seat>("blue");
  const [missed, setMissed] = useState<string[]>([]);
  const left = useRef<Partial<Record<Seat, Mark>>>({});
  const go = (next: Seat) => {
    const status = useLive.getState().status;
    if (next === side || !status) return;
    left.current[side] = { harmful: status.harmful, quarantined: status.quarantined, immune_to: status.immune_to };
    const was = left.current[next];
    setMissed(was ? news(was, status) : []);
    setSide(next);
    if (status.opponent?.seat)
      void call<NonNullable<LiveStatus["opponent"]>>("/v1/opponent", { seat: other(next) }).then(
        (opponent) => useLive.setState((s) => ({ status: s.status && { ...s.status, opponent } })),
        () => {},
      );
  };
  return { side, go, missed, seen: () => setMissed([]) };
}
