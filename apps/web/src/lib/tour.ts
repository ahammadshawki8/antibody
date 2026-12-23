"use client";

import { create } from "zustand";
import type { StoryResponse } from "@antibody/contracts";
import type { StoryIndex } from "./data";
import type { ScreenId } from "./screens";
import { useShift, type ShiftState } from "./shift";
import type { Side } from "./side";
import { holdStory, type TourEvent } from "./tourBus";
import type { World } from "./world";

/**
 * Guided tours (Plan 7.5). A tour is a list of declarative steps; the Guide panel walks them, the
 * Spotlight points, and the story itself decides when a step is done. Progress is kept in this
 * browser so a reload picks up where the player was.
 */

/** Which sides have a tour built. The split only offers "Skip the tour" where there is one to skip. */
export const TOURS_READY: Record<Side, boolean> = { blue: true, red: false };

/** Facts a step needs that the story does not keep. */
export type Marks = {
  unplug?: { memoryId: number; agentId: string; fromAgentId: string };
  customer?: string;
};

/** Everything a step reads to know where the player is. */
export type TourCtx = {
  shift: ShiftState;
  world: World;
  story: StoryResponse;
  idx: StoryIndex;
  marks: Marks;
  screen: ScreenId;
  callSign: string;
};

/**
 * Show me: point at the control and press it, the way the player would. Resolves false when the
 * control never turned up.
 */
export type Press = (selectors: string[], linger?: number) => Promise<boolean>;

export type Goal = {
  /** One line, shown with a tick. */
  text: string;
  done: (c: TourCtx) => boolean;
  /** The first two hint tiers: the mindset, then the technique by name. The third is Show me. */
  hints?: [string, string];
  showMe?: (press: Press) => Promise<unknown>;
};

export type Step = {
  id: string;
  screen: ScreenId;
  href: string;
  /** Where the Go button dives from the Hive. */
  at?: () => [number, number, number];
  /** "the Desk", for "Go to the Desk". */
  place: string;
  /** What the guide says while the player is elsewhere, before they first reach this step's screen. */
  away: (c: TourCtx) => string;
  /** What the guide says on the step's screen, for the goal being worked on. */
  say: (c: TourCtx, goal: number) => string;
  goals: Goal[];
  /** Selectors for what to point at, for the goal being worked on: the first one on screen wins. */
  anchor: (c: TourCtx, goal: number) => string[];
  /** Said when a goal before the last is met, so the next one has its own introduction. */
  between?: (c: TourCtx, goal: number) => string;
  win: (c: TourCtx) => string;
  /** What to point at while the win line is up. */
  winAnchor?: string[];
  /** A wrong try, answered in the guide's voice. */
  miss?: (e: TourEvent, c: TourCtx) => string | null;
  /** Story time the story waits at while this step is open. `here`: the player has reached the step's screen. */
  hold?: (story: StoryResponse, here: boolean) => number;
  /** Nothing for the player to do: the step finishes on its own. */
  auto?: boolean;
  /** The step's effect on the story, for a tour resumed after a reload. */
  complete: () => void;
};

export type Tour = {
  side: Side;
  /** The guide's call sign, on the comms panel. */
  guide: string;
  steps: Step[];
};

type Saved = { side: Side; step: number; done: boolean };

type TourState = {
  /** The tour running, if any. */
  tour: Tour | null;
  /** Index into its steps. Equal to their count once the debrief is up. */
  step: number;
  marks: Marks;
  saved: Saved | null;
  loaded: boolean;
};

const KEY = "antibody.tour.v1";

export const useTour = create<TourState>(() => ({ tour: null, step: 0, marks: {}, saved: null, loaded: false }));

function save(saved: Saved) {
  useTour.setState({ saved });
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Storage can be refused; the tour then lasts for this visit only.
  }
}

/** Reads the last tour from this browser. Client only, once. */
export function loadTour() {
  if (useTour.getState().loaded) return;
  let saved: Saved | null = null;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    if ((raw?.side === "blue" || raw?.side === "red") && typeof raw.step === "number" && raw.step >= 0 && typeof raw.done === "boolean") saved = { side: raw.side, step: Math.floor(raw.step), done: raw.done };
  } catch {
    // A first visit, or storage we cannot read.
  }
  useTour.setState({ saved, loaded: true });
}

/** The tour a side choice asked for, started once the split has gone. */
let planned: { tour: Tour; from: number } | null = null;

/**
 * At the split. "start" plays the side's tour from the top; "resume" carries on from where this
 * browser left it (or starts it, if it was never played); "skip" goes straight to the live screens.
 */
export function planTour(tour: Tour | null, side: Side, how: "start" | "resume" | "skip") {
  planned = null;
  if (!tour || !TOURS_READY[side]) return;
  const { saved } = useTour.getState();
  if (how === "skip") return save({ side, step: 0, done: true });
  if (how === "start" || saved?.side !== side) planned = { tour, from: 0 };
  else if (!saved.done) planned = { tour, from: Math.min(saved.step, tour.steps.length) };
}

/** The split has gone: begin what was planned there, if anything. */
export function beginPlannedTour() {
  const p = planned;
  planned = null;
  if (p) startTour(p.tour, p.from);
}

export function startTour(tour: Tour, from = 0) {
  // A resumed tour puts the story back where the player had taken it.
  useTour.setState({ marks: {} });
  for (const s of tour.steps.slice(0, from)) s.complete();
  useTour.setState({ tour, step: from });
  save({ side: tour.side, step: from, done: false });
}

export function nextStep() {
  const { tour, step } = useTour.getState();
  if (!tour) return;
  const n = Math.min(step + 1, tour.steps.length);
  useTour.setState({ step: n });
  save({ side: tour.side, step: n, done: false });
}

/** Leaving or finishing: the screens are the player's own from here. */
export function endTour() {
  const { tour, step } = useTour.getState();
  holdStory(null);
  if (!tour) return;
  // The debrief was the case report; it does not open again by itself.
  if (step >= tour.steps.length) useShift.setState({ reportSeen: true });
  useTour.setState({ tour: null, marks: {} });
  save({ side: tour.side, step, done: true });
}

export function mark(m: Marks) {
  useTour.setState((s) => ({ marks: { ...s.marks, ...m } }));
}
