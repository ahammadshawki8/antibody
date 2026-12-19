"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Text that decodes into place, left to right, like an instrument settling on a reading.
 * Idea from the "Text Scramble" component on 21st.dev, rewritten here. Screen readers get the
 * final text straight away; reduced motion skips the effect.
 */
const GLYPHS = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789#%/+=";

export function Scramble({ text, ms = 700, delay = 120 }: { text: string; ms?: number; delay?: number }) {
  // [settled prefix, still-decoding tail]
  const [shown, setShown] = useState<[string, string]>([text, ""]);
  const frame = useRef(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now() + delay;
    const step = (now: number) => {
      const k = Math.max(0, Math.min(1, (now - start) / ms));
      const settled = Math.floor(k * text.length);
      let tail = "";
      for (let i = settled; i < text.length; i++) {
        const ch = text[i]!;
        tail += ch === " " ? " " : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      setShown([text.slice(0, settled), tail]);
      if (k < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [text, ms, delay]);

  return (
    <span className="scramble">
      <span aria-hidden>
        {shown[0]}
        {shown[1] && <span className="scramble-tail">{shown[1]}</span>}
      </span>
      <span className="sr-only">{text}</span>
    </span>
  );
}
