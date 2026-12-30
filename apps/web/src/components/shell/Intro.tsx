"use client";

import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { SHIFT_START, TITLE_UNTIL } from "@/lib/case";
import { FILM, RING_LEAD, beatOf, film, filmMs, filmScreen, filmTimes } from "@/lib/film";
import { useShift } from "@/lib/shift";
import { usePlayback } from "@/lib/store";
import { canDraw, reducedMotion } from "@/lib/go";
import { hash } from "@/lib/pixels";
import { leaveSide, loadSide, type Side } from "@/lib/side";
import { BrandMark, MARK } from "./Brand";
import { Heals } from "./Cells";
import { Flood } from "./FrontLine";
import { Onboard } from "./Onboard";
import { ASK_MS, SidePick, enterSide } from "./SidePick";
import { wake } from "@/lib/live";
import { assumeSample, openConnect, useSystem } from "@/lib/system";
import { loadTour } from "@/lib/tour";
import { loadJourney } from "@/lib/journey";

/** The film does not wait for the 3D scene longer than this. */
const SCENE_MS = 2500;
/** How long the Hive takes to heal back on the blue half once the seam has cut. */
const HEAL_MS = 1200;

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** The split takes the screen, with the calm shift playing quietly behind it. */
function toSplit(cut: boolean) {
  film.start = null;
  if (cut && useSystem.getState().kind !== "own") {
    // Skipped, or never shown: straight to the split, the Hive already calm.
    usePlayback.setState({ lens: { t: SHIFT_START, until: TITLE_UNTIL } });
  }
  useShift.setState({ intro: "split", beat: "seam" });
}

/** Out of the film: to connecting a system, or to the split if one is connected already. */
function afterFilm(cut: boolean) {
  if (useSystem.getState().kind) return toSplit(cut);
  film.start = null;
  openConnect(useSystem.getState().from);
}

/** A system is connected: the film's last beat, the seam that splits the world in two. */
function openSeam() {
  if (reducedMotion() || !canDraw()) return toSplit(true);
  film.start = performance.now() - FILM.seam;
  useShift.setState({ intro: "film", beat: "seam" });
}

/**
 * The opening (Plan 7.4): the film "The Drop" whenever the home page is opened, then connecting a system
 * (Onboard.tsx), then the split, where the visitor picks a side. Any click or key skips the film, and the split says what is saved on each side.
 * Reduced motion and a browser without WebGL start at the connecting. Nothing is kept between loads, so a page
 * opened straight from its address goes to the opening too; moving between screens never plays it again.
 * Restarting the journey goes back to the split, not the film.
 */
export function Intro({ home }: { home: boolean }) {
  const intro = useShift((s) => s.intro);
  const beat = useShift((s) => s.beat);
  /** A pick's flood: it outlives the split, and the page, while the world changes underneath it. */
  const [flood, setFlood] = useState<Side | null>(null);
  /** Just before the cut: the ring's pixels show over the ring, and the name they will build waits unseen. */
  const [ringing, setRinging] = useState(false);

  useEffect(() => {
    loadSide();
    loadTour();
    loadJourney();
  }, []);

  // Every load of the platform starts from zero, so a page opened straight from its address starts at the
  // opening too: nothing is kept that it could pick up from.
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (home || useShift.getState().intro !== "boot") return;
    leaveSide();
    // The address of a connected system: connect one first.
    if (path === "/live") openConnect("own");
    router.replace("/");
    // Once, for the page this visit opened on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Leaving home while the opening is up (the browser's back button): the story runs. Leaving the visitor's own
  // system lets it go, and home is where one is connected.
  const was = useRef(path);
  useEffect(() => {
    const left = was.current;
    was.current = path;
    const { intro } = useShift.getState();
    if (left === "/live" && path !== "/live" && useSystem.getState().kind === "own") {
      openConnect();
      if (home) return;
    }
    // Forward again to a system that was let go: connect one first.
    if (path === "/live" && left !== path && useSystem.getState().kind !== "own") {
      openConnect("own");
      router.replace("/");
      return;
    }
    if (home || path === "/live" || useShift.getState().intro === "done" || intro === "boot") return;
    assumeSample();
    useShift.setState({ intro: "done" });
    usePlayback.setState({ lens: null, playing: true });
  }, [home, path, router]);

  useEffect(wake, []);
  useEffect(() => {
    if (!home || intro !== "boot") return;
    if (reducedMotion() || !canDraw() || film.skip) {
      film.skip = false;
      afterFilm(true);
    } else useShift.setState({ intro: "film", beat: "dark" });
  }, [home, intro]);

  useEffect(() => {
    if (intro !== "film") return;
    const { story } = usePlayback.getState();
    const times = filmTimes(story);
    const born = performance.now();
    // Come back to after a system was connected: only the seam is left of it, and the board is already calm.
    let healed = useSystem.getState().kind !== null;
    let raf = 0;
    const frame = (now: number) => {
      if (film.start === null && (useShift.getState().ready || now - born > SCENE_MS)) film.start = now;
      if (film.start === null) {
        usePlayback.setState({ lens: { t: times.calm, until: times.calm } });
        raf = requestAnimationFrame(frame);
        return;
      }
      const ms = now - film.start;
      if (ms >= FILM.seam && !useSystem.getState().kind) return afterFilm(false);
      const b = beatOf(ms);
      if (useShift.getState().beat !== b) useShift.setState({ beat: b });

      // The story under the film: calm until the red drop lands on #42's place, then the outbreak until
      // the first report, held through the drain and the cut, and healed back to the calm shift as the
      // seam opens.
      if (ms < FILM.seam && !healed) {
        const x = Math.min(1, Math.max(0, (ms - FILM.hit) / (FILM.spread - FILM.hit)));
        const t = ms < FILM.hit ? times.calm : times.from + (times.to - times.from) * ease(x);
        usePlayback.setState({ lens: { t, until: t } });
      } else if (!healed) {
        const x = Math.min(1, (ms - FILM.seam) / HEAL_MS);
        const t = times.to + (SHIFT_START - times.to) * ease(x);
        usePlayback.setState({ lens: { t, until: x < 1 ? t : TITLE_UNTIL } });
        healed = x >= 1;
      }
      if (ms >= FILM.live) {
        toSplit(false);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const skip = (e: Event) => {
      if (e instanceof KeyboardEvent && (e.metaKey || e.ctrlKey || e.altKey || e.key === "Tab")) return;
      e.preventDefault();
      e.stopPropagation();
      cancelAnimationFrame(raf);
      afterFilm(true);
    };
    window.addEventListener("pointerdown", skip, true);
    window.addEventListener("keydown", skip, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", skip, true);
      window.removeEventListener("keydown", skip, true);
    };
  }, [intro]);

  const titled = home && (intro === "split" || intro === "connect" || (intro === "film" && (ringing || beat === "cut" || beat === "seam")));
  // The flood keeps one place in the tree whether or not this is the home page: the red side changes page
  // under it, and a flood that moved would start over.
  return (
    <>
      <AnimatePresence>{home && intro === "film" && beat !== "seam" && <Film key="film" ringing={ringing} onRing={setRinging} />}</AnimatePresence>
      <AnimatePresence>{titled && <Title key="title" top={beat === "seam"} formed={intro === "split" || intro === "connect" || beat === "seam"} />}</AnimatePresence>
      <AnimatePresence>{home && intro === "connect" && <Onboard key="connect" onDone={openSeam} />}</AnimatePresence>
      <AnimatePresence>
        {home && (intro === "split" || (intro === "film" && beat === "seam")) && <SidePick key="split" fromFilm={intro === "film"} onPick={setFlood} />}
      </AnimatePresence>
      {flood && <Flood side={flood} onCover={() => enterSide(flood)} onDone={() => setFlood(null)} />}
    </>
  );
}

/** How fast the iris opens behind the blue drop's ripple, in pixels a millisecond. */
const IRIS_PX_MS = 1.1;

/**
 * Over the scene during the film: the dark, with an iris around the hanging drop that opens as its ripple
 * runs out; cinema bars; and, at the cut, the red ring alone, which breaks into the pixels that spell the name.
 * It has no words of its own: the name and its line are the first there are.
 */
function Film({ ringing, onRing }: { ringing: boolean; onRing: Dispatch<SetStateAction<boolean>> }) {
  const beat = useShift((s) => s.beat);
  const dark = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    let rang = false;
    const frame = () => {
      const ms = film.start === null ? -1 : performance.now() - film.start;
      if (!rang && ms >= FILM.cut - RING_LEAD) {
        rang = true;
        onRing(true);
      }
      const el = dark.current;
      if (el) {
        // Closed around the drop until it lands; then open behind the ripple, all the way.
        const open = ms < FILM.land ? 0 : (ms - FILM.land) * IRIS_PX_MS;
        const r = ms < 0 ? 0 : Math.min(90, ms / 6) + open;
        el.style.setProperty("--ix", `${filmScreen.drop.x}px`);
        el.style.setProperty("--iy", `${filmScreen.drop.y}px`);
        el.style.setProperty("--ir", `${r}px`);
        el.dataset.open = String(r > Math.hypot(window.innerWidth, window.innerHeight));
        // The drain: the dark closes in again, round the memory ring this time, the way it opened round the
        // drop. Held where it closed once the cut comes, while the last of the scene fades under it.
        const ring = filmScreen.ring;
        if (ms >= FILM.drain && ms < FILM.cut && ring.length > 2) {
          let x0 = Infinity;
          let x1 = -Infinity;
          let y0 = Infinity;
          let y1 = -Infinity;
          for (const [x, y] of ring) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
          const k = ease((ms - FILM.drain) / (FILM.cut - FILM.drain));
          const far = Math.hypot(window.innerWidth, window.innerHeight) * 1.15;
          el.style.setProperty("--ecx", `${(x0 + x1) / 2}px`);
          el.style.setProperty("--ecy", `${(y0 + y1) / 2}px`);
          el.style.setProperty("--erx", `${far + ((x1 - x0) * 0.95 - far) * k}px`);
          el.style.setProperty("--ery", `${far + ((y1 - y0) * 1.25 - far) * k}px`);
          el.dataset.drain = "true";
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [onRing]);

  return (
    <motion.div className="film" data-beat={beat} exit={{ opacity: 0, transition: { duration: 0.2 } }}>
      <div ref={dark} className="film-dark" aria-hidden />
      <div className="film-veil" aria-hidden />
      <div className="film-bar" data-edge="top">
        <button type="button" className="film-skip">
          Skip
        </button>
      </div>
      <div className="film-bar" data-edge="bottom" />
      {(beat === "cut" || (ringing && beat === "red")) && <Shatter />}
    </motion.div>
  );
}

/** The ring's pixels, in ms from the cut: they turn with the ring a moment, then peel off left to right and fly into the name. */
const SHATTER = { turn: 0.16, peel: 320, spread: 520, fly: 780, fade: 260 };
const RED = [255, 70, 85] as const;
const GREY = [150, 150, 156] as const;
const BLUE = [62, 139, 255] as const;
const NAME = [242, 242, 243] as const;
type Rgb3 = readonly [number, number, number];
const lerp3 = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => Math.round(v + (b[i]! - v) * t));

/**
 * The cut: the red ring, where the scene's ring is, as pixels. It shows over the scene's ring just before
 * the dark closes, turns on with the same swirl the air was drawn in with, then peels off, left to right,
 * each pixel flying on a curve into the letters of the name (whitening on the way, with a short trail)
 * and landing in place. The name underneath takes over where they land. Some pixels break off as dust and stay, drifting, through the title card, red at first and
 * blue once the name stands.
 */
function Shatter() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const title = document.querySelector<HTMLElement>(".film-title");
    const word = title?.querySelector<HTMLElement>("[data-word]");
    const formed = () => title?.setAttribute("data-formed", "true");
    const cv = canvas.current;
    if (!cv || !word || filmScreen.ring.length < 3) {
      formed();
      return;
    }
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Where the name's pixels are: set the word off screen exactly as the page sets it, and read it back.
    const style = getComputedStyle(word);
    const size = parseFloat(style.fontSize);
    const spacing = parseFloat(style.letterSpacing) || 0;
    const text = style.textTransform === "uppercase" ? (word.textContent ?? "").toUpperCase() : (word.textContent ?? "");
    const box = word.getBoundingClientRect();
    const pad = 16;
    const off = document.createElement("canvas");
    off.width = Math.ceil(box.width + pad * 2);
    off.height = Math.ceil(box.height + pad * 2);
    const o = off.getContext("2d", { willReadFrequently: true })!;
    o.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    o.fillStyle = "#fff";
    const m = o.measureText(text);
    const base = (box.height - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
    let pen = pad;
    for (const ch of text) {
      o.fillText(ch, pen, pad + base);
      pen += o.measureText(ch).width + spacing;
    }
    const step = Math.max(2, Math.round(size / 22));
    const pixels = o.getImageData(0, 0, off.width, off.height).data;
    const targets: { x: number; y: number; tint?: Rgb3 }[] = [];
    const rowsUp = Math.ceil(base / step) + 1;
    const rowsDown = Math.ceil((box.height - base) / step) + 1;
    for (let j = -rowsUp; j < rowsDown; j++) {
      const cy = pad + base + (j + 0.5) * step;
      for (let i = 0; i * step < box.width; i++) {
        const cx = pad + (i + 0.5) * step;
        if (pixels[(Math.floor(cy) * off.width + Math.floor(cx)) * 4 + 3]! > 127) targets.push({ x: box.left - pad + cx, y: box.top - pad + cy });
      }
    }
    // The mark too, so the ring builds the whole lockup: every point of its blue cell that the Y leaves.
    const mark = title?.querySelector<SVGSVGElement>(".brand-mark");
    if (mark && targets.length > 0) {
      const r = mark.getBoundingClientRect();
      const k = r.height / MARK.height;
      const cell = new Path2D(MARK.cell);
      const y = new Path2D(MARK.y);
      o.setTransform(1, 0, 0, 1, 0, 0);
      o.lineCap = o.lineJoin = "round";
      const inside = (px: number, py: number) => {
        o.lineWidth = 3;
        if (!o.isPointInPath(cell, px, py) && !o.isPointInStroke(cell, px, py)) return false;
        o.lineWidth = 2.8;
        return !o.isPointInStroke(y, px, py);
      };
      for (let py = step / 2; py < r.height; py += step)
        for (let px = step / 2; px < r.width; px += step) if (inside(px / k, py / k)) targets.push({ x: r.left + px, y: r.top + py, tint: BLUE });
    }
    if (targets.length === 0) {
      formed();
      return;
    }

    // The ring, as the scene draws it: followed until the cut, then held where it was.
    let ring = filmScreen.ring.map(([x, y]) => ({ x, y }));
    const perimeter = (pts: { x: number; y: number }[]) => {
      const lengths = [0];
      for (let i = 1; i <= pts.length; i++) {
        const a = pts[i - 1]!;
        const b = pts[i % pts.length]!;
        lengths.push(lengths[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
      }
      return lengths;
    };
    let lengths = perimeter(ring);
    /** A point a fraction of the way round the ring. */
    const along = (u: number) => {
      const total = lengths[ring.length]!;
      const at = (((u % 1) + 1) % 1) * total;
      let i = 1;
      while (i < ring.length && lengths[i]! < at) i++;
      const a = ring[i - 1]!;
      const b = ring[i % ring.length]!;
      const f = (at - lengths[i - 1]!) / Math.max(1e-3, lengths[i]! - lengths[i - 1]!);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    };
    const middle = () => ({ x: ring.reduce((s, p) => s + p.x, 0) / ring.length, y: ring.reduce((s, p) => s + p.y, 0) / ring.length });

    // As many pixels on the ring as the name needs, evenly round it; the left of the ring goes to the left of the name.
    const spots = targets.map((_, k) => (k + hash(k, 3, 1) * 0.8) / targets.length);
    spots.sort((a, b) => along(a).x - along(b).x);
    targets.sort((a, b) => a.x - b.x);
    const minX = targets[0]!.x;
    const spanX = Math.max(1, targets[targets.length - 1]!.x - minX);
    const bits = targets.map((to, k) => ({
      u: spots[k]!,
      to,
      leave: SHATTER.peel + ((to.x - minX) / spanX) * SHATTER.spread + hash(k, 8, 5) * 70,
      kick: 26 + hash(k, 5, 2) * 46,
      from: null as { x: number; y: number; ox: number; oy: number } | null,
      dust: hash(k, 11, 7) < 0.16,
    }));
    /** Pixels that broke off at the peel: they drift out, slow to a float, and stay through the title card. */
    const dust: { x: number; y: number; vx: number; vy: number; born: number; seed: number; size: number }[] = [];
    const end = Math.max(...bits.map((b) => b.leave)) + SHATTER.fly;
    let done = false;
    let tone = 0;
    let before = filmMs();
    let raf = 0;
    const spin = (tc: number) => Math.max(0, tc + RING_LEAD) / 1000 * SHATTER.turn;

    const draw = () => {
      const now = filmMs();
      const tc = now - FILM.cut;
      const dt = Math.min(64, Math.max(0, now - before)) / 1000;
      before = now;
      if (tc < 0 && filmScreen.ring.length > 2) {
        ring = filmScreen.ring.map(([x, y]) => ({ x, y }));
        lengths = perimeter(ring);
      }
      // Each frame leaves a little of the last behind: short trails on whatever is moving.
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgb(0 0 0 / 0.36)";
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";

      // The dust, red as it breaks off, through grey to blue once the name stands.
      tone = done ? Math.min(1, tone + dt / 1.4) : tone;
      const hue = tone < 0.5 ? lerp3(RED, GREY, tone * 2) : lerp3(GREY, BLUE, (tone - 0.5) * 2);
      const drag = Math.exp(-dt * 1.6);
      for (const d of dust) {
        const age = (now - d.born) / 1000;
        // The burst dies away into a slow float upward, each wandering a little its own way.
        d.vx = d.vx * drag + Math.sin(age * 0.7 + d.seed * 30) * 7 * (1 - drag);
        d.vy = d.vy * drag - (6 + d.seed * 6) * (1 - drag);
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        // Bright as it breaks off, then settling to a faint glimmer in the air.
        const a = Math.min(1, age / 0.2) * (0.12 + 0.5 * Math.exp(-age / 0.9)) * (0.55 + 0.45 * Math.sin(age * 1.7 + d.seed * 50));
        ctx.fillStyle = `rgb(${hue[0]} ${hue[1]} ${hue[2]} / ${a})`;
        ctx.fillRect(Math.round(d.x / step) * step, Math.round(d.y / step) * step, d.size, d.size);
      }

      // The ring's pixels, then their flight.
      const shown = tc < 0 ? Math.min(1, (tc + RING_LEAD) / RING_LEAD) : 1;
      const gone = done ? Math.max(0, 1 - (tc - end) / SHATTER.fade) : 1;
      if (gone > 0) {
        const c = middle();
        for (let k = 0; k < bits.length; k++) {
          const b = bits[k]!;
          let x: number;
          let y: number;
          let white = 0;
          let s = step * 2;
          if (tc < b.leave) {
            // On the ring, turning with it, a little brighter for a moment before it lets go.
            const p = along(b.u + spin(tc));
            x = Math.round(p.x / step) * step;
            y = Math.round(p.y / step) * step;
            white = Math.max(0, 1 - (b.leave - tc) / 140) * 0.5;
          } else {
            if (!b.from) {
              const p = along(b.u + spin(b.leave));
              const len = Math.max(1, Math.hypot(p.x - c.x, p.y - c.y));
              b.from = { x: p.x, y: p.y, ox: (p.x - c.x) / len, oy: (p.y - c.y) / len };
              if (b.dust) {
                // Thrown well clear of the name, mostly sideways, so the words and the numbers stay clean.
                const reach = 140 + hash(k, 12, 8) * 260;
                dust.push({ x: p.x, y: p.y, vx: b.from.ox * reach * 1.4, vy: b.from.oy * reach * 0.6, born: now, seed: hash(k, 14, 10), size: step * (hash(k, 15, 11) > 0.75 ? 2 : 1) });
              }
            }
            const f = b.from;
            const p = Math.min(1, (tc - b.leave) / SHATTER.fly);
            const e = ease(p);
            // A curve: out from the ring first, then down into its place from just above it.
            const p1x = f.x + f.ox * b.kick;
            const p1y = f.y + f.oy * b.kick;
            const p2x = b.to.x;
            const p2y = b.to.y - 34;
            const v = 1 - e;
            x = v * v * v * f.x + 3 * v * v * e * p1x + 3 * v * e * e * p2x + e * e * e * b.to.x;
            y = v * v * v * f.y + 3 * v * v * e * p1y + 3 * v * e * e * p2y + e * e * e * b.to.y;
            white = Math.min(1, Math.max(0, (e - 0.2) / 0.6));
            s = step * (2 - Math.min(1, e * 1.6));
          }
          // Red to white, then on to the mark's own colour through the white, never through purple.
          const tint = b.to.tint;
          const [r, g, bl] = !tint ? lerp3(RED, NAME, white) : white < 0.7 ? lerp3(RED, NAME, white / 0.7) : lerp3(NAME, tint, (white - 0.7) / 0.3);
          ctx.fillStyle = `rgb(${r} ${g} ${bl} / ${shown * gone})`;
          ctx.fillRect(x - s / 2, y - s / 2, s, s);
        }
      }
      if (!done && tc >= end) {
        done = true;
        formed();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={canvas} className="film-shatter" aria-hidden />;
}

/**
 * The name and the line under it. Out of the film the name is built by the ring's pixels and the line rises
 * once it stands; on a direct visit both simply fade in. Then they head the split. The line is set in light,
 * widely spaced capitals, spaced out to exactly the width of the name above it, the way a film's title
 * locks its words up.
 */
function Title({ top, formed }: { top: boolean; formed: boolean }) {
  const [direct] = useState(formed);
  // Straight to the split, the question comes first and the name follows it (ASK_MS in SidePick).
  const [wait] = useState(() => (formed && !reducedMotion() && useShift.getState().intro === "split" ? ASK_MS.settled / 1000 - 0.15 : 0));
  // Held from the start, so moving to the top does not start the healing over. Out of the film the title
  // is on the page (unseen) a little before the cut, for the ring's pixels to find their places.
  const [delay] = useState(direct ? wait * 1000 + 300 : RING_LEAD + 1950);
  const name = useRef<HTMLHeadingElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const h = name.current;
    const p = line.current;
    if (!h || !p) return;
    const fit = () => {
      p.style.letterSpacing = "0px";
      p.style.marginRight = "0px";
      const size = parseFloat(getComputedStyle(p).fontSize);
      const gaps = Math.max(1, (p.textContent ?? "").length - 1);
      const spacing = Math.min(size * 0.6, Math.max(size * 0.12, (h.offsetWidth - p.offsetWidth) / gaps));
      p.style.letterSpacing = `${spacing}px`;
      // The last letter's spacing hangs off the end; taking it back keeps the line centred under the name.
      p.style.marginRight = `${-spacing}px`;
    };
    fit();
    void document.fonts.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return (
    <motion.header
      className="film-title"
      data-top={top}
      data-formed={formed}
      data-entry={direct ? "direct" : "film"}
      style={{ ["--wait" as string]: `${wait}s` }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.3 } }}
      transition={{ duration: direct ? 0.3 : 0, delay: wait }}
    >
      <h1 ref={name} className="film-title-h">
        <BrandMark />
        <span data-word>Antibody</span>
      </h1>
      <p ref={line} className="film-title-p">
        Shared memory that <Heals delay={delay}>heals</Heals> itself.
      </p>
    </motion.header>
  );
}
