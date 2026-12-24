"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { RefreshCw } from "lucide-react";
import { SHIFT_START, TITLE_UNTIL } from "@/lib/case";
import { canDraw, diveTo, reducedMotion } from "@/lib/go";
import { agentPosition } from "@/lib/hive";
import { useShift } from "@/lib/shift";
import { SEAM_DEG, SIDES, chooseSide, rerollCallSign, splitView, useSide, type Side } from "@/lib/side";
import { BEATS, beginPlannedEntry, planEntry, useJourney } from "@/lib/journey";
import { TOURS_READY, beginPlannedTour, planTour, useTour } from "@/lib/tour";
import { BLUE_TOUR } from "@/lib/tours/blue";
import { RED_TOUR } from "@/lib/tours/red";
import { play, sideDrones } from "@/lib/sound";
import { usePlayback } from "@/lib/store";
import { Decode } from "./Decode";
import { FrontLine } from "./FrontLine";
import { SideKey } from "./SideKey";

/** The tours are the next pieces of work (Plan 7.5, 7.6). Until one exists, its side goes straight in. */
/** How far the seam slides toward the other side when a half leans forward. */
const LEAN = 0.1;

/**
 * The split's first beat, in ms from it appearing: "Pick a side" lands big in the middle, holds, then
 * shrinks into its place over the halves; only then do the plates, the call sign and the name arrive.
 */
export const ASK_MS = { shrink: 1750, settled: 2250 };

/**
 * The arrows either side of "Pick a side" ask for their side. In the calm they take turns; the half leaning
 * forward asks eagerly, and the other waits. `start` is from the question settling into place.
 */
const HOP = { calm: 2400, eager: 1350, wind: 180, settle: 920, start: 1100 };

/**
 * One ask, sampled every 8 ms from a damped spring so it has no seams: the arrow winds back 2.5 px squashed,
 * is let go toward its side stretched long in proportion to its speed and a little brighter, swings out to
 * `reach`, comes back just past where it began, out once more, smaller, and settles. Then it rests until
 * the period ends. `toward` is -1 for the arrow pointing left and 1 for the one pointing right. Only
 * transform and filter move, so it runs on the compositor.
 */
function hopFrames(period: number, reach: number, toward: number): Keyframe[] {
  const w = 2 * Math.PI * 2;
  const z = 0.4;
  const wd = w * Math.sqrt(1 - z * z);
  const x0 = -2.5;
  const at = (v0: number, t: number) => Math.exp(-z * w * t) * (x0 * Math.cos(wd * t) + ((v0 + z * w * x0) / wd) * Math.sin(wd * t));
  const peak = (v0: number) => {
    let m = 0;
    for (let t = 0; t < 0.25; t += 0.001) m = Math.max(m, at(v0, t));
    return m;
  };
  // The release speed that makes the first swing reach `reach`.
  let lo = 0;
  let hi = 4000;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (peak(mid) < reach) lo = mid;
    else hi = mid;
  }
  const v0 = lo;
  const frames: Keyframe[] = [];
  const push = (ms: number, x: number, d: number, glow: number) =>
    frames.push({
      offset: Math.min(1, ms / period),
      transform: `translateX(${(x * toward).toFixed(2)}px) scale(${(1 + d).toFixed(3)}, ${(1 - 0.6 * d).toFixed(3)})`,
      filter: `brightness(${(1 + glow).toFixed(3)})`,
    });
  for (let ms = 0; ms <= HOP.wind; ms += 8) {
    const p = ms / HOP.wind;
    const e = p * p * (3 - 2 * p);
    push(ms, x0 * e, -0.12 * e, 0);
  }
  for (let ms = 8; ms <= HOP.settle; ms += 8) {
    const t = ms / 1000;
    const speed = Math.abs(at(v0, t + 0.001) - at(v0, t - 0.001)) / 0.002 / v0;
    // The squash gives way to the stretch in the first frames after letting go, not all at once.
    const d = 0.16 * speed + (-0.12 - 0.16 * speed) * Math.exp(-ms / 24);
    const land = ms > HOP.settle - 120 ? (HOP.settle - ms) / 120 : 1;
    push(HOP.wind + ms, at(v0, t) * land, d * land, 0.75 * speed * land);
  }
  push(period, 0, 0, 0);
  return frames;
}

type Ask = "calm" | "eager" | "rest";

/**
 * Runs the arrows' asks. Both copies of an arrow (one in each half) share a start time, so they move as
 * one. A change of mode waits for the hop in progress to come to rest, so an arrow never jumps.
 */
function arrowAsks(root: HTMLElement) {
  const clock = () => Number(document.timeline.currentTime ?? performance.now());
  const t0 = clock() + HOP.start;
  const frames = (mode: "calm" | "eager", side: Side) => hopFrames(HOP[mode], mode === "calm" ? 8 : 11, side === "blue" ? -1 : 1);
  const glyphs = (side: Side) => [...root.querySelectorAll<HTMLElement>(`.ask-arrow[data-to="${side}"] .ask-arrow-g`)];
  const state: Record<Side, { mode: Ask | null; anims: Animation[]; timer: number }> = {
    blue: { mode: null, anims: [], timer: 0 },
    red: { mode: null, anims: [], timer: 0 },
  };
  const restIn = (side: Side) => {
    const s = state[side];
    const a = s.anims[0];
    if (!a || a.startTime === null || s.mode === "rest" || !s.mode) return 0;
    const period = HOP[s.mode];
    const local = clock() - Number(a.startTime);
    if (local < 0) return 0;
    const into = local % period;
    const active = HOP.wind + HOP.settle;
    return into < active ? active - into : 0;
  };
  const set = (side: Side, mode: Ask) => {
    const s = state[side];
    window.clearTimeout(s.timer);
    if (s.mode === mode) return;
    s.timer = window.setTimeout(() => {
      s.anims.forEach((a) => a.cancel());
      s.anims = [];
      s.mode = mode;
      if (mode === "rest") return;
      const period = HOP[mode];
      const now = clock();
      let start = now;
      if (mode === "calm") {
        // Back to taking turns: the next turn that is this side's.
        const phase = t0 + (side === "red" ? period / 2 : 0);
        start = phase + Math.max(0, Math.ceil((now - phase) / period)) * period;
      }
      const hop = frames(mode, side);
      s.anims = glyphs(side).map((g) => {
        const a = g.animate(hop, { duration: period, iterations: Infinity });
        a.startTime = start;
        return a;
      });
    }, restIn(side));
  };
  return {
    lean(lean: Side | null, chosen: Side | null) {
      for (const side of ["blue", "red"] as const) set(side, chosen ? "rest" : !lean ? "calm" : lean === side ? "eager" : "rest");
    },
    stop() {
      for (const side of ["blue", "red"] as const) {
        window.clearTimeout(state[side].timer);
        state[side].anims.forEach((a) => a.cancel());
      }
    },
  };
}

/** Into the chosen side's home, once the flood covers the screen (or at once, with reduced motion). */
export function enterSide(side: Side) {
  sideDrones(null);
  if (side === "blue") enterBlue();
  else enterRed();
  beginPlannedEntry();
  beginPlannedTour();
}

/** The Blue team goes into the Hive itself: the shift starts from the calm. */
function enterBlue() {
  const at = usePlayback.getState().lens?.t ?? SHIFT_START;
  useShift.setState({ intro: "done", rippleAt: reducedMotion() ? null : performance.now() + 200 });
  usePlayback.setState({ t: at <= TITLE_UNTIL ? at : SHIFT_START, lens: null, playing: true, speed: 1 });
}

/**
 * The Red team goes out to the attackers in the dark, and through them to the place they attack from: the
 * operation, with its tour or without.
 */
function enterRed() {
  useShift.setState({ intro: "done" });
  usePlayback.setState({ t: SHIFT_START, lens: null, playing: true, speed: 1 });
  diveTo("/operation", agentPosition("attacker-2"));
}

/**
 * The split (Plan 7.4): the world cut in two along a white seam, the Hive on the blue half and the dark
 * outside it on the red. Leaning on a half (pointer or focus) widens it, brightens it, raises its drone and
 * opens its card; the other half drains of colour. Choosing presses its key, and `onPick` floods the
 * screen with that side's pixels while the world changes underneath (FrontLine.tsx).
 */
export function SidePick({ fromFilm, onPick }: { fromFilm: boolean; onPick: (side: Side) => void }) {
  const [entry] = useState(() => (fromFilm ? "film" : "direct"));
  const last = useSide((s) => s.last);
  const callSign = useSide((s) => s.callSign);
  /** The half leaning forward: whichever the pointer or the keyboard reached last. */
  const [leaning, setLeaning] = useState<Side | null>(null);
  const focused = useRef<Side | null>(null);
  const [chosen, setChosen] = useState<Side | null>(null);
  const split = useShift((s) => s.intro === "split");
  // The question first: big, then in its place. Reduced motion has it in place from the start.
  const [ask, setAsk] = useState<"big" | "set">(() => (reducedMotion() ? "set" : "big"));
  const [settled, setSettled] = useState(() => reducedMotion());
  const ready = split && settled;
  const root = useRef<HTMLDivElement>(null);
  // Without the 3D scene the halves carry their own colour.
  const [flat] = useState(() => !canDraw());
  const buttons = useRef<Record<Side, HTMLButtonElement | null>>({ blue: null, red: null });
  // The call sign decodes in once the split is ready, and again whenever it is rerolled.
  const [firstSign] = useState(callSign);
  const [signDelay] = useState(() => (reducedMotion() ? 0 : ASK_MS.settled + 300));
  /** Presses of the new call sign key: each one spins its arrow round once more. */
  const [spins, setSpins] = useState(0);
  // A return visit lands with the side they played last lit.
  const lean = chosen ?? leaning ?? (entry === "direct" ? last : null);
  // What each side would pick up: a tour left halfway, the visitor's own story, or nothing (a fresh start).
  const saved = useTour((s) => s.saved);
  const exploring = useJourney((s) => s.exploring);
  const reached = useJourney((s) => s.reached);
  const modeOf = (side: Side): "tour" | "story" | "new" => (saved?.side === side && !saved.done ? "tour" : exploring && reached > 0 ? "story" : "new");
  const anything = modeOf("blue") !== "new" || modeOf("red") !== "new";

  // One loop eases the seam, the lean and the grade, for the page and the scene's post pass alike.
  const want = useRef({ seam: 0.5, lean: 0 });
  useEffect(() => {
    want.current = {
      seam: chosen ? (chosen === "blue" ? 1.3 : -0.3) : lean === "blue" ? 0.5 + LEAN : lean === "red" ? 0.5 - LEAN : 0.5,
      lean: lean === "blue" ? -1 : lean === "red" ? 1 : 0,
    };
    splitView.chosen = chosen === "blue" ? -1 : chosen === "red" ? 1 : 0;
  }, [lean, chosen]);
  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 820px)");
    const still = reducedMotion();
    splitView.seam = 0.5;
    splitView.lean = 0;
    splitView.amount = entry === "film" && !still ? 0 : 1;
    let raf = 0;
    let before = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(64, now - before);
      before = now;
      const w = want.current;
      const k = still ? 1 : 1 - Math.exp(-dt / 120);
      splitView.narrow = narrow.matches;
      splitView.seam += (w.seam - splitView.seam) * k;
      splitView.lean += (w.lean - splitView.lean) * k;
      splitView.amount += (1 - splitView.amount) * (still ? 1 : 1 - Math.exp(-dt / 260));
      const el = root.current;
      if (el) {
        el.style.setProperty("--seam", splitView.seam.toFixed(4));
        el.style.setProperty("--lean", splitView.lean.toFixed(3));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      splitView.amount = 0;
      splitView.lean = 0;
      splitView.chosen = 0;
    };
  }, [entry]);

  // Each half's drone rises while it leans forward. The Hive's shared memory answers the blue side with a
  // ripple, the same place the blue half's rings of light come from.
  useEffect(() => {
    if (chosen) return;
    sideDrones(lean === "blue" ? { blue: 1, red: 0.3 } : lean === "red" ? { blue: 0.3, red: 1 } : { blue: 0.6, red: 0.6 });
    if (lean === "blue" && !reducedMotion()) useShift.setState({ rippleAt: performance.now() });
  }, [lean, chosen]);

  // The question's beats, with their sound: the letters land, it shrinks into its place, the plates power on.
  useEffect(() => {
    if (reducedMotion()) return;
    play("ask");
    const timers = [
      setTimeout(() => {
        setAsk("set");
        play("zip");
      }, ASK_MS.shrink),
      setTimeout(() => {
        setSettled(true);
        play("panel", { amount: 0, pan: -0.5 });
      }, ASK_MS.settled),
      setTimeout(() => play("panel", { amount: 1, pan: 0.5 }), ASK_MS.settled + 110),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);

  // The arrows start asking once the question is in its place.
  const asks = useRef<ReturnType<typeof arrowAsks> | null>(null);
  useEffect(() => {
    const el = root.current;
    if (ask !== "set" || !el || reducedMotion()) return;
    asks.current = arrowAsks(el);
    return () => {
      asks.current?.stop();
      asks.current = null;
    };
  }, [ask]);
  useEffect(() => asks.current?.lean(lean, chosen), [ask, lean, chosen]);

  // A return visit with something saved: the keyboard starts on the side that has it.
  const keep = saved && !saved.done ? saved.side : exploring && reached > 0 ? last : null;
  useEffect(() => {
    if (!ready || !keep) return;
    buttons.current[keep]?.focus({ preventScroll: true });
  }, [ready, keep]);

  const pick = (side: Side, how: "start" | "resume" | "explore") => {
    if (chosen) return;
    setChosen(side);
    chooseSide(side);
    planEntry(side, how);
    planTour(side === "blue" ? BLUE_TOUR : RED_TOUR, side, how === "explore" ? "none" : how);
    play("pick", { amount: side === "red" ? 1 : 0, pan: side === "red" ? 0.4 : -0.4 });
    sideDrones(side === "blue" ? { blue: 1, red: 0 } : { blue: 0, red: 1 });
    if (reducedMotion()) enterSide(side);
    else onPick(side);
  };

  /** A side with something saved carries on from it; anything else starts its tour at the top. */
  const way = (side: Side) => {
    const m = modeOf(side);
    return m === "tour" ? "resume" : m === "story" ? "explore" : "start";
  };

  const leanOn = (side: Side | null) => {
    if (chosen || side === leaning) return;
    setLeaning(side);
    if (side) play("side", { amount: side === "red" ? 1 : 0, pan: side === "red" ? 0.45 : -0.45 });
  };

  // Left and Right move between the halves, the way they sit on screen.
  const onKey = (e: React.KeyboardEvent) => {
    if (chosen || (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    buttons.current[e.key === "ArrowLeft" || e.key === "ArrowUp" ? "blue" : "red"]?.focus();
  };

  return (
    <motion.div
      ref={root}
      className="split"
      data-entry={entry}
      data-ready={ready}
      data-ask={ask}
      data-lean={lean ?? "none"}
      data-chosen={chosen ?? "none"}
      data-flat={flat}
      style={{ ["--seam-deg" as string]: `${SEAM_DEG}deg` }}
      onKeyDown={onKey}
      onPointerLeave={() => leanOn(focused.current)}
      exit={{ opacity: 0, transition: { duration: 0.5, delay: 0.15 } }}
    >
      {(["blue", "red"] as const).map((side) => (
        <section key={side} className="split-half" data-side={side} aria-hidden onPointerEnter={() => leanOn(side)} onClick={() => pick(side, way(side))}>
          <div className="split-door" />
        </section>
      ))}
      <FrontLine />
      <div className="split-holo" aria-hidden />
      <h2 className="sr-only">Pick a side</h2>
      <div className="split-ask" aria-hidden>
        {(["blue", "red"] as const).map((side) => (
          <div key={side} className="ask-half" data-side={side}>
            <p className="ask-line">
              <span className="ask-arrow" data-to="blue">
                <span className="ask-arrow-g">{"<"}</span>
              </span>
              {[...ASK].map((ch, i) => (
                <span key={i} className="ask-ch" style={{ ["--i" as string]: i }}>
                  {ch === " " ? "\u00a0" : ch}
                </span>
              ))}
              <span className="ask-arrow" data-to="red">
                <span className="ask-arrow-g">{">"}</span>
              </span>
            </p>
          </div>
        ))}
      </div>
      {(["blue", "red"] as const).map((side) => {
        const s = SIDES[side];
        const more = `split-more-${side}`;
        const mode = modeOf(side);
        const resume = mode !== "new" && !chosen;
        const tour = side === "blue" ? BLUE_TOUR : RED_TOUR;
        const state =
          mode === "tour" && saved
            ? `Tour saved at step ${saved.step + 1} of ${tour.steps.length}`
            : mode === "story"
              ? `Your story picks up at ${BEATS[reached - 1]}`
              : anything
                ? "Starts from the beginning"
                : null;
        return (
          <section
            key={side}
            className="split-card"
            data-side={side}
            aria-label={s.team}
            onPointerEnter={() => leanOn(side)}
            onClick={(e) => {
              if (!(e.target as HTMLElement).closest("button")) pick(side, way(side));
            }}
          >
            <i className="plate-bg" aria-hidden />
            <p className="plate-head">
              <i className="plate-led" aria-hidden />
              <span className="plate-team">{s.team}</span>
            </p>
            <PlateFrame role={s.role} />
            <h2 className="split-title">{s.title}</h2>
            <div className="split-more" id={more}>
              <div>
                <p className="split-line">{s.line}</p>
                <ol className="plate-will" aria-label="You will">
                  {s.youWill.map((w, i) => (
                    <li key={w}>
                      <span className="pixel" aria-hidden>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {w}
                    </li>
                  ))}
                </ol>
                <dl className="plate-spec">
                  {s.spec.map((x) => (
                    <div key={x.unit}>
                      <dt>{x.unit}</dt>
                      <dd className="pixel" aria-label={x.about ? `about ${x.value}` : String(x.value)}>
                        {x.about && <span className="plate-about">~</span>}
                        {String(x.value).padStart(2, "0")}
                      </dd>
                    </div>
                  ))}
                </dl>
                {s.note && <p className="plate-note">{s.note}</p>}
              </div>
            </div>
            <SideKey
              side={side}
              armed={lean === side && !chosen}
              pressed={chosen === side}
              buttonRef={(el) => {
                buttons.current[side] = el;
              }}
              data-cue="none"
              aria-describedby={more}
              aria-label={resume ? `Continue on the ${s.team.toLowerCase()}` : undefined}
              onFocus={() => {
                focused.current = side;
                leanOn(side);
              }}
              onBlur={() => {
                if (focused.current === side) focused.current = null;
              }}
              onClick={() => pick(side, way(side))}
            >
              {resume ? "Continue" : s.cta}
            </SideKey>
            {state && (
              <p className="plate-state pixel" data-mode={mode}>
                <i aria-hidden />
                {state}
              </p>
            )}
            {TOURS_READY[side] &&
              (mode === "story" ? (
                <button type="button" className="split-skip" onClick={() => pick(side, "start")}>
                  Start over with the tour
                </button>
              ) : (
                <button type="button" className="split-skip" onClick={() => pick(side, "explore")}>
                  Skip the tour, just explore
                </button>
              ))}
          </section>
        );
      })}
      <div className="split-call">
        <p key={callSign} className="call-id" data-fresh={callSign !== firstSign}>
          <i className="call-sweep" aria-hidden />
          <span className="call-label">
            <i aria-hidden />
            Your call sign
          </span>
          <b className="call-name">
            <Decode text={callSign.toUpperCase()} delay={callSign === firstSign ? signDelay : 0} />
          </b>
          <span className="call-note">Your name on every attack and every cure.</span>
        </p>
        <button
          type="button"
          className="call-reroll"
          onClick={() => {
            setSpins((n) => n + 1);
            rerollCallSign();
          }}
          aria-label="Give me another call sign"
          data-cue="query"
        >
          <span className="key-cap">
            <i className="call-glint" aria-hidden />
            <span key={spins} className="call-icon" data-spun={spins > 0}>
              <RefreshCw size={15} strokeWidth={2.2} aria-hidden />
            </span>
            <span className="call-key-word">New</span>
          </span>
        </button>
      </div>
    </motion.div>
  );
}

/** The split's question, set across the seam: the letters on each side of it take that side's colour. */
const ASK = "Pick a side";

/** How far the frame stands off its plate, and the size of its stepped corners, in CSS pixels. */
const FRAME = { off: 8, step: 5, inset: 30 };

/**
 * A frame of light wrapped round a side's plate, with the role set into its top edge like the legend on a
 * hardware panel. It draws itself on from the role, all the way round and back; while its side leans
 * forward a bright run of light circles it. Sized from the plate, so it follows the plate as it opens.
 */
function PlateFrame({ role }: { role: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const [shape, setShape] = useState<{ ring: string; ticks: string; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const plate = svg.current?.parentElement;
    if (!plate) return;
    const draw = () => {
      const w = plate.offsetWidth + FRAME.off * 2;
      const h = plate.offsetHeight + FRAME.off * 2;
      // The gap holds the role's tab with a little air either side of it.
      const gap = (label.current?.offsetWidth ?? 0) + 8;
      const s = FRAME.step;
      const [L, T, R, B] = [0.5, 0.5, w - 0.5, h - 0.5];
      const end = R - FRAME.inset;
      const start = end - gap;
      // From the role round the plate, corner by stepped corner, and back to the role.
      const ring = [
        `M${end} ${T}`,
        `H${R - 2 * s} V${T + s} H${R - s} V${T + 2 * s} H${R}`,
        `V${B - 2 * s} H${R - s} V${B - s} H${R - 2 * s} V${B}`,
        `H${L + 2 * s} V${B - s} H${L + s} V${B - 2 * s} H${L}`,
        `V${T + 2 * s} H${L + s} V${T + s} H${L + 2 * s} V${T}`,
        `H${start}`,
      ].join(" ");
      setShape({ ring, ticks: `M${start} ${T - 3.5} V${T + 3.5} M${end} ${T - 3.5} V${T + 3.5}`, w, h });
    };
    draw();
    const watch = new ResizeObserver(draw);
    watch.observe(plate);
    return () => watch.disconnect();
  }, []);
  return (
    <>
      <span ref={label} className="plate-role">
        {role}
      </span>
      <svg ref={svg} className="plate-frame" width={shape?.w ?? 0} height={shape?.h ?? 0} aria-hidden>
        {shape && (
          <>
            <path className="frame-ring" d={shape.ring} pathLength={1} />
            <path className="frame-run" d={shape.ring} pathLength={1} />
            <path className="frame-tick" d={shape.ticks} />
          </>
        )}
      </svg>
    </>
  );
}
