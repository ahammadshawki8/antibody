"use client";

/**
 * What the player just did, for a guide listening on the line (Plan 7.5). The screens and the case
 * actions say it once; a tour hears it and answers. Nothing here changes the story.
 */
export type TourEvent =
  | { type: "desk.unplug"; memoryId: number; agentId: string; fromAgentId: string }
  | { type: "report"; agentId: string; harmful: boolean }
  | { type: "trace.run"; memoryId: number; flipped: boolean }
  | { type: "trace.customer"; ticket: string }
  | { type: "trace.findings" }
  | { type: "seal" }
  | { type: "approve" }
  /** The player turned the camera by hand: dragged, or zoomed. */
  | { type: "look" }
  /** Arms Race: a call made on the forecast (rounds + 1 for "never"), the 20 rounds set going, and each round shown. */
  | { type: "arms.call"; round: number }
  | { type: "arms.run" }
  /** `real`: the round from which most attacks fail, or null if they never do. `over`: the last round has played. */
  | { type: "arms.round"; round: number; real: number | null; over: boolean }
  /** Lab: a method put on the bench. `last`: the newest version of the guard. */
  | { type: "lab.open"; name: string; last: boolean }
  /** Operation: a message judged. `verdict` from the operation's judge (or "volley"), `layer` the guard that stopped it. */
  | { type: "op.try"; act: 1 | 3; verdict: string; layer: string | null };

type Listener = (e: TourEvent) => void;
const listeners = new Set<Listener>();

export function emit(e: TourEvent) {
  for (const l of listeners) l(e);
}

export function listen(fn: Listener) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/**
 * A tour step can make the story wait at a moment until the step is done, so its window never closes
 * while the player is still working it out. The rule is read on every tick, so a step finished by an
 * action lets the story go on that same frame.
 */
let rule: (() => number | null) | null = null;
export const holdStory = (r: (() => number | null) | null) => void (rule = r);
export const storyHold = () => rule?.() ?? null;

/** Plays a screen's own run to its end, for a player who presses Next before it is over. Each screen fills in its own. */
export const toEnd: { arms: (() => void) | null; lab: (() => void) | null } = { arms: null, lab: null };

/**
 * The Hive's camera, for a guide. `nudge` turns it, for "Show me" on a step about looking around. `focus`
 * leans it toward the thing a step asks the player to click, so it is near and in front; null lets it rest.
 * The scene fills both in.
 */
export const orbit: {
  nudge: ((angle: number) => void) | null;
  focus: ((at: [number, number, number] | null) => void) | null;
} = { nudge: null, focus: null };
