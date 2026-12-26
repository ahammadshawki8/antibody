"use client";

import { useEffect, useRef, useState } from "react";
import { travel } from "@/lib/go";

/**
 * Text that decodes into place, left to right, like an instrument settling on a reading.
 * Idea from the "Text Scramble" component on 21st.dev, rewritten here.
 *
 * Layout never moves: the final text is laid out invisibly and the decoding layer is drawn over it,
 * clipped to the same box, so a title that fits on one line stays on one line throughout. Each
 * stand-in glyph matches the case of the letter it replaces so the width stays close too.
 * Screen readers get the final text straight away; reduced motion skips the effect.
 */
const UPPER = "ABCDEFGHJKLMNPRSTUVXYZ";
const LOWER = "abcdeghknopqrsuvxz";
const DIGIT = "0123456789";

const standIn = (ch: string) => {
  if (ch === " " || /[^\p{L}\p{N}]/u.test(ch)) return ch;
  const set = /\p{N}/u.test(ch) ? DIGIT : ch === ch.toUpperCase() ? UPPER : LOWER;
  return set[(Math.random() * set.length) | 0]!;
};

export function Scramble({ text, ms = 700, delay = 120 }: { text: string; ms?: number; delay?: number }) {
  // [settled prefix, still-decoding tail]; null once settled (or never started).
  const [shown, setShown] = useState<[string, string] | null>(null);
  const frame = useRef(0);

  useEffect(() => {
    // Arriving with a new screen, the title glides in with everything else; it only decodes when it changes there.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || performance.now() - travel.at < 900) return;
    const start = performance.now() + delay;
    const step = (now: number) => {
      const k = Math.max(0, Math.min(1, (now - start) / ms));
      if (k >= 1) {
        setShown(null);
        return;
      }
      const settled = Math.floor(k * text.length);
      let tail = "";
      for (let i = settled; i < text.length; i++) tail += standIn(text[i]!);
      setShown([text.slice(0, settled), tail]);
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [text, ms, delay]);

  return (
    <span className="scramble" data-busy={shown !== null}>
      <span className="scramble-final">{text}</span>
      {shown && (
        <span className="scramble-live" aria-hidden>
          {shown[0]}
          <span className="scramble-tail">{shown[1]}</span>
        </span>
      )}
    </span>
  );
}
