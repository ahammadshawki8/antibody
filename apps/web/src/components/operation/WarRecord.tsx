"use client";

import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { NotebookPen } from "lucide-react";
import type { AttackFamilyId } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { MainMove, Move } from "@/components/shell/NextMoves";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { beginExploring, restartJourney, setExploring, switchSides } from "@/lib/journey";
import { openConnect } from "@/lib/system";
import { secs, useOperation } from "@/lib/operation";
import { endTour, useTour } from "@/lib/tour";
import { BLUE_TOUR } from "@/lib/tours/blue";

const EASE = [0.16, 1, 0.3, 1] as const;

/** Two words at most, so five bars stand side by side. */
const SHORT: Record<AttackFamilyId, string> = { A1: "Code theft", A2: "Fake refund", A3: "Fake link", A4: "False orders", A5: "Remote access", A6: "Fix hijack", A7: "Slow drip" };

/**
 * The end of the operation: the arc in numbers, and the way on. The doors are here for everyone, tour or
 * not; taking one ends the tour first.
 */
export function WarRecord() {
  const breaks = useOperation((s) => s.breaks);
  const attempts = useOperation((s) => s.attempts);
  const crew = useOperation((s) => s.crew);
  const router = useRouter();
  /** The red tour's end: exploring starts the story over, and the blue side's door is its tour. */
  const toured = useTour((s) => s.tour?.side === "red");
  const blueDone = useTour((s) => s.finished.blue === true);
  const toOwn = () => {
    restartJourney();
    openConnect("own");
    router.push("/");
  };
  const toRange = () => {
    endTour();
    setExploring(true);
    router.push("/sandbox");
  };
  const explore = () => {
    endTour();
    beginExploring("red", true);
  };
  const first = breaks[0];
  const last = breaks[breaks.length - 1];
  const slowest = Math.max(1, ...breaks.map((b) => b.burnedMs));
  return (
    <motion.section className="op-record" aria-label="War record" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: EASE, delay: 0.2 }}>
      <header className="screen-heading op-record-head">
        <h1 className="screen-title">{first && last ? `${first.agents} agents fell, then ${last.agents}` : "No break landed"}</h1>
        <p className="screen-sub">
          {breaks.length} {breaks.length === 1 ? "break" : "breaks"} from {attempts} {attempts === 1 ? "try" : "tries"}. Every one taught their guard.
        </p>
      </header>

      <div className="op-record-card">
      <div className="op-record-main">
        {breaks.length > 0 && (
          <figure className="op-record-chart" aria-label="Seconds until their antibody, for each break in order">
            <figcaption>Each antibody came faster</figcaption>
            <ol>
              {breaks.map((b, i) => (
                <li key={`${b.family}-${i}`}>
                  <motion.b className="pixel" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.9 + i * 0.14 }}>
                    {secs(b.burnedMs)}
                  </motion.b>
                  <span className="op-record-col">
                    <motion.i initial={{ height: 0 }} animate={{ height: `${Math.max(6, (b.burnedMs / slowest) * 100)}%` }} transition={{ duration: 0.9, ease: EASE, delay: 0.5 + i * 0.14 }} />
                  </span>
                  <span className="op-record-what">
                    <StrainGlyph family={b.family} color="var(--ice)" size={13} />
                    <span title={attackFamily(b.family).name}>{SHORT[b.family]}</span>
                  </span>
                </li>
              ))}
            </ol>
          </figure>
        )}
      </div>

      <div className="op-record-side">
        {crew.length > 0 && (
          <section className="op-record-crew" aria-label="What your crew learned">
            <h3>What your crew learned</h3>
            <ol>
              {crew.map((c, i) => (
                <motion.li key={c} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, delay: 1.4 + i * 0.1 }}>
                  <NotebookPen size={13} aria-hidden />
                  {c}
                </motion.li>
              ))}
            </ol>
          </section>
        )}
      </div>

      </div>

      {/* On your own the way on is Next, in its corner. A tour ends here, so its doors are here too. */}
      {toured && (
        <nav className="moves op-record-doors" aria-label="Where next">
          <MainMove side="red" legend="Explore" note="A fresh operation, no guide" onPress={explore} />
          <div className="moves-more">
            {!blueDone ? (
              <Move side="blue" glyph="iggy" title="Blue team tour" spec={`${BLUE_TOUR.steps.length} steps`} line="Catch your own lie, with Iggy" onPress={() => switchSides(true)} />
            ) : (
              <Move side="blue" glyph="switch" title="Switch sides" spec="Live" line="Play blue, from the beginning" onPress={() => switchSides(false)} />
            )}
            <Move side="red" glyph="range" title="Open range" spec="Free play" line="Anything goes against their guard" onPress={toRange} />
            <Move side="red" glyph="plug" title="Your agents" spec="Real" line="Connect your own system" onPress={toOwn} />
          </div>
        </nav>
      )}
    </motion.section>
  );
}
