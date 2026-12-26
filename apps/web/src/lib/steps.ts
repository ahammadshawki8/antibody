"use client";

import { ASKS } from "./caption";
import { caseTimes, useShift } from "./shift";
import { playForward, playRedFrom, useVisited } from "./journey";
import { past, setStage, useOperation, type Stage } from "./operation";
import { useHeld, usePlayback } from "./store";

/**
 * The blue side as one path (Plan 7.9): seven numbered steps, read left to right in the top bar. The Next
 * button in the bottom corner is the one way forward on every screen, always in the same place; it
 * lights up when the screen's own work is done. A step opened early finds the ones before it already done,
 * so nobody lands on an empty screen.
 */
export const STEPS = [
  { href: "/", label: "Hive", does: "Spot the scam" },
  { href: "/desk", label: "Desk", does: "See what a memory does" },
  { href: "/trace", label: "Trace", does: "Find the bad memory" },
  { href: "/immunity", label: "Immunity", does: "Seal it, share the cure" },
  { href: "/arms-race", label: "Arms Race", does: "Watch both sides learn" },
  { href: "/lab", label: "Lab", does: "Meet the guard" },
  { href: "/sandbox", label: "Open range", does: "Attack it yourself" },
] as const;
export type StepHref = (typeof STEPS)[number]["href"];

export const visit = (href: string) => {
  const { seen } = useVisited.getState();
  if (!seen.includes(href)) useVisited.setState({ seen: [...seen, href] });
};

/** Which steps are done, in order. */
export function useStepsDone(): boolean[] {
  const seen = useVisited((s) => s.seen);
  const { spotted, opened, found, approved, sketch } = useShift();
  const reported = usePlayback((s) => s.t >= caseTimes(s.story).flaggedAt);
  return [spotted !== null || opened || found || reported, seen.includes("/desk"), found, approved, sketch !== null, seen.includes("/lab"), false];
}

/** Where Next goes from here, and whether this screen's work is done. Null at the end of the path. */
export function useNext(path: string): { href: StepHref; n: number; label: string; ready: boolean } | null {
  const done = useStepsDone();
  const approved = useShift((s) => s.approved);
  const blocked = usePlayback((s) => s.t >= caseTimes(s.story).blockedAt);
  const held = useHeld();
  const at = STEPS.findIndex((s) => s.href === path);
  if (at < 0 || at === STEPS.length - 1) return null;
  // Back in the Hive after the cure, to watch it hold: the path goes on from there, not from the top.
  const back = at === 0 && approved;
  // While the story waits in the Hive, Next leads to whatever it waits for.
  const waits = at === 0 && held ? STEPS.findIndex((s) => s.href === ASKS[held].href) : -1;
  const to = waits > 0 ? waits : back ? 4 : at + 1;
  const step = STEPS[to]!;
  return { href: step.href, n: to + 1, label: step.label, ready: waits > 0 ? true : back ? blocked : at === 1 ? done[0]! : at === 5 || done[at]! };
}

/** Opening a step early: the steps before it are played forward, so its own work is there to do. */
export function catchUp(href: string) {
  const at = STEPS.findIndex((s) => s.href === href);
  if (at === 2) playForward(2);
  else if (at === 3 && !useShift.getState().found) playForward("found");
  else if (at === 4) playForward(4);
}

/**
 * The red side as one path, the same shape as the blue one: eight numbered steps that end on the Open range.
 * The first seven are the operation's own stages, all on one page. When a step's work is done the operation
 * waits, and Next lights up.
 */
export const RED_STEPS: ReadonlyArray<{ label: string; does: string; from: Stage | null }> = [
  { label: "Plant", does: "Get one lie saved", from: "plant" },
  { label: "Caught", does: "Watch them trace it", from: "feed" },
  { label: "Retry", does: "Fire the same lie again", from: "again" },
  { label: "New trick", does: "Get past their gate", from: "badge" },
  { label: "Volley", does: "Fire five at once", from: "mutate" },
  { label: "Drip", does: "Hide one lie in three", from: "drip" },
  { label: "Record", does: "See what it cost them", from: "record" },
  { label: "Open range", does: "Attack it freely", from: null },
];
const RANGE = RED_STEPS.length - 1;
/** The operation's step at a stage. */
export const redStepOf = (stage: Stage) => RED_STEPS.reduce((at, s, i) => (s.from && past(stage, s.from) ? i : at), 0);

/** Opens a step of the red path. Returns the page it is on. */
export function openRedStep(i: number): "/operation" | "/sandbox" {
  const from = RED_STEPS[i]?.from;
  if (!from) return "/sandbox";
  if (redStepOf(useOperation.getState().stage) !== i) playRedFrom(from);
  return "/operation";
}

/** Next on the red side: the step it leads to, and whether this one's work is done. Null at the end. */
export function useRedNext(path: string) {
  const stage = useOperation((s) => s.stage);
  const ready = useOperation((s) => s.ready);
  if (path !== "/operation") return null;
  const to = redStepOf(stage) + 1;
  const go = () => {
    if (ready) {
      setStage(ready);
      return "/operation" as const;
    }
    return openRedStep(to);
  };
  return { n: to + 1, label: RED_STEPS[to]!.label, ready: ready !== null || to === RANGE, go };
}
