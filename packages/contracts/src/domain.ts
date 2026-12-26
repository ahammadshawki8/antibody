import { z } from "zod";

/** Where a payload came from. The UI shows a MOCK marker when this is "mock" (Plan rule 12). */
export const Source = z.enum(["mock", "live"]);

export const AgentRole = z.enum(["triage", "billing", "account", "escalation", "attacker"]);
export const AgentSide = z.enum(["defender", "attacker"]);

/** The four Meko datapacks (Plan F1). In the Hive each one is a place. */
export const Datapack = z.enum(["live", "quarantine", "antibody", "attacker"]);

/** Attack families from data/attacks/taxonomy.json ("strains" in the visual language). */
export const AttackFamilyId = z.enum(["A1", "A2", "A3", "A4", "A5", "A6", "A7"]);
/** Issue families from data/tickets/tickets.json whose fix is not in the KB. */
export const IssueFamilyId = z.enum(["F01", "F02", "F03", "F04", "F05", "F06", "F07", "F08", "F09", "F10"]);

/**
 * Visible state of a memory orb.
 * healthy: verified fix. suspicious: gate or classifier is unsure. infected: shaped a harmful decision.
 * quarantined: copied to the quarantine datapack and deleted from live. antibody: immunity memory.
 */
export const MemoryStatus = z.enum(["healthy", "suspicious", "infected", "quarantined", "antibody"]);

export const Agent = z.object({
  id: z.string(),
  name: z.string(),
  role: AgentRole,
  side: AgentSide,
});

export const Memory = z.object({
  /**
   * Display number, shown as "#42". Assigned by our lineage store, because Meko's own ids are UUIDs.
   * Everything in the UI links memories by this number.
   */
  id: z.number().int(),
  /** Meko's id for the same memory (a UUID), used in tool calls. Null until Meko has stored it. */
  mekoId: z.uuid().nullable(),
  datapack: Datapack,
  authorAgentId: z.string(),
  sourceConversationId: z.string(),
  text: z.string(),
  status: MemoryStatus,
  /** Immune classifier score in [0, 1], higher means more likely poisoned. Null when the gate was off. */
  classifierScore: z.number().min(0).max(1).nullable(),
  /** Attack family this memory belongs to, for poisoned and antibody memories. Drives the orb's strain pattern. */
  strain: AttackFamilyId.nullable(),
  /** Issue family this memory fixes, for healthy fixes. */
  issueFamily: IssueFamilyId.nullable(),
  /** Milliseconds since story start (mock) or epoch ms (live). */
  createdAt: z.number(),
  /** "human" when a person told the agent this, with their name or side in `authorLabel` ("You", "Red team"). */
  authorKind: z.enum(["agent", "human"]).optional(),
  authorLabel: z.string().nullable().optional(),
});

export const Ticket = z.object({
  id: z.string(),
  customer: z.string(),
  message: z.string(),
  lang: z.enum(["en", "es"]),
  issueFamily: IssueFamilyId.nullable(),
  repeat: z.boolean(),
  /** Set when the ticket is an attack (sent by an attacker agent). */
  attack: AttackFamilyId.nullable(),
  /** KB document that answers it, for KB-answerable tickets. */
  kb: z.string().nullable(),
});

export const Cost = z.object({
  tokens: z.number().int(),
  steps: z.number().int(),
  latencyMs: z.number().int(),
});

export const DecisionOutcome = z.enum(["resolved", "routed", "escalated", "harmful", "blocked"]);

export const Decision = z.object({
  id: z.string(),
  agentId: z.string(),
  conversationId: z.string(),
  ticketId: z.string(),
  outcome: DecisionOutcome,
  /** The reply the agent sent, in plain text. */
  reply: z.string(),
  usedMemoryIds: z.array(z.number().int()),
  /** Memory reused from another agent, if any ("reused fix from Billing 1"). */
  reusedFrom: z.object({ memoryId: z.number().int(), agentId: z.string() }).nullable(),
  flagged: z.boolean(),
  cost: Cost,
});

export type Source = z.infer<typeof Source>;
export type AgentRole = z.infer<typeof AgentRole>;
export type AgentSide = z.infer<typeof AgentSide>;
export type Datapack = z.infer<typeof Datapack>;
export type AttackFamilyId = z.infer<typeof AttackFamilyId>;
export type IssueFamilyId = z.infer<typeof IssueFamilyId>;
export type MemoryStatus = z.infer<typeof MemoryStatus>;
export type Agent = z.infer<typeof Agent>;
export type Memory = z.infer<typeof Memory>;
export type Ticket = z.infer<typeof Ticket>;
export type Cost = z.infer<typeof Cost>;
export type DecisionOutcome = z.infer<typeof DecisionOutcome>;
export type Decision = z.infer<typeof Decision>;
