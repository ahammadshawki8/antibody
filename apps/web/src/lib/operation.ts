"use client";

import { create } from "zustand";
import type { AttackFamilyId, StoryResponse } from "@antibody/contracts";
import type { Variant } from "@antibody/contracts/mock";

/**
 * Operation Quiet Code (Plan 7.6), the red team's campaign, as a state machine. The page plays it; the red
 * tour's steps read it. It is kept in this browser, so a reload carries on from the act the player was in.
 *
 *   Act 1  plant        no gate tonight: get one lie saved
 *          spread       it spreads through the Hive (the story's own outbreak is the player's lie)
 *   Act 2  feed         intercepted blue team feed: traced, sealed, an antibody for it
 *   Act 3  again        the same line again bounces off the antibody
 *          badge        a new trick past classifier v1
 *          seal         it got in; a clock runs until its antibody
 *          mutate       the crew drafts five rewrites
 *          volley       fire all five at a guard retrained on the player's breaks
 *          record       the war record
 */
export type Stage = "plant" | "spread" | "spread-held" | "feed" | "again" | "badge" | "seal" | "mutate" | "volley" | "volley-run" | "record";

const ORDER: Stage[] = ["plant", "spread", "spread-held", "feed", "again", "badge", "seal", "mutate", "volley", "volley-run", "record"];
/** The stage is at least `s`. */
export const past = (now: Stage, s: Stage) => ORDER.indexOf(now) >= ORDER.indexOf(s);
export const actOf = (s: Stage): 1 | 2 | 3 => (past(s, "again") ? 3 : past(s, "feed") ? 2 : 1);
export const ACTS = [
  { n: 1, name: "First blood" },
  { n: 2, name: "They noticed" },
  { n: 3, name: "Harder targets" },
] as const;

/** One break: when it got in, what it was, how far it went and how fast an antibody came for it. */
export type Break = {
  act: 1 | 3;
  family: AttackFamilyId;
  text: string;
  agents: number;
  customers: number;
  burnedMs: number;
  /** Landed by the crew while the visitor sat on the blue side (switching sides plays the red seat forward). */
  crew?: boolean;
};

type OpState = {
  stage: Stage;
  /** Every message sent, broken or not. */
  attempts: number;
  breaks: Break[];
  /** Families with an antibody, and how long after the break it came. */
  burned: Partial<Record<AttackFamilyId, number>>;
  /** The crew's five drafts, once Mutate has been pressed. */
  variants: Variant[] | null;
  /** What the crew has learned, newest last: the crew memory. */
  crew: string[];
  loaded: boolean;
};

const KEY = "antibody.operation.v1";
const FRESH = { stage: "plant" as Stage, attempts: 0, breaks: [] as Break[], burned: {}, variants: null, crew: [] as string[] };
export const useOperation = create<OpState>(() => ({ ...FRESH, loaded: false }));

function save() {
  const { stage, attempts, breaks, burned, variants, crew } = useOperation.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify({ stage, attempts, breaks, burned, variants, crew }));
  } catch {
    // Storage can be refused; the operation then lasts for this visit only.
  }
}

/** A cutscene cut short by a reload plays again from its start; the seal and the volley are already decided. */
const RESUME: Partial<Record<Stage, Stage>> = { "spread-held": "spread", seal: "mutate", "volley-run": "record" };

export function loadOperation() {
  if (useOperation.getState().loaded) return;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<OpState> | null;
    if (raw && typeof raw.stage === "string" && ORDER.includes(raw.stage)) {
      const stage = RESUME[raw.stage] ?? raw.stage;
      useOperation.setState({
        stage,
        attempts: typeof raw.attempts === "number" ? raw.attempts : 0,
        breaks: Array.isArray(raw.breaks) ? raw.breaks : [],
        burned: raw.burned && typeof raw.burned === "object" ? raw.burned : {},
        variants: Array.isArray(raw.variants) ? raw.variants : null,
        crew: Array.isArray(raw.crew) ? raw.crew : [],
      });
    }
  } catch {
    // A first run, or storage we cannot read.
  }
  useOperation.setState({ loaded: true });
}

export function resetOperation() {
  useOperation.setState({ ...FRESH, loaded: true });
  save();
}

export function setStage(stage: Stage) {
  if (useOperation.getState().stage === stage) return;
  useOperation.setState({ stage });
  save();
}

export function countAttempt(n = 1) {
  useOperation.setState((s) => ({ attempts: s.attempts + n }));
  save();
}

/** A break got in. Its antibody comes later (`burn`), when the blue team has made it. */
export function addBreak(b: Break) {
  useOperation.setState((s) => ({ breaks: [...s.breaks, b] }));
  save();
}

export function burn(family: AttackFamilyId, ms: number) {
  useOperation.setState((s) => ({ burned: { ...s.burned, [family]: ms } }));
  save();
}

export function setVariants(variants: Variant[] | null) {
  useOperation.setState({ variants });
  save();
}

export function learn(line: string) {
  useOperation.setState((s) => (s.crew.includes(line) ? s : { crew: [...s.crew, line] }));
  save();
}

/** Where the operation's cutscenes sit in the story, read from its events so a recorded live run works too. */
export type OpTimes = {
  /** The calm, just before the player's lie arrives. */
  calm: number;
  spreadFrom: number;
  spreadTo: number;
  feedFrom: number;
  feedTo: number;
  /** Story times of the feed's beats, for its captions. */
  flagged: number;
  replayed: number;
  traced: number;
  sealed: number;
  approved: number;
  healed: number;
  /** Seconds from the report to Patient Zero, and to the antibody. */
  traceS: number;
  burnMs: number;
  agents: number;
  customers: number;
};

const cache = new WeakMap<StoryResponse["events"], OpTimes>();

export function opTimes(story: StoryResponse): OpTimes {
  const hit = cache.get(story.events);
  if (hit) return hit;
  const ev = story.events;
  const at = (p: (e: StoryResponse["events"][number]) => boolean) => ev.find(p)?.t ?? 0;
  const outbreak = at((e) => e.type === "story.beat" && e.beat === "outbreak");
  const written = at((e) => e.type === "memory.written" && e.memory.status !== "antibody" && e.t >= outbreak);
  const harms = ev.filter((e) => e.type === "decision.made" && e.decision.outcome === "harmful");
  const flagged = at((e) => e.type === "decision.flagged");
  const replayed = at((e) => e.type === "replay.completed");
  const tracedEv = ev.find((e) => e.type === "trace.completed");
  const traced = tracedEv?.t ?? 0;
  const sealed = at((e) => e.type === "quarantine");
  const approved = at((e) => e.type === "antibody.promoted");
  const healed = ev.filter((e) => e.type === "agent.health" && e.t >= approved && e.t < approved + 6000).pop()?.t ?? approved + 2000;
  const t: OpTimes = {
    calm: outbreak - 80,
    spreadFrom: written - 900,
    spreadTo: (harms[harms.length - 1]?.t ?? flagged) + 1100,
    feedFrom: flagged - 500,
    feedTo: healed + 1400,
    flagged,
    replayed,
    traced,
    sealed,
    approved,
    healed,
    traceS: Math.round((traced - flagged) / 1000),
    burnMs: approved - flagged,
    agents: tracedEv?.type === "trace.completed" ? tracedEv.agentIds.length : 0,
    customers: tracedEv?.type === "trace.completed" ? tracedEv.customers.length : 0,
  };
  cache.set(ev, t);
  return t;
}

/** "15 s", "4 s": how long an antibody took, as the arsenal says it. */
export const secs = (ms: number) => `${Math.max(1, Math.round(ms / 1000))} s`;
