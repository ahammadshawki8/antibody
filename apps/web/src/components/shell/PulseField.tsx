"use client";

import { useEffect, useRef } from "react";
import { palette } from "@/lib/palette";
import type { Texture } from "@/lib/screens";

/**
 * Interactive floor texture for the reading screens. Each screen draws its own lattice
 * (ruled lines, graph paper, honeycomb, dot field); cells light up in the screen's dye where the
 * pointer passes and let go a moment later, and a click sends a ring of light out through the cells.
 *
 * Adapted from two community components on 21st.dev: "Grid Pulse" by carolinaraulino (cells that
 * light under the pointer and decay) and "Kinetic Grid" (click anywhere for a ripple). Rewritten
 * here for Canvas 2D, our lattices and our palette; no code or packages were copied in.
 *
 * Cost: the static lattice is drawn once per resize into an offscreen canvas. The frame loop only
 * runs while some cell is still lit, and only touches lit cells.
 */

type Cell = { x: number; y: number; e: number };

const RADIUS = 90;
/** How strongly each lattice lights up. Solid shapes (lines, dots) read much brighter than outlines. */
const STRENGTH: Record<Texture, number> = { lines: 0.32, graph: 0.8, hex: 0.85, split: 0.7, dots: 0.6 };
const DECAY = 0.93;
const RING_SPEED = 0.75; // px per ms
const RING_LIFE = 900; // px

const hexToRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
};
const A = hexToRgb(palette.infected);
const B = hexToRgb(palette.healthy);

function lattice(kind: Texture, w: number, h: number): { cells: Cell[]; step: number } {
  const cells: Cell[] = [];
  if (kind === "hex") {
    const r = 15;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    for (let c = 0, x = 0; x < w + r * 2; c++, x += dx) {
      for (let y = c % 2 ? dy / 2 : 0; y < h + dy; y += dy) cells.push({ x, y, e: 0 });
    }
    return { cells, step: r };
  }
  const sx = kind === "lines" ? 30 : kind === "graph" ? 24 : 18;
  const sy = kind === "lines" ? 16 : kind === "graph" ? 24 : 18;
  for (let y = sy / 2; y < h + sy; y += sy) for (let x = sx / 2; x < w + sx; x += sx) cells.push({ x, y, e: 0 });
  return { cells, step: sx };
}

function shape(ctx: CanvasRenderingContext2D, kind: Texture, x: number, y: number, k: number) {
  // k: 0 for the resting lattice, up to 1 for a fully lit cell.
  switch (kind) {
    case "hex": {
      const r = 15 - 1.5;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = x + r * Math.cos(a);
        const py = y + r * Math.sin(a);
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.closePath();
      if (k > 0) ctx.fill();
      ctx.stroke();
      return;
    }
    case "graph":
      if (k > 0) ctx.fillRect(x - 11, y - 11, 22, 22);
      ctx.strokeRect(x - 12 + 0.5, y - 12 + 0.5, 24, 24);
      return;
    case "lines": {
      const len = 22 * (k > 0 ? 0.7 + 0.3 * k : 0.7);
      ctx.fillRect(x - len / 2, y - (k > 0 ? 1 : 0.5), len, k > 0 ? 2 : 1);
      return;
    }
    default: {
      const rr = k > 0 ? 1 + 2.2 * k : 0.9;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function PulseField({ kind, color }: { kind: Texture; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sig = hexToRgb(color);
    let dpr = 1;
    let w = 0;
    let h = 0;
    let cells: Cell[] = [];
    let bucket = new Map<string, number[]>();
    const B_SIZE = 64;
    const base = document.createElement("canvas");
    const lit = new Set<number>();
    const rings: Array<{ x: number; y: number; t0: number }> = [];
    let raf = 0;

    const tint = (x: number) => {
      if (kind !== "split") return sig;
      const k = Math.min(1, Math.max(0, x / w));
      // Red to blue through a pale seam, never through purple.
      const S = [205, 214, 222] as const;
      const [p, q, u] = k < 0.5 ? [A, S, k * 2] : [S, B, k * 2 - 1];
      return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u] as const;
    };

    const build = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      base.width = canvas.width;
      base.height = canvas.height;
      const lat = lattice(kind, w, h);
      cells = lat.cells;
      bucket = new Map();
      cells.forEach((c, i) => {
        const k = `${Math.floor(c.x / B_SIZE)},${Math.floor(c.y / B_SIZE)}`;
        const list = bucket.get(k);
        if (list) list.push(i);
        else bucket.set(k, [i]);
      });
      lit.clear();
      const b = base.getContext("2d")!;
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      b.clearRect(0, 0, w, h);
      b.lineWidth = 1;
      for (const c of cells) {
        const [r, g, bl] = kind === "split" ? tint(c.x) : [36, 50, 65];
        const a = kind === "split" ? 0.16 : kind === "dots" ? 0.55 : 0.42;
        b.strokeStyle = `rgba(${r},${g},${bl},${a})`;
        b.fillStyle = `rgba(${r},${g},${bl},${a})`;
        shape(b, kind, c.x, c.y, 0);
      }
      draw();
    };

    const near = (x: number, y: number, r: number, fn: (i: number, d: number) => void) => {
      const x0 = Math.floor((x - r) / B_SIZE);
      const x1 = Math.floor((x + r) / B_SIZE);
      const y0 = Math.floor((y - r) / B_SIZE);
      const y1 = Math.floor((y + r) / B_SIZE);
      for (let bx = x0; bx <= x1; bx++)
        for (let by = y0; by <= y1; by++) {
          const list = bucket.get(`${bx},${by}`);
          if (!list) continue;
          for (const i of list) {
            const c = cells[i]!;
            const d = Math.hypot(c.x - x, c.y - y);
            if (d <= r) fn(i, d);
          }
        }
    };

    const draw = () => {
      // The canvas can measure 0 while a screen is entering; drawImage throws on an empty source.
      if (!base.width || !base.height) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(base, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineWidth = 1;
      const s = STRENGTH[kind];
      for (const i of lit) {
        const c = cells[i]!;
        const [r, g, b] = tint(c.x);
        const e = c.e * s;
        ctx.fillStyle = `rgba(${r},${g},${b},${0.32 * e})`;
        ctx.strokeStyle = `rgba(${r},${g},${b},${0.85 * e})`;
        if (kind === "dots" || kind === "split" || kind === "lines") ctx.fillStyle = `rgba(${r},${g},${b},${0.9 * e})`;
        shape(ctx, kind, c.x, c.y, c.e);
      }
    };

    const tick = (now: number) => {
      for (let k = rings.length - 1; k >= 0; k--) {
        const ring = rings[k]!;
        const rad = (now - ring.t0) * RING_SPEED;
        if (rad > RING_LIFE) {
          rings.splice(k, 1);
          continue;
        }
        const strength = 0.9 * (1 - rad / RING_LIFE);
        near(ring.x, ring.y, rad + 14, (i, d) => {
          if (Math.abs(d - rad) > 14) return;
          const c = cells[i]!;
          if (strength > c.e) c.e = strength;
          lit.add(i);
        });
      }
      for (const i of lit) {
        const c = cells[i]!;
        c.e *= DECAY;
        if (c.e < 0.02) {
          c.e = 0;
          lit.delete(i);
        }
      }
      draw();
      raf = lit.size || rings.length ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const onMove = (e: PointerEvent) => {
      const [x, y] = local(e);
      near(x, y, RADIUS, (i, d) => {
        const c = cells[i]!;
        const v = Math.pow(1 - d / RADIUS, 1.6);
        if (v > c.e) c.e = v;
        lit.add(i);
      });
      wake();
    };
    const onDown = (e: PointerEvent) => {
      if (reduce) return;
      const [x, y] = local(e);
      rings.push({ x, y, t0: performance.now() });
      if (rings.length > 4) rings.shift();
      wake();
    };

    build();
    const ro = new ResizeObserver(build);
    ro.observe(canvas);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      cancelAnimationFrame(raf);
    };
  }, [kind, color]);

  return <canvas ref={ref} className="pulse-field" data-kind={kind} aria-hidden />;
}
