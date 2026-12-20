"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useShallow } from "zustand/shallow";
import { SHIFT_START } from "@/lib/case";
import { gist } from "@/lib/gist";
import { useStoryIndex } from "@/lib/data";
import { caseTimes, useShift } from "@/lib/shift";
import { usePlayback, useWorld } from "@/lib/store";
import { reducedMotion } from "@/lib/go";

const SEEN = "antibody.opening.v1";
/** The first bad reply is read, the rest pile up, the count lands, and all of it rewinds. */
const READ_MS = 1200;
const CLIMB_MS = 3900;
const HOLD_MS = 2200;
const REWIND_MS = 1400;
/** The words do not wait for the 3D scene longer than this. */
const SCENE_MS = 2500;
/** How much of the calm shift the title may play through before it waits. */
const TITLE_UNTIL = 24_000;
const EASE = [0.16, 1, 0.3, 1] as const;

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function toTitle() {
  useShift.setState({ intro: "title" });
  usePlayback.setState({ lens: { t: SHIFT_START, until: TITLE_UNTIL } });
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
  usePlayback.setState({ t: Math.min(lens?.t ?? SHIFT_START, TITLE_UNTIL), lens: null, playing: true, speed: 1 });
}

/**
 * The opening (first visit only): one bad reply, then the same reply from agent after agent, then a
 * rewind to before it started and what this is. Any click or key skips ahead. `/?opening` plays it
 * again. The words are on screen at once; the Hive fades in behind them when it has loaded.
 */
export function Intro({ home }: { home: boolean }) {
  const intro = useShift((s) => s.intro);

  // Landing on another screen first: no opening, the story just runs.
  useEffect(() => {
    if (home || useShift.getState().intro === "done") return;
    useShift.setState({ intro: "done" });
    usePlayback.setState({ lens: null, playing: true });
  }, [home]);

  useEffect(() => {
    if (!home || intro !== "boot") return;
    let seen = false;
    try {
      seen = localStorage.getItem(SEEN) !== null;
    } catch {
      // Treat as a first visit.
    }
    const asked = new URLSearchParams(window.location.search).has("opening");
    if (reducedMotion() || (seen && !asked)) toTitle();
    else useShift.setState({ intro: "cold" });
  }, [home, intro]);

  useEffect(() => {
    if (intro !== "cold") return;
    const { story } = usePlayback.getState();
    const from = story.events.find((e) => e.type === "infection.spread")!.t + 50;
    const to = caseTimes(story).flaggedAt - 100;
    const born = performance.now();
    let t0: number | null = null;
    let raf = 0;
    const frame = (now: number) => {
      if (t0 === null && (useShift.getState().ready || now - born > SCENE_MS)) t0 = now;
      const ms = t0 === null ? 0 : now - t0;
      const climbed = READ_MS + CLIMB_MS;
      let t: number;
      if (ms < climbed) t = from + (to - from) * Math.max(0, (ms - READ_MS) / CLIMB_MS);
      else if (ms < climbed + HOLD_MS) t = to;
      else t = to + (SHIFT_START - to) * ease(Math.min(1, (ms - climbed - HOLD_MS) / REWIND_MS));
      usePlayback.setState({ lens: { t, until: t } });
      if (ms < climbed + HOLD_MS + REWIND_MS) raf = requestAnimationFrame(frame);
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
      {intro === "cold" && <ColdOpen key="cold" />}
      {intro === "title" && <Title key="title" />}
    </AnimatePresence>
  );
}

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];

/** The outbreak in its own words: every line is a reply a customer really got. */
function ColdOpen() {
  const idx = useStoryIndex();
  const lines = useWorld(useShallow((w) => w.customers.filter((c) => c.harmedAt !== null).sort((a, b) => a.harmedAt! - b.harmedAt!).map((c) => `${c.ticketId}|${c.agentId}`)));
  const agents = new Set(lines.map((l) => l.split("|")[1])).size;
  const total = usePlayback((s) => caseTimes(s.story).flaggedAt - 100);
  const landed = useWorld((w) => w.t >= total - 1);
  const sentence = usePlayback((s) => {
    const bad = s.story.events.find((e) => e.type === "decision.made" && e.decision.outcome === "harmful");
    return bad?.type === "decision.made" ? gist(bad.decision.reply) : "";
  });
  return (
    <motion.div className="cold" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }}>
      <ul className="cold-lines">
        {lines.map((l) => {
          const [ticket, agent] = l.split("|") as [string, string];
          return (
            <li key={ticket} className="cold-line">
              <span className="cold-who">{idx.agents.get(agent)?.name}</span>
              <span className="cold-said">{sentence}</span>
            </li>
          );
        })}
      </ul>
      <p className="cold-sum" data-on={landed}>
        One bad memory taught {WORDS[agents] ?? agents} support agents to ask customers for their one-time code.
      </p>
      <button type="button" className="quiet-button cold-skip">
        Skip
      </button>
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
        Eight AI agents run customer support for TakaPay, a mobile wallet, and all of them learn from one shared memory.
        <strong>Tonight you are on call.</strong>
      </p>
      <button type="button" className="go-button" onClick={begin}>
        Start the shift
      </button>
    </motion.div>
  );
}
