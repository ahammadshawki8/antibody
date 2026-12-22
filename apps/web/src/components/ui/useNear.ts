"use client";

import { useEffect, useRef, useState, type FocusEvent, type PointerEvent, type RefObject } from "react";

/**
 * Whether the pointer or keyboard focus is on this element, for a label that belongs to it. A pointer
 * counts only while the element is really under it: a prop that moves away from a still pointer lets
 * go too, which no pointerleave would report.
 */
export function useNear(el: RefObject<HTMLElement | null>, onPoint: (on: boolean) => void) {
  const [near, setNear] = useState<"pointer" | "focus" | null>(null);
  const at = useRef({ x: 0, y: 0 });
  const point = useRef(onPoint);
  useEffect(() => {
    point.current = onPoint;
  });
  useEffect(() => {
    if (near !== "pointer") return;
    const move = (e: globalThis.PointerEvent) => void (at.current = { x: e.clientX, y: e.clientY });
    let raf = 0;
    const check = () => {
      const under = document.elementFromPoint(at.current.x, at.current.y);
      if (!el.current?.contains(under)) {
        setNear(null);
        point.current(false);
        return;
      }
      raf = requestAnimationFrame(check);
    };
    window.addEventListener("pointermove", move);
    raf = requestAnimationFrame(check);
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(raf);
    };
  }, [near, el]);
  const handlers = {
    onPointerEnter: (e: PointerEvent) => {
      at.current = { x: e.clientX, y: e.clientY };
      setNear("pointer");
      point.current(true);
    },
    onPointerLeave: () => {
      setNear(null);
      point.current(false);
    },
    onFocus: (e: FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.matches(":focus-visible")) return;
      setNear("focus");
      point.current(true);
    },
    onBlur: () => {
      setNear(null);
      point.current(false);
    },
  };
  return { near: near !== null, handlers };
}
