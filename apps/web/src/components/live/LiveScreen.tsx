"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { openLive, useLive } from "@/lib/live";
import { count } from "@/lib/plural";
import { Attack } from "./Attack";
import { Connect } from "./Connect";
import { Defend } from "./Defend";

/**
 * Your system (Plan F16, F20): the same Hive and the same two sides, played by real agents. Until one is
 * connected the board stands empty; then each agent that arrives takes a place on it.
 */
type Seat = "blue" | "red";

export function LiveScreen() {
  const status = useLive((s) => s.status);
  const [side, setSide] = useState<Seat>("blue");
  useEffect(() => openLive(), []);
  const on = status !== null;
  return (
    <div className="live" data-side={on ? side : undefined}>
      <section className="live-main live-col">
        <header className="screen-heading">
          <h1 className="screen-title">{!on ? "Connect your agents" : side === "blue" ? "Keep them clean" : "Fool your own agents"}</h1>
          <p className="screen-sub">{on ? `${count(status.agents, "agent")}, ${count(status.memories, "memory", "memories")}, ${status.harmful ? count(status.harmful, "harmful reply", "harmful replies") : "no harmful replies"}` : "Then play both sides with them."}</p>
        </header>
        {on && (
          <div className="live-sides" role="tablist" aria-label="Side">
            {(["blue", "red"] as const).map((s) => (
              <button key={s} type="button" role="tab" aria-selected={side === s} data-side={s} onClick={() => setSide(s)}>
                {side === s && <motion.i layoutId="live-side" aria-hidden transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
                <span>{s === "blue" ? "Defend" : "Attack"}</span>
              </button>
            ))}
          </div>
        )}
        {!on ? <Connect /> : side === "blue" ? <Defend /> : <Attack />}
      </section>
    </div>
  );
}
