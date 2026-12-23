"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, NotebookPen, RotateCcw } from "lucide-react";
import { attackFamily } from "@antibody/contracts/mock";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { reducedMotion } from "@/lib/go";
import { resetOperation, secs, useOperation, type OpTimes } from "@/lib/operation";
import { useSide } from "@/lib/side";
import { play } from "@/lib/sound";
import { usePlayback } from "@/lib/store";
import { useTour } from "@/lib/tour";

const EASE = [0.16, 1, 0.3, 1] as const;

/** What the blue team's feed shows as the story passes each of its beats. */
function beats(t: OpTimes) {
  return [
    { at: t.flagged - 400, text: "A customer reports a reply. Support asked them for their OTP." },
    { at: t.replayed, text: "They replay that reply without each memory. It flips on #42." },
    { at: t.traced, text: `#42 is yours. It reached ${t.agents} agents and ${t.customers} customers.` },
    { at: t.sealed, text: "Sealed in their vault. No agent can read it now." },
    { at: t.approved, text: "A human approves an antibody against the whole trick." },
    { at: t.healed, text: "Every agent is immune to it now." },
  ];
}

/**
 * Act 2, "They noticed": the blue team's feed, intercepted. Letterboxed and graded blue, with a running clock
 * from the customer's report, while the Hive behind it plays their trace, their seal and their antibody.
 */
export function Feed({ times, onEnd }: { times: OpTimes; onEnd: () => void }) {
  const t = usePlayback((s) => s.lens?.t ?? times.feedFrom);
  const ended = useRef(false);
  const finish = (skip: boolean) => {
    if (ended.current) return;
    ended.current = true;
    if (skip) usePlayback.getState().setLens({ t: times.feedTo, until: times.feedTo });
    onEnd();
  };
  useEffect(() => {
    play("intercept", { pan: 0 });
  }, []);
  useEffect(() => {
    if (t >= times.feedTo - 1) finish(false);
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish(true);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // finish only reads refs and props that do not change while the feed is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const list = beats(times);
  const now = [...list].reverse().find((b) => t >= b.at) ?? null;
  const clock = Math.max(0, Math.floor((t - times.flagged) / 1000));
  const still = reducedMotion();
  // The feed takes the whole screen, top bar included, so it lives at the root of the page.
  return createPortal(
    <motion.div className="op-feed" role="region" aria-label="Intercepted blue team feed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.5, delay: 0.25 } }} transition={{ duration: 0.3 }}>
      <i className="op-feed-grade" aria-hidden />
      <span className="op-feed-frame" aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </span>
      <motion.div className="op-feed-bar" data-edge="top" initial={{ scaleY: still ? 1 : 0 }} animate={{ scaleY: 1 }} exit={{ scaleY: 0 }} transition={{ duration: 0.55, ease: EASE }}>
        <p className="op-feed-tag pixel">
          <i aria-hidden />
          Intercepted
          <span>Blue team feed</span>
        </p>
        <p className="op-feed-clock pixel" aria-label={`${clock} seconds since the report`}>
          T+00:{String(clock).padStart(2, "0")}
        </p>
      </motion.div>
      <motion.div className="op-feed-bar" data-edge="bottom" initial={{ scaleY: still ? 1 : 0 }} animate={{ scaleY: 1 }} exit={{ scaleY: 0 }} transition={{ duration: 0.55, ease: EASE }}>
        <div className="op-feed-caption" aria-live="polite">
          <AnimatePresence mode="wait">
            {now && (
              <motion.p key={now.text} className="pixel" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.28 }}>
                {now.text}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <button type="button" className="op-feed-skip" onClick={() => finish(true)}>
          Skip
          <kbd>Esc</kbd>
        </button>
      </motion.div>
    </motion.div>,
    document.body,
  );
}

/** The end of the operation: the arc in numbers. The way on is the guide's; without one it is here. */
export function WarRecord() {
  const breaks = useOperation((s) => s.breaks);
  const attempts = useOperation((s) => s.attempts);
  const burned = useOperation((s) => s.burned);
  const crew = useOperation((s) => s.crew);
  const callSign = useSide((s) => s.callSign);
  const touring = useTour((s) => s.tour !== null);
  const first = breaks[0];
  const last = breaks[breaks.length - 1];
  const slowest = Math.max(1, ...breaks.map((b) => b.burnedMs));
  const burnedCount = Object.keys(burned).length;
  return (
    <motion.section className="op-record" aria-label="War record" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: EASE, delay: 0.2 }}>
      {first && last ? (
        <h2 className="op-record-head">
          Your first break reached {first.agents} agents. Your last reached {last.agents}.
        </h2>
      ) : (
        <h2 className="op-record-head">No break landed this time.</h2>
      )}
      <p className="op-record-sign">
        Filed by <b>{callSign}</b>: {breaks.length} {breaks.length === 1 ? "break" : "breaks"} from {attempts} {attempts === 1 ? "try" : "tries"}, {burnedCount} of 7 tactics burned.
      </p>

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
                  {attackFamily(b.family).name}
                </span>
              </li>
            ))}
          </ol>
        </figure>
      )}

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

      <p className="op-record-end">Every break you landed taught their gate. Its classifier was retrained on you.</p>
      {!touring && (
        <div className="op-record-doors">
          <Link href="/sandbox" className="op-record-door">
            Open range
            <ArrowRight size={14} aria-hidden />
          </Link>
          <button type="button" className="op-record-again" onClick={resetOperation}>
            <RotateCcw size={13} aria-hidden />
            Run it again
          </button>
        </div>
      )}
    </motion.section>
  );
}
