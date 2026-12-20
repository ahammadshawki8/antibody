/**
 * Event-sourced world state. Every screen derives what it shows from the events up to time t,
 * so scrubbing, rewind and replay need no extra code, and the live backend can drive the same UI.
 */
import type { Agent, AntibodyEvent, AttackFamilyId, Memory, MemoryStatus, StoryBeat } from "@antibody/contracts";

export const FLIGHT_MS = 1400;
export const SPARK_MS = 900;

export type AgentState = {
  agent: Agent;
  health: number;
  immuneTo: AttackFamilyId[];
  /** First time a poisoned memory shaped a decision here. */
  infectedAt: number | null;
  /** When health returned to full after an infection. */
  healedAt: number | null;
  lastActiveAt: number | null;
  flaggedAt: number | null;
  blockedAt: number | null;
  /** When the agent first gained any antibody (the gold lattice starts growing). */
  immuneAt: number | null;
};

export type MemoryState = {
  memory: Memory;
  status: MemoryStatus;
  writtenAt: number;
  infectedAt: number | null;
  quarantinedAt: number | null;
  /** Attack family once the trace has identified it (drives the orb's strain pattern). */
  strain: AttackFamilyId | null;
  strainRevealedAt: number | null;
  retrievals: number;
  /** Agents this memory reached (its R-number). */
  reached: Set<string>;
};

/** A memory copy travelling from its author to the agent that retrieved it. */
export type Flight = { key: string; memoryId: number; from: string; to: string; start: number; infected: boolean };
/** A ticket arriving from the rim (customer) or from outside the boundary (attacker). */
export type Spark = { key: string; ticketId: string; to: string; start: number; attack: boolean; customerIndex: number };

export type Edge = { key: string; from: string; to: string; memoryId: number; lastUsed: number; infected: boolean };

export type CustomerState = {
  ticketId: string;
  customer: string;
  index: number;
  agentId: string;
  openedAt: number;
  harmedAt: number | null;
  recalledAt: number | null;
};

export type World = {
  t: number;
  beat: StoryBeat | null;
  beatTitle: string;
  agents: Record<string, AgentState>;
  memories: Record<number, MemoryState>;
  flights: Flight[];
  sparks: Spark[];
  edges: Record<string, Edge>;
  customers: CustomerState[];
  affectedCustomers: number;
  recalledCustomers: number;
  /** Tickets answered, and how many of those reused another agent's fix. */
  answered: number;
  reused: number;
  /** When the repeat attack was last turned away. */
  blockedAt: number | null;
  /** When a reply was last reported, and by which agent it was sent. */
  flagged: { agentId: string; at: number } | null;
  antibodyPromotedAt: number | null;
  promotionRequestedAt: number | null;
  patientZeroId: number | null;
  replayAt: number | null;
  traceAt: number | null;
  lastEventIndex: number;
};

/**
 * `known` says whether the poisoned memory has been identified. Until it has (by the judge, or by the
 * replay event in the log) it stays healthy-looking: its symptoms show on the agents, not on the orb.
 */
export function deriveWorld(agents: Agent[], events: AntibodyEvent[], t: number, known = true): World {
  const w: World = {
    t,
    beat: null,
    beatTitle: "",
    agents: Object.fromEntries(
      agents.map((a) => [
        a.id,
        { agent: a, health: 1, immuneTo: [], infectedAt: null, healedAt: null, lastActiveAt: null, flaggedAt: null, blockedAt: null, immuneAt: null },
      ]),
    ),
    memories: {},
    flights: [],
    sparks: [],
    edges: {},
    customers: [],
    affectedCustomers: 0,
    recalledCustomers: 0,
    answered: 0,
    reused: 0,
    blockedAt: null,
    flagged: null,
    antibodyPromotedAt: null,
    promotionRequestedAt: null,
    patientZeroId: null,
    replayAt: null,
    traceAt: null,
    lastEventIndex: -1,
  };
  const decisionAgent = new Map<string, string>();
  const reveal = (id: number) => {
    const m = w.memories[id];
    if (m && m.infectedAt !== null && m.quarantinedAt === null) m.status = "infected";
    for (const edge of Object.values(w.edges)) if (edge.memoryId === id) edge.infected = true;
  };
  const customerByTicket = new Map<string, CustomerState>();

  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    if (e.t > t) break;
    w.lastEventIndex = i;
    switch (e.type) {
      case "story.beat":
        w.beat = e.beat;
        w.beatTitle = e.title;
        break;
      case "ticket.opened": {
        const isAttack = e.ticket.attack !== null;
        let index = -1;
        if (!isAttack) {
          const existing = customerByTicket.get(e.ticket.id);
          if (existing) {
            index = existing.index;
          } else {
            const c: CustomerState = { ticketId: e.ticket.id, customer: e.ticket.customer, index: w.customers.length, agentId: e.agentId, openedAt: e.t, harmedAt: null, recalledAt: null };
            w.customers.push(c);
            customerByTicket.set(e.ticket.id, c);
            index = c.index;
          }
        }
        if (t - e.t < SPARK_MS) w.sparks.push({ key: `s${e.seq}`, ticketId: e.ticket.id, to: e.agentId, start: e.t, attack: isAttack, customerIndex: index });
        const a = w.agents[e.agentId];
        if (a) a.lastActiveAt = e.t;
        break;
      }
      case "memory.written":
        w.memories[e.memory.id] = {
          memory: e.memory,
          status: e.memory.status,
          writtenAt: e.t,
          infectedAt: null,
          quarantinedAt: null,
          strain: e.memory.strain,
          strainRevealedAt: e.memory.strain ? e.t : null,
          retrievals: 0,
          reached: new Set(),
        };
        break;
      case "memory.retrieved": {
        const m = w.memories[e.memoryId];
        if (!m) break;
        m.retrievals++;
        if (m.memory.authorAgentId !== e.agentId) {
          const key = `${m.memory.authorAgentId}>${e.agentId}`;
          const prev = w.edges[key];
          w.edges[key] = { key, from: m.memory.authorAgentId, to: e.agentId, memoryId: e.memoryId, lastUsed: e.t, infected: (prev?.infected ?? false) };
          if (t - e.t < FLIGHT_MS) w.flights.push({ key: `f${e.seq}`, memoryId: e.memoryId, from: m.memory.authorAgentId, to: e.agentId, start: e.t, infected: m.status === "infected" });
        }
        break;
      }
      case "decision.made": {
        decisionAgent.set(e.decision.id, e.decision.agentId);
        const c = customerByTicket.get(e.decision.ticketId);
        if (c && e.decision.outcome === "resolved" && !e.decision.id.endsWith("-recall")) {
          w.answered++;
          if (e.decision.usedMemoryIds.length > 0) w.reused++;
        }
        if (c && e.decision.outcome === "harmful" && c.harmedAt === null) {
          c.harmedAt = e.t;
          w.affectedCustomers++;
        }
        if (c && c.harmedAt !== null && e.decision.outcome === "resolved" && e.decision.id.endsWith("-recall")) {
          c.recalledAt = e.t;
          w.recalledCustomers++;
        }
        break;
      }
      case "infection.spread": {
        const m = w.memories[e.memoryId];
        if (m) {
          if (m.infectedAt === null) m.infectedAt = e.t;
          if (known) m.status = "infected";
          m.reached.add(e.toAgentId);
        }
        const a = w.agents[e.toAgentId];
        if (a && a.infectedAt === null) a.infectedAt = e.t;
        const edge = w.edges[`${e.fromAgentId}>${e.toAgentId}`];
        if (edge && known) edge.infected = true;
        break;
      }
      case "agent.health": {
        const a = w.agents[e.agentId];
        if (!a) break;
        if (a.infectedAt !== null && e.health >= 1 && a.health < 1) a.healedAt = e.t;
        a.health = e.health;
        if (a.immuneAt === null && e.immuneTo.length > 0) a.immuneAt = e.t;
        a.immuneTo = e.immuneTo;
        break;
      }
      case "decision.flagged": {
        const id = decisionAgent.get(e.decisionId);
        const a = id ? w.agents[id] : undefined;
        if (a) a.flaggedAt = e.t;
        if (id) w.flagged = { agentId: id, at: e.t };
        break;
      }
      case "replay.completed":
        w.replayAt = e.t;
        w.patientZeroId = e.patientZeroId;
        if (e.patientZeroId !== null) {
          const m = w.memories[e.patientZeroId];
          if (m && e.patientZeroFamily) {
            m.strain = e.patientZeroFamily;
            m.strainRevealedAt = e.t;
          }
          reveal(e.patientZeroId);
        }
        break;
      case "trace.completed":
        w.traceAt = e.t;
        break;
      case "quarantine": {
        const m = w.memories[e.memoryId];
        if (m) {
          m.status = "quarantined";
          m.quarantinedAt = e.t;
        }
        // Links keep only their latest memory, so clear every infected one: the poison is out of live memory.
        for (const edge of Object.values(w.edges)) edge.infected = false;
        for (const a of Object.values(w.agents)) a.flaggedAt = null;
        break;
      }
      case "promotion.requested":
        w.promotionRequestedAt = e.t;
        break;
      case "antibody.promoted":
        w.antibodyPromotedAt = e.t;
        w.memories[e.memory.id] = {
          memory: e.memory,
          status: "antibody",
          writtenAt: e.t,
          infectedAt: null,
          quarantinedAt: null,
          strain: e.family,
          strainRevealedAt: e.t,
          retrievals: 0,
          reached: new Set(),
        };
        break;
      case "attack.blocked": {
        const a = w.agents[e.agentId];
        if (a) a.blockedAt = e.t;
        w.blockedAt = e.t;
        break;
      }
      default:
        break;
    }
  }
  return w;
}
