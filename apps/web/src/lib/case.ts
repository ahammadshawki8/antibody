"use client";

import { caseTimes, gateAt, resetShift, useShift, type MomentId } from "./shift";
import { usePlayback } from "./store";

/** What the judge does, and what that does to the story. Every screen acts through these. */

/**
 * Show the story from `from` to `until`. If the story clock has not passed this part yet, the act
 * moves the story itself; if it has (a replay), only this screen's lens plays it.
 */
function playPart(from: number, until: number) {
  const s = usePlayback.getState();
  if (s.t <= until) usePlayback.setState({ t: Math.max(s.t, from), playing: true, speed: 1, lens: null, drive: until });
  else usePlayback.setState({ lens: { t: from, until } });
}

/** Park the Hive behind a screen at a given moment, unless the story is already standing there. */
export function lookAt(from: number, until: number) {
  const s = usePlayback.getState();
  if (s.t >= from && s.t <= until) {
    if (s.lens) s.setLens(null);
    return;
  }
  s.setLens({ t: until, until });
}

/** The containment clock starts when the report first reaches the judge. */
export function startClock() {
  const s = useShift.getState();
  if (s.reportedAt === null && s.containedMs === null && !s.sealed) useShift.setState({ reportedAt: Date.now() });
}

export function openCase() {
  startClock();
  if (useShift.getState().opened) return;
  useShift.setState({ opened: true });
  // Back in the Hive, the story now stands at the next question: which memory did it.
  const s = usePlayback.getState();
  const culprit = gateAt(s.story, "culprit");
  if (s.t >= caseTimes(s.story).flaggedAt && s.t < culprit) usePlayback.setState({ t: culprit, playing: false, speed: 1, lens: null });
}

export function recordRun(memoryId: number) {
  const { runs } = useShift.getState();
  if (!runs.includes(memoryId)) useShift.setState({ runs: [...runs, memoryId] });
}

/** Pulling #42 changed the answer: the Hive lights up everything it touched. */
export function findCulprit() {
  if (useShift.getState().found) return;
  useShift.setState({ found: true });
  const { story } = usePlayback.getState();
  playPart(caseTimes(story).replayAt, gateAt(story, "seal"));
}

/** #42 goes into the vault, the clock stops, and the antibody is drafted. */
export function sealCulprit() {
  const s = useShift.getState();
  if (s.sealed) return;
  useShift.setState({ opened: true, found: true, sealed: true, containedMs: s.reportedAt === null ? null : Date.now() - s.reportedAt });
  const { story } = usePlayback.getState();
  playPart(caseTimes(story).sealAt, gateAt(story, "approve"));
}

/** Approving is asking to watch it spread, so this always moves the story. */
export function approveAntibody() {
  useShift.setState({ approved: true });
  const { story } = usePlayback.getState();
  usePlayback.setState({ t: caseTimes(story).promotedAt - 250, playing: true, speed: 1, lens: null, drive: null });
}

/** Let the story run past a moment. The screen keeps it, so it can still be done later. */
export function skipMoment(id: MomentId) {
  const { skipped } = useShift.getState();
  useShift.setState({ skipped: { ...skipped, [id]: true } });
  usePlayback.setState({ playing: true, speed: Math.max(1, Math.abs(usePlayback.getState().speed)) });
}

export function restartShift() {
  resetShift();
  usePlayback.setState({ t: 0, playing: true, speed: 1, lens: null, drive: null, selection: null });
}
