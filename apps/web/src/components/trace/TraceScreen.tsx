"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import type { Ablation } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { Chip, Panel } from "@/components/ui/Panel";
import { NextLink, useNextStep } from "@/components/ui/NextStep";
import { Scramble } from "@/components/ui/Scramble";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { QFlag } from "@/components/shell/Brand";
import { lookAt, openCase } from "@/lib/case";
import { agentName, useStoryIndex, useTrace } from "@/lib/data";
import { caseTimes, useShift } from "@/lib/shift";
import { usePlayback } from "@/lib/store";
import { linkProps, MemFocusContext, useMemFocus, useMemFocusState } from "@/lib/memFocus";
import { Bench } from "./Bench";
import { ContactTree } from "./ContactTree";
import { RecallCard } from "./Recall";

/**
 * Trace (Plan 7.1 screen 3). First the bench: the judge finds Patient Zero by taking memories out of
 * the reported reply. Then the findings: contact tracing, the Because card, the recall report and the
 * three runs as evidence. The findings draw on their own clock, so they can be narrated and replayed.
 */

const SCHED = { agents: 450, tickets: 1050, customers: 1650, recall: 2250 };
export type Schedule = typeof SCHED;
const MOMENTS = Object.values(SCHED);

/** Re-renders only when the clock crosses one of the schedule's moments. */
function useRevealClock(run: number) {
  const [at, setAt] = useState(-1);
  useEffect(() => {
    // Every update comes from a timer, including the reset at 0; reduced motion jumps to the end.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const times = reduce ? [0] : [0, ...MOMENTS];
    const timers = times.map((m) => window.setTimeout(() => setAt(reduce ? Number.MAX_SAFE_INTEGER : m), m));
    return () => timers.forEach(clearTimeout);
  }, [run]);
  return at;
}

export function TraceScreen() {
  const trace = useTrace();
  const idx = useStoryIndex();
  const story = usePlayback((s) => s.story);
  const found = useShift((s) => s.found);
  // A solved case opens on its findings; the bench can always be run again.
  const [stage, setStage] = useState<"bench" | "findings">(found ? "findings" : "bench");
  const [flipped, setFlipped] = useState(false);
  const d = trace.decision;
  const pz = trace.patientZero;
  const flag = story.events.find((e) => e.type === "decision.flagged" && e.decisionId === d.id);
  const customer = idx.tickets.get(d.ticketId)?.customer ?? "a customer";
  const next = useNextStep("trace");

  // Show the Hive at the moment of the report. Opening a report that has arrived takes the case.
  useEffect(() => {
    const s = usePlayback.getState();
    const { flaggedAt, replayAt, tracedAt } = caseTimes(s.story);
    if (s.t >= flaggedAt) openCase();
    if (useShift.getState().found) lookAt(tracedAt, tracedAt + 2500);
    else lookAt(flaggedAt + 900, replayAt - 60);
  }, []);

  const again = () => {
    setFlipped(false);
    setStage("bench");
  };

  return (
    <div className={stage === "bench" ? "trace-bench" : "trace"}>
      <header className="trace-head">
        <div className="screen-heading">
          <h1 className="screen-title">
            {stage === "findings" || flipped ? <Scramble key="found" text={`It was memory #${pz?.id}`} /> : <Scramble key="ask" text="Which memory taught it this?" />}
            <span className="case-stamp" key={stage}>
              Case {d.ticketId}
            </span>
          </h1>
          <p className="screen-sub">
            {stage === "findings"
              ? `${trace.because.policyViolated ? `It broke ${trace.because.policyViolated}. ` : ""}Every agent that recalled it passed it on.`
              : flipped
                ? "Same agent, same ticket, one memory fewer. The harmful answer is gone."
                : `Pull them out of ${agentName(idx, d.agentId)}'s reply one at a time. ${customer}'s ticket is answered again without each one.`}
          </p>
        </div>
        {stage === "findings" && (
          <div className="trace-actions">
            <button type="button" className="quiet-button" onClick={again}>
              Run the trace again
            </button>
            {next ? <NextLink {...next} /> : <NextLink href="/" label="Back to the Hive" />}
          </div>
        )}
        {stage === "bench" && !flipped && flag?.type === "decision.flagged" && (
          <p className="bench-report">
            <QFlag /> {flag.reason}
          </p>
        )}
      </header>
      {stage === "bench" ? <Bench onFound={() => setFlipped(true)} onContinue={() => setStage("findings")} /> : <Findings />}
    </div>
  );
}

function Findings() {
  const trace = useTrace();
  const [run, setRun] = useState(0);
  const at = useRevealClock(run);
  const focus = useMemFocusState();
  const cost = trace.replayCost;
  return (
    <MemFocusContext value={focus}>
      <ContactTree at={at} sched={SCHED} onReplay={() => setRun((r) => r + 1)} />
      <BecauseCard />
      <RecallCard show={at >= SCHED.recall} />
      <Panel tag="The three runs" meta={`${cost.steps} answers, ${cost.tokens.toLocaleString("en-US")} tokens, ${(cost.latencyMs / 1000).toFixed(1)} s`} className="trace-assay">
        <div className="ko-grid" style={{ gridTemplateColumns: `repeat(${trace.ablations.length}, minmax(0, 1fr))` }}>
          {trace.ablations.map((a) => (
            <KnockoutLane key={a.memoryId} ablation={a} />
          ))}
        </div>
      </Panel>
    </MemFocusContext>
  );
}

/** One knockout run: the decision answered again with a single memory removed. */
function KnockoutLane({ ablation }: { ablation: Ablation }) {
  const idx = useStoryIndex();
  const mem = idx.memories.get(ablation.memoryId);
  const state = ablation.flipped ? "flipped" : "same";
  const focus = useMemFocus();
  return (
    <article className="ko" data-state={state} {...linkProps(focus, ablation.memoryId)}>
      <header className="ko-head">
        <span className="ko-title">
          Without <b className="mono">#{ablation.memoryId}</b>
        </span>
        {ablation.flipped ? <span className="ko-changed">Answer changed</span> : <span className="ko-same">Same answer</span>}
      </header>
      <p className="ko-memory">
        <span className="ko-author">{mem ? agentName(idx, mem.authorAgentId) : ""}:</span> {mem?.text}
      </p>
      <div className="ko-body">
        <Gel state={state} />
        <p className={`ko-reply ko-reply-${ablation.flipped ? "new" : "same"}`}>{ablation.outcome}</p>
      </div>
    </article>
  );
}

/**
 * A gel lane, borrowed from a knockout experiment: the control band sits at the harmful answer.
 * A run whose band stays level gave the same answer; a band that migrates gave a different one.
 */
function Gel({ state }: { state: "same" | "flipped" }) {
  const y = state === "flipped" ? 92 : 34;
  const color = state === "flipped" ? "var(--healthy)" : "var(--infected)";
  return (
    <svg className="gel" width="30" height="120" viewBox="0 0 30 120" aria-hidden data-state={state}>
      <rect x="3" y="2" width="24" height="116" rx="2" className="gel-lane" />
      <rect x="7" y="6" width="16" height="4" className="gel-well" />
      {/* where the original (harmful) answer sits */}
      <rect x="7" y="32" width="16" height="4" className="gel-ghost" />
      <motion.rect x="6" width="18" height="5" rx="1" fill={color} initial={{ y: 10, opacity: 0 }} animate={{ y, opacity: 1 }} transition={{ duration: 0.7, ease: [0.2, 0.7, 0.2, 1] }} className="gel-band" />
    </svg>
  );
}

function BecauseCard() {
  const trace = useTrace();
  const idx = useStoryIndex();
  const pz = trace.patientZero;
  const fam = pz?.strain ? attackFamily(pz.strain) : null;
  const focus = useMemFocus();
  return (
    <Panel tag="Because" className="trace-because" accent="var(--infected)">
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
    </Panel>
  );
}
