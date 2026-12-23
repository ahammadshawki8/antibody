"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { RefreshCw } from "lucide-react";
import { SHIFT_START, TITLE_UNTIL } from "@/lib/case";
import { canDraw, diveTo, reducedMotion } from "@/lib/go";
import { agentPosition } from "@/lib/hive";
import { useShift } from "@/lib/shift";
import { SEAM_DEG, SIDES, chooseSide, rerollCallSign, splitView, useSide, type Side } from "@/lib/side";
import { play, sideDrones } from "@/lib/sound";
import { usePlayback } from "@/lib/store";
import { StartButton } from "./Cells";

/** The tours are the next pieces of work (Plan 7.5, 7.6). Until one exists, its side goes straight in. */
const TOURS_READY: Record<Side, boolean> = { blue: false, red: false };
/** How far the seam slides toward the other side when a half leans forward. */
const LEAN = 0.1;
/** The chosen half sweeps over the screen in this long. */
const SWEEP_MS = 700;

/** The Blue team goes into the Hive itself: the shift starts from the calm. */
function enterBlue() {
  const at = usePlayback.getState().lens?.t ?? SHIFT_START;
  useShift.setState({ intro: "done", rippleAt: reducedMotion() ? null : performance.now() + 200 });
  usePlayback.setState({ t: at <= TITLE_UNTIL ? at : SHIFT_START, lens: null, playing: true, speed: 1 });
}

/** The Red team goes out to the attackers in the dark, and through them to the place they attack from. */
function enterRed() {
  useShift.setState({ intro: "done" });
  usePlayback.setState({ t: SHIFT_START, lens: null, playing: true, speed: 1 });
  diveTo("/sandbox", agentPosition("attacker-2"));
}

/**
 * The split (Plan 7.4): the world cut in two along a white seam, the Hive on the blue half and the dark
 * outside it on the red. Leaning on a half (pointer or focus) widens it, brightens it, raises its drone and
 * opens its card; the other half drains of colour. Choosing sweeps that half over the screen and goes in.
 */
export function SidePick({ fromFilm }: { fromFilm: boolean }) {
  const [entry] = useState(() => (fromFilm ? "film" : "direct"));
  const last = useSide((s) => s.last);
  const callSign = useSide((s) => s.callSign);
  /** The half leaning forward: whichever the pointer or the keyboard reached last. */
  const [leaning, setLeaning] = useState<Side | null>(null);
  const focused = useRef<Side | null>(null);
  const [chosen, setChosen] = useState<Side | null>(null);
  const ready = useShift((s) => s.intro === "split");
  const root = useRef<HTMLDivElement>(null);
  // Without the 3D scene the halves carry their own colour.
  const [flat] = useState(() => !canDraw());
  const buttons = useRef<Record<Side, HTMLButtonElement | null>>({ blue: null, red: null });
  // A return visit lands with the side they played last lit.
  const lean = chosen ?? leaning ?? (entry === "direct" ? last : null);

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

  // Each half's drone rises while it leans forward.
  useEffect(() => {
    if (chosen) return;
    sideDrones(lean === "blue" ? { blue: 1, red: 0.3 } : lean === "red" ? { blue: 0.3, red: 1 } : { blue: 0.6, red: 0.6 });
  }, [lean, chosen]);

  // A return visit: the keyboard starts on the side played last.
  useEffect(() => {
    if (!ready || entry !== "direct" || !last) return;
    buttons.current[last]?.focus({ preventScroll: true });
  }, [ready, entry, last]);

  const pick = (side: Side) => {
    if (chosen) return;
    setChosen(side);
    chooseSide(side);
    play("pick", { amount: side === "red" ? 1 : 0, pan: side === "red" ? 0.4 : -0.4 });
    sideDrones(side === "blue" ? { blue: 1, red: 0 } : { blue: 0, red: 1 });
    window.setTimeout(
      () => {
        sideDrones(null);
        if (side === "blue") enterBlue();
        else enterRed();
      },
      reducedMotion() ? 0 : SWEEP_MS,
    );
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
      data-lean={lean ?? "none"}
      data-chosen={chosen ?? "none"}
      data-flat={flat}
      style={{ ["--seam-deg" as string]: `${SEAM_DEG}deg` }}
      onKeyDown={onKey}
      onPointerLeave={() => leanOn(focused.current)}
      exit={{ opacity: 0, transition: { duration: 0.5, delay: 0.15 } }}
    >
      <Drift />
      <div className="split-holo" aria-hidden />
      {(["blue", "red"] as const).map((side) => {
        const s = SIDES[side];
        const more = `split-more-${side}`;
        const resume = entry === "direct" && last === side && !chosen;
        return (
          <section
            key={side}
            className="split-half"
            data-side={side}
            aria-label={s.team}
            onPointerEnter={() => leanOn(side)}
            onClick={(e) => {
              if (!(e.target as HTMLElement).closest("button")) pick(side);
            }}
          >
            <div className="split-door" aria-hidden />
            <div className="split-card">
              <p className="split-team">
                <i aria-hidden />
                {s.team}
              </p>
              <p className="split-role">{s.role}</p>
              <h2 className="split-title">{s.title}</h2>
              <div className="split-more" id={more}>
                <div>
                  <p className="split-line">{s.line}</p>
                  <p className="split-will">You will</p>
                  <ul>
                    {s.youWill.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                  <p className="split-length">{s.length}</p>
                </div>
              </div>
              <StartButton
                tone={side}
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
                onClick={() => pick(side)}
              >
                {resume ? "Continue" : s.cta}
              </StartButton>
              {TOURS_READY[side] && (
                <button type="button" className="split-skip" onClick={() => pick(side)}>
                  Skip the tour, just explore
                </button>
              )}
            </div>
          </section>
        );
      })}
      <div className="split-seam" aria-hidden />
      <p className="split-call">
        <span>Your call sign</span>
        <b>{callSign}</b>
        <button type="button" className="split-reroll" onClick={rerollCallSign} aria-label="Give me another call sign" title="Another call sign" data-cue="detent">
          <RefreshCw size={13} />
        </button>
      </p>
    </motion.div>
  );
}

/** Hex motes drifting across the seam: blue on the blue half, white at the seam, red past it. */
function Drift() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv || reducedMotion()) return;
    const ctx = cv.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0;
    let H = 0;
    const fit = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener("resize", fit);
    const motes = Array.from({ length: 42 }, () => ({ x: Math.random(), y: Math.random(), r: 2 + Math.random() * 3.5, v: 0.008 + Math.random() * 0.018, phase: Math.random() * 6.28 }));
    const blue = [79, 155, 255];
    const red = [255, 45, 85];
    const white = [233, 239, 243];
    const tan = Math.tan((SEAM_DEG * Math.PI) / 180);
    let raf = 0;
    let before = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(64, now - before) / 1000;
      before = now;
      ctx.clearRect(0, 0, W, H);
      for (const m of motes) {
        m.x += m.v * dt;
        m.y += Math.sin(now / 2400 + m.phase) * 0.004 * dt;
        if (m.x > 1.05) {
          m.x = -0.05;
          m.y = Math.random();
        }
        const px = m.x * W;
        const py = m.y * H;
        // Signed distance to the seam, in pixels; the seam leans the same way as on the page.
        const seamX = splitView.seam * W + (H / 2 - py) * tan;
        const d = splitView.narrow ? py - (splitView.seam * H - (px - W / 2) * tan) : px - seamX;
        const side = d < 0 ? blue : red;
        const near = Math.exp(-((d / 26) ** 2));
        const c = side.map((v, i) => v + (white[i]! - v) * near);
        const a = (0.16 + 0.5 * near) * Math.min(1, splitView.amount * 1.5);
        ctx.strokeStyle = `rgb(${c[0]! | 0} ${c[1]! | 0} ${c[2]! | 0} / ${a})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (Math.PI / 3) * i + now / 9000 + m.phase;
          const x = px + Math.cos(ang) * m.r;
          const y = py + Math.sin(ang) * m.r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
    };
  }, []);
  return <canvas ref={canvas} className="split-drift" aria-hidden />;
}
