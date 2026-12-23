"use client";

import { useEffect, useRef } from "react";
import { reducedMotion } from "@/lib/go";
import { palette } from "@/lib/palette";
import { useShift } from "@/lib/shift";

/**
 * The Hive's hex cells, small enough to live inside type and controls. "heals" in the title is
 * made of them, and so is the fill of the button that starts the shift.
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
const WELL = rgb(palette.healthy);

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
      const letters = [...children].map((ch, i) => {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const r = range.getBoundingClientRect();
        return { ch, x: (r.left - box.left) / k + PAD, y: (r.top - box.top) / k + PAD + ascent };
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

const FILL_MS = 520;

/** Each side's cells: the lit colour and the deep one they pulse toward. */
const TONES = { blue: { lit: WELL, deep: [21, 70, 168] as Rgb }, red: { lit: SICK, deep: [163, 17, 47] as Rgb } };

/**
 * A way in. Cells bloom across it from wherever the pointer came in and drain out where it leaves. On
 * the blue side the shared memory ring in the scene answers: that is what this button wakes up.
 */
export function StartButton({
  onClick,
  children,
  tone = "blue",
  buttonRef,
  ...rest
}: { onClick: () => void; children: React.ReactNode; tone?: keyof typeof TONES; buttonRef?: (el: HTMLButtonElement | null) => void } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "children" | "type" | "className">) {
  const button = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = button.current;
    const cv = canvas.current;
    if (!el || !cv || reducedMotion()) return;
    el.dataset.cells = "true";
    const W = el.clientWidth;
    const H = el.clientHeight;
    const ctx = fit(cv, W, H);
    const r = 6.2;
    const cells = honeycomb(W, H, r);
    const origin = { x: W / 2, y: H / 2 };
    const pointer = { x: W / 2, y: H / 2, near: 0 };
    let on = false;
    let fill = 0;
    let raf = 0;
    let last = 0;

    const frame = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      fill = clamp(fill + ((on ? 1 : -1.25) * dt) / FILL_MS);
      pointer.near += ((on ? 1 : 0) - pointer.near) * (1 - Math.exp(-dt / 120));
      const reach = Math.hypot(Math.max(origin.x, W - origin.x), H) + 34;
      const front = reach * (1 - Math.pow(1 - fill, 2));
      ctx.clearRect(0, 0, W, H);
      for (const c of cells) {
        const d = Math.hypot(c.x - origin.x, c.y - origin.y) + c.n * 16;
        const k = clamp((front - d) / 26);
        if (k <= 0) continue;
        // Bright at the moving edge, and again in the cells under the pointer.
        const lit = 0.85 * (1 - k) + 0.5 * pointer.near * Math.exp(-Math.pow(Math.hypot(c.x - pointer.x, c.y - pointer.y) / 26, 2));
        const pulse = 0.12 * c.n + 0.05 * Math.sin(now / 420 + c.n * TAU);
        ctx.fillStyle = css(mix(mix(TONES[tone].lit, TONES[tone].deep, pulse), [255, 255, 255], clamp(lit)));
        hex(ctx, c.x, c.y, r * easeOut(k) * 1.06);
      }
      raf = on || fill > 0 ? requestAnimationFrame(frame) : 0;
    };
    const wake = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const at = (e: PointerEvent) => {
      const b = el.getBoundingClientRect();
      return { x: e.clientX - b.left, y: e.clientY - b.top };
    };
    const open = (from: { x: number; y: number }) => {
      if (on) return;
      on = true;
      if (fill < 0.05) Object.assign(origin, from);
      if (tone === "blue") useShift.setState({ rippleAt: performance.now() });
      wake();
    };
    const enter = (e: PointerEvent) => {
      Object.assign(pointer, at(e));
      open(at(e));
    };
    const move = (e: PointerEvent) => void Object.assign(pointer, at(e));
    const leave = (e: PointerEvent) => {
      on = false;
      if (fill > 0.95) Object.assign(origin, at(e));
      wake();
    };
    const focus = () => el.matches(":focus-visible") && open({ x: 0, y: H / 2 });
    const blur = () => {
      on = el.matches(":hover");
      wake();
    };
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("focus", focus);
    el.addEventListener("blur", blur);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("focus", focus);
      el.removeEventListener("blur", blur);
    };
  }, [tone]);

  return (
    <span className="start" data-tone={tone}>
      <button
        {...rest}
        ref={(el) => {
          button.current = el;
          buttonRef?.(el);
        }}
        type="button"
        className="go-button"
        onClick={onClick}
      >
        <canvas ref={canvas} aria-hidden />
        <span>{children}</span>
      </button>
    </span>
  );
}
