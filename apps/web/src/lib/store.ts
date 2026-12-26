"use client";

import { create } from "zustand";
import type { AntibodyEvent, StoryResponse } from "@antibody/contracts";
import { buildStory } from "@antibody/contracts/mock";
import type { ScreenId } from "./screens";
import { caseTimes, settled, useShift, type MomentId } from "./shift";
import { storyHold } from "./tourBus";
import { deriveWorld, type World } from "./world";

export type Selection = { kind: "agent"; id: string } | { kind: "memory"; id: number } | null;
export type PlaceId = "vault" | "beacon" | "attackers";
export type Hovered = Selection | { kind: "place"; id: PlaceId } | { kind: "customer"; index: number };

/**
 * A screen's own moment. While a lens is set the Hive behind the screen shows this time instead of
 * the story clock, so opening Trace or Immunity never moves the story. It plays up to `until`.
 */
/** `speed`: how fast the moment plays, for a cutscene that tells a stretch of the story in less time. */
export type Lens = { t: number; until: number; speed?: number };

type PlaybackState = {
  story: StoryResponse;
  /** Where the told story ends. Sandbox attempts are appended after this and only seen through a lens. */
  endMs: number;
  /** The story clock, in story milliseconds. Only playback and the judge's own actions move it. */
  t: number;
  playing: boolean;
  speed: number;
  screen: ScreenId;
  lens: Lens | null;
  /** Run the story clock up to this time even on a screen that normally parks it. */
  drive: number | null;
  /** Race ahead to this time: what happens after the judge reports one reply and nothing else. */
  rush: number | null;
  selection: Selection;
  hovered: Hovered;
  setScreen: (screen: ScreenId) => void;
  setT: (t: number) => void;
  advance: (deltaMs: number) => void;
  togglePlay: () => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: number) => void;
  setLens: (lens: Lens | null) => void;
  select: (s: Selection) => void;
  hover: (s: Hovered) => void;
  /**
   * Sandbox: append a visitor's attempt after the story's end and play it, so the Hive shows it live.
   * Returns the story time the attempt starts at.
   */
  appendLive: (events: AntibodyEvent[]) => number;
};

const story = buildStory();

/** The story as written, before any break from the operation or the Open range was played onto its end. */
export function resetStory() {
  usePlayback.setState({ story, endMs: story.durationMs });
}

/** The story only runs where you can watch it: the Hive and the Desk. Elsewhere it waits for you. */
const WATCHABLE: Record<ScreenId, boolean> = { hive: true, desk: true, trace: false, immunity: false, arms: false, lab: false, sandbox: false, operation: false, live: false };

const RUSH_SPEED = 5;

export const usePlayback = create<PlaybackState>((set, get) => ({
  story,
  endMs: story.durationMs,
  t: 0,
  playing: false,
  speed: 1,
  screen: "hive",
  lens: null,
  drive: null,
  rush: null,
  selection: null,
  hovered: null,
  setScreen: (screen) => {
    if (get().screen !== screen) set({ screen, lens: null, selection: null, hovered: null });
  },
  setT: (t) => set({ t: Math.max(0, Math.min(get().endMs, t)), lens: null, drive: null, rush: null }),
  advance: (deltaMs) => {
    const s = get();
    if (s.lens) {
      if (s.lens.t < s.lens.until) set({ lens: { ...s.lens, t: Math.min(s.lens.until, s.lens.t + deltaMs * (s.lens.speed ?? 1)) } });
      return;
    }
    if (!s.playing || (s.drive === null && !WATCHABLE[s.screen])) return;
    if (s.rush !== null && s.t >= s.rush) set({ rush: null });
    const speed = s.drive !== null ? 1 : s.rush !== null ? RUSH_SPEED : s.speed;
    const next = s.t + deltaMs * speed;
    if (speed > 0) {
      // Wait at the first moment that still needs the judge.
      const shift = useShift.getState();
      const gate = caseTimes(s.story).gates.find((g) => g.t > s.t && g.t <= next && !settled(g.id, shift));
      if (gate) return set({ t: gate.t, playing: false, drive: null, rush: null });
      // A tour step waits here, still playing, and goes on by itself once the step is done.
      const hold = storyHold();
      if (hold !== null && s.t <= hold && next > hold) return set({ t: hold, drive: null, rush: null });
      if (s.drive !== null && next >= s.drive) return set({ t: s.drive, drive: null });
    }
    if (next >= s.endMs) set({ t: s.endMs, playing: false, drive: null });
    else if (next <= 0) set({ t: 0, playing: false, speed: 1 });
    else set({ t: next });
  },
  togglePlay: () => {
    const { playing, t, endMs, speed } = get();
    if (!playing && speed > 0 && t >= endMs) set({ t: 0, playing: true, lens: null, drive: null, rush: null });
    else set({ playing: !playing, drive: null, rush: null });
  },
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed, rush: null }),
  setLens: (lens) => set({ lens }),
  select: (selection) => set({ selection }),
  hover: (hovered) => set({ hovered }),
  appendLive: (events) => {
    const s = get().story;
    const start = s.durationMs + 500;
    const lastSeq = s.events.length ? s.events[s.events.length - 1]!.seq : 0;
    const shifted = events.map((e, i) => ({ ...e, seq: lastSeq + 1 + i, t: start + e.t }) as AntibodyEvent);
    const end = Math.max(start, ...shifted.map((e) => e.t)) + 3200;
    set({ story: { ...s, events: [...s.events, ...shifted], durationMs: end }, lens: { t: start - 300, until: end } });
    return start;
  },
}));

/** The time the Hive shows: the screen's own moment if it has one, else the story clock. */
export const viewTime = (s: Pick<PlaybackState, "t" | "lens">) => s.lens?.t ?? s.t;

// Cached derivation: recomputed only when the time shown moves. Safe to call from useFrame.
let cache: { t: number; story: StoryResponse; known: boolean; world: World } | null = null;
export const getWorld = (): World => worldOf(usePlayback.getState());

function worldOf(s: Pick<PlaybackState, "t" | "lens" | "story">): World {
  const t = viewTime(s);
  const { found, intro } = useShift.getState();
  // Until someone traces it, the poisoned memory looks like any other. The opening film may show it.
  // A connected system shows what Antibody knows, as soon as it knows it.
  const known = found || intro === "film" || s.story.source === "live";
  if (!cache || cache.t !== t || cache.story !== s.story || cache.known !== known) cache = { t, story: s.story, known, world: deriveWorld(s.story.agents, s.story.events, t, known) };
  return cache.world;
}

/**
 * React hook: re-renders only when the selected slice changes (compared with Object.is).
 * Return primitives, or wrap object selectors with useShallow from zustand/shallow.
 * It reads the state it is handed, not the live one: while the page hydrates that is the first state,
 * so parts that hydrate late still match the server even if the story is already running.
 */
export function useWorld<T>(select: (w: World) => T): T {
  return usePlayback((s) => select(worldOf(s)));
}

/** The moment the story is waiting at, or null while it runs. */
export function useHeld(): MomentId | null {
  const shift = useShift();
  return usePlayback((s) => (s.lens || s.playing ? null : caseTimes(s.story).gates.find((g) => Math.abs(g.t - s.t) < 1 && !settled(g.id, shift))?.id ?? null));
}
