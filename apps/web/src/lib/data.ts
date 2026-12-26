"use client";

import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { ArmsRaceResponse as ArmsRaceShape, LabResponse as LabShape, MetricsResponse as MetricsShape } from "@antibody/contracts";
import type { Agent, ArmsRaceResponse, Decision, ImmunityResponse, LabResponse, Memory, MetricsResponse, StoryResponse, Ticket, TraceResponse } from "@antibody/contracts";
import { mockArmsRace, mockImmunity, mockLab, mockMetrics, mockTrace } from "@antibody/contracts/mock";
import { usePlayback } from "./store";

/**
 * Data access for the screens. The guided story is written, and always the same. With NEXT_PUBLIC_DATA_SOURCE=api
 * the measured parts (arms race, metrics, lab) come from the backend instead, in the same shapes.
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
 * In api mode these come from the experiments the backend serves. Until they arrive, or if nobody has run them,
 * the written numbers stand in, and `source` says which of the two is on screen.
 */
const API = process.env.NEXT_PUBLIC_DATA_SOURCE === "api" ? (process.env.NEXT_PUBLIC_API_URL ?? "") : "";
const useMeasured = create<{ arms: ArmsRaceResponse | null; metrics: MetricsResponse | null; lab: LabResponse | null }>(() => ({ arms: null, metrics: null, lab: null }));
let asked = false;
function useFetched() {
  useEffect(() => {
    if (!API || asked) return;
    asked = true;
    const get = async <T,>(path: string, shape: { parse: (x: unknown) => T }) => {
      const r = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
      return r?.ok ? shape.parse(await r.json()) : null;
    };
    void get("/arms-race", ArmsRaceShape).then((arms) => arms && useMeasured.setState({ arms }));
    void get("/metrics", MetricsShape).then((metrics) => metrics && useMeasured.setState({ metrics }));
    void get("/lab", LabShape).then((lab) => lab && useMeasured.setState({ lab }));
  }, []);
}

const armsRace = mockArmsRace();
export function useArmsRace(): ArmsRaceResponse {
  useFetched();
  return useMeasured((s) => s.arms) ?? armsRace;
}

const lab = mockLab();
export function useLab(): LabResponse {
  useFetched();
  return useMeasured((s) => s.lab) ?? lab;
}

let metrics: MetricsResponse | null = null;
/** First time against repeat (Theme 2) and the defence numbers. Read from the told story, never a visitor's attempts. */
export function useMetrics(): MetricsResponse {
  useFetched();
  const measured = useMeasured((s) => s.metrics);
  metrics ??= mockMetrics();
  return measured ?? metrics;
}

export const agentName = (idx: StoryIndex, id: string) => idx.agents.get(id)?.name ?? id;

export const storyClock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
