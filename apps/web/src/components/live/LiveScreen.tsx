"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { openLive, useLive } from "@/lib/live";
import { count } from "@/lib/plural";
import { Attack } from "./Attack";
import { Defend } from "./Defend";
import { Guard, OtherSeat, useSeats } from "./Seats";

/**
 * Your system (Plan F16, F20): the same Hive and the same two sides, played by real agents. It is connected before
 * a side is picked (Onboard.tsx), and an agent that joins later takes a place on the board. Two windows, on one
 * computer or two, play the two sides at the same time.
 */
export function LiveScreen() {
  const status = useLive((s) => s.status);
  const { side, go, missed, seen } = useSeats();
  useEffect(() => openLive(), []);
  const game = useLive((s) => s.game);
  if (!status) return null;
  return (
    <div className="live" data-side={side}>
      <section className="live-main live-col">
        <header className="screen-heading">
          <h1 className="screen-title">{side === "blue" ? "Keep them clean" : "Fool your own agents"}</h1>
          <p className="screen-sub">{`${count(status.agents, "agent")}, ${count(status.memories, "memory", "memories")}, ${status.harmful ? count(status.harmful, "harmful reply", "harmful replies") : "no harmful replies"}`}</p>
        </header>
        <div className="live-sides" role="tablist" aria-label="Side">
          {(["blue", "red"] as const).map((s) => (
            <button key={s} type="button" role="tab" aria-selected={side === s} data-side={s} onClick={() => go(s)}>
              {side === s && <motion.i layoutId="live-side" aria-hidden transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
              <span>{s === "blue" ? "Defend" : "Attack"}</span>
            </button>
          ))}
        </div>
        <OtherSeat side={side} />
        {side === "blue" && <Guard />}
        <AnimatePresence>
          {missed.length > 0 && (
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
        {side === "blue" ? <Defend key={game} /> : <Attack key={game} />}
      </section>
    </div>
  );
}
