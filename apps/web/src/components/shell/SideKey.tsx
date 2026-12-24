"use client";

import { useEffect, useRef } from "react";
import { reducedMotion } from "@/lib/go";
import { PX, bayer } from "@/lib/pixels";
import type { Side } from "@/lib/side";

/** One dither cell on the key, in CSS pixels. */
const CELL = 3;
/** How long the side's colour takes to sweep across the cap. */
const SWEEP_MS = 420;

/**
 * A side's colour sweeping across a surface in an ordered dither, towards `level` (0 bare, 1 covered). The
 * canvas is sized from its box once; `instant` starts it at its level instead of sweeping in.
 */
export function useSweep(canvas: React.RefObject<HTMLCanvasElement | null>, side: Side, level: number, instant = false) {
  const want = useRef(level);
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    want.current = level;
    wake.current();
  }, [level]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    const box = cv.getBoundingClientRect();
    const cols = Math.max(1, Math.ceil(box.width / CELL));
    const rows = Math.max(1, Math.ceil(box.height / CELL));
    cv.width = cols;
    cv.height = rows;
    const img = ctx.createImageData(cols, rows);
    const data = img.data;
    const fill = side === "blue" ? PX.blue : PX.red;
    const edge = side === "blue" ? PX.blueText : PX.redText;
    const band = 9;
    let at = reducedMotion() || instant ? want.current : 0;
    let raf = 0;
    let before = 0;
    const draw = () => {
      const front = at * (cols + band * 1.2) - band * 0.1;
      for (let y = 0, i = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++, i += 4) {
          const th = bayer(x, y);
          const k = Math.min(1, Math.max(0, (front - x) / band));
          if (k <= th) {
            data[i + 3] = 0;
            continue;
          }
          const c = k - th < 0.14 && at < 0.999 ? edge : fill;
          data[i] = c[0] * 255;
          data[i + 1] = c[1] * 255;
          data[i + 2] = c[2] * 255;
          data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    };
    const frame = (now: number) => {
      const dt = before ? now - before : 16;
      before = now;
      const goal = want.current;
      const stepBy = dt / SWEEP_MS;
      at = goal > at ? Math.min(goal, at + stepBy) : Math.max(goal, at - stepBy * 1.4);
      draw();
      raf = at === goal ? 0 : requestAnimationFrame(frame);
      if (!raf) before = 0;
    };
    wake.current = () => {
      if (reducedMotion()) {
        at = want.current;
        draw();
        return;
      }
      if (!raf) raf = requestAnimationFrame(frame);
    };
    draw();
    wake.current();
    return () => {
      cancelAnimationFrame(raf);
      wake.current = () => {};
    };
    // The canvas and the side set up the drawing; the level only moves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side, instant]);
}

/**
 * A side's way in, as a hardware key: a pale cap with a lit pixel LED in its side's colour, the action on
 * it in pixel type, and real travel when pressed. While its half leans forward the side's colour sweeps
 * across the cap in an ordered dither and the ENTER legend lights, because Enter is what presses it.
 */
export function SideKey({
  side,
  armed,
  pressed,
  small = false,
  hint = true,
  children,
  buttonRef,
  ...rest
}: {
  side: Side;
  armed: boolean;
  pressed: boolean;
  /** The top bar's key: one row, its LED always lit, and a third of the cap already in its side's colour. */
  small?: boolean;
  /** Whether the ENTER legend lights with the key: only where Enter would press it. */
  hint?: boolean;
  children: React.ReactNode;
  buttonRef?: (el: HTMLButtonElement | null) => void;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "type" | "className">) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const rest0 = small ? 0.34 : 0;
  useSweep(canvas, side, armed || pressed ? 1 : rest0, small);

  if (small)
    return (
      <button ref={buttonRef} type="button" className="key" data-size="small" data-side={side} data-armed={armed} data-pressed={pressed} {...rest}>
        <span className="key-cap">
          <canvas ref={canvas} className="key-dither" aria-hidden />
          <i className="key-led" aria-hidden />
          <span className="key-legend">{children}</span>
        </span>
      </button>
    );
  return (
    <button ref={buttonRef} type="button" className="key" data-side={side} data-armed={armed} data-pressed={pressed} {...rest}>
      <span className="key-cap">
        <canvas ref={canvas} className="key-dither" aria-hidden />
        <span className="key-top" aria-hidden>
          <i className="key-led" />
          <span className="key-enter" hidden={!hint} aria-hidden>
            Enter
            <svg viewBox="0 0 12 10" width="12" height="10" aria-hidden>
              <path d="M10.5 1v4.5H2M4.5 3 2 5.5 4.5 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
            </svg>
          </span>
        </span>
        <span className="key-legend">{children}</span>
      </span>
    </button>
  );
}
