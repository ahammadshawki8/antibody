"use client";

import { create } from "zustand";
import type { StoryResponse } from "@antibody/contracts";
import type { StoryIndex } from "./data";
import type { Stage } from "./operation";
import type { ScreenId } from "./screens";
import { useShift, type ShiftState } from "./shift";
import type { Side } from "./side";
import { holdStory, type TourEvent } from "./tourBus";
import type { World } from "./world";

/**
 * Guided tours (Plan 7.5). A tour is a list of declarative steps, one thing to do each; the buddy flies
 * to it and says what to do, the Spotlight frames it, and the story itself decides when a step is done.
 * Progress is kept in this browser so a reload picks up where the player was.
 */

/** Which sides have a tour built. The split only offers "Skip the tour" where there is one to skip. */
export const TOURS_READY: Record<Side, boolean> = { blue: true, red: true };

/** Facts a step needs that the story does not keep. */
export type Marks = {
  /** The player turned the camera by hand. */
  look?: true;
  /** An agent, and a memory, the player picked in the Hive. */
  agent?: string;
  memory?: number;
  /** The Trace has moved on from the bench to how far it spread. */
  findings?: true;
  /** Arms Race: the round called (rounds + 1 for never), the race set going, the round on show, the round
   *  from which most attacks fail, and the last round played. */
  call?: number;
  racing?: true;
  round?: number;
  real?: number | null;
  raced?: true;
  /** Lab: the method on the bench, and whether the newest version has been on it. */
  lab?: string;
  labLast?: true;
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
  /** Where the red team's operation stands. */
  op: { stage: Stage; attempts: number; burned: string[]; breaks: number };
};

/** What the player does: turn the camera, click a thing, drag a thing, write something, or only watch. */
export type Gesture = "look" | "click" | "drag" | "type" | "watch";

/**
 * What the buddy flies to: a thing on the page (the first selector showing), else a place in the Hive
 * (a ball of radius `r` around a point).
 */
export type Target = {
  dom?: string[];
  world?: () => [number, number, number] | null;
  r?: number;
  /** The buddy keeps to its corner while the Spotlight and the drawn hint go to the target: for the whole Hive. */
  rest?: boolean;
  /** The side a drag goes to: the buddy stands on the other one, out of the player's way. */
  avoid?: "left" | "right";
};

/** Show me, done by the buddy's own hand, the way the player would do it. */
export type Hand = {
  /** Point at a control on the page, give it a moment to be seen, then press it. */
  press: (selectors: string[]) => Promise<boolean>;
  /** Fly to a place (in the Hive or on the page), give it a moment, then do what a click there does. */
  tap: (target: Target, act: () => void) => Promise<void>;
};

export type Step = {
  id: string;
  screen: ScreenId;
  href: string;
  /** Where the Go button dives from the Hive. */
  at?: () => [number, number, number];
  /** "the Trace", for "Go to the Trace". */
  place: string;
  gesture: Gesture;
  /** When the move changes within a step (press, then watch what it did): the move for this moment. */
  gestureAt?: (c: TourCtx) => Gesture;
  /** Which way to drag, for the drawn hint of a drag. */
  pull?: "left" | "right";
  /** Said once on arrival, before the ask: a word of welcome or of what just happened. */
  hello?: (c: TourCtx) => string;
  /** The ask: one short line. */
  say: (c: TourCtx) => string;
  /** Said while the player is on another screen, before they first reach this step's. */
  away?: (c: TourCtx) => string;
  /** What the buddy goes to while the step is open. */
  target: (c: TourCtx) => Target | null;
  done: (c: TourCtx) => boolean;
  /** Said when nothing has happened for a while, with Show me beside it. */
  nudge?: (c: TourCtx) => string;
  showMe?: (hand: Hand) => Promise<unknown>;
  /** A wrong try, answered in the buddy's voice. */
  miss?: (e: TourEvent, c: TourCtx) => string | null;
  /** Said when the step is done; none goes straight on. */
  win?: (c: TourCtx) => string | null;
  winTarget?: (c: TourCtx) => Target | null;
  /** Story time the story waits at while this step is open. `here`: the player has reached the step's screen. */
  hold?: (story: StoryResponse, here: boolean) => number;
  /** Run when the step opens in play (not when a tour is resumed past it). */
  enter?: () => void;
  /** Nothing for the player to do: the step finishes on its own. */
  auto?: boolean;
  /** While true the buddy steps out of the picture: a cutscene has the screen. */
  quiet?: (c: TourCtx) => boolean;
  /** The step's effect on the story, for a tour resumed after a reload. */
  complete: () => void;
  /** A reload in the middle of this step starts again from this one (by id): what it waits for cannot be rebuilt. */
  resumeFrom?: string;
};

export type Tour = {
  side: Side;
  /** The buddy's name. */
  guide: string;
  steps: Step[];
  /** Said once the last step is done, over the debrief. */
  finish: string;
  /** Said when the player comes back to a step's screen after leaving it. */
  back: string;
};

/**
 * `reported`: ms between the report and this save, so a reloaded case clock carries on.
 * `contained`: the containment time, for the debrief and the top bar after a reload.
 */
type Saved = { side: Side; step: number; done: boolean; reported?: number | null; contained?: number | null };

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
  const { reportedAt, containedMs } = useShift.getState();
  saved = { ...saved, reported: reportedAt === null ? null : Date.now() - reportedAt, contained: containedMs };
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
    const ms = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
    if ((raw?.side === "blue" || raw?.side === "red") && typeof raw.step === "number" && raw.step >= 0 && typeof raw.done === "boolean")
      saved = { side: raw.side, step: Math.floor(raw.step), done: raw.done, reported: ms(raw.reported), contained: ms(raw.contained) };
  } catch {
    // A first visit, or storage we cannot read.
  }
  useTour.setState({ saved, loaded: true });
}

/** The tour a side choice asked for, started once the split has gone. */
let planned: { tour: Tour; from: number } | null = null;

/**
 * At the split. "start" plays the side's tour from the top; "resume" carries on from where this
 * browser left it (or starts it, if it was never played); "none" explores without one.
 */
export function planTour(tour: Tour | null, side: Side, how: "start" | "resume" | "none") {
  planned = null;
  if (!tour || !TOURS_READY[side] || how === "none") return;
  const { saved } = useTour.getState();
  if (how === "start" || saved?.side !== side) planned = { tour, from: 0 };
  else if (!saved.done) planned = { tour, from: Math.min(saved.step, tour.steps.length) };
}

/** Whether a tour is waiting for the split to go, and for which side. */
export const plannedSide = (): Side | null => planned?.tour.side ?? null;

/** The split has gone: begin what was planned there, if anything. */
export function beginPlannedTour() {
  const p = planned;
  planned = null;
  if (p) startTour(p.tour, p.from);
}

export function startTour(tour: Tour, from = 0) {
  const back = tour.steps[from]?.resumeFrom;
  if (from > 0 && back) from = Math.max(0, tour.steps.findIndex((s) => s.id === back));
  // A resumed tour puts the story back where the player had taken it, and its case clock with it.
  useTour.setState({ marks: {} });
  for (const s of tour.steps.slice(0, from)) s.complete();
  const { saved } = useTour.getState();
  if (from > 0 && saved?.side === tour.side)
    useShift.setState((s) => ({
      reportedAt: saved.reported != null ? Date.now() - saved.reported : s.reportedAt,
      containedMs: saved.contained ?? s.containedMs,
    }));
  useTour.setState({ tour, step: from });
  save({ side: tour.side, step: from, done: false });
  tour.steps[from]?.enter?.();
}

export function nextStep() {
  const { tour, step } = useTour.getState();
  if (!tour) return;
  const n = Math.min(step + 1, tour.steps.length);
  useTour.setState({ step: n });
  save({ side: tour.side, step: n, done: false });
  tour.steps[n]?.enter?.();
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

/** Restarting the journey: no tour running, none saved, so the split offers every tour from the top. */
export function forgetTour() {
  holdStory(null);
  planned = null;
  useTour.setState({ tour: null, step: 0, marks: {}, saved: null });
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}

/** A tour whose last step is done: its debrief or closing line is up. */
export const tourFinished = (s: Pick<TourState, "tour" | "step">) => s.tour !== null && s.step >= s.tour.steps.length;

export function mark(m: Marks) {
  useTour.setState((s) => ({ marks: { ...s.marks, ...m } }));
}

/** Forgets facts, for a step that starts something over. */
export function unmark(...keys: Array<keyof Marks>) {
  useTour.setState((s) => {
    const marks = { ...s.marks };
    for (const k of keys) delete marks[k];
    return { marks };
  });
}
