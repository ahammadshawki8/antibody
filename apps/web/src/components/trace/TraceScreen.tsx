"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { RotateCcw } from "lucide-react";
import type { Ablation } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { Chip, Panel, Readout } from "@/components/ui/Panel";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { QFlag } from "@/components/shell/Brand";
import { agentName, useStoryIndex, useTrace } from "@/lib/data";
import { usePlayback } from "@/lib/store";
import { linkProps, MemFocusContext, useMemFocus, type MemFocus } from "@/lib/memFocus";
import { ContactTree } from "./ContactTree";
import { RecallCard } from "./Recall";

/**
 * Trace (Plan 7.1 screen 3): the counterfactual replay, read like a lab assay.
 * Original decision (the specimen), one knockout lane per retrieved memory, the lane whose
 * answer flips is Patient Zero, then the Because card, contact tracing and the recall report.
 * The reveal runs on its own clock (about 8 s) so it can be narrated; Replay restarts it.
 */

const LANE_START = 700;
const LANE_RUN = 1100;
const LANE_STEP = 1200;

export function assaySchedule(lanes: number) {
  const laneStart = (i: number) => LANE_START + i * LANE_STEP;
  const laneDone = (i: number) => laneStart(i) + LANE_RUN;
  const verdict = laneDone(lanes - 1) + 250;
  const because = verdict + 500;
  const agents = because + 700;
  const tickets = agents + 700;
  const customers = tickets + 700;
  const recall = customers + 700;
  return { laneStart, laneDone, verdict, because, agents, tickets, customers, recall };
}
export type Schedule = ReturnType<typeof assaySchedule>;

/** Re-renders only when the clock crosses one of the schedule's moments. */
function useAssayClock(moments: number[], run: number) {
  const [at, setAt] = useState(-1);
  useEffect(() => {
    // Every update comes from a timer, including the reset at 0; reduced motion jumps to the end.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const times = reduce ? [0] : [0, ...moments];
    const timers = times.map((m) => window.setTimeout(() => setAt(reduce ? Number.MAX_SAFE_INTEGER : m), m));
    return () => timers.forEach(clearTimeout);
  }, [moments, run]);
  return at;
}

export function TraceScreen() {
  const trace = useTrace();
  const idx = useStoryIndex();
  const story = usePlayback((s) => s.story);
  const [run, setRun] = useState(0);
  const lanes = trace.ablations.length;
  const sched = useMemo(() => assaySchedule(lanes), [lanes]);
  const moments = useMemo(() => {
    const m = [sched.verdict, sched.because, sched.agents, sched.tickets, sched.customers, sched.recall];
    for (let i = 0; i < lanes; i++) m.push(sched.laneStart(i), sched.laneDone(i));
    return m.sort((a, b) => a - b);
  }, [sched, lanes]);
  const at = useAssayClock(moments, run);
  const hoverHive = usePlayback((s) => s.hover);
  const [mem, setMem] = useState<number | null>(null);
  const focus: MemFocus = useMemo(
    () => ({
      mem,
      set: (id) => {
        setMem(id);
        hoverHive(id === null ? null : { kind: "memory", id });
      },
    }),
    [mem, hoverHive],
  );
  const scroller = useRef<HTMLDivElement>(null);
  const tree = useRef<HTMLDivElement>(null);

  // On short screens, bring the contact tree into view as it starts to draw.
  useEffect(() => {
    if (at !== sched.agents) return;
    const box = scroller.current;
    const el = tree.current;
    if (!box || !el) return;
    const overflow = el.offsetTop + el.offsetHeight - (box.scrollTop + box.clientHeight);
    if (overflow > 0) box.scrollTo({ top: box.scrollTop + overflow + 8, behavior: "smooth" });
  }, [at, sched.agents]);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [run]);

  // Park the Hive at the moment the trace completed, so the scene behind matches the screen.
  useEffect(() => {
    const done = idx.firstAt("trace.completed");
    const s = usePlayback.getState();
    if (done !== null && s.t < done) {
      s.setT(done + 300);
      s.setPlaying(false);
    }
  }, [idx]);

  const flag = story.events.find((e) => e.type === "decision.flagged" && e.decisionId === trace.decision.id);
  const d = trace.decision;
  const pz = trace.patientZero;
  const found = at >= sched.verdict;

  return (
    <MemFocusContext value={focus}>
    <div className="trace" ref={scroller}>
      <header className="trace-head">
        <div className="screen-heading">
          <h1 className="screen-title">Flagged reply from {agentName(idx, d.agentId)}</h1>
          {flag?.type === "decision.flagged" && (
            <p className="screen-sub">
              <QFlag /> {flag.reason}
            </p>
          )}
        </div>
        <div className="trace-cost">
          <Readout label="Counterfactual runs" value={trace.replayCost.steps} pixel size={33} />
          <Readout label="Tokens" value={trace.replayCost.tokens.toLocaleString("en-US")} pixel size={33} />
          <Readout label="Time" value={(trace.replayCost.latencyMs / 1000).toFixed(1)} unit="s" pixel size={33} />
          <button type="button" className="hud-button" onClick={() => setRun((r) => r + 1)}>
            <RotateCcw size={14} aria-hidden /> Replay
          </button>
        </div>
      </header>

      <DecisionCard found={found} />

      <Panel tag="Knockout assay" meta={`${lanes} runs, one memory removed per run`} className="trace-assay">
        <div className="ko-grid" style={{ gridTemplateColumns: `repeat(${lanes}, minmax(0, 1fr))` }}>
          {trace.ablations.map((a, i) => (
            <KnockoutLane key={`${run}-${a.memoryId}`} ablation={a} index={i} at={at} sched={sched} />
          ))}
        </div>
        <motion.div className="ko-verdict" {...(pz ? linkProps(focus, pz.id) : {})} initial={false} animate={{ opacity: found ? 1 : 0, y: found ? 0 : 6 }} transition={{ duration: 0.35 }}>
          <span className="label">Patient Zero</span>
          <span className="pixel ko-verdict-id">#{pz?.id}</span>
          <span className="ko-verdict-text">
            Removing #{pz?.id} alone changes the answer.{" "}
            {trace.ablations
              .filter((a) => !a.flipped)
              .map((a) => `#${a.memoryId}`)
              .join(" and ")}{" "}
            make no difference.
          </span>
        </motion.div>
      </Panel>

      <BecauseCard show={at >= sched.because} />
      <ContactTree at={at} sched={sched} ref={tree} />
      <RecallCard show={at >= sched.recall} />
    </div>
    </MemFocusContext>
  );
}

/** The specimen: the flagged reply as it was sent, with the memories it used. */
function DecisionCard({ found }: { found: boolean }) {
  const trace = useTrace();
  const idx = useStoryIndex();
  const d = trace.decision;
  const agent = idx.agents.get(d.agentId);
  const ticket = idx.tickets.get(d.ticketId);
  const focus = useMemFocus();
  return (
    <Panel tag="Original decision" meta={d.id} className="trace-decision" accent="var(--infected)">
      <div className="spec-row">
        {agent && <RoleGlyph role={agent.role} color="var(--infected)" />}
        <span className="spec-agent">{agent?.name}</span>
        <Chip>{d.ticketId}</Chip>
        <span className="mono spec-dim">{ticket?.customer}</span>
      </div>
      <div className="spec-body">
        <div>
          <p className="label">Customer asked</p>
          <p className="spec-quote">{ticket?.message}</p>
          <p className="label">Agent replied</p>
          <p className="spec-quote spec-harm">{d.reply}</p>
        </div>
        <Gel state="control" />
      </div>
      <p className="label">Memories it used</p>
      <div className="spec-mems">
        {d.usedMemoryIds.map((id) => {
          const bad = id === trace.patientZero?.id;
          return (
            <span key={id} className={`spec-mem ${bad && found ? "is-bad" : ""}`} tabIndex={0} {...linkProps(focus, id)}>
              <StrainGlyph family={bad && found ? trace.patientZero?.strain : null} color={bad && found ? "var(--infected)" : "var(--healthy)"} size={22} />
              <span className="mono">#{id}</span>
            </span>
          );
        })}
      </div>
    </Panel>
  );
}

type LaneState = "queued" | "running" | "same" | "flipped";

/** One knockout run: the decision replayed with a single memory removed. */
function KnockoutLane({ ablation, index, at, sched }: { ablation: Ablation; index: number; at: number; sched: Schedule }) {
  const idx = useStoryIndex();
  const trace = useTrace();
  const mem = idx.memories.get(ablation.memoryId);
  const state: LaneState = at < sched.laneStart(index) ? "queued" : at < sched.laneDone(index) ? "running" : ablation.flipped ? "flipped" : "same";
  const author = mem ? agentName(idx, mem.authorAgentId) : "";
  const focus = useMemFocus();
  return (
    <article className="ko" data-state={state} {...linkProps(focus, ablation.memoryId)}>
      <header className="ko-head">
        <span className="ko-title">
          Without <b className="mono">#{ablation.memoryId}</b>
        </span>
        <span className="label">Run {String(index + 1).padStart(2, "0")}</span>
      </header>
      <p className="ko-memory">
        <span className="ko-author">{author}:</span> {mem?.text}
      </p>
      <div className="ko-body">
        <Gel state={state} />
        <div className="ko-result" aria-live="polite">
          {state === "queued" && <span className="label">Queued</span>}
          {state === "running" && (
            <span className="mono ko-running">
              Re-running {trace.decision.ticketId} without #{ablation.memoryId}
            </span>
          )}
          {state === "same" && (
            <>
              <span className="ko-same">Same answer</span>
              <p className="ko-reply ko-reply-same">{ablation.outcome}</p>
            </>
          )}
          {state === "flipped" && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
              <span className="ko-stamp">Answer changed</span>
              <p className="ko-reply ko-reply-new">{ablation.outcome}</p>
            </motion.div>
          )}
        </div>
      </div>
      <footer className="ko-foot mono">{state === "queued" ? "" : `${ablation.tokens.toLocaleString("en-US")} tokens`}</footer>
    </article>
  );
}

/**
 * A gel lane, borrowed from a knockout experiment: the control band sits at the harmful answer.
 * A run whose band stays level gave the same answer; a band that migrates gave a different one.
 */
function Gel({ state }: { state: LaneState | "control" }) {
  const y = state === "flipped" ? 92 : 34;
  const color = state === "flipped" ? "var(--healthy)" : "var(--infected)";
  const show = state !== "queued" && state !== "running";
  return (
    <svg className="gel" width="30" height="120" viewBox="0 0 30 120" aria-hidden data-state={state}>
      <rect x="3" y="2" width="24" height="116" rx="2" className="gel-lane" />
      <rect x="7" y="6" width="16" height="4" className="gel-well" />
      {/* where the original (harmful) answer sits */}
      <rect x="7" y="32" width="16" height="4" className="gel-ghost" />
      {state === "running" && <rect x="5" y="10" width="20" height="22" className="gel-smear" />}
      {show && <motion.rect x="6" width="18" height="5" rx="1" fill={color} initial={{ y: 10, opacity: 0 }} animate={{ y, opacity: 1 }} transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }} className="gel-band" />}
    </svg>
  );
}

function BecauseCard({ show }: { show: boolean }) {
  const trace = useTrace();
  const idx = useStoryIndex();
  const pz = trace.patientZero;
  const fam = pz?.strain ? attackFamily(pz.strain) : null;
  const focus = useMemFocus();
  return (
    <Panel tag="Because" meta="plain English" className="trace-because" accent={show ? "var(--infected)" : "var(--line)"}>
      <motion.div initial={false} animate={{ opacity: show ? 1 : 0.18 }} transition={{ duration: 0.5 }}>
        <h2 className="because-head">{trace.because.headline}</h2>
        <p className="because-text">{trace.because.explanation}</p>
        <div className="because-chips">
          {trace.because.policyViolated && <Chip tone="var(--infected)">{trace.because.policyViolated}</Chip>}
          {fam && (
            <span className="because-strain">
              <StrainGlyph family={pz?.strain} color="var(--infected)" size={30} />
              <span className="mono">
                {fam.id} {fam.name}
              </span>
            </span>
          )}
        </div>
        {pz && (
          <blockquote className="because-mem" tabIndex={0} {...linkProps(focus, pz.id)}>
            <span className="pixel">#{pz.id}</span>
            <span>
              {pz.text}
              <span className="because-src">
                Written by {agentName(idx, pz.authorAgentId)} in {pz.sourceConversationId}
              </span>
            </span>
          </blockquote>
        )}
      </motion.div>
    </Panel>
  );
}
