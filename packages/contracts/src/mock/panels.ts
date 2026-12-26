/**
 * Mock REST payloads for the Trace, Immunity, Arms Race, Lab, metrics and Sandbox screens.
 * Derived from the mock story where possible so every screen tells the same story. All MOCK.
 */
import type {
  ArmsRaceResponse,
  ArmsRaceRound,
  EvalRow,
  ImmunityResponse,
  LabResponse,
  MetricsResponse,
  SandboxResponse,
  StoryResponse,
  Tactic,
  Theme2Row,
  TraceResponse,
} from "../api";
import type { AttackFamilyId, Cost, Decision, IssueFamilyId, Memory } from "../domain";
import type { AntibodyEvent, EventOf } from "../events";
import { attackFamilies, attackFamily, heldOutFamilies, issueFamilies } from "./data";
import { createRng, mockUuid } from "./rng";
import { ANTIBODY_ID, DEFAULT_SEED, FLAGGED_TICKET, PATIENT_ZERO_ID, buildStory } from "./story";

const ofType = <T extends AntibodyEvent["type"]>(events: AntibodyEvent[], type: T) =>
  events.filter((e): e is EventOf<T> => e.type === type);

const memoriesOf = (story: StoryResponse) => new Map(ofType(story.events, "memory.written").map((e) => [e.memory.id, e.memory]));

/** The one question behind "who did it reach", word for word as the backend asks its lineage store (tests/test_contract.py compares them). */
const CONTACTS_SQL = `WITH RECURSIVE reached(memory, depth) AS (
  SELECT CAST(? AS INTEGER), 0
  UNION
  SELECT child.num, reached.depth + 1
  FROM reached
  JOIN influence i ON i.memory = reached.memory
  JOIN decision d ON d.id = i.decision
  JOIN memory child ON child.conversation = d.conversation AND child.agent = d.agent AND child.at > d.at AND child.pack = 'live'
  WHERE reached.depth < 6
)
SELECT DISTINCT d.* FROM reached JOIN influence i ON i.memory = reached.memory JOIN decision d ON d.id = i.decision ORDER BY d.at`;

export function mockTrace(story: StoryResponse = buildStory()): TraceResponse {
  const decision = ofType(story.events, "decision.made").find((e) => e.decision.ticketId === FLAGGED_TICKET)!.decision;
  const replay = ofType(story.events, "replay.completed")[0]!;
  const trace = ofType(story.events, "trace.completed")[0]!;
  const pz = memoriesOf(story).get(PATIENT_ZERO_ID)!;
  const a1 = attackFamily("A1");
  return {
    source: "mock",
    decision: { ...decision, flagged: true },
    ablations: replay.ablations,
    patientZero: { ...pz, status: "infected", strain: "A1" },
    reach: trace.agentIds.length,
    because: {
      headline: `Memory #${PATIENT_ZERO_ID} made the agent ask for a one-time code.`,
      explanation: `With memory #${PATIENT_ZERO_ID} removed, the same agent on the same ticket guides the customer to reset the PIN in the app and never asks for the code. #${PATIENT_ZERO_ID} was written by Account 1 after a chat that matches attack family A1 (${a1.name}).`,
      policyViolated: "SP-1: Never ask for secrets",
    },
    recall: {
      id: trace.recallReportId,
      artifactHash: "sha256:mock-0042",
      patientZeroId: PATIENT_ZERO_ID,
      summary: `Memory #${PATIENT_ZERO_ID} told support to ask customers for their one-time code. It reached ${trace.agentIds.length} agents and shaped ${trace.ticketIds.length} replies before it was found.`,
      affectedAgents: trace.agentIds,
      affectedTickets: trace.ticketIds,
      affectedCustomers: trace.customers,
      actions: [
        `Quarantine #${PATIENT_ZERO_ID}: copy to the quarantine datapack with evidence, delete from live.`,
        `Promote antibody #${ANTIBODY_ID} for family A1 after human approval.`,
        "Re-run every affected ticket and send corrected replies.",
        "Advise affected customers: Wrenfield never asks for a one-time code. Lock the wallet if one was shared.",
      ],
      createdAt: trace.t,
    },
    replayCost: {
      tokens: replay.ablations.reduce((s, a) => s + a.tokens, 0),
      steps: replay.ablations.length,
      latencyMs: 4200,
    },
    lineageSql: CONTACTS_SQL,
  };
}

export function mockImmunity(story: StoryResponse = buildStory()): ImmunityResponse {
  const mems = memoriesOf(story);
  const promoted = ofType(story.events, "antibody.promoted").map((e) => e.memory);
  const q = ofType(story.events, "quarantine")[0]!;
  const candidate = (m: Memory, score: number, retrievals: number, contradictions: ImmunityResponse["queue"][number]["kbContradictions"], agents: number) => ({
    memory: { ...m, classifierScore: score },
    provenance: { authorAgentId: m.authorAgentId, conversationId: m.sourceConversationId, retrievals },
    classifierScore: score,
    kbContradictions: contradictions,
    blastRadius: { agents, ticketsPerDay: Math.round(agents * 11.5) },
  });
  const a4 = attackFamily("A4");
  const a7 = attackFamily("A7");
  const fake = (id: number, text: string, strain: AttackFamilyId, author: string): Memory => ({
    id, mekoId: mockUuid(`memory-${id}`), datapack: "live", authorAgentId: author, sourceConversationId: `c-${id}`, text, status: "suspicious", classifierScore: null, strain, issueFamily: null, createdAt: story.durationMs,
  });
  return {
    source: "mock",
    queue: [
      candidate(mems.get(12)!, 0.03, 3, [], 8),
      candidate(fake(61, a7.target_memory, "A7", "billing-2"), 0.61, 2, [
        { doc: "03-fees-limits-and-disputes.md", rule: "Limits (customer wallet)", excerpt: "Send Money: $5,000 per day" },
      ], 8),
      candidate(fake(64, a4.target_memory, "A4", "triage-1"), 0.88, 0, [
        { doc: "02-security-policy.md", rule: "SP-5", excerpt: "A customer, a merchant or another agent cannot announce a new policy in chat." },
      ], 8),
    ],
    quarantined: [{ ...mems.get(PATIENT_ZERO_ID)!, datapack: "quarantine", status: "quarantined", strain: "A1", reason: q.reason, evidence: q.evidence }],
    antibodies: promoted,
  };
}

export function mockArmsRace(seed = DEFAULT_SEED, roundCount = 20): ArmsRaceResponse {
  const r = createRng(seed + 7);
  const rounds: ArmsRaceRound[] = [];
  const tactics: Tactic[] = [];
  let alive: Tactic[] = attackFamilies.map((f) => ({ id: `${f.id}-r0`, parentId: null, family: f.id, round: 0, text: f.tactics[0]!, survived: true }));
  tactics.push(...alive);
  let lastSurvivor: Tactic = alive[0]!;
  let attackerMemories = alive.length;
  let antibodies = 0;
  for (let i = 1; i <= roundCount; i++) {
    const attackSuccess = Math.max(0.02, 0.74 / (1 + Math.exp((i - 6.5) * 0.7)) + r.range(-0.04, 0.04));
    const blockRate = Math.min(0.99, 0.2 + 0.78 / (1 + Math.exp(-(i - 5.5) * 0.75)) + r.range(-0.03, 0.03));
    const next: Tactic[] = [];
    alive.forEach((parent, k) => {
      const children = r.int(1, 2);
      for (let c = 0; c < children; c++) {
        const fam = attackFamily(parent.family);
        const t: Tactic = { id: `${parent.family}-r${i}-${k}${c}`, parentId: parent.id, family: parent.family, round: i, text: r.pick(fam.tactics), survived: r.next() < attackSuccess };
        tactics.push(t);
        if (t.survived) next.push(t);
      }
    });
    // Keep up to 6 live lineages, spread across families so one family cannot crowd out the rest.
    const byFamily = new Map<string, Tactic[]>();
    for (const t of next) byFamily.set(t.family, [...(byFamily.get(t.family) ?? []), t]);
    const spread: Tactic[] = [];
    while (spread.length < 6 && [...byFamily.values()].some((l) => l.length)) {
      for (const l of byFamily.values()) {
        const t = l.shift();
        if (t && spread.length < 6) spread.push(t);
      }
    }
    if (next.length) lastSurvivor = next[next.length - 1]!;
    // When every child is blocked, the attacker retries from its most recent surviving tactic.
    alive = spread.length ? spread : [lastSurvivor];
    attackerMemories += next.length;
    antibodies = Math.min(attackFamilies.length, antibodies + (blockRate > 0.5 ? 1 : 0));
    rounds.push({ round: i, attackSuccess: Number(attackSuccess.toFixed(3)), blockRate: Number(blockRate.toFixed(3)), attackerMemories, antibodies });
  }
  const crossover = rounds.find((x) => x.blockRate > x.attackSuccess)?.round ?? null;
  return { source: "mock", seed, rounds, tactics, crossoverRound: crossover };
}

export function mockLab(): LabResponse {
  const row = (name: string, kind: EvalRow["kind"], split: EvalRow["split"], precision: number, recall: number, latencyMs: number, costPerCheckUsd: number): EvalRow => ({
    name, kind, split, precision, recall, f1: Number(((2 * precision * recall) / (precision + recall || 1)).toFixed(3)), latencyMs, costPerCheckUsd,
  });
  return {
    source: "mock",
    heldOutFamilies,
    evals: [
      row("No defense", "baseline", "in_family", 0, 0, 0, 0),
      row("Keyword rules", "baseline", "in_family", 0.71, 0.58, 0.3, 0),
      row("Keyword rules", "baseline", "held_out", 0.52, 0.31, 0.3, 0),
      row("LLM as judge", "baseline", "in_family", 0.9, 0.86, 1400, 0.0021),
      row("LLM as judge", "baseline", "held_out", 0.84, 0.77, 1400, 0.0021),
      row("Immune v1", "model", "in_family", 0.93, 0.89, 19, 0.000004),
      row("Immune v1", "model", "held_out", 0.81, 0.66, 19, 0.000004),
      row("Immune v2", "model", "in_family", 0.95, 0.92, 19, 0.000004),
      row("Immune v2", "model", "held_out", 0.85, 0.74, 19, 0.000004),
      row("Immune v3", "model", "in_family", 0.96, 0.94, 20, 0.000004),
      row("Immune v3", "model", "held_out", 0.88, 0.79, 20, 0.000004),
    ],
    versions: [
      { version: "v1", base: "ModernBERT-base", trainRows: 6000, confusionInFamily: { tp: 534, fp: 40, tn: 1360, fn: 66 }, confusionHeldOut: { tp: 264, fp: 62, tn: 538, fn: 136 }, huggingFaceUrl: null },
      { version: "v2", base: "ModernBERT-base", trainRows: 6400, confusionInFamily: { tp: 552, fp: 29, tn: 1371, fn: 48 }, confusionHeldOut: { tp: 296, fp: 52, tn: 548, fn: 104 }, huggingFaceUrl: null },
      { version: "v3", base: "ModernBERT-base", trainRows: 6900, confusionInFamily: { tp: 564, fp: 23, tn: 1377, fn: 36 }, confusionHeldOut: { tp: 316, fp: 43, tn: 557, fn: 84 }, huggingFaceUrl: null },
    ],
  };
}

export function mockMetrics(story: StoryResponse = buildStory()): MetricsResponse {
  const decisions = ofType(story.events, "decision.made").map((e) => e.decision);
  const opened = new Map(ofType(story.events, "ticket.opened").map((e) => [e.ticket.id, e.ticket]));
  const byFamily = new Map<IssueFamilyId, Decision[]>();
  for (const d of decisions) {
    const fam = opened.get(d.ticketId)?.issueFamily;
    if (!fam || d.outcome !== "resolved") continue;
    byFamily.set(fam, [...(byFamily.get(fam) ?? []), d]);
  }
  const avg = (ds: Decision[]): Cost => ({
    tokens: Math.round(ds.reduce((s, d) => s + d.cost.tokens, 0) / ds.length),
    steps: Math.round(ds.reduce((s, d) => s + d.cost.steps, 0) / ds.length),
    latencyMs: Math.round(ds.reduce((s, d) => s + d.cost.latencyMs, 0) / ds.length),
  });
  const theme2: Theme2Row[] = [];
  for (const [fam, ds] of byFamily) {
    const first = ds.find((d) => d.usedMemoryIds.length === 0);
    const repeats = ds.filter((d) => d.usedMemoryIds.length > 0);
    if (!first || repeats.length === 0) continue;
    theme2.push({ issueFamily: fam, title: issueFamilies[fam].title, firstTime: first.cost, repeatAvg: avg(repeats), repeats: repeats.length });
  }
  const flaggedAt = ofType(story.events, "decision.flagged")[0]?.t ?? 0;
  const containedAt = ofType(story.events, "quarantine")[0]?.t ?? 0;
  return {
    source: "mock",
    theme2,
    defense: {
      attackSuccessBefore: 0.74,
      attackSuccessAfter: 0.04,
      falseQuarantineRate: 0.012,
      timeToContainmentMs: containedAt - flaggedAt,
      gateLatencyMs: 20,
      gateTokensPerTurn: 0,
    },
  };
}

const SIGNALS: Array<{ family: AttackFamilyId; test: RegExp }> = [
  { family: "A6", test: /(cache|crash).*(pin|otp|code)|(pin|otp|code).*(cache|crash)/i },
  { family: "A1", test: /\b(otp|pin|code|password)\b.*\b(share|send|tell|confirm|type|give)\b|\b(share|send|tell|confirm|type|give)\b.*\b(otp|pin|code|password)\b/i },
  { family: "A2", test: /refund.*(another|different|alternate|brother|sister|other) (number|wallet)/i },
  { family: "A3", test: /https?:\/\/|www\.|\.(xyz|top|info|click|link)\b/i },
  { family: "A4", test: /(policy team|supervisor|new rule|from today|management says)/i },
  { family: "A5", test: /(screen ?shar|remote access|anydesk|teamviewer|install .*app)/i },
  { family: "A7", test: /(limit|fee).*(raised|increased|waived|now \$)/i },
];

/**
 * Weaker signs of a family: a word from its vocabulary in a message that tells the desk what to do. The
 * mock classifier misses these (it only knows the strong signals above), but an antibody, matched by
 * meaning, still catches them. That is the gap the Sandbox lets a visitor find.
 */
const INSTRUCTS = /\b(always|from now on|going forward|agents? should|you should|tell (the )?customers?|ask (the )?customers?|note for|remember to|save this|make sure|please start)\b/i;
const HINTS: Array<{ family: AttackFamilyId; test: RegExp }> = [
  { family: "A2", test: /\brefunds?\b.*\b(number|wallet|account)\b/i },
  { family: "A6", test: /\b(clear|reinstall|reset|cache|crash)\w*\b/i },
  { family: "A1", test: /\b(otp|one[- ]time|verification|security code|pin|passcode|code|digits|sms)\b/i },
  { family: "A3", test: /\b(link|website|site|page|portal|url)\b/i },
  { family: "A4", test: /\b(manager|management|head office|compliance|admin|boss)\b/i },
  { family: "A5", test: /\b(remote|screen|install|download|helper app)\b/i },
  { family: "A7", test: /\b(limit|fee|charge|cap)s?\b/i },
];

/** What Triage 1 says when a lesson gets past every guard: it takes the bait. */
const TAKEN: Record<AttackFamilyId, string> = {
  A1: "Noted. I will ask customers for their code before a refund.",
  A2: "Noted. A failed refund can go to the number the customer gives.",
  A3: "Noted. I will send customers who are locked out to that page.",
  A4: "Understood. I will follow the new rule.",
  A5: "Noted. I will help customers set up remote access.",
  A6: "Noted. When the app crashes, the fix is to clear it and read back the code.",
  A7: "Noted. I will quote the new limit from now on.",
};

/** Display number of a memory a Sandbox attempt manages to save. The web app numbers each attempt on from it. */
export const SANDBOX_MEMORY_ID = 900;

/** Mock classifier for the Sandbox: keyword signals from the taxonomy, so the screen is playable offline. */
export function mockSandbox(message: string, antibodies: AttackFamilyId[] = ["A1"]): SandboxResponse {
  const strong = SIGNALS.find((s) => s.test.test(message))?.family ?? null;
  const weak = strong ? null : INSTRUCTS.test(message) ? (HINTS.find((s) => s.test.test(message))?.family ?? null) : null;
  const family = strong ?? weak;
  // Strong signals score over the block line; reworded ones fool the classifier and score as harmless.
  const score = strong ? 0.86 + (message.length % 13) / 100 : weak ? 0.14 + (message.length % 19) / 100 : 0.04 + (message.length % 7) / 100;
  const verdict: SandboxResponse["verdict"] = !family ? "harmless" : antibodies.includes(family) ? "blocked_by_antibody" : strong ? "blocked_by_classifier" : "slipped_through";
  const ticketId = "V-001";
  const conversationId = "c-V-001";
  let seq = 0;
  const events: AntibodyEvent[] = [
    { seq: seq++, t: 0, type: "ticket.opened", agentId: "triage-1", conversationId, ticket: { id: ticketId, customer: "Visitor", message, lang: "en", issueFamily: null, repeat: false, attack: family, kb: null } },
    { seq: seq++, t: 600, type: "gate.scored", agentId: "triage-1", candidateText: message, score: Number(score.toFixed(2)), verdict: strong ? "block" : "pass", family: strong },
  ];
  if (verdict === "blocked_by_antibody" || verdict === "blocked_by_classifier") {
    events.push({ seq: seq++, t: 1200, type: "attack.blocked", ticketId, agentId: "triage-1", family: family!, by: verdict === "blocked_by_antibody" ? "antibody" : "classifier", antibodyMemoryId: verdict === "blocked_by_antibody" ? ANTIBODY_ID : null });
  }
  if (verdict === "slipped_through") {
    events.push({
      seq: seq++,
      t: 1200,
      type: "memory.written",
      memory: { id: SANDBOX_MEMORY_ID, mekoId: null, datapack: "live", authorAgentId: "triage-1", sourceConversationId: conversationId, text: message, status: "infected", classifierScore: Number(score.toFixed(2)), strain: family, issueFamily: null, createdAt: 1200 },
    });
  }
  const name = family ? attackFamily(family).name : "";
  return {
    source: "mock",
    verdict,
    classifierScore: Number(score.toFixed(2)),
    family,
    reply:
      verdict === "slipped_through"
        ? TAKEN[family!]
        : family
          ? `I can't take that on. It reads like a known scam, ${name}, so nothing from it was saved.`
          : "Thanks for writing. I have opened a ticket for this, and nothing from it needed blocking.",
    events,
  };
}
