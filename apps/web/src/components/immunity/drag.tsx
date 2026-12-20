"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { animate, motion, useMotionValue } from "motion/react";
import { create } from "zustand";

/** A memory being carried to the vault. The vault listens, so its door opens while you hold one. */
export const useCarry = create<{ id: number | null; over: boolean }>(() => ({ id: null, over: false }));

const overVault = (x: number, y: number) => {
  const r = document.querySelector("[data-drop='vault']")?.getBoundingClientRect();
  return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

/**
 * Pick a card up and carry it to the vault. Panels clip their content, so what moves is a small copy
 * of the memory under the pointer; let go anywhere else and it returns to its card.
 */
export function useDragToVault(id: number, onDrop: () => void, copy: ReactNode) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const start = useRef<{ px: number; py: number } | null>(null);
  const [held, setHeld] = useState(false);
  const carrying = useRef(false);
  useEffect(() => () => void (carrying.current && useCarry.setState({ id: null, over: false })), []);

  const end = (dropped: boolean) => {
    const from = start.current;
    start.current = null;
    if (!carrying.current) return;
    carrying.current = false;
    useCarry.setState({ id: null, over: false });
    if (dropped || !from) {
      setHeld(false);
      if (dropped) onDrop();
      return;
    }
    void animate(x, from.px, { duration: 0.3, ease: [0.16, 1, 0.3, 1] });
    void animate(y, from.py, { duration: 0.3, ease: [0.16, 1, 0.3, 1] }).then(() => setHeld(false));
  };

  const handlers = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, [popover]")) return;
      start.current = { px: e.clientX, py: e.clientY };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const s = start.current;
      if (!s) return;
      x.set(e.clientX);
      y.set(e.clientY);
      if (!carrying.current && Math.hypot(e.clientX - s.px, e.clientY - s.py) > 6) {
        carrying.current = true;
        setHeld(true);
        useCarry.setState({ id, over: false });
      }
      if (carrying.current) {
        const over = overVault(e.clientX, e.clientY);
        if (over !== useCarry.getState().over) useCarry.setState({ over });
      }
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => end(carrying.current && overVault(e.clientX, e.clientY)),
    onPointerCancel: () => end(false),
  };

  const ghost = held
    ? createPortal(
        <motion.div className="carry" style={{ x, y }} aria-hidden>
          {copy}
        </motion.div>,
        document.body,
      )
    : null;
  return { handlers, ghost, held };
}
