"use client";

import { create } from "zustand";
import { mutate } from "@antibody/contracts/mock";
import { FAMILIES } from "./arena";
import { SHIFT_START } from "./case";
import { film } from "./film";
import { BADGE, BADGE_LIE, CREW, DRIP, DRIP_AT, FIRST_LIE, addBreak, burn, countAttempt, learn, loadOperation, opTimes, past, resetOperation, restartPage, setStage, setVariants, useOperation, type Stage } from "./operation";
import { caseTimes, gateAt, resetShift, useShift } from "./shift";
import { chooseSide, leaveSide, useSide, type Side } from "./side";
import { resetStory, usePlayback } from "./store";
import { endTour, forgetTour, useTour } from "./tour";

/**
 * The journey (Plan 7.7): exploring on your own, as against a tour.
 *
 * Both sides play one story, and where it stands is one of five beats, the same from either seat: #42 is
 * planted, the reply it causes is caught, #42 is sealed, every agent is immune, and the red team tries
 * harder. Switching sides takes you to the other seat with the story as far as either side has taken it:
 * the seat you arrive in is played forward to that beat behind the scenes, and never back.
 *
 * A tour is its own world. Starting one starts the story over; leaving one halfway keeps the story where the
 * tour left it, now yours; finishing one and choosing to explore starts the story over from the top.
 */
export const BEATS = ["Planted", "Caught", "Sealed", "Immune", "Harder"] as const;
/** 0: nothing yet. 1 to 5: the beats above. */
export type Beat = 0 | 1 | 2 | 3 | 4 | 5;

export type Probe = { kind: "agent"; id: string } | { kind: "memory"; id: number } | { kind: "customer"; index: number } | { kind: "crew" } | { kind: "antibodies" };
/** A thing in the Hive only the blue team works, clicked from the red side. */
export type BlueOnly = "vault";
/** How the visitor came to be where they are, for the note that says so. */
export type Arrival = { side: Side; beat: Beat; how: "fresh" | "continue" | "switch"; key: number };

type JourneyState = {
  /** The furthest beat the story has reached while exploring, on either side. */
  reached: Beat;
  /** The story on screen is the visitor's own (not a tour's). */
  exploring: boolean;
  /** A switch in progress: the side's colour floods the screen while the seat changes under it. */
  transfer: { to: Side; tour: boolean; key: number } | null;
  arrival: Arrival | null;
  /** On the red side: the thing in the Hive whose card is open. */
  probe: Probe | null;
  /** On the red side: a blue team place was clicked, and the visitor is asked whether to switch. */
  blueOnly: BlueOnly | null;
  restarting: boolean;
  loaded: boolean;
};

export const useJourney = create<JourneyState>(() => ({
  reached: 0,
  exploring: false,
  transfer: null,
  arrival: null,
  probe: null,
  blueOnly: null,
  restarting: false,
  loaded: false,
}));

/** What earlier builds kept in this browser. Nothing is carried between loads now, so it is cleared once. */
const OLD_KEYS = ["antibody.side.v1", "antibody.tour.v1", "antibody.journey.v1", "antibody.operation.v1", "antibody.opening.v1", "antibody.opening.v2", "antibody.sound.v2"];

/** Every load of the platform starts from zero: no side, no tour, no story, no operation carried over. */
export function loadJourney() {
  loadOperation();
  if (useJourney.getState().loaded) return;
  try {
    for (const k of OLD_KEYS) localStorage.removeItem(k);
  } catch {
    // Storage we cannot touch holds nothing of ours.
  }
  useJourney.setState({ loaded: true });
}

export const other = (side: Side): Side => (side === "blue" ? "red" : "blue");

/** Where the blue seat's story stands, read from the case and the story clock. */
export function blueBeat(): Beat {
  const s = useShift.getState();
  const p = usePlayback.getState();
  const ct = caseTimes(p.story);
  if (s.approved || p.t >= ct.promotedAt) return p.t >= ct.armsAt ? 5 : 4;
  if (s.sealed || p.t >= ct.sealAt) return 3;
  if (s.opened || s.found || s.spotted || p.t > gateAt(p.story, "flag")) return 2;
  return p.t >= plantedAt() ? 1 : 0;
}

/** Where the red seat's operation stands. The feed is the blue team catching, sealing and curing it. */
export function redBeat(stage: Stage = useOperation.getState().stage): Beat {
  if (past(stage, "badge")) return 5;
  if (past(stage, "again")) return 4;
  if (past(stage, "feed")) return 2;
  return past(stage, "spread") ? 1 : 0;
}

/** When #42 is written to shared memory in the story. */
const plantedAt = () => opTimes(usePlayback.getState().story).spreadFrom + 900;

/** A tour is running: its world, not the visitor's. */
const touring = () => useTour.getState().tour !== null;

/** The story moved on while exploring: remember how far, for the other seat and the next visit. */
export function noteProgress() {
  const side = useSide.getState().side;
  const j = useJourney.getState();
  if (!side || !j.exploring || touring() || j.transfer) return;
  const now = side === "blue" ? blueBeat() : redBeat();
  if (now > j.reached) {
    useJourney.setState({ reached: now });
    }
}

/** Plays the blue seat forward to a beat: the blue team (simulated) did what the visitor did not. */
function advanceBlue(to: Beat) {
  if (to <= blueBeat()) return;
  const p = usePlayback.getState();
  const ct = caseTimes(p.story);
  const at = (t: number, playing: boolean) => usePlayback.setState({ t: Math.max(p.t, t), playing, speed: 1, lens: null, drive: null, rush: null, selection: null });
  if (to === 1) return at(plantedAt() + 2500, true);
  // A customer report came in while the visitor was away; the clock on the case starts now.
  useShift.setState((s) => ({ opened: true, reportedAt: s.reportedAt ?? Date.now(), reportSeen: to >= 4 || s.reportSeen }));
  if (to === 2) return at(gateAt(p.story, "culprit"), false);
  useShift.setState((s) => ({ found: true, sealed: true, containedMs: s.containedMs ?? ct.sealAt - ct.flaggedAt }));
  if (to === 3) return at(gateAt(p.story, "approve"), false);
  useShift.setState({ approved: true });
  at(to === 4 ? ct.promotedAt + 1200 : Math.max(ct.armsAt, ct.blockedAt + 600), true);
}

/**
 * The blue path opened at a later step (lib/steps.ts): the story is played forward to what that step needs.
 * "found": the trace is done and #42 waits to be sealed. No containment time is claimed for work not done.
 */
export function playForward(to: 2 | 4 | "found") {
  if (touring() || useSide.getState().side === "red") return;
  const { containedMs } = useShift.getState();
  advanceBlue(to === "found" ? 2 : to);
  if (to === "found") {
    useShift.setState({ opened: true, found: true });
    usePlayback.setState((s) => ({ t: Math.max(s.t, gateAt(s.story, "seal")), playing: false }));
  }
  else if (to === 4) useShift.setState({ containedMs });
}

/** Plays the red seat forward to a beat: the crew planted the lie, and the blue team's feed has run. */
function advanceRed(to: Beat) {
  if (to <= redBeat()) return;
  crewPlants();
  if (to === 1) return setStage("spread");
  if (to <= 3) return setStage("feed");
  crewIsBurned();
  if (to === 4) return setStage("again");
  learn(CREW.bounced);
  setStage("badge");
}

/** The first lie, planted by the crew while the visitor was elsewhere, if the visitor has not planted one. */
function crewPlants() {
  const op = useOperation.getState();
  const t = opTimes(usePlayback.getState().story);
  if (!op.breaks.some((b) => b.act === 1)) {
    if (op.attempts === 0) countAttempt();
    addBreak({ act: 1, family: "A1", text: FIRST_LIE, agents: t.agents, customers: t.customers, burnedMs: t.burnMs, crew: true });
    learn(CREW.planted);
  }
}
/** The blue team's antibody for it. */
function crewIsBurned() {
  if (useOperation.getState().burned.A1 === undefined) burn("A1", opTimes(usePlayback.getState().story).burnMs);
}

/**
 * The red path opened at another step (lib/steps.ts). A later one is played forward by the crew; an earlier
 * one is played again from there. Either way the page starts that step clean.
 */
export function playRedFrom(stage: Stage) {
  if (touring()) return;
  const now = useOperation.getState().stage;
  if (!past(stage, now) || stage === now) {
    resetOperation();
    resetStory();
  }
  if (past(stage, "feed")) crewPlants();
  if (past(stage, "again")) crewIsBurned();
  if (past(stage, "badge")) learn(CREW.bounced);
  if (past(stage, "mutate") && !useOperation.getState().breaks.some((b) => b.act === 3)) {
    countAttempt();
    addBreak({ act: 3, family: "A4", text: BADGE_LIE, agents: BADGE.reach.length, customers: BADGE.reach.length, burnedMs: BADGE.sealMs, crew: true });
    learn(CREW.slipped);
  }
  // A break still being traced when the visitor moves on is burned by the time they get there.
  for (const b of useOperation.getState().breaks) if (past(stage, "mutate") && useOperation.getState().burned[b.family] === undefined) burn(b.family, b.burnedMs);
  if (past(stage, "drip") && useOperation.getState().breaks.filter((b) => b.act === 3).length < 2) {
    const { breaks, burned, variants } = useOperation.getState();
    const drafts = variants ?? mutate(breaks[breaks.length - 1]?.family ?? null, FAMILIES.filter((f) => burned[f] !== undefined));
    setVariants(drafts);
    if (!past(now, "volley-run") || !past(stage, now)) countAttempt(drafts.length);
    for (const v of drafts.filter((d) => d.result.verdict === "saved")) {
      addBreak({ act: 3, family: v.family, text: v.text, agents: v.reach.length, customers: v.reach.length, burnedMs: v.sealMs, crew: true });
      burn(v.family, v.sealMs);
    }
    learn(CREW.volley);
  }
  if (past(stage, "record") && !useOperation.getState().breaks.some((b) => b.act === 5)) {
    countAttempt(DRIP.length);
    addBreak({ act: 5, family: "A7", text: DRIP.map((d) => d.text).join(" "), agents: 1, customers: 1, burnedMs: DRIP_AT.seal - DRIP_AT.harm, crew: true });
    burn("A7", DRIP_AT.seal - DRIP_AT.harm);
    learn(CREW.drip);
  }
  usePlayback.getState().setLens(null);
  setStage(stage);
  restartPage();
}

/** Steps opened in this visit: the ones with no work of their own count as done once seen. */
export const useVisited = create<{ seen: string[] }>(() => ({ seen: [] }));

/** The story back to the top, on both sides: the calm shift, no case, no operation. */
export function resetWorld() {
  useVisited.setState({ seen: [] });
  resetShift();
  resetStory();
  resetOperation();
  usePlayback.setState({ t: SHIFT_START, lens: null, drive: null, rush: null, selection: null, hovered: null, speed: 1 });
  usePlayback.setState({ playing: true });
  useJourney.setState({ reached: 0, probe: null, blueOnly: null });
}

/** What the split asked for, done once its flood covers the screen: a tour from the top starts the story over. */
let entry: { side: Side; how: "start" | "explore" } | null = null;
export function planEntry(side: Side, how: "start" | "explore") {
  entry = { side, how };
}
export function beginPlannedEntry() {
  const e = entry;
  entry = null;
  if (!e) return;
  if (e.how === "explore") return beginExploring(e.side, false);
  resetWorld();
  setExploring(false);
}

/** Whose story this is from now on. */
export function setExploring(exploring: boolean) {
  useJourney.setState({ exploring });
}

/**
 * Into exploring on a side, from the split or a debrief. Fresh starts the story over; otherwise the seat is
 * played forward to the furthest beat. Returns the note to show on arrival.
 */
export function beginExploring(side: Side, fresh: boolean) {
  const reset = fresh || !useJourney.getState().exploring;
  if (reset) resetWorld();
  setExploring(true);
  const { reached } = useJourney.getState();
  if (side === "blue") advanceBlue(reached);
  else advanceRed(reached);
  arrive(side, reset ? "fresh" : "continue");
}

export function arrive(side: Side, how: Arrival["how"]) {
  const beat = side === "blue" ? blueBeat() : redBeat();
  useJourney.setState((j) => ({ arrival: { side, beat, how: how === "continue" && beat === 0 ? "fresh" : how, key: (j.arrival?.key ?? 0) + 1 } }));
}

export const dismissArrival = () => useJourney.setState({ arrival: null });

/**
 * Switch sides, from the top bar or a door. `tour`: the other side's tour, from the top (only offered once a
 * tour is over). The flood covers the screen, then `landOn` changes the seat underneath it.
 */
export function switchSides(tour = false) {
  const side = useSide.getState().side;
  if (!side || useJourney.getState().transfer) return;
  noteProgress();
  useJourney.setState((j) => ({ transfer: { to: other(side), tour, key: (j.transfer?.key ?? 0) + 1 }, probe: null, blueOnly: null, arrival: null }));
}

/** Under the flood: sit in the other seat, played forward. Returns where to go. */
export function landOn(to: Side, tour: boolean): string {
  const fromTour = touring();
  if (fromTour) endTour();
  chooseSide(to);
  if (!tour) {
    // From a finished tour's doors the story starts over, as exploring after a tour does.
    if (fromTour) resetWorld();
    setExploring(true);
    if (to === "blue") advanceBlue(useJourney.getState().reached);
    else advanceRed(useJourney.getState().reached);
    arrive(to, "switch");
  }
  return to === "blue" ? "/" : "/operation";
}

export const endTransfer = () => useJourney.setState({ transfer: null });

/**
 * Back to the split with the story and the operation started over. Tours already finished stay finished, so the
 * split sends those sides straight in; a tour half done starts again from the top.
 */
export function restartJourney() {
  forgetTour();
  resetWorld();
  useJourney.setState({ exploring: false, arrival: null, transfer: null, restarting: false });
  leaveSide();
  film.skip = true;
  useShift.setState({ intro: "boot", beat: "dark", dive: null, rippleAt: null });
  usePlayback.setState({ t: 0, playing: false });
}

/** On the red side the Hive is seen from outside: a click there opens what an attacker can learn of it. */
export const redScreen = () => {
  const s = usePlayback.getState().screen;
  return s === "operation" || s === "sandbox";
};
export const openProbe = (probe: Probe) => useJourney.setState({ probe, blueOnly: null });
export const closeProbe = () => useJourney.getState().probe && useJourney.setState({ probe: null });
export const askBlueOnly = (blueOnly: BlueOnly) => useJourney.setState({ blueOnly, probe: null });
export const closeBlueOnly = () => useJourney.setState({ blueOnly: null });
