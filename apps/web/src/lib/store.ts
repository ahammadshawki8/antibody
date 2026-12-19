"use client";

import { create } from "zustand";
import type { AntibodyEvent, StoryResponse } from "@antibody/contracts";
import { buildStory } from "@antibody/contracts/mock";
import { deriveWorld, type World } from "./world";

export type Selection = { kind: "agent"; id: string } | { kind: "memory"; id: number } | null;

type PlaybackState = {
  story: StoryResponse;
  /** Playhead in story milliseconds. */
  t: number;
  playing: boolean;
  speed: number;
  selection: Selection;
  hovered: Selection;
  setT: (t: number) => void;
  advance: (deltaMs: number) => void;
  togglePlay: () => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: number) => void;
  select: (s: Selection) => void;
  hover: (s: Selection) => void;
  /**
   * Sandbox: append a visitor's attempt after the story's end and play it, so the Hive shows it live.
   * Returns the story time the attempt starts at.
   */
  appendLive: (events: AntibodyEvent[]) => number;
};

const story = buildStory();

export const usePlayback = create<PlaybackState>((set, get) => ({
  story,
  t: 0,
  playing: true,
  speed: 1,
  selection: null,
  hovered: null,
  setT: (t) => set({ t: Math.max(0, Math.min(get().story.durationMs, t)) }),
  advance: (deltaMs) => {
    const { t, playing, speed, story: s } = get();
    if (!playing) return;
    const next = t + deltaMs * speed;
    if (next >= s.durationMs) set({ t: s.durationMs, playing: false });
    else if (next <= 0) set({ t: 0, playing: false });
    else set({ t: next });
  },
  togglePlay: () => {
    const { playing, t, story: s, speed } = get();
    if (!playing && speed > 0 && t >= s.durationMs) set({ t: 0, playing: true });
    else set({ playing: !playing });
  },
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed }),
  select: (selection) => set({ selection }),
  hover: (hovered) => set({ hovered }),
  appendLive: (events) => {
    const s = get().story;
    const start = s.durationMs + 500;
    const lastSeq = s.events.length ? s.events[s.events.length - 1]!.seq : 0;
    const shifted = events.map((e, i) => ({ ...e, seq: lastSeq + 1 + i, t: start + e.t }) as AntibodyEvent);
    const end = Math.max(start, ...shifted.map((e) => e.t)) + 3200;
    set({ story: { ...s, events: [...s.events, ...shifted], durationMs: end }, t: start - 300, playing: true, speed: 1 });
    return start;
  },
}));

// Cached derivation: recomputed only when the playhead moves. Safe to call from useFrame.
let cache: { t: number; story: StoryResponse; world: World } | null = null;
export function getWorld(): World {
  const { t, story: s } = usePlayback.getState();
  if (!cache || cache.t !== t || cache.story !== s) cache = { t, story: s, world: deriveWorld(s.agents, s.events, t) };
  return cache.world;
}

/**
 * React hook: re-renders only when the selected slice changes (compared with Object.is).
 * Return primitives, or wrap object selectors with useShallow from zustand/shallow.
 */
export function useWorld<T>(select: (w: World) => T): T {
  return usePlayback(() => select(getWorld()));
}
