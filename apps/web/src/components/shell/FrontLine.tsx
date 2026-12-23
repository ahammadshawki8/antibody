"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { reducedMotion } from "@/lib/go";
import { PX, PixelField, bayer, hash, seamDistance, type Rgb } from "@/lib/pixels";
import { splitView, type Side } from "@/lib/side";

/** One cell of the front line, in CSS pixels. */
const CELL = 4;
/** Half the width of the front, in cells: about 80 px across in all. */
const BAND = 10;
/** How long the front takes to cut down the seam when the split opens, in seconds. */
const CUT_S = 0.42;
/** The blue half's lattice: a point every this many cells, every other row shifted by half. */
const LATTICE = { x: 6, y: 4 };

type Train = { u: number; v: number; speed: number; hot: number };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; c: Rgb };

/**
 * The split as a front line (Plan 7.4). On the red half, packets of red light stream in from the far
 * edge in trains, like traffic, and burst into white sparks where they meet the seam. On the blue half a
 * quiet lattice lights up in rings that pulse out of the Hive. The seam is a band of flickering pixels that
 * flares wherever something hits it. Leaning on a half feeds its side and starves the other.
 */
export function FrontLine() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const field = new PixelField(cv, CELL);
    let W = 0;
    let H = 0;
    const fit = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      field.fit(W, H);
      heat = new Float32Array(Math.max(field.cols, field.rows));
      chill = new Float32Array(heat.length);
    };
    let heat = new Float32Array(0);
    let chill = new Float32Array(0);
    fit();
    window.addEventListener("resize", fit);

    const trains: Train[] = [];
    const sparks: Spark[] = [];
    const rings: number[] = [];
    let spawn = 0;
    let ringAt = -Infinity;
    let clock = 0;

    // Across the seam (u) and along it (v): the red half is to the right, or below on narrow screens.
    const narrow = () => splitView.narrow;
    const toXY = (u: number, v: number) => (narrow() ? [v, u] : [u, v]) as [number, number];
    const uMax = () => (narrow() ? field.rows : field.cols);
    const vMax = () => (narrow() ? field.cols : field.rows);
    /** The seam's position across, in cells, on lane v, with the front's slow ragged wander. */
    const seamAt = (v: number, t: number) => {
      const [x, y] = toXY(0, v);
      const cx = (x + 0.5) * CELL;
      const cy = (y + 0.5) * CELL;
      const d = seamDistance(narrow() ? cx : 0, narrow() ? 0 : cy, W, H);
      const at = (narrow() ? -d : -d) / CELL;
      return at + Math.sin(v * 0.31 + t * 1.3) * 0.8 + Math.sin(v * 0.07 - t * 0.6) * 1.3;
    };
    const hive = () => {
      const h = splitView.hive;
      if (h.x > 0 && h.y > 0) return h;
      return narrow() ? { x: W * 0.5, y: H * 0.24 } : { x: W * 0.28, y: H * 0.42 };
    };

    const step = (dt: number) => {
      clock += dt;
      const t = clock;
      const amount = Math.min(1, splitView.amount);
      const lean = splitView.lean;
      const chosen = splitView.chosen;
      const redK = (1 + 0.9 * Math.max(0, lean) - 0.6 * Math.max(0, -lean)) * amount;
      const blueK = (1 + 0.9 * Math.max(0, -lean) - 0.6 * Math.max(0, lean)) * amount;
      const lanes = vMax();
      field.fade(Math.exp(-dt / 0.16));

      // Red traffic, in trains of one to three packets on a lane. A red pick floods the lanes.
      const rate = lanes * 0.075 * (1 + 1.3 * Math.max(0, lean) - 0.5 * Math.max(0, -lean)) * (chosen > 0 ? 3 : 1) * amount;
      spawn += rate * dt;
      while (spawn >= 1) {
        spawn -= 1;
        const v = Math.floor(Math.random() * lanes);
        const speed = (26 + Math.random() * 56) * (chosen > 0 ? 1.6 : 1);
        const n = Math.random() < 0.55 ? 1 : Math.random() < 0.6 ? 2 : 3;
        const hot = Math.random() < 0.18 ? 1 : 0;
        for (let k = 0; k < n; k++) trains.push({ u: uMax() + 2 + k * (4 + Math.random() * 3), v, speed, hot });
      }
      for (let i = trains.length - 1; i >= 0; i--) {
        const tr = trains[i]!;
        const before = tr.u;
        tr.u -= tr.speed * dt;
        // Now and then a packet steps to the next lane, like a route on a board.
        if (Math.random() < dt * 0.5) {
          const nv = Math.min(lanes - 1, Math.max(0, tr.v + (Math.random() < 0.5 ? -1 : 1)));
          const [sx, sy] = toXY(Math.round(tr.u), nv);
          field.add(sx, sy, PX.red, 0.7 * redK);
          tr.v = nv;
        }
        const s = seamAt(tr.v, t);
        // A red lean pushes the front back into the blue; a blue lean meets them early.
        const reach = s + (chosen > 0 ? -999 : chosen < 0 ? 6 : -2.5 * Math.max(0, lean) + 3 * Math.max(0, -lean));
        for (let u = Math.round(before); u >= Math.round(tr.u); u--) {
          const [x, y] = toXY(u, tr.v);
          field.add(x, y, tr.hot ? PX.redText : PX.red, (tr.hot ? 1.1 : 0.85) * redK);
        }
        const [hx, hy] = toXY(Math.round(tr.u), tr.v);
        field.add(hx, hy, PX.white, 0.55 * redK);
        if (tr.u <= reach || tr.u < -4) {
          trains.splice(i, 1);
          if (tr.u < -4) continue;
          heat[tr.v] = Math.min(2, (heat[tr.v] ?? 0) + 0.9);
          const n = 5 + Math.floor(Math.random() * (tr.hot ? 12 : 7));
          for (let k = 0; k < n; k++) {
            const a = (Math.random() - 0.5) * Math.PI * 1.3;
            const sp = 18 + Math.random() * 46;
            const back = Math.cos(a) * sp;
            const side = Math.sin(a) * sp;
            const [vx, vy] = narrow() ? [side, back] : [back, side];
            const max = 0.25 + Math.random() * 0.45;
            sparks.push({ x: hx, y: hy, vx, vy, life: max, max, c: Math.random() < 0.6 ? PX.white : PX.redText });
          }
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i]!;
        p.life -= dt;
        if (p.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        p.vx *= Math.exp(-dt * 3.2);
        p.vy *= Math.exp(-dt * 3.2);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        field.add(p.x, p.y, p.c, (p.life / p.max) * 1.2 * amount);
      }

      // The blue lattice, and the rings the Hive sends through it. A blue pick sends them fast.
      const every = chosen < 0 ? 0.25 : 1.5 - 0.7 * Math.max(0, -lean);
      if (t - ringAt > every) {
        ringAt = t;
        rings.push(t);
      }
      const h = hive();
      const speed = 420;
      while (rings.length && (t - rings[0]!) * speed > Math.hypot(W, H)) rings.shift();
      for (let gy = 0; gy < field.rows; gy += LATTICE.y) {
        const shift = (gy / LATTICE.y) % 2 ? LATTICE.x / 2 : 0;
        for (let gx = shift; gx < field.cols; gx += LATTICE.x) {
          const px = (gx + 0.5) * CELL;
          const py = (gy + 0.5) * CELL;
          const d = seamDistance(px, py, W, H);
          if (d > -CELL * 2) continue;
          const r = Math.hypot(px - h.x, py - h.y);
          let lit = 0.11;
          for (const born of rings) {
            const front = (t - born) * speed;
            lit += Math.exp(-(((r - front) / 16) ** 2)) * 0.8 * Math.max(0, 1 - front / 1400);
          }
          // Near the seam the lattice thins out into the front.
          const edge = Math.min(1, -d / (BAND * CELL * 2));
          field.max(gx, gy, lit > 0.3 ? PX.blueText : PX.blue, Math.min(1.2, lit) * blueK * edge);
        }
      }
      // Where a ring reaches the seam, the front flares blue.
      for (let v = 0; v < lanes; v++) {
        const [x, y] = toXY(Math.round(seamAt(v, t)), v);
        const r = Math.hypot((x + 0.5) * CELL - h.x, (y + 0.5) * CELL - h.y);
        let hit = 0;
        for (const born of rings) hit += Math.exp(-(((r - (t - born) * speed) / 22) ** 2));
        chill[v] = Math.max((chill[v] ?? 0) * Math.exp(-dt / 0.3), hit * 0.8);
        heat[v] = (heat[v] ?? 0) * Math.exp(-dt / 0.35);
      }

      // The front itself: a band of flickering pixels, white at the seam, each side's colour on its side.
      // It is also the cut that opens the split: it runs down the seam, a white-hot head leading it.
      const tick = Math.floor(t * 14);
      const cut = Math.min(1, t / CUT_S) * lanes;
      if (cut < lanes) {
        const v = Math.floor(cut);
        const s = seamAt(v, t);
        for (let k = -2; k <= 2; k++) {
          const [x, y] = toXY(Math.round(s + k), v);
          field.add(x, y, PX.white, 2.2);
        }
      }
      for (let v = 0; v < Math.min(lanes, cut); v++) {
        const s = seamAt(v, t);
        const hot = heat[v] ?? 0;
        const cold = chill[v] ?? 0;
        for (let k = -BAND; k <= BAND; k++) {
          const u = Math.round(s + k);
          const near = 1 - Math.abs(k) / (BAND + 1);
          const red = k > 0;
          const feed = red ? redK * (0.3 + hot) : blueK * (0.3 + cold);
          const p = near * near * Math.min(1, feed * 0.9 + (k === 0 ? 0.5 : 0));
          if (hash(u, v, tick) > p) continue;
          const [x, y] = toXY(u, v);
          const c = k === 0 ? PX.white : red ? (Math.abs(k) < 3 ? PX.redText : PX.red) : Math.abs(k) < 3 ? PX.blueText : PX.blue;
          field.add(x, y, c, (0.35 + 0.65 * near) * (k === 0 ? 0.8 : 0.7) * Math.max(amount, 0.0001) * (1 + 0.4 * (red ? hot : cold)));
        }
      }
    };

    let raf = 0;
    if (reducedMotion()) {
      // One still frame of the same field, as it looks after a few seconds.
      splitView.amount = 1;
      for (let i = 0; i < 90; i++) step(1 / 30);
      field.flush();
    } else {
      let before = performance.now();
      const frame = (now: number) => {
        const dt = Math.min(0.05, (now - before) / 1000);
        before = now;
        step(dt);
        field.flush();
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
    };
  }, []);
  return <canvas ref={canvas} className="front-line" aria-hidden />;
}

/** How long the chosen side takes to overrun the screen, holds it, and dissolves into what comes next. */
export const FLOOD = { cover: 620, hold: 140, dissolve: 760 };
const FLOOD_CELL = 6;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/**
 * A pick: the chosen side's pixels break out of the front and overrun the whole screen in an ordered
 * dither, hold while the world changes underneath, then dissolve from the middle outward into it.
 * Above everything, the top bar included, so nothing is seen switching over.
 */
export function Flood({ side, onCover, onDone }: { side: Side; onCover: () => void; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef({ onCover, onDone });
  useEffect(() => {
    done.current = { onCover, onDone };
  });
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cols = Math.ceil(W / FLOOD_CELL);
    const rows = Math.ceil(H / FLOOD_CELL);
    cv.width = cols;
    cv.height = rows;
    cv.style.width = `${cols * FLOOD_CELL}px`;
    cv.style.height = `${rows * FLOOD_CELL}px`;
    const img = ctx.createImageData(cols, rows);
    const data = img.data;
    const sign = side === "blue" ? -1 : 1;
    // Each cell's distance from the seam into the other side; behind the chosen front it fills a little slower.
    const dist = new Float32Array(cols * rows);
    const fromMiddle = new Float32Array(cols * rows);
    let far = 1;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const px = (x + 0.5) * FLOOD_CELL;
        const py = (y + 0.5) * FLOOD_CELL;
        const d = -sign * seamDistance(px, py, W, H);
        const v = d >= 0 ? d : -d * 1.35;
        dist[y * cols + x] = v;
        fromMiddle[y * cols + x] = Math.hypot(px - W / 2, py - H / 2) / Math.hypot(W / 2, H / 2);
        far = Math.max(far, v);
      }
    }
    const deep = side === "blue" ? PX.blueDeep : PX.redDeep;
    const edge = side === "blue" ? PX.blueText : PX.redText;
    const band = 90;
    const t0 = performance.now();
    let covered = false;
    let raf = 0;
    const frame = (now: number) => {
      const t = now - t0;
      const fill = easeInOut(Math.min(1, t / FLOOD.cover));
      const front = fill * (far + band);
      const q = Math.max(0, (t - FLOOD.cover - FLOOD.hold) / FLOOD.dissolve);
      const gone = q * q * 1.7;
      for (let y = 0, i = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++, i++) {
          const j = i * 4;
          const th = bayer(x, y);
          const k = Math.min(1, Math.max(0, (front - dist[i]!) / band));
          const left = th - (gone - fromMiddle[i]! * 0.7);
          if (k <= th || left <= 0) {
            data[j + 3] = 0;
            continue;
          }
          // The leading edge of the flood, and of the dissolve, burns bright; behind it, a deep dithered floor.
          const lit = k - th < 0.12 || (q > 0 && left < 0.1) ? 1 : 0;
          // Brighter toward the middle, so the covered screen has depth rather than a flat print.
          const shade = 0.34 + 0.28 * th + 0.22 * (1 - fromMiddle[i]!);
          const c = lit ? edge : deep;
          const s = lit ? 255 : 255 * shade;
          data[j] = c[0] * s;
          data[j + 1] = c[1] * s;
          data[j + 2] = c[2] * s;
          data[j + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      if (!covered && t >= FLOOD.cover) {
        covered = true;
        done.current.onCover();
      }
      if (q >= 1) {
        done.current.onDone();
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [side]);
  return createPortal(<canvas ref={canvas} className="flood" aria-hidden />, document.body);
}
