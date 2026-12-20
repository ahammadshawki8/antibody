import type { StoryBeat, StoryResponse } from "@antibody/contracts";
import { caseTimes, type MomentId } from "./shift";

/**
 * The shift as one strand: every reply is a drop on it, infected agents make it swell and grow
 * spikes, immunity wraps it in gold, and the moments worth going back to are pegs. Built once from the
 * event log; components/shell/paintStrand draws it.
 */

export type Tone = "healthy" | "suspicious" | "infected" | "antibody" | "plain";
export type PegId = "normal" | "outbreak" | "trace" | "immunity" | "arms_race" | "report" | "cause" | "seal" | "antibody" | "blocked";
export type Peg = {
  id: PegId;
  t: number;
  /** Place along the strand, 0 to 1. */
  u: number;
  tone: Tone;
  /** What happens there, for the readout. */
  does: string;
  /** Chapters carry their name; the moments between them only a sign. */
  chapter: string | null;
  /** The story waits here for the responder until they have dealt with it. */
  gate: MomentId | null;
};
export type Drop = { t: number; u: number; tone: Tone; agentId: string; ticketId: string; corrects: boolean };
/** Share of the colony that is sick or immune from this time on. */
type Level = { t: number; sick: number; immune: number };
export type Strand = { end: number; pegs: Peg[]; drops: Drop[]; levels: Level[]; toU: (t: number) => number; toT: (u: number) => number };

const CHAPTERS: Record<StoryBeat, { name: string; does: string; tone: Tone }> = {
  normal: { name: "Normal", does: "The shift starts", tone: "healthy" },
  outbreak: { name: "Outbreak", does: "A scammer calls", tone: "infected" },
  trace: { name: "Trace", does: "The search for the cause starts", tone: "suspicious" },
  immunity: { name: "Immunity", does: "The cure starts", tone: "antibody" },
  arms_race: { name: "Arms race", does: "The attackers adapt", tone: "plain" },
};

export function buildStrand(story: StoryResponse, end: number): Strand {
  const events = story.events.filter((e) => e.t <= end);
  const { gates } = caseTimes(story);
  const raw: Array<Omit<Peg, "u">> = [];
  const add = (id: PegId, t: number, tone: Tone, does: string, gate: MomentId | null = null) => raw.push({ id, t, tone, does, chapter: null, gate });
  for (const e of events) {
    if (e.type === "story.beat") raw.push({ id: e.beat, t: e.t, tone: CHAPTERS[e.beat].tone, does: CHAPTERS[e.beat].does, chapter: CHAPTERS[e.beat].name, gate: null });
    else if (e.type === "attack.blocked" && !raw.some((p) => p.id === "blocked")) add("blocked", e.t, "antibody", "The same scam is refused");
  }
  // A moment that needs the responder is pegged where the story stops for them.
  const waits: Record<MomentId, [PegId, Tone, string]> = {
    flag: ["report", "suspicious", "A customer reports a reply"],
    culprit: ["cause", "infected", "The cause is found"],
    seal: ["seal", "antibody", "The cause is locked in the vault"],
    approve: ["antibody", "antibody", "The antibody goes to every agent"],
  };
  for (const g of gates) if (g.t <= end) add(waits[g.id][0], g.t, waits[g.id][1], waits[g.id][2], g.id);
  raw.sort((a, b) => a.t - b.t);

  // Evenly paced by what happens, not by the second: each stretch between two pegs is as wide as the
  // square root of its length, so the busy last half minute has room for its pegs.
  const stops = [...new Set([0, ...raw.map((p) => p.t), end])];
  const at = [0];
  for (let i = 1; i < stops.length; i++) at.push(at[i - 1]! + Math.sqrt(stops[i]! - stops[i - 1]!));
  const whole = at[at.length - 1]! || 1;
  const us = at.map((x) => x / whole);
  const through = (from: number[], to: number[]) => (x: number) => {
    if (x <= from[0]!) return to[0]!;
    for (let i = 1; i < from.length; i++) if (x <= from[i]!) return to[i - 1]! + ((x - from[i - 1]!) / (from[i]! - from[i - 1]!)) * (to[i]! - to[i - 1]!);
    return to[to.length - 1]!;
  };
  const toU = through(stops, us);
  const toT = through(us, stops);

  const drops: Drop[] = [];
  const health = new Map<string, number>();
  const immune = new Set<string>();
  const crew = story.agents.filter((a) => a.side === "defender").length || 1;
  const levels: Level[] = [{ t: 0, sick: 0, immune: 0 }];
  for (const e of events) {
    if (e.type === "decision.made") {
      const { outcome, agentId, ticketId, id } = e.decision;
      const corrects = id.endsWith("-recall");
      drops.push({ t: e.t, u: toU(e.t), agentId, ticketId, corrects, tone: outcome === "harmful" ? "infected" : corrects || outcome === "blocked" ? "antibody" : "healthy" });
    } else if (e.type === "agent.health") {
      health.set(e.agentId, e.health);
      if (e.immuneTo.length) immune.add(e.agentId);
      let sick = 0;
      for (const h of health.values()) sick += 1 - h;
      levels.push({ t: e.t, sick: sick / crew, immune: immune.size / crew });
    }
  }
  return { end, pegs: raw.map((p) => ({ ...p, u: Math.round(toU(p.t) * 1e5) / 1e5 })), drops, levels, toU, toT };
}
