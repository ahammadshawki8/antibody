"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Hexagon, Pause, Play, Rewind } from "lucide-react";
import { ASKS } from "@/lib/caption";
import { skipMoment } from "@/lib/case";
import { useStoryIndex } from "@/lib/data";
import { reducedMotion } from "@/lib/go";
import { settled, useShift } from "@/lib/shift";
import { play } from "@/lib/sound";
import { useHeld, usePlayback, viewTime } from "@/lib/store";
import { buildStrand, type Peg, type PegId, type Strand } from "@/lib/strand";
import { LINE_Y, PAD, StrandPainter } from "./paintStrand";

const SPEEDS = [0.5, 1, 2, 4];
/** How close the lens has to come to a peg to catch it, and how close a drag does (px). */
const CATCH = 13;
const DRAG_CATCH = 8;

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

function useStrand(): Strand {
  const story = usePlayback((s) => s.story);
  const end = usePlayback((s) => s.endMs);
  return useMemo(() => buildStrand(story, end), [story, end]);
}

/**
 * The shift on one strand (Plan 7.1). Every reply is a drop, the outbreak swells and bristles, immunity
 * winds round it in gold. The pegs are the moments worth going back to: press one to stand there.
 */
export function Timeline() {
  const strand = useStrand();
  const held = useHeld();
  return (
    <div className="timeline" data-held={held ?? undefined}>
      <Controls strand={strand} />
      <Track strand={strand} />
    </div>
  );
}

/** The story runs where you can watch it. On the hands-on screens it waits for you. */
const useWatching = () => usePlayback((s) => s.screen === "hive" || s.screen === "desk");

function Controls({ strand }: { strand: Strand }) {
  // The moment on screen, which a screen that shows the end of the story holds at the end.
  const second = usePlayback((s) => Math.floor(viewTime(s) / 1000));
  const playing = usePlayback((s) => s.playing);
  const speed = usePlayback((s) => s.speed);
  const screen = usePlayback((s) => s.screen);
  const driving = usePlayback((s) => s.drive !== null);
  const held = useHeld();
  const watching = useWatching();
  const { setT, togglePlay, setSpeed, setPlaying } = usePlayback.getState();
  const rewinding = playing && speed < 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Screens handle their own keys first (round scrubber, queue): leave those alone.
      if (e.defaultPrevented || !(e.target instanceof Element) || e.target.closest("input, textarea, [role='slider']:not(.timeline-rail)")) return;
      if (e.code === "Space") {
        // A focused control keeps its own Space; on hands-on screens the story waits.
        if (e.target.closest("button, a") || !watching) return;
        e.preventDefault();
        if (held) return skipMoment(held);
        // While rewinding, Space plays forward at the same rate instead of pausing.
        const sp = usePlayback.getState().speed;
        if (sp < 0) {
          setSpeed(Math.abs(sp));
          setPlaying(true);
        } else togglePlay();
      } else if (e.code === "ArrowRight") setT(usePlayback.getState().t + 2000);
      else if (e.code === "ArrowLeft") setT(usePlayback.getState().t - 2000);
      else if (/^Digit[1-4]$/.test(e.code)) {
        // 1 to 4 pick 0.5x, 1x, 2x, 4x in the current direction.
        const s = SPEEDS[Number(e.code.slice(5)) - 1]!;
        setSpeed(usePlayback.getState().speed < 0 ? -s : s);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setT, togglePlay, setSpeed, setPlaying, watching, held]);

  return (
    <div className="timeline-controls">
      {watching && (
        <button
          type="button"
          className="tl-play"
          aria-label={held ? "Let the story run" : playing && !rewinding ? "Pause" : "Play"}
          data-on={playing && !rewinding}
          onClick={() => {
            if (held) skipMoment(held);
            else if (speed < 0) {
              setSpeed(Math.abs(speed));
              setPlaying(true);
            } else togglePlay();
          }}
        >
          <ChapterRing strand={strand} />
          {playing && !rewinding ? <Pause size={16} /> : <Play size={16} />}
        </button>
      )}
      <span className="pixel timeline-clock" aria-live="off">
        {fmt(second * 1000)}
      </span>
      {!watching ? (
        // Story time stands still here, so the way back to it takes the place of the controls.
        <Link href="/" className="hud-button timeline-back">
          <Hexagon size={13} aria-hidden />
          {driving ? "Watch in the Hive" : "Back to the Hive"}
        </Link>
      ) : held && screen === "desk" ? (
        <Link href={ASKS[held].href} className="hud-button timeline-call">
          {ASKS[held].action}
          <ArrowRight size={13} aria-hidden />
        </Link>
      ) : (
        <div className="timeline-speeds" role="group" aria-label="Playback speed">
          <button
            type="button"
            aria-label="Rewind"
            aria-pressed={rewinding}
            onClick={() => {
              if (rewinding) setPlaying(false);
              else {
                // Rewind at the chosen rate (at least 2x, so it reads as a rewind).
                setSpeed(-Math.max(2, Math.abs(speed)));
                setPlaying(true);
              }
            }}
          >
            <Rewind size={14} />
          </button>
          {SPEEDS.map((s) => (
            <button key={s} type="button" aria-pressed={Math.abs(speed) === s} onClick={() => setSpeed(speed < 0 ? -s : s)}>
              {s}x
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The play button's cell wall fills up as the chapter goes by. */
function ChapterRing({ strand }: { strand: Strand }) {
  const ring = useRef<SVGPathElement>(null);
  useEffect(() => {
    const starts = [...strand.pegs.filter((p) => p.chapter).map((p) => p.t), strand.end];
    const show = () => {
      const { t } = usePlayback.getState();
      const i = Math.max(0, starts.findLastIndex((x) => x <= t));
      const from = starts[i]!;
      const to = starts[i + 1] ?? strand.end;
      ring.current?.style.setProperty("stroke-dashoffset", String(1 - (to > from ? Math.min(1, (t - from) / (to - from)) : 1)));
    };
    show();
    return usePlayback.subscribe(show);
  }, [strand]);
  const cell = "M22 1.5 40 11.75v20.5L22 42.5 4 32.25v-20.5z";
  return (
    <svg className="tl-cell" viewBox="0 0 44 44" aria-hidden>
      <path d={cell} />
      <path ref={ring} d={cell} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1} />
    </svg>
  );
}

/** What the lens is over: a peg, a reply, or just a stretch of the shift. */
type Over = { kind: "peg"; id: PegId } | { kind: "drop"; i: number } | { kind: "time" } | null;
const sameOver = (a: Over, b: Over) => a === b || (a !== null && b !== null && a.kind === b.kind && (a.kind !== "peg" || a.id === (b as { id: PegId }).id) && (a.kind !== "drop" || a.i === (b as { i: number }).i));

function Track({ strand }: { strand: Strand }) {
  const router = useRouter();
  const watching = useWatching();
  const held = useHeld();
  const passed = usePlayback((s) => strand.pegs.filter((p) => viewTime(s) >= p.t - 1).length);
  const second = usePlayback((s) => Math.floor(viewTime(s) / 1000));
  const track = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLElement>(null);
  const painter = useRef<StrandPainter | null>(null);
  const [over, setOver] = useState<Over>(null);
  const overNow = useRef<Over>(null);
  const [dragging, setDragging] = useState(false);
  /** The hand on the timeline, read by the drawing loop. `x` is px along the track. */
  const hand = useRef({ x: 0, t: 0, on: false, mouse: true, peg: null as Peg | null, down: false, moved: false, from: 0, pressed: null as Peg | null });
  const chapter = strand.pegs.slice(0, passed).findLast((p) => p.chapter) ?? null;

  const point = useCallback((next: Over) => {
    if (sameOver(overNow.current, next)) return;
    overNow.current = next;
    setOver(next);
  }, []);

  /** Stand at a moment. If it is waiting for the responder the story stops there; otherwise it plays on. */
  const goTo = useCallback(
    (peg: Peg) => {
      const s = usePlayback.getState();
      const waits = peg.gate !== null && !settled(peg.gate, useShift.getState());
      s.setT(peg.t);
      if (s.speed < 0) s.setSpeed(1);
      s.setPlaying(!waits);
      play("detent", { pitch: peg.u });
      // Off the Hive and the Desk there is nothing to see of it, so it takes you to where there is.
      if (!watching) router.push("/");
    },
    [router, watching],
  );

  /** Read the hand's position: which peg it has caught, or which reply is under it. */
  const feel = useCallback(
    (clientX: number, target: EventTarget | null) => {
      const el = track.current;
      const p = painter.current;
      if (!el || !p) return;
      const h = hand.current;
      const raw = clientX - el.getBoundingClientRect().left;
      const named = !h.down && target instanceof Element ? target.closest<HTMLElement>("[data-peg]")?.dataset.peg : undefined;
      const reach = h.down ? DRAG_CATCH : CATCH;
      let peg = named ? (strand.pegs.find((q) => q.id === named) ?? null) : null;
      if (!peg) {
        let best = reach;
        for (const q of strand.pegs) {
          const d = Math.abs(p.x(q.u) - raw);
          if (d < best) [best, peg] = [d, q];
        }
      }
      if (peg && peg !== h.peg && h.down) play("detent", { pitch: peg.u });
      h.peg = peg;
      h.x = peg ? p.x(peg.u) : Math.max(PAD, Math.min(p.x(1), raw));
      h.t = peg ? peg.t : strand.toT(p.u(h.x));
      if (peg) return point({ kind: "peg", id: peg.id });
      const now = usePlayback.getState().t;
      let i = -1;
      let best = 6;
      strand.drops.forEach((d, k) => {
        const q = Math.abs(p.x(d.u) - h.x);
        if (d.t <= now && q < best) [best, i] = [q, k];
      });
      if (i >= 0) h.t = strand.drops[i]!.t;
      point(i >= 0 ? { kind: "drop", i } : { kind: "time" });
    },
    [strand, point],
  );

  const scrub = () => {
    const h = hand.current;
    if (Math.abs(usePlayback.getState().t - h.t) > 1) usePlayback.getState().setT(h.t);
  };

  useEffect(() => {
    const el = track.current!;
    const p = (painter.current = new StrandPainter(canvas.current!, strand));
    const still = reducedMotion();
    const start = usePlayback.getState();
    const eye = { head: strand.toU(start.t), x: 0, on: 0, snap: 0, grip: 0 };
    let last = performance.now();
    let raf = 0;
    let tick = 0;
    const ease = (from: number, to: number, rate: number, dt: number) => (still ? to : from + (to - from) * (1 - Math.exp(-dt * rate)));
    const paint = (now: number, fresh: boolean) => {
      const { intro } = useShift.getState();
      const s = usePlayback.getState();
      if (s.screen === "hive" && intro !== "done") return;
      const h = hand.current;
      const target = strand.toU(Math.min(viewTime(s), strand.end));
      const held = !s.playing && !s.lens && strand.pegs.some((q) => q.gate && Math.abs(q.t - s.t) < 1 && !settled(q.gate, useShift.getState()));
      const runs = s.playing && (s.drive !== null || s.screen === "hive" || s.screen === "desk") && !s.lens;
      const busy = runs || held || h.on || h.down || eye.on > 0.01 || Math.abs(target - eye.head) > 1e-4;
      // Standing still it only breathes, and that does not need every frame.
      if (!busy && !fresh && tick++ % 3 !== 0) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      // It glides to a peg and follows the hand closely. While the story runs it simply keeps up.
      const far = Math.abs(target - eye.head) > 0.012;
      eye.head = h.down ? ease(eye.head, target, 38, dt) : far ? ease(eye.head, target, 9, dt) : runs ? target : ease(eye.head, target, 14, dt);
      const shown = h.on && (h.mouse || h.down);
      if (eye.on < 0.02) eye.x = h.x;
      eye.x = ease(eye.x, h.x, h.peg ? 22 : 60, dt);
      eye.on = ease(eye.on, shown ? 1 : 0, 16, dt);
      eye.snap = ease(eye.snap, h.peg ? 1 : 0, 18, dt);
      eye.grip = ease(eye.grip, h.down && h.moved ? 1 : 0, 18, dt);
      const x = p.x(eye.head);
      let docked = Infinity;
      for (const q of strand.pegs) docked = Math.min(docked, Math.abs(p.x(q.u) - x));
      p.frame({ now, head: eye.head, docked, held, flow: runs ? (s.rush !== null ? 4 : s.speed) : 0, lens: { x: eye.x, on: eye.on, snap: eye.snap, grip: eye.grip }, still });
      if (tag.current && h.on) {
        const half = tag.current.offsetWidth / 2;
        const left = el.getBoundingClientRect().left;
        const at = Math.max(12 - left + half, Math.min(window.innerWidth - 12 - left - half, eye.x));
        tag.current.style.transform = `translateX(${at.toFixed(1)}px) translateX(-50%)`;
        if (clock.current) clock.current.textContent = fmt(h.t);
      }
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      paint(now, false);
    };
    raf = requestAnimationFrame(frame);
    // A resized canvas is empty, so it is painted again before the browser shows it.
    const watch = new ResizeObserver(() => {
      p.resize(el.clientWidth, el.clientHeight);
      paint(performance.now(), true);
    });
    watch.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
    };
  }, [strand]);

  return (
    <div
      ref={track}
      className="timeline-track"
      data-dragging={dragging}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const h = hand.current;
        h.mouse = e.pointerType === "mouse";
        feel(e.clientX, e.target);
        Object.assign(h, { down: true, on: true, moved: false, from: e.clientX, pressed: h.peg });
        e.currentTarget.setPointerCapture(e.pointerId);
        if (!h.peg) scrub();
      }}
      onPointerMove={(e) => {
        const h = hand.current;
        h.mouse = e.pointerType === "mouse";
        h.on = true;
        if (h.down && !h.moved && Math.abs(e.clientX - h.from) > 4) {
          h.moved = true;
          setDragging(true);
        }
        if (h.down && !h.moved) return;
        feel(e.clientX, e.target);
        if (h.down) scrub();
      }}
      onPointerUp={(e) => {
        const h = hand.current;
        const { pressed, moved, down } = h;
        h.down = false;
        setDragging(false);
        if (e.pointerType !== "mouse") {
          h.on = false;
          point(null);
        }
        // The keyboard's click on a peg is handled by the peg; a pointer's is handled here, once.
        if (down && !moved && pressed) goTo(pressed);
      }}
      onPointerCancel={() => {
        Object.assign(hand.current, { down: false, on: false, peg: null });
        setDragging(false);
        point(null);
      }}
      onPointerLeave={() => {
        if (hand.current.down) return;
        Object.assign(hand.current, { on: false, peg: null });
        point(null);
      }}
    >
      <div
        className="timeline-rail"
        role="slider"
        aria-label="Story time"
        aria-valuemin={0}
        aria-valuemax={Math.round(strand.end / 1000)}
        aria-valuenow={second}
        aria-valuetext={`${fmt(second * 1000)}${chapter ? `, ${chapter.chapter}` : ""}`}
        tabIndex={0}
        onKeyDown={(e) => {
          const { t, setT } = usePlayback.getState();
          if (e.key === "Home") setT(0);
          else if (e.key === "End") setT(strand.end);
          else if (e.key === "PageDown") {
            const next = strand.pegs.find((p) => p.t > t + 1);
            if (next) goTo(next);
          } else if (e.key === "PageUp") {
            const back = strand.pegs.findLast((p) => p.t < t - 1500);
            if (back) goTo(back);
          } else return;
          e.preventDefault();
        }}
      />
      <canvas ref={canvas} className="timeline-strand" aria-hidden />
      <ol className="pegs" aria-label="Moments in the shift">
        {strand.pegs.map((p, i) => (
          <li
            key={p.id}
            className="peg"
            style={{ left: `calc(${PAD}px + ${p.u} * (100% - ${2 * PAD}px))`, ["--tone" as string]: p.tone === "plain" ? "var(--text-hi)" : `var(--${p.tone})`, ["--line-y" as string]: `${LINE_Y}px` }}
            data-chapter={p.chapter !== null}
            data-passed={i < passed}
            data-now={chapter?.id === p.id}
            data-held={held !== null && p.gate === held}
            data-near={over?.kind === "peg" && over.id === p.id}
            data-end={p.u > 0.9}
          >
            <button
              type="button"
              data-peg={p.id}
              aria-label={`${p.chapter ? `${p.chapter}: ` : ""}${p.does}, ${fmt(p.t)}${watching ? "" : ". Watch in the Hive"}`}
              onClick={(e) => {
                if (e.detail === 0) goTo(p);
              }}
              onFocus={(e) => {
                if (!e.currentTarget.matches(":focus-visible") || !painter.current) return;
                Object.assign(hand.current, { on: true, mouse: true, peg: p, x: painter.current.x(p.u), t: p.t });
                point({ kind: "peg", id: p.id });
              }}
              onBlur={() => {
                if (hand.current.down) return;
                Object.assign(hand.current, { on: false, peg: null });
                point(null);
              }}
            >
              {p.chapter && <span className="peg-name">{p.chapter}</span>}
              <span className="peg-bead">
                <Sign id={p.id} />
              </span>
            </button>
          </li>
        ))}
      </ol>
      {over && (
        <div ref={tag} className="timeline-tag" aria-hidden>
          <b ref={clock} className="pixel" />
          <About over={over} strand={strand} watching={watching} />
        </div>
      )}
    </div>
  );
}

/** In words, what the lens is over. */
function About({ over, strand, watching }: { over: NonNullable<Over>; strand: Strand; watching: boolean }) {
  const idx = useStoryIndex();
  const shift = useShift();
  // Until a reply has been reported, which one was the scam is for the responder to find out.
  const known = usePlayback((s) => shift.spotted !== null || shift.found || s.t >= strand.pegs.find((p) => p.id === "report")!.t);
  if (over.kind === "peg") {
    const peg = strand.pegs.find((p) => p.id === over.id)!;
    const waits = peg.gate !== null && !settled(peg.gate, shift);
    return (
      <>
        <span>{peg.does}</span>
        {(waits || !watching) && (
          <small>
            {waits ? "Waits for you" : "Watch in the Hive"}
            {!watching && <ArrowRight size={12} aria-hidden />}
          </small>
        )}
      </>
    );
  }
  if (over.kind === "time") return null;
  const d = strand.drops[over.i]!;
  const agent = idx.agents.get(d.agentId)?.name ?? "An agent";
  const ticket = idx.tickets.get(d.ticketId);
  const who = ticket?.attack ? "the scammer" : (ticket?.customer ?? "a customer");
  const did = d.corrects ? "sent a correction to" : d.tone === "antibody" ? "refused" : d.tone === "infected" && known ? "misled" : "answered";
  return (
    <span data-tone={known || d.tone !== "infected" ? d.tone : "healthy"}>
      {agent} {did} {who}
    </span>
  );
}

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const rays = (n: number, from: number, to: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const q = (r: number, f: (x: number) => number) => Math.round((8 + f(a) * r) * 100) / 100;
    return `M${q(from, Math.cos)} ${q(from, Math.sin)}L${q(to, Math.cos)} ${q(to, Math.sin)}`;
  }).join("");

/** One sign per moment, drawn for this story: a cell, a spiked cell, a search, the antibody's Y. */
const SIGNS: Record<PegId, ReactNode> = {
  normal: <circle cx="8" cy="8" r="3" fill="currentColor" />,
  outbreak: (
    <>
      <circle cx="8" cy="8" r="2.6" fill="currentColor" />
      <path d={rays(8, 4, 6.6)} {...line} />
    </>
  ),
  trace: (
    <>
      <circle cx="8" cy="8" r="3.6" {...line} />
      <path d={rays(4, 4.6, 7)} {...line} />
    </>
  ),
  immunity: <path d="M8 13.5V8.2M8 8.2 4.4 4.4M8 8.2l3.6-3.8M2.9 5.9l2.9-3M10.2 2.9l2.9 3" {...line} />,
  arms_race: <path d="M6.2 3.6 2.4 8l3.8 4.4M9.8 3.6 13.6 8l-3.8 4.4" {...line} />,
  report: <path d="M4.2 13.6V2.6h7.6L9.8 5.4l2 2.8H4.2" {...line} fill="currentColor" />,
  cause: (
    <>
      <circle cx="8" cy="8" r="5.4" {...line} />
      <circle cx="8" cy="8" r="2" fill="currentColor" />
    </>
  ),
  seal: (
    <>
      <path d="M4 7.4h8v6H4z" {...line} fill="currentColor" />
      <path d="M5.6 7.2V5.4a2.4 2.4 0 0 1 4.8 0v1.8" {...line} />
    </>
  ),
  antibody: (
    <>
      <path d="m5.6 8.2 1.8 1.8 3.2-3.8" {...line} />
      <path d={rays(8, 6.3, 6.6)} {...line} />
    </>
  ),
  blocked: (
    <>
      <circle cx="8" cy="8" r="5.4" {...line} />
      <path d="m4.4 11.6 7.2-7.2" {...line} />
    </>
  ),
};
const Sign = ({ id }: { id: PegId }) => (
  <svg viewBox="0 0 16 16" aria-hidden>
    {SIGNS[id]}
  </svg>
);
