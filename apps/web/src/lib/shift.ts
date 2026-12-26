"use client";

import { create } from "zustand";
import type { StoryResponse } from "@antibody/contracts";

/**
 * The judge is the on-call responder. The story plays by itself and waits at the points that need
 * a person; this store remembers what they have done, on every screen, for the whole visit.
 */

/** Where the story waits. "seal" and "approve" together are the cure, both on Immunity. */
export type MomentId = "flag" | "culprit" | "seal" | "approve";
/** boot: scene loading. film: the opening, "The Drop". connect: whose agents. split: choosing a side. done: the story. */
export type Intro = "boot" | "film" | "connect" | "split" | "done";
/**
 * Beats of the film (Plan 7.4): a blue drop in the dark, what it teaches every agent, a red drop forming,
 * the red spread, the cut to the title, and the seam that splits the world in two.
 */
export type FilmBeat = "dark" | "blue" | "lie" | "red" | "cut" | "seam";
/** The harmful reply the judge caught themselves, and how many customers it had reached by then. */
export type Spotted = { agentId: string; decisionId: string; at: number; affected: number };
/** The camera rushing into a place in the Hive, which opens the screen behind it. */
export type Dive = { href: string; at: [number, number, number] };

export type ShiftState = {
  intro: Intro;
  /** Wall clock (ms) when the shared memory ring next ripples: the title's "memory" lands in it, or its button is touched. */
  rippleAt: number | null;
  beat: FilmBeat;
  /** The 3D scene has drawn its first frames. */
  ready: boolean;
  opened: boolean;
  found: boolean;
  sealed: boolean;
  approved: boolean;
  skipped: Partial<Record<MomentId, true>>;
  spotted: Spotted | null;
  /** Replies the judge reported that turned out to be fine. */
  cleared: string[];
  /** Memories pulled out of the flagged reply on Trace, in the order tried. */
  runs: number[];
  /** Wall clock (ms) when the report reached the judge, and how long until #42 was sealed. */
  reportedAt: number | null;
  containedMs: number | null;
  /** What the judge decided about the memories that asked to be shared, in the order they decided. */
  verdicts: Array<{ id: number; verdict: "approved" | "rejected" }>;
  /** The judge's forecast on Arms Race: attack success per round, 0 to 1. */
  sketch: number[] | null;
  dive: Dive | null;
  reportOpen: boolean;
  /** The case report opens by itself once, when the story ends. */
  reportSeen: boolean;
  /** Ticket the Desk should open on, set by whoever sent the judge there. */
  deskTicket: string | null;
};

const FRESH = {
  opened: false,
  found: false,
  sealed: false,
  approved: false,
  skipped: {},
  spotted: null,
  cleared: [],
  runs: [],
  reportedAt: null,
  containedMs: null,
  verdicts: [],
  sketch: null,
  reportOpen: false,
  reportSeen: false,
  deskTicket: null,
} satisfies Partial<ShiftState>;

export const useShift = create<ShiftState>(() => ({ intro: "boot", rippleAt: null, beat: "dark", ready: false, dive: null, ...FRESH }));

export const resetShift = () => useShift.setState(FRESH);

export type Gate = { id: MomentId; t: number };
export type CaseTimes = {
  flaggedAt: number;
  replayAt: number;
  tracedAt: number;
  sealAt: number;
  promotedAt: number;
  blockedAt: number;
  armsAt: number;
  gates: Gate[];
};

const cache = new WeakMap<StoryResponse["events"], CaseTimes>();

/** Story times the case turns on, read from the event log so a recorded live run works the same way. */
export function caseTimes(story: StoryResponse): CaseTimes {
  const hit = cache.get(story.events);
  if (hit) return hit;
  const at = (type: StoryResponse["events"][number]["type"]) => story.events.find((e) => e.type === type)?.t ?? Infinity;
  const flaggedAt = at("decision.flagged");
  const replayAt = at("replay.completed");
  const sealAt = at("quarantine");
  const promotedAt = at("antibody.promoted");
  const times: CaseTimes = {
    flaggedAt,
    replayAt,
    tracedAt: at("trace.completed"),
    sealAt,
    promotedAt,
    blockedAt: at("attack.blocked"),
    armsAt: story.events.find((e) => e.type === "story.beat" && e.beat === "arms_race")?.t ?? Infinity,
    // Each gate sits just before the event a person causes (the flag is the exception: it has landed).
    gates: [
      { id: "flag", t: flaggedAt + 900 },
      { id: "culprit", t: replayAt - 60 },
      { id: "seal", t: sealAt - 60 },
      { id: "approve", t: promotedAt - 60 },
    ],
  };
  cache.set(story.events, times);
  return times;
}

export const gateAt = (story: StoryResponse, id: MomentId) => caseTimes(story).gates.find((g) => g.id === id)!.t;

/** True once the judge has dealt with a moment, or chosen to let the story run past it. */
export function settled(id: MomentId, s: ShiftState): boolean {
  if (s.skipped[id]) return true;
  if (id === "flag") return s.opened || s.found;
  if (id === "culprit") return s.found;
  if (id === "seal") return s.sealed;
  return s.approved;
}
