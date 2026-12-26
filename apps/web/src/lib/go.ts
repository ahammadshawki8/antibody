"use client";

import { usePlayback } from "./store";
import { useShift } from "./shift";

/**
 * Moving between screens through the Hive: the camera rushes into a place and the screen behind it
 * glides in over it. AppShell does the actual navigation once the camera is there.
 */
export function diveTo(href: string, at: [number, number, number]) {
  // Beside a connected system the places are only places: the story's screens are not about it.
  if (useShift.getState().dive || usePlayback.getState().screen === "live") return;
  usePlayback.setState({ selection: null, hovered: null });
  useShift.setState({ dive: { href, at } });
}

export const DIVE_MS = 480;

/** Which way the last move between screens went: 1 on to a later step, -1 back. The scene's props leave the same way.
 * `at`: when it happened, so what arrives waits for what leaves. */
export const travel: { dir: 1 | -1; at: number } = { dir: 1, at: -1e9 };
/** The page being left has the screen for this long before the next one's props come up. */
export const CLEAR_MS = 220;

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
