"use client";

import { useEffect, useState } from "react";
import type { DeskStep, DeskTicket } from "./desk";
import { reducedMotion } from "./go";

/** Turns play a little faster than the story, so looking back at a ticket never means waiting. */
const RATE = 1.15;

const mainSteps = (d: DeskTicket): DeskStep[] => d.steps.filter((s) => s.kind !== "recall");
/** How long a turn takes to play, in real milliseconds. */
export const turnLength = (d: DeskTicket) => ((mainSteps(d).at(-1)?.t ?? d.openedAt) - d.openedAt) / RATE;

/**
 * Plays one ticket's turn from the start each time it is opened: the question, what was recalled, the
 * answer. A ticket still being answered never runs ahead of the story.
 */
export function useTurn(d: DeskTicket, now: number): { steps: DeskStep[]; done: boolean } {
  const id = d.ticket.id;
  const [at, setAt] = useState({ id: "", t: 0 });
  useEffect(() => {
    const still = reducedMotion();
    const timers = mainSteps(d).map((s) => window.setTimeout(() => setAt({ id, t: s.t }), still ? 0 : (s.t - d.openedAt) / RATE));
    return () => timers.forEach(clearTimeout);
  }, [d, id]);
  const local = at.id === id ? at.t : d.openedAt;
  const main = mainSteps(d);
  const steps = main.filter((s) => s.t <= now && s.t <= local);
  const done = steps.length === main.length && main.length > 0;
  if (done) steps.push(...d.steps.filter((s) => s.kind === "recall" && s.t <= now));
  return { steps, done };
}
