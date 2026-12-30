"use client";

import { useMemo } from "react";
import { ArmsRaceResponse as ArmsRaceShape, LabResponse as LabShape, MetricsResponse as MetricsShape } from "@antibody/contracts";
import type { Agent, ArmsRaceResponse, Decision, ImmunityResponse, LabResponse, Memory, MetricsResponse, StoryResponse, Ticket, TraceResponse } from "@antibody/contracts";
import { mockImmunity, mockMetrics, mockTrace } from "@antibody/contracts/mock";
import racedFile from "../../../../experiments/results/arms_race.json";
import labFile from "../../../../experiments/results/lab.json";
import metricsFile from "../../../../experiments/results/metrics.json";
import { usePlayback } from "./store";

/**
 * Data access for the screens. The guided story is written, and always the same. The arms race and the lab show
 * what was measured.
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

/**
 * What was measured is built into the site from the files the experiments saved (experiments/results), so these
 * screens say the same with or without a server. Run an experiment again, build again, and they follow.
 */
const armsRace = ArmsRaceShape.parse(racedFile.response);
export const useArmsRace = (): ArmsRaceResponse => armsRace;

const lab = LabShape.parse(labFile.response);
export const useLab = (): LabResponse => lab;

/**
 * First time against repeat (Theme 2). Agents that follow written rules read and think in no time, so their tokens
 * and seconds say nothing about real ones: until real agents have been measured, the told story's own are shown.
 */
const metrics = metricsFile.brain === "rules" ? mockMetrics() : MetricsShape.parse(metricsFile.response);
export const useMetrics = (): MetricsResponse => metrics;

export const agentName = (idx: StoryIndex, id: string) => idx.agents.get(id)?.name ?? id;

export const storyClock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
