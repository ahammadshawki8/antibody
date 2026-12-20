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
