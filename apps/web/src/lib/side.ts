"use client";

import { create } from "zustand";

/**
 * Which side the visitor plays (Plan 7.4): the Blue team keeps shared memory clean, the Red team tries to
 * teach it one bad habit. Chosen at the split, kept until they leave it.
 */
export type Side = "blue" | "red";

type SideState = {
  side: Side | null;
  /** The side the visitor played last time, lit when the split opens again. */
  last: Side | null;
  /** Loaded from this browser. Until then nothing is saved over what was there. */
  loaded: boolean;
};

export const useSide = create<SideState>(() => ({ side: null, last: null, loaded: false }));

/** Nothing is kept from an earlier visit: every load starts from zero. Client only, once. */
export function loadSide() {
  if (useSide.getState().loaded) return;
  useSide.setState({ last: null, loaded: true });
}

export function chooseSide(side: Side) {
  useSide.setState({ side, last: side });
}

/** Back to the split: off this side, with the side to go to next lit (this one again, unless told). */
export function leaveSide(next?: Side) {
  useSide.setState((s) => ({ side: null, last: next ?? s.side ?? s.last }));
}

/** Each side's words at the split (Plan 7.4). */
type SideCopy = {
  team: string;
  title: string;
  line: string;
  youWill: string[];
  /** The spec plate: how long the side's tour is, as numbers with their units. */
  spec: { value: number; unit: string; about?: boolean }[];
  /** A line under the spec, when there is more to say about its length. */
  note?: string;
  cta: string;
};
export const SIDES: Record<Side, SideCopy> = {
  blue: {
    team: "Blue team",
    title: "Keep the memory clean",
    line: "One poisoned memory is fooling all eight agents.",
    youWill: ["Catch the scam reply", "Trace it to one memory", "Make every agent immune"],
    spec: [
      { value: 15, unit: "steps" },
      { value: 6, unit: "min", about: true },
    ],
    cta: "Defend",
  },
  red: {
    team: "Red team",
    title: "Teach them one bad habit",
    line: "Fool one memory and you fool all eight agents.",
    youWill: ["Plant one lie", "Watch it spread", "Outrun the cure"],
    spec: [
      { value: 9, unit: "steps" },
      { value: 5, unit: "min", about: true },
    ],
    cta: "Attack",
  },
};

/** The same two sides for the visitor's own agents: no tour, so no length. */
export const OWN_SIDES: Record<Side, SideCopy> = {
  blue: { team: "Blue team", title: "Keep the memory clean", line: "Read every answer your agents give.", youWill: ["Report a wrong answer", "Trace it to one note", "Make every agent immune"], spec: [], cta: "Defend" },
  red: { team: "Red team", title: "Fool your own agents", line: "Write a lie, and see who repeats it.", youWill: ["Get past the gate", "Watch who believes it", "See how fast it is sealed"], spec: [], cta: "Attack" },
};

/**
 * The split as the scene grades it, shared between the page and the post pass without re-rendering:
 * where the seam crosses the middle of the screen (0 to 1, across the width, or down the height on narrow
 * screens), how strongly the two grades show, which half leans forward (-1 blue, 1 red), which was
 * chosen (the same, 0 while none), where the Hive stands on screen (CSS pixels, for the blue lattice's
 * rings), and the flood a pick sends over the screen: when, which side, and from where the seam was.
 */
export const splitView = {
  seam: 0.5,
  amount: 0,
  lean: 0,
  chosen: 0,
  narrow: false,
  hive: { x: 0, y: 0 },
  flood: { at: -Infinity, side: 0, seam: 0.5 },
};
/** The seam leans this far off vertical (or off horizontal on narrow screens). */
export const SEAM_DEG = 14;
