"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { NotebookPen } from "lucide-react";
import type { AttackFamilyId } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { MainMove, Move } from "@/components/shell/NextMoves";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { reducedMotion } from "@/lib/go";
import { beginExploring, restartJourney, setExploring, switchSides } from "@/lib/journey";
import { openConnect } from "@/lib/system";
import { secs, useOperation, type OpTimes } from "@/lib/operation";
import { usePlayback } from "@/lib/store";
import { endTour, useTour } from "@/lib/tour";
import { BLUE_TOUR } from "@/lib/tours/blue";

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * What the blue team's feed shows as the story passes each of its beats: a subtitle for the moment, and a
 * line in their case log, stamped with the time since the report. The log shows the whole procedure from the
 * start, still to come in grey, so the speed of it is the thing you watch.
 */
function beats(t: OpTimes) {
  return [
    { at: t.flagged - 400, log: "Customer report", text: "A customer reports a reply. Support asked them for their one-time code." },
    { at: t.replayed, log: "Replay without each memory", text: "They replay that reply without each memory. It flips on #42." },
    { at: t.traced, log: "Patient Zero: #42", yours: true, text: `#42 is yours. It reached ${t.agents} agents and ${t.customers} customers.` },
    { at: t.sealed, log: "Sealed in the vault", text: "Sealed in their vault. No agent can read it now." },
    { at: t.approved, log: "Antibody approved", text: "A human approves an antibody against the whole trick." },
    { at: t.healed, log: "Every agent immune", text: "Every agent is immune to it now." },
  ];
}
const stamp = (ms: number) => `00:${String(Math.max(0, Math.floor(ms / 1000))).padStart(2, "0")}`;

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
      <motion.ol className="op-feed-log" aria-label="Their case log" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE, delay: 0.4 }}>
        {list.map((b) => {
          const done = t >= b.at;
          return (
            <li key={b.log} data-done={done} data-yours={b.yours || undefined}>
              <i aria-hidden />
              <span>{b.log}</span>
              {b.yours && done && <em>Yours</em>}
              <time className="pixel">{done ? stamp(b.at - times.flagged) : "--:--"}</time>
            </li>
          );
        })}
      </motion.ol>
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
