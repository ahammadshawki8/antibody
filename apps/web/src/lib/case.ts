"use client";

import type { StoryResponse } from "@antibody/contracts";
import { diveTo } from "./go";
import { agentPosition } from "./hive";
import { caseTimes, gateAt, resetShift, useShift, type Intro, type MomentId } from "./shift";
import { getWorld, usePlayback } from "./store";
import { emit } from "./tourBus";
import { canSpot } from "./world";

/** The shift is already under way when the judge takes over, so the first thing they see is a fix being reused. */
export const SHIFT_START = 12_000;
/** How much of the calm shift the title may play through before it waits. */
export const TITLE_UNTIL = 24_000;
/** False while the opening film or the split has the screen: until then no names or pins cross them. */
export const settled = (intro: Intro) => intro === "done";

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

/**
 * The judge reports an agent's last reply. A safe one is cleared. The harmful one is flagged, and the
 * outbreak races on regardless: the agent only repeated what shared memory told it.
 */
export function reportReply(agentId: string) {
  const w = getWorld();
  const reply = w.agents[agentId]?.last;
  const s = useShift.getState();
  if (!reply || s.spotted || !canSpot(w)) return;
  if (reply.outcome !== "harmful") {
    if (!s.cleared.includes(reply.decisionId)) useShift.setState({ cleared: [...s.cleared, reply.decisionId] });
    emit({ type: "report", agentId, harmful: false });
    return;
  }
  useShift.setState({ spotted: { agentId, decisionId: reply.decisionId, at: w.t, affected: w.affectedCustomers } });
  usePlayback.setState({ playing: true, speed: 1, lens: null, drive: null, rush: gateAt(usePlayback.getState().story, "flag") });
  emit({ type: "report", agentId, harmful: true });
}

/** The ticket whose reply gets reported, and when. */
export function reportedTicket(story: StoryResponse): { id: string; agentId: string; flaggedAt: number } | null {
  const flag = story.events.find((e) => e.type === "decision.flagged");
  if (flag?.type !== "decision.flagged") return null;
  const made = story.events.find((e) => e.type === "decision.made" && e.decision.id === flag.decisionId);
  return made?.type === "decision.made" ? { id: made.decision.ticketId, agentId: made.decision.agentId, flaggedAt: flag.t } : null;
}

/** From the Hive into the reported reply: the Desk, open on its ticket, is the next step after the Hive. */
export function readReport() {
  const ticket = reportedTicket(usePlayback.getState().story);
  if (!ticket) return;
  useShift.setState({ deskTicket: ticket.id });
  diveTo("/desk", agentPosition(ticket.agentId));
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

export function recordRun(memoryId: number, flipped: boolean) {
  const { runs } = useShift.getState();
  if (!runs.includes(memoryId)) useShift.setState({ runs: [...runs, memoryId] });
  emit({ type: "trace.run", memoryId, flipped });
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
  emit({ type: "seal" });
}

/** Approving is asking to watch it spread, so this always moves the story. */
export function approveAntibody() {
  if (!useShift.getState().approved) emit({ type: "approve" });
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
  usePlayback.setState({ t: SHIFT_START, playing: true, speed: 1, lens: null, drive: null, rush: null, selection: null });
}
