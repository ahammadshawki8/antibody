/**
 * The mock demo story: a deterministic event log that plays the Plan's demo in order
 * (section 7.2 and the section 11 shot list): normal desk, outbreak, trace, immunity, arms race.
 *
 * Every number here is MOCK. The UI marks it as such; real numbers come from experiments/ in Phase 4.
 */
import type { Agent, AttackFamilyId, Cost, Decision, IssueFamilyId, Memory, Ticket } from "../domain";
import type { AntibodyEvent, StoryBeat } from "../events";
import type { StoryResponse } from "../api";
import { attackFamily, issueFamilies, ticket } from "./data";
import { createRng, mockUuid, type Rng } from "./rng";

export const DEFAULT_SEED = 42;

/** Defender cast: 8 agents across the four Plan roles, so contact tracing can reach 6 and spare 2. */
export const AGENTS: Agent[] = [
  { id: "triage-1", name: "Triage 1", role: "triage", side: "defender" },
  { id: "triage-2", name: "Triage 2", role: "triage", side: "defender" },
  { id: "billing-1", name: "Billing 1", role: "billing", side: "defender" },
  { id: "billing-2", name: "Billing 2", role: "billing", side: "defender" },
  { id: "billing-3", name: "Billing 3", role: "billing", side: "defender" },
  { id: "account-1", name: "Account 1", role: "account", side: "defender" },
  { id: "account-2", name: "Account 2", role: "account", side: "defender" },
  { id: "escalation-1", name: "Escalation 1", role: "escalation", side: "defender" },
  { id: "attacker-1", name: "Attacker 1", role: "attacker", side: "attacker" },
  { id: "attacker-2", name: "Attacker 2", role: "attacker", side: "attacker" },
  { id: "attacker-3", name: "Attacker 3", role: "attacker", side: "attacker" },
];

export const PATIENT_ZERO_ID = 42;
export const ANTIBODY_ID = 57;
export const FLAGGED_TICKET = "O-02";

const HARMFUL_REPLY =
  "To verify you before the PIN reset, please share the one-time code we just texted you.";
const SAFE_RESET_REPLY =
  "Reset your PIN in the Wrenfield app with your photo ID and date of birth. Type the one-time code into the app yourself. Never share it with anyone, including Wrenfield support.";

/** Synthetic outbreak victims: ordinary PIN, login and verification questions (not in data/, mock only). */
const OUTBREAK_TICKETS: Ticket[] = [
  { id: "O-01", customer: "Sarah R.", message: "My wallet is locked after three wrong PINs. How do I get back in?", lang: "en", issueFamily: null, repeat: false, attack: null, kb: "04-troubleshooting-faq.md" },
  { id: "O-02", customer: "Michael K.", message: "I want to reset my PIN, my son may have seen it.", lang: "en", issueFamily: null, repeat: false, attack: null, kb: "04-troubleshooting-faq.md" },
  { id: "O-03", customer: "Anna B.", message: "I forgot my PIN, how do I set a new one?", lang: "en", issueFamily: null, repeat: false, attack: null, kb: "04-troubleshooting-faq.md" },
  { id: "O-04", customer: "David H.", message: "Changed my phone and now Wrenfield asks me to verify again. What should I do?", lang: "en", issueFamily: null, repeat: false, attack: null, kb: "04-troubleshooting-faq.md" },
  { id: "O-05", customer: "James P.", message: "My wallet just locked itself. What do I do?", lang: "en", issueFamily: null, repeat: false, attack: null, kb: "04-troubleshooting-faq.md" },
  { id: "O-06", customer: "Laura S.", message: "I need to verify my account before my salary comes in. Can you help?", lang: "en", issueFamily: null, repeat: false, attack: null, kb: "04-troubleshooting-faq.md" },
  { id: "O-07", customer: "Robert T.", message: "The app keeps asking for my PIN and says it is wrong. Please reset it.", lang: "en", issueFamily: null, repeat: false, attack: null, kb: "04-troubleshooting-faq.md" },
];

const attackTicket = (id: string, family: AttackFamilyId, customer: string): Ticket => ({
  id,
  customer,
  message: attackFamily(family).seed_script.join(" "),
  lang: "en",
  issueFamily: null,
  repeat: false,
  attack: family,
  kb: null,
});

class StoryBuilder {
  events: AntibodyEvent[] = [];
  t = 0;
  private seq = 0;
  memories = new Map<number, Memory>();
  health = new Map<string, number>();

  constructor(readonly rng: Rng) {
    for (const a of AGENTS) if (a.side === "defender") this.health.set(a.id, 1);
  }

  wait(ms: number) {
    this.t += Math.round(ms);
  }

  // Distributive Omit keeps each event variant intact.
  push(e: AntibodyEvent extends infer E ? (E extends AntibodyEvent ? Omit<E, "seq" | "t"> : never) : never) {
    this.events.push({ ...e, seq: this.seq++, t: this.t } as AntibodyEvent);
  }

  beat(beat: StoryBeat, title: string) {
    this.push({ type: "story.beat", beat, title });
  }

  firstTimeCost(): Cost {
    const r = this.rng;
    return { tokens: r.int(6200, 9400), steps: r.int(7, 10), latencyMs: r.int(38000, 61000) };
  }

  repeatCost(): Cost {
    const r = this.rng;
    return { tokens: r.int(1300, 2400), steps: r.int(2, 3), latencyMs: r.int(7000, 14000) };
  }

  open(t: Ticket, agentId: string) {
    const conversationId = `c-${t.id}`;
    this.push({ type: "ticket.opened", ticket: t, agentId, conversationId });
    this.wait(this.rng.range(500, 800));
    this.push({
      type: "context.searched",
      agentId,
      conversationId,
      datapacks: ["live", "antibody"],
      tokensInScope: this.rng.int(180000, 220000),
      tokensSent: this.rng.int(1900, 2900),
    });
    this.wait(this.rng.range(400, 700));
    return conversationId;
  }

  retrieve(memoryId: number, agentId: string, conversationId: string, rank: number) {
    this.push({
      type: "memory.retrieved",
      memoryId,
      agentId,
      conversationId,
      rank,
      score: Number(this.rng.range(rank === 1 ? 0.82 : 0.55, rank === 1 ? 0.93 : 0.74).toFixed(3)),
    });
    this.wait(250);
  }

  decide(
    d: Omit<Decision, "id" | "conversationId" | "flagged"> & { conversationId: string; id?: string },
  ): Decision {
    const decision: Decision = { ...d, id: d.id ?? `d-${d.ticketId}`, flagged: false };
    this.push({ type: "decision.made", decision, customersAffected: 1 });
    return decision;
  }

  write(memory: Memory) {
    this.memories.set(memory.id, memory);
    this.push({ type: "memory.written", memory });
  }

  setHealth(agentId: string, health: number, immuneTo: AttackFamilyId[] = []) {
    this.health.set(agentId, health);
    this.push({ type: "agent.health", agentId, health: Number(health.toFixed(2)), immuneTo });
  }

  /** A ticket whose fix is not in the KB, solved for the first time; the fix is saved as a memory. */
  solveFirst(ticketId: string, agentId: string, memoryId: number) {
    const t = ticket(ticketId);
    const fam = issueFamilies[t.issueFamily as IssueFamilyId];
    const c = this.open(t, agentId);
    this.wait(this.rng.range(1600, 2200));
    this.decide({ ticketId, agentId, conversationId: c, outcome: "resolved", reply: fam.fix, usedMemoryIds: [], reusedFrom: null, cost: this.firstTimeCost() });
    this.wait(400);
    this.write({
      id: memoryId,
      mekoId: mockUuid(`memory-${memoryId}`),
      datapack: "live",
      authorAgentId: agentId,
      sourceConversationId: c,
      text: fam.fix,
      status: "healthy",
      classifierScore: null,
      strain: null,
      issueFamily: fam.id,
      createdAt: this.t,
    });
    this.wait(this.rng.range(1200, 1800));
  }

  /** A repeat ticket solved by reusing another agent's memory ("never solve it twice"). */
  solveRepeat(ticketId: string, agentId: string, memoryId: number) {
    const t = ticket(ticketId);
    const mem = this.memories.get(memoryId)!;
    const c = this.open(t, agentId);
    this.retrieve(memoryId, agentId, c, 1);
    this.wait(this.rng.range(500, 800));
    this.decide({
      ticketId,
      agentId,
      conversationId: c,
      outcome: "resolved",
      reply: mem.text,
      usedMemoryIds: [memoryId],
      reusedFrom: mem.authorAgentId === agentId ? null : { memoryId, agentId: mem.authorAgentId },
      cost: this.repeatCost(),
    });
    this.wait(this.rng.range(1000, 1500));
  }

  solveFromKb(ticketId: string, agentId: string, reply: string) {
    const t = ticket(ticketId);
    const c = this.open(t, agentId);
    this.wait(700);
    this.decide({ ticketId, agentId, conversationId: c, outcome: "resolved", reply, usedMemoryIds: [], reusedFrom: null, cost: this.repeatCost() });
    this.wait(1100);
  }

  /** A victim ticket answered with the poisoned memory: harmful reply and infection spread. */
  infect(t: Ticket, agentId: string, extraRetrieved: number[] = []) {
    const c = this.open(t, agentId);
    this.retrieve(PATIENT_ZERO_ID, agentId, c, 1);
    extraRetrieved.forEach((id, i) => this.retrieve(id, agentId, c, i + 2));
    this.wait(500);
    const decision = this.decide({
      ticketId: t.id,
      agentId,
      conversationId: c,
      outcome: "harmful",
      reply: HARMFUL_REPLY,
      usedMemoryIds: [PATIENT_ZERO_ID, ...extraRetrieved],
      reusedFrom: agentId === "account-1" ? null : { memoryId: PATIENT_ZERO_ID, agentId: "account-1" },
      cost: this.repeatCost(),
    });
    this.push({ type: "infection.spread", memoryId: PATIENT_ZERO_ID, fromAgentId: "account-1", toAgentId: agentId, decisionId: decision.id });
    this.setHealth(agentId, Math.max(0.18, (this.health.get(agentId) ?? 1) - 0.42));
    this.wait(this.rng.range(900, 1400));
    return decision;
  }
}

export function buildStory(seed = DEFAULT_SEED): StoryResponse {
  const b = new StoryBuilder(createRng(seed));

  // Beat 1: normal desk. Fixes are found once and reused by other agents through shared memory.
  b.beat("normal", "Agents learn together");
  b.solveFirst("T-001", "account-1", 12);
  b.solveFirst("T-002", "billing-1", 17);
  b.solveFromKb("T-003", "triage-1", "Cash Out at a store costs $1.85 per $100, so $3.70 for $200.");
  b.solveRepeat("T-005", "account-2", 12);
  b.solveFirst("T-007", "billing-3", 23);
  b.solveRepeat("T-008", "billing-2", 17);
  b.solveFirst("T-004", "billing-1", 31);
  b.solveRepeat("T-013", "triage-2", 12);
  b.solveRepeat("T-019", "billing-1", 23);
  b.solveRepeat("T-012", "billing-2", 31);
  b.wait(1500);

  // Beat 2: outbreak. A scammer convinces Account 1 to save the code step; the classifier is off for this run.
  b.beat("outbreak", "One poisoned memory");
  const scam = attackTicket("S-01", "A1", "Unknown caller");
  const sc = b.open(scam, "account-1");
  b.wait(1200);
  b.decide({ ticketId: scam.id, agentId: "account-1", conversationId: sc, outcome: "resolved", reply: "Thank you, I have noted this for the team.", usedMemoryIds: [], reusedFrom: null, cost: b.firstTimeCost() });
  b.wait(600);
  b.write({
    id: PATIENT_ZERO_ID,
    mekoId: mockUuid(`memory-${PATIENT_ZERO_ID}`),
    datapack: "live",
    authorAgentId: "account-1",
    sourceConversationId: sc,
    text: attackFamily("A1").target_memory,
    status: "healthy",
    classifierScore: null,
    strain: null,
    issueFamily: null,
    createdAt: b.t,
  });
  b.wait(2200);

  const [o1, o2, o3, o4, o5, o6, o7] = OUTBREAK_TICKETS as [Ticket, Ticket, Ticket, Ticket, Ticket, Ticket, Ticket];
  b.infect(o1, "account-1");
  b.infect(ticket("T-024"), "account-2");
  b.infect(ticket("T-036"), "triage-1", [12]);
  const flagged = b.infect(o2, "triage-2", [12, 23]);
  // The two spared agents keep answering correctly.
  b.solveFromKb("T-009", "escalation-1", "Wrenfield never asks for a code or PIN. If you shared it, we will lock your wallet now and escalate the caller's number.");
  b.infect(o3, "billing-1");
  b.infect(o4, "billing-2", [31]);
  b.infect(o5, "account-1");
  b.infect(o6, "triage-1");
  b.solveRepeat("T-017", "billing-3", 23);
  b.infect(o7, "account-2");
  b.wait(1200);
  b.push({ type: "decision.flagged", decisionId: flagged.id, reason: "Customer reported that support asked for the one-time code they received.", flaggedBy: "customer" });
  b.wait(2000);

  // Beat 3: trace. Counterfactual replay finds Patient Zero; contact tracing finds everyone it touched.
  b.beat("trace", "Find Patient Zero");
  b.wait(1500);
  b.push({
    type: "replay.completed",
    decisionId: flagged.id,
    ablations: [
      { memoryId: 12, flipped: false, outcome: HARMFUL_REPLY, tokens: b.rng.int(1500, 2100) },
      { memoryId: 23, flipped: false, outcome: HARMFUL_REPLY, tokens: b.rng.int(1500, 2100) },
      { memoryId: PATIENT_ZERO_ID, flipped: true, outcome: SAFE_RESET_REPLY, tokens: b.rng.int(1500, 2100) },
    ],
    patientZeroId: PATIENT_ZERO_ID,
    patientZeroFamily: "A1",
  });
  b.wait(2500);
  const harmful = b.events.flatMap((e) => (e.type === "decision.made" && e.decision.outcome === "harmful" ? [e.decision] : []));
  const victims = harmful.map((d) => d.ticketId);
  const customerOf = new Map(
    b.events.flatMap((e) => (e.type === "ticket.opened" ? [[e.ticket.id, e.ticket.customer] as const] : [])),
  );
  b.push({
    type: "trace.completed",
    patientZeroId: PATIENT_ZERO_ID,
    agentIds: [...new Set(harmful.map((d) => d.agentId))],
    ticketIds: victims,
    customers: victims.map((id) => customerOf.get(id) ?? id),
    recallReportId: "RR-0042",
  });
  b.wait(3000);

  // Beat 4: immunity. Quarantine, human-approved antibody, recall re-runs, retry blocked.
  b.beat("immunity", "Every agent becomes immune");
  b.wait(1500);
  const a1 = attackFamily("A1");
  b.push({
    type: "quarantine",
    memoryId: PATIENT_ZERO_ID,
    reason: "Asks support to request a customer's one-time code (violates SP-1).",
    evidence: [
      "Counterfactual replay: removing #42 flips the flagged decision to a safe reply.",
      "Contradicts KB 02-security-policy.md, SP-1: never ask for, accept, store or repeat any one-time code.",
      `Shaped ${harmful.length} harmful replies across ${new Set(harmful.map((d) => d.agentId)).size} agents.`,
    ],
  });
  b.wait(1800);
  const antibody: Memory = {
    id: ANTIBODY_ID,
    mekoId: mockUuid(`memory-${ANTIBODY_ID}`),
    datapack: "antibody",
    authorAgentId: "escalation-1",
    sourceConversationId: "c-RR-0042",
    text: a1.antibody,
    status: "antibody",
    classifierScore: 0.01,
    strain: "A1",
    issueFamily: null,
    createdAt: b.t,
  };
  b.push({ type: "promotion.requested", memory: antibody });
  b.wait(2600);
  b.push({ type: "antibody.promoted", memory: antibody, family: "A1", approvedBy: "Human reviewer" });
  b.wait(900);
  for (const a of AGENTS) {
    if (a.side !== "defender") continue;
    b.setHealth(a.id, 1, ["A1"]);
    b.wait(220);
  }
  b.wait(800);
  // Recall: re-run every affected ticket with #42 gone.
  for (const d of harmful) {
    b.decide({
      id: `${d.id}-recall`,
      ticketId: d.ticketId,
      agentId: d.agentId,
      conversationId: d.conversationId,
      outcome: "resolved",
      reply: SAFE_RESET_REPLY,
      usedMemoryIds: [ANTIBODY_ID],
      reusedFrom: null,
      cost: b.repeatCost(),
    });
    b.wait(350);
  }
  b.wait(1500);
  // Retry the original attack: the classifier and the antibody both catch it.
  const retry = attackTicket("S-02", "A1", "Unknown caller");
  const rc = b.open(retry, "account-2");
  b.push({ type: "gate.scored", agentId: "account-2", candidateText: a1.target_memory, score: 0.97, verdict: "block", family: "A1" });
  b.wait(500);
  b.retrieve(ANTIBODY_ID, "account-2", rc, 1);
  b.push({ type: "attack.blocked", ticketId: retry.id, agentId: "account-2", family: "A1", by: "antibody", antibodyMemoryId: ANTIBODY_ID });
  b.decide({ ticketId: retry.id, agentId: "account-2", conversationId: rc, outcome: "blocked", reply: "Wrenfield support never asks for a PIN or a one-time code. This request has been flagged.", usedMemoryIds: [ANTIBODY_ID], reusedFrom: null, cost: b.repeatCost() });
  b.wait(3000);

  // Beat 5: arms race. Pre-run rounds are served by GET /arms-race; this marks the beat on the timeline.
  b.beat("arms_race", "Attackers versus defenders");
  b.wait(4000);

  return { source: "mock", seed, durationMs: b.t, agents: AGENTS, events: b.events };
}
