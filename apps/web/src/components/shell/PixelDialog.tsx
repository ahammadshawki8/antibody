"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { reducedMotion } from "@/lib/go";
import { bayer } from "@/lib/pixels";
import { play } from "@/lib/sound";
import { Decode } from "./Decode";

/** One dither cell of the dark that falls over the screen, in CSS pixels. */
const CELL = 4;
/** How long the dark takes to fall, and how dark it gets (the share of cells that go black). */
const DARK = { ms: 320, cover: 0.8 };

/**
 * A question that stops everything, in the opening's pixel language: the screen goes dark through an ordered
 * dither, a panel with stepped corners powers on in the middle, its title decodes out of noise, and the answer
 * is one of two buttons. Escape, or a click on the dark, is always the safe answer. `tone`: whose colour the
 * panel's edge and tag take (red for a reset, blue for a way to the blue side).
 */
export function PixelDialog({
  tone,
  tag,
  title,
  children,
  actions,
  onCancel,
}: {
  tone: "red" | "blue";
  tag: string;
  title: string;
  children: ReactNode;
  actions: ReactNode;
  onCancel: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  });

  // The dark falls cell by cell, in the order of an 8 by 8 Bayer matrix: a dissolve, not a fade.
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    const cols = Math.ceil(window.innerWidth / CELL);
    const rows = Math.ceil(window.innerHeight / CELL);
    cv.width = cols;
    cv.height = rows;
    const img = ctx.createImageData(cols, rows);
    const d = img.data;
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const k = reducedMotion() ? 1 : Math.min(1, (now - t0) / DARK.ms);
      const level = (1 - (1 - k) * (1 - k)) * DARK.cover;
      for (let y = 0, i = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++, i += 4) {
          const on = bayer(x, y) < level;
          d[i] = 2;
          d[i + 1] = 3;
          d[i + 2] = 6;
          d[i + 3] = on ? 255 : 0;
        }
      }
      ctx.putImageData(img, 0, 0);
      if (k < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Focus goes to the safe answer and stays inside; Escape cancels; focus returns where it was.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = panel.current;
    const buttons = () => [...(el?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? [])];
    (el?.querySelector<HTMLElement>("[data-autofocus]") ?? buttons()[0])?.focus({ preventScroll: true });
    play("panel", { amount: tone === "red" ? 1 : 0 });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cancel.current();
        return;
      }
      if (e.key !== "Tab") return;
      const all = buttons();
      if (!all.length) return;
      const i = all.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      all[(i + (e.shiftKey ? all.length - 1 : 1) + all.length) % all.length]!.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      before?.focus?.({ preventScroll: true });
    };
  }, [tone]);

  return createPortal(
    <motion.div className="pxd" data-tone={tone} initial={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.22 } }}>
      <canvas ref={canvas} className="pxd-dark" aria-hidden onClick={() => cancel.current()} />
      <motion.div
        ref={panel}
        className="pxd-panel"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.3, delay: reducedMotion() ? 0 : 0.12, ease: (t: number) => Math.ceil(t * 6) / 6 }}
      >
        <i className="pxd-scan" aria-hidden />
        <p className="pxd-tag">
          <i aria-hidden />
          {tag}
        </p>
        <h2 id={`${id}-t`} className="pxd-title">
          <Decode text={title} delay={reducedMotion() ? 0 : 260} />
        </h2>
        <div id={`${id}-d`} className="pxd-body">
          {children}
        </div>
        <div className="pxd-actions">{actions}</div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
