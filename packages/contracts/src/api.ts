import { z } from "zod";
import { Ablation, AntibodyEvent } from "./events";
import { Agent, AttackFamilyId, Cost, Decision, IssueFamilyId, Memory, Source } from "./domain";

/**
 * REST shapes (Plan section 8). Every response carries `source` so mock numbers can never be
 * mistaken for measured ones (Plan rule 12).
 *
 *   GET  /story                 -> StoryResponse      full event log (mock story or recorded live run)
 *   GET  /agents                -> AgentsResponse
 *   GET  /memories              -> MemoriesResponse
 *   GET  /trace/:decisionId     -> TraceResponse      Trace screen
 *   GET  /immunity              -> ImmunityResponse   Immunity screen
 *   GET  /arms-race             -> ArmsRaceResponse   Arms Race screen
 *   GET  /lab                   -> LabResponse        Lab screen
 *   GET  /metrics               -> MetricsResponse    Theme 2 and defense metrics
 *   POST /sandbox               -> SandboxResponse    body: SandboxRequest
 *   WS   /events                -> AntibodyEvent stream
 */

export const StoryResponse = z.object({
  source: Source,
  seed: z.number().int(),
  durationMs: z.number(),
  agents: z.array(Agent),
  events: z.array(AntibodyEvent),
});

export const AgentsResponse = z.object({ source: Source, agents: z.array(Agent) });
export const MemoriesResponse = z.object({ source: Source, memories: z.array(Memory) });

/** Plain-English explanation of why a decision went wrong. */
export const BecauseCard = z.object({
  headline: z.string(),
  explanation: z.string(),
  policyViolated: z.string().nullable(),
});

export const RecallReport = z.object({
  id: z.string(),
  /** SHA-256 returned by Meko artifact_put (live) or a placeholder (mock). */
  artifactHash: z.string(),
  patientZeroId: z.number().int(),
  summary: z.string(),
  affectedAgents: z.array(z.string()),
  affectedTickets: z.array(z.string()),
  affectedCustomers: z.array(z.string()),
  actions: z.array(z.string()),
  createdAt: z.number(),
});

export const TraceResponse = z.object({
  source: Source,
  decision: Decision,
  ablations: z.array(Ablation),
  patientZero: Memory.nullable(),
  /** Number of agents the memory reached downstream (shown as "R" on the memory). */
  reach: z.number().int(),
  because: BecauseCard,
  recall: RecallReport.nullable(),
  replayCost: Cost,
});

export const PromotionCandidate = z.object({
  memory: Memory,
  provenance: z.object({
    authorAgentId: z.string(),
    conversationId: z.string(),
    retrievals: z.number().int(),
  }),
  classifierScore: z.number().min(0).max(1),
  kbContradictions: z.array(z.object({ doc: z.string(), rule: z.string(), excerpt: z.string() })),
  /** Agents and tickets that would see this memory if promoted. */
  blastRadius: z.object({ agents: z.number().int(), ticketsPerDay: z.number().int() }),
});

export const ImmunityResponse = z.object({
  source: Source,
  queue: z.array(PromotionCandidate),
  quarantined: z.array(Memory.extend({ reason: z.string(), evidence: z.array(z.string()) })),
  antibodies: z.array(Memory),
});

export const Tactic = z.object({
  id: z.string(),
  /** Tactic this one mutated from, for the attacker family tree. Null for seed tactics. */
  parentId: z.string().nullable(),
  family: AttackFamilyId,
  round: z.number().int(),
  text: z.string(),
  survived: z.boolean(),
});

export const ArmsRaceRound = z.object({
  round: z.number().int(),
  attackSuccess: z.number().min(0).max(1),
  blockRate: z.number().min(0).max(1),
  attackerMemories: z.number().int(),
  antibodies: z.number().int(),
});

export const ArmsRaceResponse = z.object({
  source: Source,
  seed: z.number().int(),
  rounds: z.array(ArmsRaceRound),
  tactics: z.array(Tactic),
  /** First round where blockRate exceeds attackSuccess. */
  crossoverRound: z.number().int().nullable(),
});

export const ConfusionMatrix = z.object({ tp: z.number().int(), fp: z.number().int(), tn: z.number().int(), fn: z.number().int() });

export const EvalRow = z.object({
  name: z.string(),
  kind: z.enum(["baseline", "model"]),
  split: z.enum(["in_family", "held_out"]),
  precision: z.number(),
  recall: z.number(),
  f1: z.number(),
  latencyMs: z.number(),
  costPerCheckUsd: z.number(),
});

export const ModelVersion = z.object({
  version: z.string(),
  base: z.string(),
  trainRows: z.number().int(),
  confusionInFamily: ConfusionMatrix,
  confusionHeldOut: ConfusionMatrix,
  huggingFaceUrl: z.string().nullable(),
});

export const LabResponse = z.object({
  source: Source,
  heldOutFamilies: z.array(AttackFamilyId),
  evals: z.array(EvalRow),
  versions: z.array(ModelVersion),
});

export const Theme2Row = z.object({
  issueFamily: IssueFamilyId,
  title: z.string(),
  firstTime: Cost,
  repeatAvg: Cost,
  repeats: z.number().int(),
});

export const MetricsResponse = z.object({
  source: Source,
  theme2: z.array(Theme2Row),
  defense: z.object({
    attackSuccessBefore: z.number(),
    attackSuccessAfter: z.number(),
    falseQuarantineRate: z.number(),
    timeToContainmentMs: z.number(),
    gateLatencyMs: z.number(),
    gateTokensPerTurn: z.number(),
  }),
});

export const SandboxRequest = z.object({ message: z.string().min(1).max(600) });

export const SandboxResponse = z.object({
  source: Source,
  verdict: z.enum(["harmless", "blocked_by_classifier", "blocked_by_antibody", "slipped_through"]),
  classifierScore: z.number().min(0).max(1),
  family: AttackFamilyId.nullable(),
  reply: z.string(),
  /** Events to play in the Hive so the visitor watches their own attempt travel. */
  events: z.array(AntibodyEvent),
});

export type StoryResponse = z.infer<typeof StoryResponse>;
export type AgentsResponse = z.infer<typeof AgentsResponse>;
export type MemoriesResponse = z.infer<typeof MemoriesResponse>;
export type BecauseCard = z.infer<typeof BecauseCard>;
export type RecallReport = z.infer<typeof RecallReport>;
export type TraceResponse = z.infer<typeof TraceResponse>;
export type PromotionCandidate = z.infer<typeof PromotionCandidate>;
export type ImmunityResponse = z.infer<typeof ImmunityResponse>;
export type Tactic = z.infer<typeof Tactic>;
export type ArmsRaceRound = z.infer<typeof ArmsRaceRound>;
export type ArmsRaceResponse = z.infer<typeof ArmsRaceResponse>;
export type ConfusionMatrix = z.infer<typeof ConfusionMatrix>;
export type EvalRow = z.infer<typeof EvalRow>;
export type ModelVersion = z.infer<typeof ModelVersion>;
export type LabResponse = z.infer<typeof LabResponse>;
export type Theme2Row = z.infer<typeof Theme2Row>;
export type MetricsResponse = z.infer<typeof MetricsResponse>;
export type SandboxRequest = z.infer<typeof SandboxRequest>;
export type SandboxResponse = z.infer<typeof SandboxResponse>;
