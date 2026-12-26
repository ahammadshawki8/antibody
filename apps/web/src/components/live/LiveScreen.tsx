"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { openLive, useLive } from "@/lib/live";
import { count } from "@/lib/plural";
import { Attack } from "./Attack";
import { Connect } from "./Connect";
import { Defend } from "./Defend";
import { Rival, useSeats } from "./Rival";

/**
 * Your system (Plan F16, F20): the same Hive and the same two sides, played by real agents. Until one is
 * connected the board stands empty; then each agent that arrives takes a place on it. Whichever side the visitor
 * is not on can be played for them.
 */
export function LiveScreen() {
  const status = useLive((s) => s.status);
  const { side, go, missed, seen } = useSeats();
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
              <button key={s} type="button" role="tab" aria-selected={side === s} data-side={s} onClick={() => go(s)}>
                {side === s && <motion.i layoutId="live-side" aria-hidden transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
                <span>{s === "blue" ? "Defend" : "Attack"}</span>
              </button>
            ))}
          </div>
        )}
        {on && <Rival side={side} />}
        <AnimatePresence>
          {on && missed.length > 0 && (
            <motion.div className="live-missed" role="status" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3 }}>
              <p>
                <b>Since you left</b> {missed.join(" ")}
              </p>
              <button type="button" aria-label="Close" onClick={seen}>
                <X size={15} aria-hidden />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        {!on ? <Connect /> : side === "blue" ? <Defend /> : <Attack />}
      </section>
    </div>
  );
}
