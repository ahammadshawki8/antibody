"use client";

import { useMemo } from "react";
import type { Agent, ArmsRaceResponse, Decision, ImmunityResponse, LabResponse, Memory, MetricsResponse, StoryResponse, Ticket, TraceResponse } from "@antibody/contracts";
import { mockArmsRace, mockImmunity, mockLab, mockMetrics, mockTrace } from "@antibody/contracts/mock";
import { usePlayback } from "./store";

/**
 * Data access for the screens. Phase 2 reads the deterministic mock story; Phase 4 swaps these
 * hooks to the REST API (NEXT_PUBLIC_DATA_SOURCE=api) with the same contract shapes.
 */

export type StoryIndex = {
  agents: Map<string, Agent>;
  tickets: Map<string, Ticket>;
  decisions: Map<string, Decision>;
  decisionByTicket: Map<string, Decision>;
  memories: Map<number, Memory>;
  /** Story time each decision was sent. */
  decisionAt: Map<string, number>;
  /** Story time a corrected (recall) reply went out, by ticket. */
  correctedAt: Map<string, number>;
  /** Story time of each event type's first occurrence, for jumping the playhead. */
  firstAt: (type: StoryResponse["events"][number]["type"]) => number | null;
};

function index(story: StoryResponse): StoryIndex {
  const agents = new Map(story.agents.map((a) => [a.id, a]));
  const tickets = new Map<string, Ticket>();
  const decisions = new Map<string, Decision>();
  const decisionByTicket = new Map<string, Decision>();
  const memories = new Map<number, Memory>();
  const decisionAt = new Map<string, number>();
  const correctedAt = new Map<string, number>();
  const first = new Map<string, number>();
  for (const e of story.events) {
    if (!first.has(e.type)) first.set(e.type, e.t);
    if (e.type === "ticket.opened") tickets.set(e.ticket.id, e.ticket);
    else if (e.type === "decision.made") {
      decisions.set(e.decision.id, e.decision);
      decisionAt.set(e.decision.id, e.t);
      if (e.decision.id.endsWith("-recall")) correctedAt.set(e.decision.ticketId, e.t);
      // Keep the first decision per ticket (recall re-runs come later with a -recall suffix).
      if (!decisionByTicket.has(e.decision.ticketId)) decisionByTicket.set(e.decision.ticketId, e.decision);
    } else if (e.type === "memory.written" || e.type === "antibody.promoted") memories.set(e.memory.id, e.memory);
  }
  return { agents, tickets, decisions, decisionByTicket, memories, decisionAt, correctedAt, firstAt: (t) => first.get(t) ?? null };
}

export function useStoryIndex(): StoryIndex {
  const story = usePlayback((s) => s.story);
  return useMemo(() => index(story), [story]);
}

export function useTrace(): TraceResponse {
  const story = usePlayback((s) => s.story);
  return useMemo(() => mockTrace(story), [story]);
}

export function useImmunity(): ImmunityResponse {
  const story = usePlayback((s) => s.story);
  return useMemo(() => mockImmunity(story), [story]);
}

const armsRace = mockArmsRace();
export function useArmsRace(): ArmsRaceResponse {
  return armsRace;
}

const lab = mockLab();
export function useLab(): LabResponse {
  return lab;
}

let metrics: MetricsResponse | null = null;
/** First time against repeat (Theme 2) and the defence numbers. Read from the told story, never a visitor's attempts. */
export function useMetrics(): MetricsResponse {
  metrics ??= mockMetrics();
  return metrics;
}

export const agentName = (idx: StoryIndex, id: string) => idx.agents.get(id)?.name ?? id;

export const storyClock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
