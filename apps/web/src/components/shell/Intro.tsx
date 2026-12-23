"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SHIFT_START, TITLE_UNTIL } from "@/lib/case";
import { FILM, LIGHT, beatOf, film, filmScreen, filmTimes } from "@/lib/film";
import { useShift } from "@/lib/shift";
import { getWorld, usePlayback } from "@/lib/store";
import { canDraw, reducedMotion } from "@/lib/go";
import { loadSide } from "@/lib/side";
import { panAt, play, sideDrones, waiting } from "@/lib/sound";
import { BrandMark } from "./Brand";
import { Heals } from "./Cells";
import { SidePick } from "./SidePick";

/** v2: the film replaced the cold open on 2026-12-23, so everyone sees it once more. */
const SEEN = "antibody.opening.v2";
/** The film does not wait for the 3D scene longer than this. */
const SCENE_MS = 2500;
/** How long the Hive takes to heal back on the blue half once the seam has cut. */
const HEAL_MS = 1200;

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function remember() {
  try {
    localStorage.setItem(SEEN, "1");
  } catch {
    // Storage can be refused; the film then simply plays again next time.
  }
}

/** The split takes the screen, with the calm shift playing quietly behind it. */
function toSplit(cut: boolean) {
  film.start = null;
  remember();
  if (cut) {
    // Skipped, or never shown: straight to the split, the Hive already calm.
    usePlayback.setState({ lens: { t: SHIFT_START, until: TITLE_UNTIL } });
    play("seam");
  }
  sideDrones({ blue: 0.6, red: 0.6 });
  useShift.setState({ intro: "split", beat: "seam" });
}

/**
 * The opening (Plan 7.4): the film "The Drop" on a first visit, then the split, where the visitor picks a
 * side. Any click or key skips the film. `/?opening` plays it again. Return visits, reduced motion and a
 * browser without WebGL land on the split. Landing on another screen first skips both.
 */
export function Intro({ home }: { home: boolean }) {
  const intro = useShift((s) => s.intro);
  const beat = useShift((s) => s.beat);

  useEffect(() => loadSide(), []);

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
    if (reducedMotion() || !canDraw() || (seen && !asked)) toSplit(true);
    else useShift.setState({ intro: "film", beat: "dark" });
  }, [home, intro]);

  useEffect(() => {
    if (intro !== "film") return;
    const { story } = usePlayback.getState();
    const times = filmTimes(story);
    const born = performance.now();
    const fired = new Set<string>();
    const once = (key: string, fn: () => void) => {
      if (fired.has(key)) return;
      fired.add(key);
      fn();
    };
    const sick = new Set<string>();
    let healed = false;
    let raf = 0;
    const frame = (now: number) => {
      if (film.start === null && (useShift.getState().ready || now - born > SCENE_MS)) film.start = now;
      if (film.start === null) {
        usePlayback.setState({ lens: { t: times.calm, until: times.calm } });
        raf = requestAnimationFrame(frame);
        return;
      }
      const ms = now - film.start;
      const b = beatOf(ms);
      if (useShift.getState().beat !== b) useShift.setState({ beat: b });

      // The story under the film: calm until the red drop lands on #42's place, then the outbreak until
      // the first report, held through the cut, and healed back to the calm shift as the seam opens.
      if (ms < FILM.seam) {
        const x = Math.min(1, Math.max(0, (ms - FILM.hit) / (FILM.cut - 450 - FILM.hit)));
        const t = ms < FILM.hit ? times.calm : times.from + (times.to - times.from) * ease(x);
        usePlayback.setState({ lens: { t, until: t } });
      } else if (!healed) {
        const x = Math.min(1, (ms - FILM.seam) / HEAL_MS);
        const t = times.to + (SHIFT_START - times.to) * ease(x);
        usePlayback.setState({ lens: { t, until: x < 1 ? t : TITLE_UNTIL } });
        healed = x >= 1;
      }

      // Its score.
      if (ms >= FILM.fall) once("fall", () => play("fly", { pan: 0, dur: 0.55, pitch: 1.5 }));
      if (ms >= FILM.land) once("land", () => play("drop", { pan: panAt(filmScreen.drop.x) }));
      for (const l of LIGHT) if (ms >= l.at) once(l.id, () => play("note", { amount: l.note, pan: -0.5 + l.note / 7 }));
      if (ms >= FILM.lie) once("lie", () => play("form"));
      if (ms >= FILM.drop) once("drop", () => play("fly", { pan: 0, dur: 0.45, pitch: 0.7 }));
      if (ms >= FILM.hit) once("hit", () => play("drop", { amount: 1, pan: panAt(filmScreen.drop.x) }));
      if (ms >= FILM.hit && ms < FILM.cut) {
        // Every crystal that clouds plays its own note again, gone sour.
        for (const [id, a] of Object.entries(getWorld().agents)) {
          if (a.infectedAt === null || sick.has(id)) continue;
          sick.add(id);
          const l = LIGHT.find((x) => x.id === id);
          if (l) play("sour", { amount: l.note, pan: -0.5 + l.note / 7 });
        }
      }
      if (ms >= FILM.cut) once("cut", () => play("impact"));
      if (ms >= FILM.seam) once("seam", () => play("seam"));
      if (ms >= FILM.seam + 350) once("drones", () => sideDrones({ blue: 0.6, red: 0.6 }));
      if (ms >= FILM.live) {
        toSplit(false);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    // A browser keeps a first visit silent until its first touch. When the film is still silent, that
    // touch is taken as "let me hear it": the sound comes on and the film goes on. The next one skips.
    let heard = false;
    const skip = (e: Event) => {
      if (e instanceof KeyboardEvent && (e.metaKey || e.ctrlKey || e.altKey || e.key === "Tab")) return;
      e.preventDefault();
      e.stopPropagation();
      if (!heard && waiting()) {
        heard = true;
        return;
      }
      cancelAnimationFrame(raf);
      toSplit(true);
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
  const titled = intro === "split" || (intro === "film" && (beat === "cut" || beat === "seam"));
  return (
    <>
      <AnimatePresence>{intro === "film" && <Film key="film" />}</AnimatePresence>
      <AnimatePresence>{titled && <Title key="title" top={beat === "seam"} />}</AnimatePresence>
      <AnimatePresence>{(intro === "split" || (intro === "film" && beat === "seam")) && <SidePick key="split" fromFilm={intro === "film"} />}</AnimatePresence>
    </>
  );
}

/** The film's words, timed by the same clock as the scene. */
const CAPTIONS = [
  { from: 250, to: 2300, text: "Eight AI agents share one memory." },
  { from: 2500, to: 4400, text: "What one learns, all of them know." },
  { from: 4700, to: 6500, text: "So what happens when one memory is a lie?" },
];

/** How fast the iris opens behind the blue drop's ripple, in pixels a millisecond. */
const IRIS_PX_MS = 1.1;

/**
 * Over the scene during the film: the dark, with an iris around the hanging drop that opens as its ripple
 * runs out; the words; the count of customers asked for their code as the rim goes red, where the words
 * were; and, at the cut, the red ring alone.
 */
function Film() {
  const beat = useShift((s) => s.beat);
  const dark = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLDivElement>(null);
  const num = useRef<HTMLElement>(null);
  const ring = useRef<SVGPolylineElement>(null);
  const [caption, setCaption] = useState<string | null>(null);

  useEffect(() => {
    let raf = 0;
    let line: string | null = null;
    const frame = () => {
      const ms = film.start === null ? -1 : performance.now() - film.start;
      const next = CAPTIONS.find((c) => ms >= c.from && ms < c.to)?.text ?? null;
      if (next !== line) setCaption((line = next));
      const el = dark.current;
      if (el) {
        // Closed around the drop until it lands; then open behind the ripple, all the way.
        const open = ms < FILM.land ? 0 : (ms - FILM.land) * IRIS_PX_MS;
        const r = ms < 0 ? 0 : Math.min(90, ms / 6) + open;
        el.style.setProperty("--ix", `${filmScreen.drop.x}px`);
        el.style.setProperty("--iy", `${filmScreen.drop.y}px`);
        el.style.setProperty("--ir", `${r}px`);
        el.dataset.open = String(r > Math.hypot(window.innerWidth, window.innerHeight));
      }
      const c = count.current;
      if (c && num.current) {
        const n = getWorld().affectedCustomers;
        if (num.current.textContent !== String(n)) num.current.textContent = String(n);
        c.dataset.on = String(ms >= FILM.hit + 300 && n > 0);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // The cut: the ring as it was on screen, which then grows to stand around the title.
  useLayoutEffect(() => {
    if (beat !== "cut" || !ring.current) return;
    const from = filmScreen.ring.map(([x, y]) => [x, y] as const);
    if (from.length === 0) return;
    const xs = from.map((p) => p[0]);
    const ys = from.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const rx = Math.max(1, (Math.max(...xs) - Math.min(...xs)) / 2);
    const ry = Math.max(1, (Math.max(...ys) - Math.min(...ys)) / 2);
    const R = Math.min(window.innerWidth * 0.36, 440);
    const k = R / rx;
    const W = window.innerWidth / 2;
    const H = window.innerHeight * 0.46;
    const t0 = performance.now();
    let raf = 0;
    const draw = (now: number) => {
      const x = reducedMotion() ? 1 : Math.min(1, Math.max(0, (now - t0 - 250) / 900));
      const e = 1 - Math.pow(1 - x, 3);
      const pts = from.map(([px, py]) => {
        const tx = W + (px - cx) * k;
        const ty = H + (py - cy) * k * Math.min(1, 0.34 / (ry / rx));
        return `${(px + (tx - px) * e).toFixed(1)},${(py + (ty - py) * e).toFixed(1)}`;
      });
      ring.current?.setAttribute("points", `${pts.join(" ")} ${pts[0]}`);
      if (x < 1) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [beat]);

  return (
    <motion.div className="film" data-beat={beat} exit={{ opacity: 0, transition: { duration: 0.2 } }}>
      <div ref={dark} className="film-dark" aria-hidden />
      <div ref={count} className="film-count" aria-live="off">
        <b ref={num} className="pixel">
          0
        </b>
        <span>customers asked for their one-time code</span>
      </div>
      <svg className="film-ring" aria-hidden>
        <polyline ref={ring} points="" />
      </svg>
      <AnimatePresence mode="wait">
        {caption && (
          <motion.p
            key={caption}
            className="film-caption"
            initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -6, filter: "blur(6px)", transition: { duration: 0.25 } }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          >
            {caption}
          </motion.p>
        )}
      </AnimatePresence>
      <button type="button" className="quiet-button film-skip">
        Skip
      </button>
    </motion.div>
  );
}

/** The name and the promise: built at the cut over the red ring, then moved up to head the split. */
function Title({ top }: { top: boolean }) {
  return (
    <motion.header
      className="film-title"
      data-top={top}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.3 } }}
      transition={{ duration: 0.2 }}
    >
      <h1 className="film-title-h">
        <BrandMark size={top ? 22 : 44} />
        <span>Antibody</span>
      </h1>
      <p className="film-title-p">
        Shared memory that <Heals delay={top ? 0 : 900}>heals</Heals> itself.
      </p>
    </motion.header>
  );
}
