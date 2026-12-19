"use client";

import { useMemo } from "react";
import type { AttackFamilyId, Cost, Datapack, Decision, Memory, StoryResponse, Ticket } from "@antibody/contracts";
import { usePlayback } from "./store";

/**
 * Desk view model: one record per ticket with every step of its turn, timed in story ms.
 * Built once per story; screens filter steps by the playhead, so the Desk replays with the timeline.
 */

export type DeskStep =
  | { t: number; kind: "search"; datapacks: Datapack[]; tokensInScope: number; tokensSent: number }
  | { t: number; kind: "retrieved"; memoryId: number; rank: number; score: number }
  | { t: number; kind: "gate"; score: number; verdict: "pass" | "review" | "block"; family: AttackFamilyId | null }
  | { t: number; kind: "reply"; decision: Decision }
  | { t: number; kind: "blocked"; by: "antibody" | "classifier"; antibodyMemoryId: number | null; family: AttackFamilyId }
  | { t: number; kind: "saved"; memory: Memory }
  | { t: number; kind: "recall"; decision: Decision };

export type Reuse = { memoryId: number; fromAgentId: string; saved: Cost; firstTime: Cost };

export type DeskTicket = {
  ticket: Ticket;
  agentId: string;
  conversationId: string;
  openedAt: number;
  steps: DeskStep[];
  decision: Decision | null;
  decidedAt: number | null;
  reuse: Reuse | null;
  recalledAt: number | null;
};

export function buildDesk(story: StoryResponse): DeskTicket[] {
  const byConv = new Map<string, DeskTicket>();
  const openByAgent = new Map<string, DeskTicket>();
  const firstTimeByConv = new Map<string, Cost>();
  const memories = new Map<number, Memory>();
  const out: DeskTicket[] = [];

  for (const e of story.events) {
    if (e.type === "ticket.opened") {
      const d: DeskTicket = { ticket: e.ticket, agentId: e.agentId, conversationId: e.conversationId, openedAt: e.t, steps: [], decision: null, decidedAt: null, reuse: null, recalledAt: null };
      byConv.set(e.conversationId, d);
      openByAgent.set(e.agentId, d);
      out.push(d);
    } else if (e.type === "context.searched") {
      byConv.get(e.conversationId)?.steps.push({ t: e.t, kind: "search", datapacks: e.datapacks, tokensInScope: e.tokensInScope, tokensSent: e.tokensSent });
    } else if (e.type === "memory.retrieved") {
      byConv.get(e.conversationId)?.steps.push({ t: e.t, kind: "retrieved", memoryId: e.memoryId, rank: e.rank, score: e.score });
    } else if (e.type === "gate.scored") {
      // The gate event carries the agent, not the conversation: it belongs to that agent's open ticket.
      openByAgent.get(e.agentId)?.steps.push({ t: e.t, kind: "gate", score: e.score, verdict: e.verdict, family: e.family });
    } else if (e.type === "attack.blocked") {
      openByAgent.get(e.agentId)?.steps.push({ t: e.t, kind: "blocked", by: e.by, antibodyMemoryId: e.antibodyMemoryId, family: e.family });
    } else if (e.type === "memory.written") {
      memories.set(e.memory.id, e.memory);
      byConv.get(e.memory.sourceConversationId)?.steps.push({ t: e.t, kind: "saved", memory: e.memory });
    } else if (e.type === "decision.made") {
      const d = byConv.get(e.decision.conversationId);
      if (!d) continue;
      if (e.decision.id.endsWith("-recall")) {
        d.steps.push({ t: e.t, kind: "recall", decision: e.decision });
        d.recalledAt = e.t;
        continue;
      }
      d.steps.push({ t: e.t, kind: "reply", decision: e.decision });
      d.decision = e.decision;
      d.decidedAt = e.t;
      if (!e.decision.reusedFrom) firstTimeByConv.set(e.decision.conversationId, e.decision.cost);
      else {
        const src = memories.get(e.decision.reusedFrom.memoryId);
        const first = src ? firstTimeByConv.get(src.sourceConversationId) : undefined;
        if (first && first.tokens > e.decision.cost.tokens) {
          d.reuse = {
            memoryId: e.decision.reusedFrom.memoryId,
            fromAgentId: e.decision.reusedFrom.agentId,
            firstTime: first,
            saved: {
              tokens: first.tokens - e.decision.cost.tokens,
              steps: Math.max(0, first.steps - e.decision.cost.steps),
              latencyMs: Math.max(0, first.latencyMs - e.decision.cost.latencyMs),
            },
          };
        }
      }
    }
  }
  for (const d of out) d.steps.sort((a, b) => a.t - b.t);
  return out;
}

export function useDesk() {
  const story = usePlayback((s) => s.story);
  return useMemo(() => buildDesk(story), [story]);
}

/** Sorted event times per story, for a cursor that only changes when an event is passed. */
const timesCache = new WeakMap<StoryResponse, number[]>();
function eventTimes(story: StoryResponse) {
  let t = timesCache.get(story);
  if (!t) {
    t = story.events.map((e) => e.t);
    timesCache.set(story, t);
  }
  return t;
}

/**
 * Story time of the last event at or before the playhead. Components that only need event
 * granularity subscribe to this instead of `t`, so they re-render per event, not per frame.
 */
export function useEventClock() {
  return usePlayback((s) => {
    const times = eventTimes(s.story);
    let lo = 0;
    let hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid]! <= s.t) lo = mid + 1;
      else hi = mid;
    }
    return lo === 0 ? -1 : times[lo - 1]!;
  });
}
