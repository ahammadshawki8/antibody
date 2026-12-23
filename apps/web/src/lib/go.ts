"use client";

import { usePlayback } from "./store";
import { useShift } from "./shift";

/**
 * Moving between screens through the Hive: the camera rushes into a place and the screen behind it
 * opens out of that point. AppShell does the actual navigation once the camera is there.
 */
export function diveTo(href: string, at: [number, number, number]) {
  if (useShift.getState().dive) return;
  usePlayback.setState({ selection: null, hovered: null });
  useShift.setState({ dive: { href, at } });
}

export const DIVE_MS = 620;

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let drawable: boolean | null = null;
/** Whether this browser can draw the 3D scene at all, asked once. Debug: ?nogl acts as if it cannot. */
export function canDraw() {
  if (drawable !== null) return drawable;
  if (window.location.search.includes("nogl")) return (drawable = false);
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return (drawable = gl !== null);
  } catch {
    return (drawable = false);
  }
}
