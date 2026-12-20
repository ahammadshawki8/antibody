"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { caseTimes, useShift } from "@/lib/shift";
import { usePlayback, useWorld } from "@/lib/store";
import { reducedMotion } from "@/lib/go";
import { BrandMark } from "./Brand";

const SEEN = "antibody.opening.v1";
const CLIMB_MS = 5200;
const HOLD_MS = 900;
const REWIND_MS = 1700;
/** How much of the calm opening the title may play through before it waits. */
const TITLE_UNTIL = 24_000;
const EASE = [0.16, 1, 0.3, 1] as const;

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function toTitle() {
  useShift.setState({ intro: "title" });
  usePlayback.setState({ lens: { t: 0, until: TITLE_UNTIL } });
  try {
    localStorage.setItem(SEEN, "1");
  } catch {
    // Storage can be refused; the opening then simply plays again next time.
  }
}

/** The shift begins: the story carries on from wherever the title left it. */
function begin() {
  const { lens } = usePlayback.getState();
  useShift.setState({ intro: "done" });
  usePlayback.setState({ t: Math.min(lens?.t ?? 0, TITLE_UNTIL), lens: null, playing: true, speed: 1 });
}

/**
 * The opening (first visit only): drop into the outbreak while the count climbs, rewind to before it
 * started, then say what this is. Any click or key skips ahead. `/?opening` plays it again.
 */
export function Intro({ home }: { home: boolean }) {
  const intro = useShift((s) => s.intro);
  const ready = useShift((s) => s.ready);

  // Landing on another screen first: no opening, the story just runs.
  useEffect(() => {
    if (home || useShift.getState().intro === "done") return;
    useShift.setState({ intro: "done" });
    usePlayback.setState({ lens: null, playing: true });
  }, [home]);

  useEffect(() => {
    if (!home || intro !== "boot") return;
    const start = () => {
      let seen = false;
      try {
        seen = localStorage.getItem(SEEN) !== null;
      } catch {
        // Treat as a first visit.
      }
      const asked = new URLSearchParams(window.location.search).has("opening");
      if (reducedMotion() || (seen && !asked)) toTitle();
      else useShift.setState({ intro: "cold" });
    };
    if (ready) {
      start();
      return;
    }
    // Without WebGL the scene never reports ready: go straight to the title.
    const id = setTimeout(toTitle, 7000);
    return () => clearTimeout(id);
  }, [home, intro, ready]);

  useEffect(() => {
    if (intro !== "cold") return;
    const { story } = usePlayback.getState();
    const from = story.events.find((e) => e.type === "infection.spread")!.t - 1500;
    const to = caseTimes(story).flaggedAt - 100;
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const ms = now - t0;
      let t: number;
      if (ms < CLIMB_MS) t = from + (to - from) * (ms / CLIMB_MS);
      else if (ms < CLIMB_MS + HOLD_MS) t = to;
      else t = to * (1 - ease(Math.min(1, (ms - CLIMB_MS - HOLD_MS) / REWIND_MS)));
      usePlayback.setState({ lens: { t, until: t } });
      if (ms < CLIMB_MS + HOLD_MS + REWIND_MS) raf = requestAnimationFrame(frame);
      else toTitle();
    };
    raf = requestAnimationFrame(frame);
    const skip = (e: Event) => {
      if (e instanceof KeyboardEvent && (e.metaKey || e.ctrlKey || e.altKey || e.key === "Tab")) return;
      e.preventDefault();
      e.stopPropagation();
      toTitle();
    };
    window.addEventListener("pointerdown", skip, true);
    window.addEventListener("keydown", skip, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", skip, true);
      window.removeEventListener("keydown", skip, true);
    };
  }, [intro]);

  if (!home) return null;
  return (
    <AnimatePresence mode="wait">
      {intro === "boot" && (
        <motion.div key="boot" className="boot" role="status" aria-label="Loading the Hive" exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
          <BrandMark size={44} />
        </motion.div>
      )}
      {intro === "cold" && <ColdOpen key="cold" />}
      {intro === "title" && <Title key="title" />}
    </AnimatePresence>
  );
}

function ColdOpen() {
  const affected = useWorld((w) => w.affectedCustomers);
  const agents = useWorld((w) => Object.values(w.agents).filter((a) => a.infectedAt !== null).length);
  return (
    <motion.div className="cold" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }}>
      <p className="cold-count">
        <span className="pixel cold-num">{String(affected).padStart(2, "0")}</span>
        <span className="cold-text">customers asked for their one-time code, by {agents === 1 ? "one support agent" : `${agents} support agents`} that learned it from one memory</span>
      </p>
      <p className="cold-skip">Click to skip</p>
    </motion.div>
  );
}

function Title() {
  // Enter or Space starts too, unless the keyboard is on another control.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "Enter" && e.key !== " ") || (e.target as HTMLElement)?.closest("a, button")) return;
      e.preventDefault();
      begin();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <motion.div
      className="title-block"
      initial={{ opacity: 0, y: 24, filter: "blur(10px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      // The heading shrinks up into the place of the first chapter title.
      exit={{ opacity: 0, scale: 0.5, top: 72, transition: { duration: 0.6, ease: EASE, opacity: { duration: 0.35, delay: 0.2 } } }}
      transition={{ duration: 0.9, ease: EASE }}
    >
      <h1 className="title-h">Shared memory that heals itself</h1>
      <p className="title-p">
        Eight AI agents run customer support for TakaPay, a mobile wallet, and all of them learn from one shared memory. Tonight you are on call for it.
      </p>
      <button type="button" className="go-button" onClick={begin}>
        Start the shift
      </button>
    </motion.div>
  );
}
