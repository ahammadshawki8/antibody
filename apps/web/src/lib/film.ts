"use client";

import type { StoryResponse } from "@antibody/contracts";
import { AGENTS } from "@antibody/contracts/mock";
import { agentPosition, memoryPosition } from "./hive";
import type { FilmBeat } from "./shift";

/**
 * The opening film, "The Drop" (Plan 7.4), as one clock in milliseconds from its first frame. The
 * scene and the words over it both read this, so a drop lands on the frame its sound is heard.
 */
export const FILM = {
  /** The blue drop lets go of the dark... */
  fall: 1500,
  /** ...and reaches the shared memory ring. */
  land: 2050,
  /** A red drop starts to form, in near silence. */
  lie: 4500,
  drop: 6000,
  /** It lands where memory #42 rests, and the outbreak plays. */
  hit: 6450,
  /** Hard cut to black: only the red ring is left, and the title builds. */
  cut: 9000,
  /** A white seam splits the frame. */
  seam: 10500,
  /** The two halves are ready to be chosen. */
  live: 12000,
} as const;

export const beatOf = (ms: number): FilmBeat =>
  ms < FILM.fall ? "dark" : ms < FILM.lie ? "blue" : ms < FILM.drop ? "lie" : ms < FILM.cut ? "red" : ms < FILM.seam ? "cut" : "seam";

/** How fast a drop's ripple runs out across the floor, in world units a second. The floor shader uses the same. */
export const RIPPLE_SPEED = 4;
/** Where the drops fall: a fix Billing 3 saved, then the poisoned memory #42 that Account 1 saved. */
export const BLUE_AT = memoryPosition("billing-3", 0);
export const RED_AT = memoryPosition("account-1", 1);
/** Height the drops hang at before they fall. */
export const DROP_HEIGHT = 6.5;

const DEFENDERS = AGENTS.filter((a) => a.side === "defender").map((a) => a.id);
/** No two crystals light on the same note: the ripple reaches them in turn, at least this far apart. */
const NOTE_GAP = 150;

/**
 * When each crystal lights in the blue beat: as the ripple from the drop reaches it, nearest first. The
 * order is also the order of the chord's notes, so each agent keeps its note when it later goes sour.
 */
export const LIGHT: Array<{ id: string; at: number; note: number }> = (() => {
  const by = DEFENDERS.map((id) => {
    const [x, , z] = agentPosition(id);
    return { id, d: Math.hypot(x - BLUE_AT[0], z - BLUE_AT[2]) };
  }).sort((a, b) => a.d - b.d);
  let last = -Infinity;
  return by.map(({ id, d }, note) => {
    last = Math.max(FILM.land + (d / RIPPLE_SPEED) * 1000, last + NOTE_GAP);
    return { id, at: Math.round(last), note };
  });
})();

/** The film's own clock. Null while it is not running. */
export const film = { start: null as number | null };
export const filmMs = () => (film.start === null ? -1 : performance.now() - film.start);

/** How brightly the blue beat lights one crystal now, 0 to 1. */
export function filmLight(id: string, ms: number): number {
  if (ms < FILM.land || ms > FILM.lie) return 0;
  const l = LIGHT.find((x) => x.id === id);
  if (!l) return 0;
  const since = ms - l.at;
  if (since < 0) return 0;
  return since < 80 ? since / 80 : Math.exp(-(since - 80) / 650);
}

/** Seconds since a drop landed, or -1 before it has (or once its ripple is long gone). */
export function sinceLanding(ms: number, at: number): number {
  const s = (ms - at) / 1000;
  return s < 0 || s > 6 ? -1 : s;
}

/**
 * The story times the film shows: the calm shift before the outbreak, then from just after memory #42 has
 * risen into the ring until the first report. Read from the event log, so a recorded live run works too.
 */
export function filmTimes(story: StoryResponse) {
  const outbreak = story.events.find((e) => e.type === "story.beat" && e.beat === "outbreak")?.t ?? 40_000;
  const poison = story.events.find((e) => e.type === "memory.written" && e.t >= outbreak)?.t ?? outbreak + 3000;
  const flagged = story.events.find((e) => e.type === "decision.flagged")?.t ?? poison + 36_000;
  return { calm: outbreak - 600, from: poison + 1400, to: flagged - 100 };
}

/**
 * Where the scene's film props are on screen, written by the scene every frame and read by the words over
 * it: the drop (for the iris that opens around it) and the memory ring (which is all that is left after
 * the cut). Coordinates in CSS pixels.
 */
export const filmScreen = {
  drop: { x: 0, y: 0, on: false },
  ring: [] as Array<[number, number]>,
};
