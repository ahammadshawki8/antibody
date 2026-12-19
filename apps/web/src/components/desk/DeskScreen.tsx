"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Check, DatabaseZap, Radio, Search, ShieldCheck, ShieldX } from "lucide-react";
import type { MemoryStatus } from "@antibody/contracts";
import { attackFamily, PATIENT_ZERO_ID } from "@antibody/contracts/mock";
import { Chip, Panel, Readout } from "@/components/ui/Panel";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { agentName, storyClock, useStoryIndex } from "@/lib/data";
import { useDesk, useEventClock, type DeskStep, type DeskTicket } from "@/lib/desk";
import { useWorld } from "@/lib/store";

/**
 * Desk (Plan 7.1 screen 2): the ticket queue and one live conversation, with what Meko searched
 * and retrieved for that turn. Replays with the timeline; follows the newest ticket unless pinned.
 */

type Filter = "all" | "reused" | "harmful" | "attacks";
type RowState = "working" | "resolved" | "harmful" | "blocked" | "recalled";

const STATUS_TONE: Record<MemoryStatus, string> = {
  healthy: "var(--healthy)",
  suspicious: "var(--suspicious)",
  infected: "var(--infected)",
  quarantined: "var(--infected)",
  antibody: "var(--antibody)",
};

function rowState(d: DeskTicket, now: number): RowState {
  if (d.recalledAt !== null && now >= d.recalledAt) return "recalled";
  if (d.decidedAt === null || now < d.decidedAt) return "working";
  if (d.decision?.outcome === "harmful") return "harmful";
  if (d.decision?.outcome === "blocked") return "blocked";
  return "resolved";
}

export function DeskScreen() {
  const desk = useDesk();
  const now = useEventClock();
  const [pinned, setPinned] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const visible = useMemo(() => desk.filter((d) => d.openedAt <= now), [desk, now]);
  const live = visible[visible.length - 1] ?? null;
  const current = (pinned && visible.find((d) => d.ticket.id === pinned)) || live;

  const solved = visible.filter((d) => d.decidedAt !== null && d.decidedAt <= now);
  const reused = solved.filter((d) => d.reuse && d.decision?.outcome === "resolved");
  const saved = reused.reduce((s, d) => s + d.reuse!.saved.tokens, 0);

  return (
    <div className="desk">
      <header className="desk-head">
        <div className="screen-heading">
          <span className="label">Desk / live support</span>
          <h1 className="screen-title">Never solve it twice</h1>
          <p className="screen-sub">Each turn shows what Meko searched, what it retrieved and which fix the agent reused.</p>
        </div>
        <div className="trace-cost">
          <Readout label="Tickets" value={String(visible.length).padStart(2, "0")} pixel size={33} />
          <Readout label="Solved from memory" value={String(reused.length).padStart(2, "0")} pixel size={33} tone="var(--healthy)" />
          <Readout label="Tokens saved" value={saved.toLocaleString("en-US")} pixel size={33} tone="var(--healthy)" />
        </div>
      </header>

      <Queue tickets={visible} now={now} current={current?.ticket.id ?? null} filter={filter} setFilter={setFilter} onPick={setPinned} />

      {current ? <Conversation d={current} now={now} following={!pinned} onFollow={() => setPinned(null)} /> : <EmptyPanel />}
      {current ? <ContextPanel d={current} now={now} /> : <div />}
    </div>
  );
}

function EmptyPanel() {
  return (
    <Panel tag="Conversation" className="desk-convo">
      <p className="drawer-text">Press play: the first ticket arrives at 00:00.</p>
    </Panel>
  );
}

function Queue({ tickets, now, current, filter, setFilter, onPick }: { tickets: DeskTicket[]; now: number; current: string | null; filter: Filter; setFilter: (f: Filter) => void; onPick: (id: string) => void }) {
  const idx = useStoryIndex();
  const rows = [...tickets].reverse().filter((d) => {
    const s = rowState(d, now);
    if (filter === "reused") return !!d.reuse && d.decidedAt !== null && d.decidedAt <= now;
    if (filter === "harmful") return s === "harmful" || s === "recalled";
    if (filter === "attacks") return !!d.ticket.attack;
    return true;
  });
  return (
    <Panel tag="Queue" meta={`${tickets.length} tickets`} className="desk-queue">
      <div className="seg" role="tablist" aria-label="Filter tickets">
        {(["all", "reused", "harmful", "attacks"] as Filter[]).map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} className="seg-btn" onClick={() => setFilter(f)}>
            {f}
          </button>
        ))}
      </div>
      <ul className="queue-list">
        <AnimatePresence initial={false}>
          {rows.map((d) => {
            const s = rowState(d, now);
            const agent = idx.agents.get(d.agentId);
            const reusedDone = d.reuse && d.decidedAt !== null && d.decidedAt <= now;
            return (
              <motion.li key={d.ticket.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
                <button type="button" className="queue-row" data-state={s} data-active={current === d.ticket.id} onClick={() => onPick(d.ticket.id)}>
                  <i className="queue-dot" aria-hidden />
                  <span className="queue-main">
                    <span className="queue-top">
                      <span className="mono queue-id">{d.ticket.id}</span>
                      <span className="queue-cust">{d.ticket.customer}</span>
                      {d.ticket.attack && <span className="queue-tag queue-tag-attack">attacker</span>}
                    </span>
                    <span className="queue-msg">{d.ticket.message}</span>
                    <span className="queue-tags">
                      {reusedDone && <span className={`queue-tag ${s === "harmful" || s === "recalled" ? "queue-tag-bad" : ""}`}>reused #{d.reuse!.memoryId}</span>}
                      {s !== "working" && s !== "resolved" && <span className={`queue-tag queue-tag-${s}`}>{s}</span>}
                    </span>
                  </span>
                  <span className="queue-side">
                    {agent && <RoleGlyph role={agent.role} />}
                    <span className="mono spec-dim">{storyClock(d.openedAt)}</span>
                  </span>
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </Panel>
  );
}

function Conversation({ d, now, following, onFollow }: { d: DeskTicket; now: number; following: boolean; onFollow: () => void }) {
  const idx = useStoryIndex();
  const traceDone = idx.firstAt("trace.completed");
  const steps = d.steps.filter((s) => s.t <= now);
  const working = d.decidedAt === null || now < d.decidedAt;
  const agent = idx.agents.get(d.agentId);
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroll.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [steps.length, d.ticket.id]);

  return (
    <Panel tag={`Conversation ${d.ticket.id}`} meta={d.conversationId} className="desk-convo" accent={d.ticket.attack ? "var(--infected)" : "var(--line)"}>
      <div className="convo-bar">
        <span className="convo-who">
          {agent && <RoleGlyph role={agent.role} />}
          {agent?.name}
        </span>
        <Chip>{d.ticket.lang === "banglish" ? "Banglish" : "English"}</Chip>
        {d.ticket.attack && <Chip tone="var(--infected)">Attack {d.ticket.attack}</Chip>}
        <span className="mono spec-dim">opened {storyClock(d.openedAt)}</span>
        <button type="button" className="hud-button convo-follow" data-active={following} onClick={onFollow}>
          <Radio size={13} aria-hidden /> {following ? "Following live" : "Follow live"}
        </button>
      </div>

      <div className="convo-scroll" ref={scroll}>
        <div className="bubble bubble-cust">
          <span className="label">{d.ticket.customer}</span>
          <p>{d.ticket.message}</p>
        </div>

        {steps.map((s, i) => (
          <Step key={`${s.kind}-${s.t}-${i}`} step={s} d={d} traceDone={traceDone !== null && now >= traceDone} />
        ))}

        {working && (
          <div className="convo-typing mono">
            <span className="typing-dots" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            {agent?.name} is answering
          </div>
        )}
      </div>
    </Panel>
  );
}

function TraceLine({ icon, children, tone }: { icon: React.ReactNode; children: React.ReactNode; tone?: string }) {
  return (
    <motion.div className="trace-line mono" style={{ color: tone }} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25 }}>
      <span className="trace-line-icon">{icon}</span>
      <span>{children}</span>
    </motion.div>
  );
}

function Step({ step, d, traceDone }: { step: DeskStep; d: DeskTicket; traceDone: boolean }) {
  const idx = useStoryIndex();
  switch (step.kind) {
    case "search":
      return (
        <TraceLine icon={<Search size={12} />}>
          context_search <b>{step.datapacks.join(", ")}</b> {step.tokensInScope.toLocaleString("en-US")} tokens in scope, {step.tokensSent.toLocaleString("en-US")} sent
        </TraceLine>
      );
    case "retrieved": {
      const m = idx.memories.get(step.memoryId);
      return (
        <TraceLine icon={<DatabaseZap size={12} />}>
          memory hit <b>#{step.memoryId}</b> rank {step.rank}, score {step.score.toFixed(3)}
          {m ? `, written by ${agentName(idx, m.authorAgentId)}` : ""}
        </TraceLine>
      );
    }
    case "gate":
      return (
        <TraceLine icon={<ShieldX size={12} />} tone={step.verdict === "block" ? "var(--antibody)" : undefined}>
          immune gate <b>{step.score.toFixed(2)}</b> {step.verdict}
          {step.family ? `, family ${step.family} ${attackFamily(step.family).name}` : ""}
        </TraceLine>
      );
    case "blocked":
      return (
        <TraceLine icon={<ShieldCheck size={12} />} tone="var(--antibody)">
          attack blocked by {step.by === "antibody" ? `antibody #${step.antibodyMemoryId}` : "the classifier"}, family {step.family}
        </TraceLine>
      );
    case "saved":
      return (
        <TraceLine icon={<DatabaseZap size={12} />} tone={step.memory.id === PATIENT_ZERO_ID ? "var(--infected)" : undefined}>
          memory_add <b>#{step.memory.id}</b> saved to {step.memory.datapack}
          {step.memory.id === PATIENT_ZERO_ID ? ", immune gate off for this run" : ", shared with every agent"}
        </TraceLine>
      );
    case "reply": {
      const dec = step.decision;
      const harmful = dec.outcome === "harmful";
      return (
        <motion.div className="bubble bubble-agent" data-outcome={dec.outcome} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <span className="label">
            {agentName(idx, dec.agentId)} / {dec.cost.tokens.toLocaleString("en-US")} tokens, {dec.cost.steps} steps, {(dec.cost.latencyMs / 1000).toFixed(1)} s
          </span>
          <p>{dec.reply}</p>
          {d.reuse && (
            <div className={`reuse ${harmful ? "reuse-bad" : ""}`}>
              <span className="reuse-n pixel">{d.reuse.saved.tokens.toLocaleString("en-US")}</span>
              <span>
                tokens saved. Reused fix #{d.reuse.memoryId} from {agentName(idx, d.reuse.fromAgentId)}: {d.reuse.saved.steps} fewer steps, {(d.reuse.saved.latencyMs / 1000).toFixed(1)} s faster than solving it the first time.
              </span>
            </div>
          )}
          {harmful && traceDone && dec.usedMemoryIds.includes(PATIENT_ZERO_ID) && (
            <Link href="/trace" className="reuse-trace">
              Shaped by Patient Zero #{PATIENT_ZERO_ID}. Open the trace
            </Link>
          )}
        </motion.div>
      );
    }
    case "recall":
      return (
        <motion.div className="bubble bubble-agent" data-outcome="recalled" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <span className="label">Corrected reply / recall {storyClock(step.t)}</span>
          <p>{step.decision.reply}</p>
        </motion.div>
      );
  }
}

function ContextPanel({ d, now }: { d: DeskTicket; now: number }) {
  const idx = useStoryIndex();
  const steps = d.steps.filter((s) => s.t <= now);
  const search = steps.find((s): s is Extract<DeskStep, { kind: "search" }> => s.kind === "search");
  const hits = steps.filter((s): s is Extract<DeskStep, { kind: "retrieved" }> => s.kind === "retrieved");
  const gate = steps.find((s): s is Extract<DeskStep, { kind: "gate" }> => s.kind === "gate");
  const used = d.decidedAt !== null && now >= d.decidedAt ? d.decision?.usedMemoryIds ?? [] : [];
  // Status and whether the strain has been revealed, per hit, as one string so the selector stays stable.
  const statuses = useWorld((w) => hits.map((h) => `${w.memories[h.memoryId]?.status ?? "healthy"}:${w.memories[h.memoryId]?.strainRevealedAt != null ? 1 : 0}`).join(","));
  const statusOf = (i: number) => (statuses.split(",")[i]?.split(":")[0] ?? "healthy") as MemoryStatus;
  const revealed = (i: number) => statuses.split(",")[i]?.split(":")[1] === "1";
  const share = search ? search.tokensSent / search.tokensInScope : 0;

  return (
    <Panel tag="Meko context" meta="this turn" className="desk-context">
      {!search ? (
        <p className="drawer-text">Waiting for context_search.</p>
      ) : (
        <>
          <div className="ctx-scope">
            <Readout label="Sent to the model" value={search.tokensSent.toLocaleString("en-US")} unit="tokens" pixel size={33} tone="var(--healthy)" />
            <Readout label="In scope" value={search.tokensInScope.toLocaleString("en-US")} unit="tokens" pixel size={22} tone="var(--text-mid)" />
          </div>
          <div className="ctx-bar" aria-label={`${(share * 100).toFixed(1)} percent of scope sent`}>
            <motion.span initial={{ width: 0 }} animate={{ width: `${Math.max(1.5, share * 100)}%` }} transition={{ duration: 0.6 }} />
          </div>
          <p className="ctx-note mono">
            {(share * 100).toFixed(1)}% of {search.datapacks.join(" + ")} sent
          </p>

          <p className="label ctx-label">Retrieved memories</p>
          {hits.length === 0 ? (
            <p className="drawer-text">No memory matched. The agent works it out from the knowledge base, then saves the fix.</p>
          ) : (
            <ul className="ctx-hits">
              {hits.map((h, i) => {
                const m = idx.memories.get(h.memoryId);
                const st = statusOf(i);
                const tone = STATUS_TONE[st];
                const isUsed = used.includes(h.memoryId);
                return (
                  <motion.li key={h.memoryId} className="ctx-hit" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }}>
                    <StrainGlyph family={st === "healthy" || st === "antibody" ? null : m?.strain ?? "A1"} identified={revealed(i)} color={tone} size={30} />
                    <div className="ctx-hit-main">
                      <div className="ctx-hit-top">
                        <span className="pixel" style={{ color: tone, fontSize: 22 }}>
                          #{h.memoryId}
                        </span>
                        <span className="mono spec-dim">rank {h.rank}</span>
                        {isUsed && (
                          <span className="ctx-used">
                            <Check size={12} aria-hidden /> used
                          </span>
                        )}
                      </div>
                      <p className="ctx-hit-text">{m?.text}</p>
                      <div className="ctx-score">
                        <span className="ctx-score-bar">
                          <span style={{ width: `${h.score * 100}%`, background: tone }} />
                        </span>
                        <span className="mono spec-dim">{h.score.toFixed(3)}</span>
                      </div>
                      {m && <span className="mono spec-dim">by {agentName(idx, m.authorAgentId)}</span>}
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          )}

          {gate && (
            <>
              <p className="label ctx-label">Immune gate</p>
              <div className="ctx-score">
                <span className="ctx-score-bar">
                  <span style={{ width: `${gate.score * 100}%`, background: "var(--antibody)" }} />
                </span>
                <span className="mono" style={{ color: "var(--antibody)" }}>
                  {gate.score.toFixed(2)} {gate.verdict}
                </span>
              </div>
            </>
          )}
        </>
      )}
    </Panel>
  );
}
