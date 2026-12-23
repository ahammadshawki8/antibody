"use client";

import { useEffect, useRef } from "react";
import { reducedMotion } from "@/lib/go";
import { palette } from "@/lib/palette";

/**
 * The Hive's hex cells, small enough to live inside type: "heals" in the title is made of them.
 */

type Cell = { x: number; y: number; /** 0 to 1, fixed per cell */ n: number };

const TAU = Math.PI * 2;
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3);

function honeycomb(w: number, h: number, r: number): Cell[] {
  const cells: Cell[] = [];
  const dx = r * Math.sqrt(3);
  const dy = r * 1.5;
  for (let row = 0; row * dy <= h + r; row++) {
    for (let x = row % 2 ? dx / 2 : 0; x <= w + dx; x += dx) cells.push({ x, y: row * dy, n: hash(Math.round(x), row) });
  }
  return cells;
}

function hex(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) ctx.lineTo(x + Math.sin((i / 6) * TAU) * r, y + Math.cos((i / 6) * TAU) * r);
  ctx.fill();
}

type Rgb = [number, number, number];
const rgb = (c: string): Rgb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * k) as Rgb;
const css = ([r, g, b]: Rgb, a = 1) => `rgb(${r | 0} ${g | 0} ${b | 0} / ${a})`;

const WHITE = rgb(palette.textHi);
const SICK = rgb(palette.infected);
const CURE = rgb(palette.antibody);

/** Sizes a canvas to its box at screen resolution. */
function fit(canvas: HTMLCanvasElement, w: number, h: number) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/**
 * The same attack three times, in seconds. Each starts in one cell and creeps outward; the cure
 * starts in that very cell and follows it. The word remembers, so every attempt gets less far.
 */
const ATTACKS = [
  { start: 0, reach: 1.15 },
  { start: 7.2, reach: 0.42 },
  { start: 11.2, reach: 0.15 },
];
const CYCLE = 16;
/** How long the infection takes to cross the whole word, and how much faster the cure is. */
const CREEP = 3;
const CURE_PACE = 0.42;
/** It sits for a moment before the cure comes. */
const SIT = 0.75;
const PAD = 6;

/** A word of the title whose letters fall ill and heal, over and over. */
export function Heals({ children, delay }: { children: string; delay: number }) {
  const word = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = word.current;
    const cv = canvas.current;
    if (!el || !cv || reducedMotion()) return;
    let raf = 0;
    let live = true;
    const born = performance.now() + delay;
    let draw: ((s: number) => void) | null = null;

    const measure = () => {
      const text = el.firstChild as Text;
      const box = el.getBoundingClientRect();
      // Measured on screen, drawn inside the word: undo any scale the word is shown at (the split's title).
      const k = box.width / (el.offsetWidth || box.width) || 1;
      const style = getComputedStyle(el);
      const W = box.width / k + PAD * 2;
      const H = box.height / k + PAD * 2;
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
      const ctx = fit(cv, W, H);
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      ctx.textBaseline = "alphabetic";
      const ascent = ctx.measureText(children).fontBoundingBoxAscent;
      // Every letter goes exactly where the page put it, whatever the kerning and spacing.
      const range = document.createRange();
      const caps = style.textTransform === "uppercase";
      const letters = [...children].map((ch, i) => {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const r = range.getBoundingClientRect();
        return { ch: caps ? ch.toUpperCase() : ch, x: (r.left - box.left) / k + PAD, y: (r.top - box.top) / k + PAD + ascent };
      });
      const r = Math.max(2.6, parseFloat(style.fontSize) * 0.043);
      const cells = honeycomb(W, H, r);
      // It comes in by the last letter, then the first, then the middle.
      const from = [
        { x: W * 0.93, y: H * 0.62 },
        { x: W * 0.1, y: H * 0.3 },
        { x: W * 0.55, y: H * 0.6 },
      ];
      const far = from.map((o) =>
        cells.map((c) => {
          // Uneven ground: it runs ahead in some places and lags in others.
          const rough = Math.sin(c.x * 0.11 + c.y * 0.07) * 0.5 + Math.sin(c.x * 0.05 - c.y * 0.13) * 0.5;
          return Math.max(0, Math.hypot(c.x - o.x, c.y - o.y) / W + rough * 0.05 + (c.n - 0.5) * 0.07);
        }),
      );
      draw = (s) => {
        ctx.clearRect(0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = css(WHITE);
        for (const l of letters) ctx.fillText(l.ch, l.x, l.y);
        ctx.globalCompositeOperation = "source-atop";
        ATTACKS.forEach((a, k) => {
          const t = s - a.start;
          if (t < 0) return;
          const cure = Math.min(1, a.reach) * CREEP + SIT;
          cells.forEach((c, i) => {
            const d = far[k]![i]!;
            if (d > a.reach) return;
            const ill = t - d * CREEP;
            if (ill <= 0) return;
            const well = t - cure - d * CREEP * CURE_PACE;
            if (well > 1.1) return;
            const size = r * 1.08 * easeOut(ill / 0.45);
            if (well <= 0) {
              // Hot where it is still moving, then it settles into tissue that breathes.
              const breath = 0.5 + 0.5 * Math.sin(t * 2.2 + c.n * TAU);
              const tone = mix(SICK, [86, 10, 40], 0.14 + 0.5 * c.n * (0.6 + 0.4 * breath));
              ctx.fillStyle = css(mix(tone, WHITE, 0.55 * (1 - clamp(ill / 0.6))));
              hex(ctx, c.x, c.y, size);
            } else {
              ctx.fillStyle = css(mix(CURE, WHITE, easeOut(well / 1.1)), 1 - clamp((well - 0.5) / 0.6));
              hex(ctx, c.x, c.y, r * 1.08);
            }
          });
        });
      };
      el.dataset.live = "true";
      draw(0);
    };

    const frame = (now: number) => {
      if (!live) return;
      draw?.(now < born ? 0 : ((now - born) / 1000) % CYCLE);
      raf = requestAnimationFrame(frame);
    };
    const size = new ResizeObserver(() => live && draw && measure());
    void document.fonts.ready.then(() => {
      if (!live) return;
      measure();
      size.observe(el);
      raf = requestAnimationFrame(frame);
    });
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      size.disconnect();
      delete el.dataset.live;
    };
  }, [children, delay]);

  return (
    <span className="title-heals" ref={word}>
      {children}
      <canvas ref={canvas} aria-hidden />
    </span>
  );
}
