"use client";

import { useEffect, useRef } from "react";
import { reducedMotion } from "@/lib/go";
import { hash } from "@/lib/pixels";

/** What a letter shows while it decodes. */
export const NOISE = "#%&*+=<>/|$@0123456789";
/** Each letter starts this long after the one before it, and settles this long after it starts. */
export const DECODE = { step: 17, hold: 150, flicker: 45 };

/**
 * A line that decodes out of noise, letter by letter, without moving: the letters still to come hold
 * their place unseen, so a monospaced line never shifts or rewraps. Screen readers get the line at once.
 * Restarts whenever the text changes.
 */
export function Decode({ text, delay = 0 }: { text: string; delay?: number }) {
  const shown = useRef<HTMLSpanElement>(null);
  const noise = useRef<HTMLSpanElement>(null);
  const rest = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const paint = (settled: number, started: number, tick: number) => {
      let n = "";
      for (let i = settled; i < started; i++) n += text[i] === " " ? " " : NOISE[Math.floor(hash(i, tick, 7) * NOISE.length)];
      if (shown.current) shown.current.textContent = text.slice(0, settled);
      if (noise.current) noise.current.textContent = n;
      if (rest.current) rest.current.textContent = text.slice(started);
    };
    if (reducedMotion()) {
      paint(text.length, text.length, 0);
      return;
    }
    paint(0, 0, 0);
    const t0 = performance.now() + delay;
    let raf = 0;
    const frame = (now: number) => {
      const t = now - t0;
      if (t >= 0) {
        const started = Math.min(text.length, Math.floor(t / DECODE.step) + 1);
        const settled = Math.min(text.length, Math.max(0, Math.floor((t - DECODE.hold) / DECODE.step) + 1));
        paint(settled, started, Math.floor(t / DECODE.flicker));
        if (settled >= text.length) return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [text, delay]);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        <span ref={shown} />
        <span ref={noise} className="decode-noise" />
        <span ref={rest} className="decode-rest">
          {text}
        </span>
      </span>
    </>
  );
}
