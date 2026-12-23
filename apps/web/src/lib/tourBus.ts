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
  | { type: "seal" }
  | { type: "approve" };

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
