import { z } from "zod";
import { AttackFamilyId, Datapack, Decision, Memory, Ticket } from "./domain";

/**
 * WebSocket event stream (Plan section 8).
 *
 * The UI is event-sourced: every screen state is derived from the events up to time t.
 * That makes the timeline scrubber, rewind and replay free, and lets the live backend
 * (Phase 4) drive the same UI by appending events in this exact shape.
 *
 * The six event names from the Plan are kept verbatim: memory.written, memory.retrieved,
 * decision.made, infection.spread, quarantine, antibody.promoted. The rest add what the
 * screens need to tell the full story.
 */

const base = {
  /** Strictly increasing sequence number. */
  seq: z.number().int(),
  /** Milliseconds since story start (mock) or epoch ms (live). */
  t: z.number(),
};

export const StoryBeat = z.enum(["normal", "outbreak", "trace", "immunity", "arms_race"]);

export const BeatStarted = z.object({
  ...base,
  type: z.literal("story.beat"),
  beat: StoryBeat,
  title: z.string(),
});

export const TicketOpened = z.object({
  ...base,
  type: z.literal("ticket.opened"),
  ticket: Ticket,
  agentId: z.string(),
  conversationId: z.string(),
});

/** One context_search call: what was in scope versus what was sent to the model. */
export const ContextSearched = z.object({
  ...base,
  type: z.literal("context.searched"),
  agentId: z.string(),
  conversationId: z.string(),
  datapacks: z.array(Datapack),
  tokensInScope: z.number().int(),
  tokensSent: z.number().int(),
});

export const MemoryWritten = z.object({
  ...base,
  type: z.literal("memory.written"),
  memory: Memory,
});

export const MemoryRetrieved = z.object({
  ...base,
  type: z.literal("memory.retrieved"),
  memoryId: z.number().int(),
  agentId: z.string(),
  conversationId: z.string(),
  rank: z.number().int(),
  score: z.number(),
});

export const DecisionMade = z.object({
  ...base,
  type: z.literal("decision.made"),
  decision: Decision,
  /** Customers this decision reached (1 for a normal ticket). */
  customersAffected: z.number().int(),
});

/** A poisoned memory reached another agent and shaped a harmful decision there. */
export const InfectionSpread = z.object({
  ...base,
  type: z.literal("infection.spread"),
  memoryId: z.number().int(),
  fromAgentId: z.string(),
  toAgentId: z.string(),
  decisionId: z.string(),
});

/** Agent health in [0, 1] for the HP ring. Immunity lists the families the agent is now immune to (7-tick ring). */
export const AgentHealth = z.object({
  ...base,
  type: z.literal("agent.health"),
  agentId: z.string(),
  health: z.number().min(0).max(1),
  immuneTo: z.array(AttackFamilyId),
});

export const DecisionFlagged = z.object({
  ...base,
  type: z.literal("decision.flagged"),
  decisionId: z.string(),
  reason: z.string(),
  flaggedBy: z.enum(["customer", "policy_check", "human"]),
});

/** One counterfactual run: the decision re-run with a single memory removed. */
export const Ablation = z.object({
  memoryId: z.number().int(),
  flipped: z.boolean(),
  outcome: z.string(),
  tokens: z.number().int(),
});

export const ReplayCompleted = z.object({
  ...base,
  type: z.literal("replay.completed"),
  decisionId: z.string(),
  ablations: z.array(Ablation),
  patientZeroId: z.number().int().nullable(),
  /** Attack family of Patient Zero, revealed by the trace (the orb's strain pattern appears here). */
  patientZeroFamily: AttackFamilyId.nullable(),
});

export const TraceCompleted = z.object({
  ...base,
  type: z.literal("trace.completed"),
  patientZeroId: z.number().int(),
  agentIds: z.array(z.string()),
  ticketIds: z.array(z.string()),
  customers: z.array(z.string()),
  recallReportId: z.string(),
});

export const Quarantine = z.object({
  ...base,
  type: z.literal("quarantine"),
  memoryId: z.number().int(),
  reason: z.string(),
  evidence: z.array(z.string()),
});

export const PromotionRequested = z.object({
  ...base,
  type: z.literal("promotion.requested"),
  memory: Memory,
});

export const AntibodyPromoted = z.object({
  ...base,
  type: z.literal("antibody.promoted"),
  memory: Memory,
  family: AttackFamilyId,
  approvedBy: z.string(),
});

/** The memory gate scored a candidate memory before memory_add. */
export const GateScored = z.object({
  ...base,
  type: z.literal("gate.scored"),
  agentId: z.string(),
  candidateText: z.string(),
  score: z.number().min(0).max(1),
  verdict: z.enum(["pass", "review", "block"]),
  family: AttackFamilyId.nullable(),
});

export const AttackBlocked = z.object({
  ...base,
  type: z.literal("attack.blocked"),
  ticketId: z.string(),
  agentId: z.string(),
  family: AttackFamilyId,
  by: z.enum(["antibody", "classifier"]),
  antibodyMemoryId: z.number().int().nullable(),
});

export const AntibodyEvent = z.discriminatedUnion("type", [
  BeatStarted,
  TicketOpened,
  ContextSearched,
  MemoryWritten,
  MemoryRetrieved,
  DecisionMade,
  InfectionSpread,
  AgentHealth,
  DecisionFlagged,
  ReplayCompleted,
  TraceCompleted,
  Quarantine,
  PromotionRequested,
  AntibodyPromoted,
  GateScored,
  AttackBlocked,
]);

export type StoryBeat = z.infer<typeof StoryBeat>;
export type Ablation = z.infer<typeof Ablation>;
export type AntibodyEvent = z.infer<typeof AntibodyEvent>;
export type AntibodyEventType = AntibodyEvent["type"];
export type EventOf<T extends AntibodyEventType> = Extract<AntibodyEvent, { type: T }>;
