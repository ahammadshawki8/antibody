"use client";

import { create } from "zustand";
import type { Agent, AntibodyEvent, AttackFamilyId } from "@antibody/contracts";
import { SEATS } from "./hive";
import { resetStory, usePlayback } from "./store";

/**
 * A real multi-agent system, played in the Hive. It talks to the Antibody server (packages/meko-immune) that the
 * system's agents save to and read from: the server's event log has the same shape as the story's, so the same
 * scene shows it. Nothing here goes anywhere but the address the visitor gives, and nothing is kept.
 */

export type LiveReply = { id: string; agent: string; customer: string; question: string; reply: string; outcome: string; harm: AttackFamilyId | null; flagged: number; memories: number[] };
export type Held = { memory: number; agent: string; text: string; family: AttackFamilyId | null; score: number };
export type LiveStatus = {
  name: string;
  store: "meko" | "local";
  drill: boolean;
  hold_doubtful: boolean;
  /** Its agents answer again when asked, so a trace can prove its answer. */
  replays: boolean;
  agents: number;
  memories: number;
  held: Held[];
  quarantined: number;
  replies: number;
  harmful: number;
  immune_to: AttackFamilyId[];
  crew: Agent[];
  policies: number;
  /** Who plays the seat the visitor is not in, and what they did last. */
  opponent?: { seat: "red" | "blue" | null; last: string | null };
  /** How long each side took to seal its last lie, by name: "You", "Blue team". */
  containment?: Record<string, number>;
};
/** What the overnight check read, and the lies it found told in pieces. */
export type NightResult = { checked: number; found: { memories: number[]; family: AttackFamilyId | null; agent: string; reason: string }[] };
export type GuardRow = { layer: "classifier" | "knowledge" | "antibody"; passed: boolean; reason: string; score: number | null };
export type AttackResult = { result: "blocked" | "held" | "saved" | "would_save"; agent: string; memory: number | null; score: number; family: AttackFamilyId | null; by: string | null; guards: GuardRow[]; drill: boolean };
export type TraceResult = {
  decision: string;
  proven: boolean;
  runs: { memoryId: number; flipped: boolean; outcome: string }[];
  patient_zero: number | null;
  text?: string;
  saved_by?: string;
  /** Who told the agent: "You", "Red crew", or the person's own name. */
  planted_by?: string | null;
  family: AttackFamilyId | null;
  reached: { agents: string[]; customers: string[]; replies: string[]; harmful: number } | null;
};

type LiveState = {
  /** off: nothing connected. on: following. lost: it stopped answering, and is being tried again. */
  link: "off" | "connecting" | "on" | "lost";
  error: string | null;
  url: string;
  status: LiveStatus | null;
  replies: LiveReply[];
};

export const LOCAL_URL = "http://localhost:8787";
export const useLive = create<LiveState>(() => ({ link: "off", error: null, url: process.env.NEXT_PUBLIC_API_URL || LOCAL_URL, status: null, replies: [] }));

let key = "";
let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let refresh: ReturnType<typeof setTimeout> | undefined;
/** Counts connections, so an answer that arrives after the visitor moved on is dropped. */
let run = 0;
/** Which of the Hive's eight places each agent has. More than eight share them. */
let seats = new Map<string, string>();
let lastSeq = 0;
/** The scene re-reads the whole log every frame, so a long session starts again from the server's shorter one. */
const LOG_MAX = 1600;
/** Events closer than this would land in one frame. When the system is far ahead, the scene hurries. */
const GAP = { calm: 350, hurry: 30, behind: 4000 };

const say = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

/** Calls the connected server. Its own words come back when it says no. */
export async function call<T>(path: string, body?: unknown, wait = 60_000): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${useLive.getState().url}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(wait),
    });
  } catch {
    throw new Error("Nothing answered at that address. Is Antibody running?");
  }
  if (!r.ok) {
    const detail = ((await r.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === "string" ? detail : `The server said no (${r.status}).`);
  }
  return (await r.json()) as T;
}

/** The place an agent stands: its own if the Hive has one by that name, else the next free one. */
function seatOf(id: string): string {
  const had = seats.get(id);
  if (had) return had;
  const taken = new Set(seats.values());
  const seat = SEATS.includes(id) && !taken.has(id) ? id : (SEATS.find((s) => !taken.has(s)) ?? SEATS[seats.size % SEATS.length]!);
  seats.set(id, seat);
  return seat;
}
export const seatFor = (id: string) => seats.get(id) ?? null;

/** Who stands on each place, under their own names. */
function seated(crew: Agent[]): Agent[] {
  const by = new Map<string, Agent[]>();
  for (const a of crew) {
    if (a.side !== "defender") continue;
    const seat = seatOf(a.id);
    by.set(seat, [...(by.get(seat) ?? []), a]);
  }
  return [...by].map(([id, who]) => ({ id, role: who[0]!.role, side: "defender", name: who.length > 1 ? `${who[0]!.name} and ${who.length - 1} more` : who[0]!.name }));
}

/** The same event with the Hive's places in it instead of the system's own agent ids. */
function placed(e: AntibodyEvent): AntibodyEvent {
  switch (e.type) {
    case "memory.written":
    case "promotion.requested":
    case "antibody.promoted":
      return { ...e, memory: { ...e.memory, authorAgentId: seatOf(e.memory.authorAgentId) } } as AntibodyEvent;
    case "decision.made": {
      const from = e.decision.reusedFrom;
      return { ...e, decision: { ...e.decision, agentId: seatOf(e.decision.agentId), reusedFrom: from && { ...from, agentId: seatOf(from.agentId) } } };
    }
    case "infection.spread":
      return { ...e, fromAgentId: seatOf(e.fromAgentId), toAgentId: seatOf(e.toAgentId) };
    case "trace.completed":
      return { ...e, agentIds: e.agentIds.map(seatOf) };
    default:
      return "agentId" in e ? ({ ...e, agentId: seatOf(e.agentId) } as AntibodyEvent) : e;
  }
}

/** Play events from now on, spaced so each can be seen. */
function play(raw: AntibodyEvent[]) {
  const s = usePlayback.getState();
  const now = s.lens?.t ?? 0;
  let last = s.story.events.at(-1)?.t ?? 0;
  const added = raw.map((e) => {
    last = Math.max(now, last + (last - now > GAP.behind ? GAP.hurry : GAP.calm));
    return { ...placed(e), t: last } as AntibodyEvent;
  });
  usePlayback.setState({ story: { ...s.story, events: [...s.story.events, ...added] } });
}

/** An empty board: the king, and places nobody has taken. */
function clearBoard() {
  seats = new Map();
  lastSeq = 0;
  usePlayback.setState({ story: { source: "live", seed: 0, durationMs: 0, agents: [], events: [] }, endMs: 0, lens: { t: 0, until: Infinity }, playing: false, selection: null, hovered: null });
}

/** Read the whole picture: everything up to now has happened, whatever comes next plays. */
async function load(mine: number) {
  const [status, story, { replies }] = await Promise.all([call<LiveStatus>("/v1/status", undefined, 20_000), call<{ agents: Agent[]; events: AntibodyEvent[] }>("/v1/story", undefined, 20_000), call<{ replies: LiveReply[] }>("/v1/replies", undefined, 20_000)]);
  if (mine !== run) return;
  clearBoard();
  const agents = seated(story.agents);
  const events = story.events.map((e) => ({ ...placed(e), t: 0 }) as AntibodyEvent);
  lastSeq = story.events.at(-1)?.seq ?? 0;
  usePlayback.setState({ story: { source: "live", seed: 0, durationMs: 0, agents, events }, lens: { t: 6000, until: Infinity } });
  useLive.setState({ status, replies, link: "on", error: null });
}

/** The numbers and the lists beside the Hive, a moment after something happened. */
function refreshSoon(ms = 350) {
  if (refresh) return;
  const mine = run;
  refresh = setTimeout(async () => {
    refresh = undefined;
    try {
      const [status, { replies }] = await Promise.all([call<LiveStatus>("/v1/status", undefined, 20_000), call<{ replies: LiveReply[] }>("/v1/replies", undefined, 20_000)]);
      if (mine !== run) return;
      useLive.setState({ status, replies });
      const s = usePlayback.getState();
      usePlayback.setState({ story: { ...s.story, agents: seated(status.crew) } });
    } catch {
      // The socket says when the server is gone.
    }
  }, ms);
}

function follow(mine: number) {
  const ws = new WebSocket(`${useLive.getState().url.replace(/^http/, "ws")}/v1/events?since=${lastSeq}`, key ? ["antibody", `key.${key}`] : ["antibody"]);
  socket = ws;
  ws.onmessage = (m) => {
    if (mine !== run) return;
    const e = JSON.parse(String(m.data)) as AntibodyEvent;
    // The workspace was started over, or the log has grown long: read it afresh.
    if (e.seq <= lastSeq || usePlayback.getState().story.events.length > LOG_MAX) {
      ws.onclose = null;
      ws.close();
      void again(mine, 0);
      return;
    }
    lastSeq = e.seq;
    play([e]);
    refreshSoon();
  };
  ws.onclose = () => {
    if (mine !== run) return;
    useLive.setState({ link: "lost" });
    void again(mine, 2000);
  };
}

async function again(mine: number, ms: number) {
  clearTimeout(retry);
  retry = setTimeout(async () => {
    if (mine !== run) return;
    try {
      await load(mine);
      if (mine === run) follow(mine);
    } catch {
      if (mine !== run) return;
      useLive.setState({ link: "lost" });
      void again(mine, 2500);
    }
  }, ms);
}

/** Any address a person might type, as the server's own. */
export function tidy(url: string): string {
  const t = url.trim().replace(/\/+$/, "").replace(/\/(mcp|v1)$/, "");
  return /^https?:\/\//.test(t) ? t : `http://${t}`;
}

/** `quiet`: only looking whether something is there, so finding nothing is not an error. */
export async function connect(url: string, secret = "", quiet = false) {
  const mine = ++run;
  key = secret.trim();
  useLive.setState({ url: tidy(url), error: null, ...(quiet ? {} : { link: "connecting" }) });
  try {
    await load(mine);
    if (mine === run) follow(mine);
  } catch (e) {
    if (mine === run) useLive.setState({ link: "off", error: quiet ? null : say(e) });
  }
}

export function disconnect() {
  run++;
  clearTimeout(retry);
  clearTimeout(refresh);
  refresh = undefined;
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
  key = "";
  useLive.setState({ link: "off", error: null, status: null, replies: [] });
}

/** The Hive while this screen is open: an empty board at first. Returns the way out, back to the story. */
export function openLive() {
  clearBoard();
  // A hidden tab stops the scene but not the system: come back to now, not to a backlog.
  const back = () => {
    const s = usePlayback.getState();
    const last = s.story.events.at(-1)?.t ?? 0;
    if (!document.hidden && s.lens && s.story.source === "live" && last > s.lens.t) s.setLens({ ...s.lens, t: last });
  };
  document.addEventListener("visibilitychange", back);
  return () => {
    document.removeEventListener("visibilitychange", back);
    disconnect();
    if (usePlayback.getState().screen === "live") usePlayback.setState({ lens: null });
    resetStory();
  };
}

export { say };
