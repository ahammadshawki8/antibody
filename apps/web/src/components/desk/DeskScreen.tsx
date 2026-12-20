"use client";

import { count } from "@/lib/plural";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ArrowUpRight, Check, DatabaseZap, Radio, Search, ShieldCheck, ShieldX } from "lucide-react";
import type { IssueFamilyId, MemoryStatus } from "@antibody/contracts";
import { attackFamily, PATIENT_ZERO_ID } from "@antibody/contracts/mock";
import { Chip, Panel, Readout } from "@/components/ui/Panel";
import { Scramble } from "@/components/ui/Scramble";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { agentName, storyClock, useStoryIndex } from "@/lib/data";
import { useDesk, useEventClock, type DeskStep, type DeskTicket } from "@/lib/desk";
import { usePlayback, useWorld } from "@/lib/store";
import { useShift } from "@/lib/shift";
import { MekoCall } from "@/components/ui/MekoCall";
import { Count } from "@/components/ui/Count";
import { Race } from "./Race";
import { linkProps as memProps, useMemFocusState, type MemFocus as Focus } from "@/lib/memFocus";

/**
 * Desk (Plan 7.1 screen 2): the ticket queue and one live conversation, with what Meko searched
 * and retrieved for that turn. Replays with the timeline; follows the newest ticket unless pinned.
 * Pointing at a memory anywhere (a trace step, a reuse note, a retrieved card) lights it up in all
 * three places and in the Hive behind.
 */

type Filter = "all" | "reused" | "harmful" | "attacks";
type RowState = "working" | "resolved" | "harmful" | "blocked" | "recalled";

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "reused", label: "Reused" },
  { id: "harmful", label: "Harmful" },
  { id: "attacks", label: "Attacks" },
];

const STATUS_TONE: Record<MemoryStatus, string> = {
  healthy: "var(--healthy)",
  suspicious: "var(--suspicious)",
  infected: "var(--infected)",
  quarantined: "var(--infected)",
  antibody: "var(--antibody)",
};

const STATE_LABEL: Partial<Record<RowState, string>> = { harmful: "Harmful", blocked: "Blocked", recalled: "Recalled" };

const n = (v: number) => v.toLocaleString("en-US");

function rowState(d: DeskTicket, now: number): RowState {
  if (d.recalledAt !== null && now >= d.recalledAt) return "recalled";
  if (d.decidedAt === null || now < d.decidedAt) return "working";
  if (d.decision?.outcome === "harmful") return "harmful";
  if (d.decision?.outcome === "blocked") return "blocked";
  return "resolved";
}

function inFilter(d: DeskTicket, f: Filter, now: number) {
  const s = rowState(d, now);
  if (f === "reused") return !!d.reuse && d.decision?.outcome === "resolved" && d.decidedAt !== null && d.decidedAt <= now;
  if (f === "harmful") return s === "harmful" || s === "recalled";
  if (f === "attacks") return !!d.ticket.attack;
  return true;
}

export function DeskScreen() {
  const desk = useDesk();
  const now = useEventClock();
  // Someone may have sent the judge here for one ticket (a customer in the Hive, a memory's source).
  const [pinned, setPinned] = useState<string | null>(() => useShift.getState().deskTicket);
  useEffect(() => useShift.setState({ deskTicket: null }), []);
  const [racing, setRacing] = useState(false);
  const [family, setFamily] = useState<IssueFamilyId | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const focus = useMemFocusState();

  const visible = useMemo(() => desk.filter((d) => d.openedAt <= now), [desk, now]);
  const live = visible[visible.length - 1] ?? null;
  const current = (pinned && visible.find((d) => d.ticket.id === pinned)) || live;

  const solved = visible.filter((d) => d.decidedAt !== null && d.decidedAt <= now);
  const reused = solved.filter((d) => d.reuse && d.decision?.outcome === "resolved");
  const saved = reused.reduce((s, d) => s + d.reuse!.saved.tokens, 0);

  return (
    <div className="desk">
      <header className="desk-head" data-racing={racing}>
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble text="Never solve it twice" />
            <LiveMeter />
          </h1>
          <p className="screen-sub">{racing ? "The same problem, answered twice. Once from scratch, once from shared memory." : "Pick any ticket to see what the agent searched, what it recalled and whose fix it reused."}</p>
        </div>
        <div className="seg desk-mode" role="tablist" aria-label="Desk view">
          <button type="button" role="tab" className="seg-btn" aria-selected={!racing} onClick={() => setRacing(false)}>
            Live tickets
          </button>
          <button type="button" role="tab" className="seg-btn" aria-selected={racing} onClick={() => setRacing(true)}>
            First time vs repeat
          </button>
        </div>
        <div className="trace-cost">
          <Readout label="Tickets" value={<Count value={visible.length} pad={2} />} pixel size={33} />
          <Readout label="Solved from memory" value={<Count value={reused.length} pad={2} />} pixel size={33} tone="var(--healthy)" />
          <Readout label="Tokens saved" value={<Count value={saved} />} pixel size={33} tone="var(--healthy)" />
        </div>
      </header>

      {racing ? (
        <Race family={family} onFamily={setFamily} />
      ) : (
        <>
          <Queue tickets={visible} now={now} current={current?.ticket.id ?? null} filter={filter} setFilter={setFilter} onPick={setPinned} />
          {current ? (
            <Conversation
              d={current}
              now={now}
              following={!pinned}
              onFollow={() => setPinned(null)}
              onRace={(id) => {
                setFamily(id);
                setRacing(true);
              }}
              focus={focus}
            />
          ) : (
            <EmptyPanel />
          )}
          {current ? <ContextPanel d={current} now={now} focus={focus} /> : <div />}
        </>
      )}
    </div>
  );
}

/** On-air meter: a small equaliser that moves while the story plays, like a switchboard line. */
function LiveMeter() {
  const playing = usePlayback((s) => s.playing && s.speed > 0);
  return (
    <span className="live-meter" data-on={playing} role="status" aria-label={playing ? "Live" : "Paused"}>
      <i className="live-dot" aria-hidden />
      <span className="live-bars" aria-hidden>
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      {playing ? "Live" : "Paused"}
    </span>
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
  const list = useRef<HTMLUListElement>(null);
  const rows = [...tickets].reverse().filter((d) => inFilter(d, filter, now));
  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, tickets.filter((d) => inFilter(d, f.id, now)).length])) as Record<Filter, number>;

  // Arrow keys walk the queue and open each ticket, like a mail client.
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = rows.findIndex((d) => d.ticket.id === current);
    const next = rows[Math.max(0, Math.min(rows.length - 1, (i < 0 ? -1 : i) + (e.key === "ArrowDown" ? 1 : -1)))];
    if (!next) return;
    onPick(next.ticket.id);
    list.current?.querySelector<HTMLButtonElement>(`[data-id="${next.ticket.id}"]`)?.focus();
  };

  return (
    <Panel tag="Queue" meta={count(tickets.length, "ticket")} className="desk-queue">
      <div className="seg" role="tablist" aria-label="Filter tickets">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className="seg-btn" onClick={() => setFilter(f.id)}>
            {f.label}
            <span className="seg-n">{counts[f.id]}</span>
          </button>
        ))}
      </div>
      <ul className="queue-list" ref={list} onKeyDown={onKey} aria-label="Tickets, newest first. Arrow keys move between them.">
        <AnimatePresence initial={false}>
          {rows.map((d) => {
            const s = rowState(d, now);
            const agent = idx.agents.get(d.agentId);
            const reusedDone = inFilter(d, "reused", now);
            return (
              <motion.li key={d.ticket.id} layout="position" initial={{ opacity: 0, y: -10, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
                <button type="button" className="queue-row" data-id={d.ticket.id} data-state={s} data-active={current === d.ticket.id} onClick={() => onPick(d.ticket.id)}>
                  <i className="queue-dot" aria-hidden />
                  <span className="queue-main">
                    <span className="queue-top">
                      <span className="queue-cust">{d.ticket.customer}</span>
                      <span className="mono queue-time">{storyClock(d.openedAt)}</span>
                    </span>
                    <span className="queue-msg">{d.ticket.message}</span>
                    <span className="queue-meta">
                      <span className="mono queue-id">{d.ticket.id}</span>
                      {agent && (
                        <span className="queue-agent">
                          <RoleGlyph role={agent.role} />
                          {agent.name}
                        </span>
                      )}
                      {d.ticket.attack && <Tag tone="bad">Attacker</Tag>}
                      {reusedDone && <Tag tone="good">Reused #{d.reuse!.memoryId}</Tag>}
                      {STATE_LABEL[s] && <Tag tone={s === "harmful" ? "bad" : "gold"}>{STATE_LABEL[s]}</Tag>}
                    </span>
                  </span>
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
        {rows.length === 0 && <li className="queue-empty">No {filter} tickets yet at {storyClock(now)}.</li>}
      </ul>
    </Panel>
  );
}

function Tag({ tone, children }: { tone: "good" | "bad" | "gold"; children: ReactNode }) {
  return (
    <span className="queue-tag" data-tone={tone}>
      {children}
    </span>
  );
}

type Group = { kind: "trace"; key: string; steps: DeskStep[] } | { kind: "msg"; key: string; step: DeskStep };

function Conversation({ d, now, following, onFollow, onRace, focus }: { d: DeskTicket; now: number; following: boolean; onFollow: () => void; onRace: (family: IssueFamilyId) => void; focus: Focus }) {
  const idx = useStoryIndex();
  const steps = d.steps.filter((s) => s.t <= now);
  const working = d.decidedAt === null || now < d.decidedAt;
  const agent = idx.agents.get(d.agentId);
  const scroll = useRef<HTMLDivElement>(null);

  // Consecutive Meko steps read as one trace block between the messages.
  const groups: Group[] = [];
  steps.forEach((s, i) => {
    const key = `${s.kind}-${s.t}-${i}`;
    if (s.kind === "reply" || s.kind === "recall") {
      groups.push({ kind: "msg", key, step: s });
      return;
    }
    const last = groups[groups.length - 1];
    if (last?.kind === "trace") last.steps.push(s);
    else groups.push({ kind: "trace", key, steps: [s] });
  });

  useEffect(() => {
    const el = scroll.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [steps.length, d.ticket.id]);

  return (
    <Panel tag={`Conversation ${d.ticket.id}`} meta={d.conversationId} className="desk-convo" accent={d.ticket.attack ? "var(--infected)" : "var(--panel-edge)"}>
      <div className="convo-bar">
        {agent && (
          <span className="convo-glyph">
            <RoleGlyph role={agent.role} />
          </span>
        )}
        <span className="convo-who">
          <span className="convo-name">{agent?.name}</span>
          <span className="convo-sub">
            with {d.ticket.customer}, opened <span className="mono">{storyClock(d.openedAt)}</span>
          </span>
        </span>
        <span className="convo-chips">
          <Chip>{d.ticket.lang === "banglish" ? "Banglish" : "English"}</Chip>
          {d.ticket.attack && <Chip tone="var(--infected)">Attack {d.ticket.attack}</Chip>}
        </span>
        <button type="button" className="hud-button convo-follow" data-active={following} onClick={onFollow} aria-pressed={following}>
          {following ? <i className="live-dot" aria-hidden /> : <Radio size={13} aria-hidden />}
          {following ? "Following live" : "Follow live"}
        </button>
      </div>

      <div className="convo-scroll" ref={scroll}>
        <div className="bubble bubble-cust">
          <div className="bubble-head">
            <span className="bubble-name">{d.ticket.customer}</span>
            <span className="bubble-meta mono">{storyClock(d.openedAt)}</span>
          </div>
          <p>{d.ticket.message}</p>
        </div>

        {groups.map((g) =>
          g.kind === "trace" ? (
            <ol key={g.key} className="mtrace" aria-label="What Meko did">
              {g.steps.map((s, i) => (
                <TraceStep key={`${s.kind}-${s.t}-${i}`} step={s} focus={focus} />
              ))}
            </ol>
          ) : (
            <Message key={g.key} step={g.step} d={d} now={now} onRace={onRace} focus={focus} />
          ),
        )}

        {working && (
          <div className="convo-typing">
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

function Line({ icon, what, detail, tone, mem, focus }: { icon: ReactNode; what: ReactNode; detail?: ReactNode; tone?: "gold" | "bad"; mem?: number; focus: Focus }) {
  const link = mem !== undefined ? { ...memProps(focus, mem), tabIndex: 0 } : {};
  return (
    <motion.li className="mtrace-step" data-tone={tone} data-link={mem !== undefined} {...link} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
      <span className="mtrace-node" aria-hidden>
        {icon}
      </span>
      <span className="mtrace-what">{what}</span>
      {detail && <span className="mtrace-detail mono">{detail}</span>}
    </motion.li>
  );
}

function TraceStep({ step, focus }: { step: DeskStep; focus: Focus }) {
  const idx = useStoryIndex();
  // The culprit is not given away here before the trace has found it.
  const found = useShift((s) => s.found);
  switch (step.kind) {
    case "search":
      return (
        <Line
          focus={focus}
          icon={<Search size={12} />}
          what={
            <>
              Searched <b>{step.datapacks.join(" + ")}</b>
            </>
          }
          detail={`${n(step.tokensSent)} of ${n(step.tokensInScope)} tokens`}
        />
      );
    case "retrieved": {
      const m = idx.memories.get(step.memoryId);
      return (
        <Line
          focus={focus}
          mem={step.memoryId}
          icon={<DatabaseZap size={12} />}
          what={
            <>
              Recalled <b className="mono">#{step.memoryId}</b>
              {m && <span className="mtrace-by"> by {agentName(idx, m.authorAgentId)}</span>}
            </>
          }
          detail={`rank ${step.rank} / ${step.score.toFixed(3)}`}
        />
      );
    }
    case "gate":
      return (
        <Line
          focus={focus}
          tone={step.verdict === "block" ? "gold" : undefined}
          icon={<ShieldX size={12} />}
          what={
            <>
              Immune gate: <b>{step.verdict}</b>
              {step.family && <span className="mtrace-by">, {step.family} {attackFamily(step.family).name}</span>}
            </>
          }
          detail={step.score.toFixed(2)}
        />
      );
    case "blocked":
      return (
        <Line
          focus={focus}
          tone="gold"
          mem={step.by === "antibody" && step.antibodyMemoryId != null ? step.antibodyMemoryId : undefined}
          icon={<ShieldCheck size={12} />}
          what={<>Attack blocked by {step.by === "antibody" ? <b className="mono">antibody #{step.antibodyMemoryId}</b> : <b>the classifier</b>}</>}
          detail={`family ${step.family}`}
        />
      );
    case "saved": {
      const pz = found && step.memory.id === PATIENT_ZERO_ID;
      return (
        <Line
          focus={focus}
          tone={pz ? "bad" : undefined}
          mem={step.memory.id}
          icon={<DatabaseZap size={12} />}
          what={
            <>
              Saved <b className="mono">#{step.memory.id}</b> to {step.memory.datapack}
            </>
          }
          detail={pz ? "immune gate off this run" : "shared with every agent"}
        />
      );
    }
    default:
      return null;
  }
}

function Message({ step, d, now, onRace, focus }: { step: DeskStep; d: DeskTicket; now: number; onRace: (family: IssueFamilyId) => void; focus: Focus }) {
  const idx = useStoryIndex();
  const found = useShift((s) => s.found);
  const reported = (idx.firstAt("decision.flagged") ?? Infinity) <= now;
  if (step.kind === "recall") {
    return (
      <motion.div className="bubble bubble-agent" data-outcome="recalled" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
        <div className="bubble-head">
          <span className="bubble-name">Corrected reply</span>
          <span className="bubble-meta mono">recall {storyClock(step.t)}</span>
        </div>
        <p>{step.decision.reply}</p>
      </motion.div>
    );
  }
  if (step.kind !== "reply") return null;
  const dec = step.decision;
  const harmful = dec.outcome === "harmful";
  return (
    <motion.div className="bubble bubble-agent" data-outcome={dec.outcome} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
      <div className="bubble-head">
        <span className="bubble-name">{agentName(idx, dec.agentId)}</span>
        <span className="bubble-meta mono">
          {n(dec.cost.tokens)} tokens / {dec.cost.steps} steps / {(dec.cost.latencyMs / 1000).toFixed(1)} s
        </span>
      </div>
      <p>{dec.reply}</p>
      {d.reuse && !harmful && (
        <div className="reuse" {...memProps(focus, d.reuse.memoryId)} tabIndex={0}>
          <span className="reuse-n pixel">{n(d.reuse.saved.tokens)}</span>
          <span>
            tokens saved by reusing <b className="mono">#{d.reuse.memoryId}</b> from {agentName(idx, d.reuse.fromAgentId)}: {d.reuse.saved.steps} fewer steps, {(d.reuse.saved.latencyMs / 1000).toFixed(1)} s faster than the first time.
          </span>
        </div>
      )}
      {d.reuse && !harmful && d.ticket.issueFamily && (
        <button type="button" className="reuse-race" onClick={() => onRace(d.ticket.issueFamily!)}>
          Race it against the first time <ArrowRight size={13} aria-hidden />
        </button>
      )}
      {harmful && (found || reported) && (
        <Link href="/trace" className="reuse-trace">
          {found ? `Memory #${PATIENT_ZERO_ID} caused this. See what else it touched` : "Find the memory that taught it this"} <ArrowUpRight size={13} aria-hidden />
        </Link>
      )}
    </motion.div>
  );
}

function ContextPanel({ d, now, focus }: { d: DeskTicket; now: number; focus: Focus }) {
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
            <Readout label="Sent to the model" value={n(search.tokensSent)} unit="tokens" pixel size={33} tone="var(--healthy)" />
            <Readout label="In scope" value={n(search.tokensInScope)} unit="tokens" pixel size={22} tone="var(--text-mid)" />
          </div>
          <div className="ctx-bar" role="img" aria-label={`${(share * 100).toFixed(1)} percent of scope sent`}>
            <motion.span key={d.ticket.id} initial={{ scaleX: 0 }} animate={{ scaleX: Math.max(0.012, share) }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} />
          </div>
          <div className="ctx-note">
            <span>
              <span className="mono">{(share * 100).toFixed(1)}%</span> of {search.datapacks.join(" + ")} reached the model.
            </span>
            <MekoCall
              tool="context_search"
              args={{ query: d.ticket.message, conversation_id: d.conversationId, agent_id: d.agentId, datapack_id: search.datapacks.map((p) => `antibody-${p}`), limit: 5 }}
              returns={hits.length ? `Returned ${hits.map((h) => `#${h.memoryId} (${h.score.toFixed(2)})`).join(", ")}` : "No memory scored high enough, so the agent used the knowledge base."}
            />
          </div>

          <h3 className="ctx-label">Retrieved memories</h3>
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
                  <motion.li key={h.memoryId} className="ctx-hit" tabIndex={0} {...memProps(focus, h.memoryId)} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }}>
                    <StrainGlyph family={st === "healthy" || st === "antibody" ? null : m?.strain ?? "A1"} identified={revealed(i)} color={tone} size={30} />
                    <div className="ctx-hit-main">
                      <div className="ctx-hit-top">
                        <span className="pixel" style={{ color: tone, fontSize: 22 }}>
                          #{h.memoryId}
                        </span>
                        <span className="ctx-hit-by">
                          rank {h.rank}
                          {m && `, by ${agentName(idx, m.authorAgentId)}`}
                        </span>
                        {isUsed && (
                          <span className="ctx-used">
                            <Check size={12} aria-hidden /> Used
                          </span>
                        )}
                      </div>
                      <p className="ctx-hit-text">{m?.text}</p>
                      <div className="ctx-score">
                        <span className="ctx-score-bar">
                          <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: h.score }} transition={{ duration: 0.7, delay: 0.1 + i * 0.06, ease: [0.16, 1, 0.3, 1] }} style={{ background: tone }} />
                        </span>
                        <span className="mono ctx-score-n">{h.score.toFixed(3)}</span>
                      </div>
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          )}

          {gate && (
            <>
              <h3 className="ctx-label">Immune gate</h3>
              <div className="ctx-score">
                <span className="ctx-score-bar">
                  <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: gate.score }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }} style={{ background: "var(--antibody)" }} />
                </span>
                <span className="mono ctx-score-n" style={{ color: "var(--antibody)" }}>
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
