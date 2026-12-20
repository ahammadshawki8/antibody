"use client";

import type { PointerEvent } from "react";

/**
 * A card you can tip with the pointer: it leans toward it and light slides over its face. The numbers go
 * straight to CSS (--lean-x, --lean-y, --light-x, --light-y), so moving the mouse renders nothing.
 */
export const tilt = {
  onPointerMove(e: PointerEvent<HTMLElement>) {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--lean-x", (0.5 - y).toFixed(3));
    el.style.setProperty("--lean-y", (x - 0.5).toFixed(3));
    el.style.setProperty("--light-x", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--light-y", `${(y * 100).toFixed(1)}%`);
    el.dataset.lit = "true";
  },
  onPointerLeave(e: PointerEvent<HTMLElement>) {
    const el = e.currentTarget;
    el.style.setProperty("--lean-x", "0");
    el.style.setProperty("--lean-y", "0");
    el.dataset.lit = "false";
  },
};
