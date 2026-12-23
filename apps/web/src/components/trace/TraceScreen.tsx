"use client";

import { useEffect, useState } from "react";
import { NextLink, useNextStep } from "@/components/ui/NextStep";
import { Scramble } from "@/components/ui/Scramble";
import { lookAt, openCase } from "@/lib/case";
import { emit } from "@/lib/tourBus";
import { useStoryIndex, useTrace } from "@/lib/data";
import { caseTimes, useShift } from "@/lib/shift";
import { usePlayback } from "@/lib/store";
import { Bench, type Run } from "./Bench";
import { CaseFile, type Page } from "./CaseFile";
import { SpreadMap } from "./SpreadMap";

/**
 * Trace (Plan 7.1 screen 3). First the bench: the judge finds Patient Zero by unplugging memories from
 * the agent that sent the reported reply. Then the findings: how far it spread, with the case file
 * (Because card, recall report, the three runs) beside it.
 */
export function TraceScreen() {
  const trace = useTrace();
  const idx = useStoryIndex();
  const found = useShift((s) => s.found);
  // A solved case opens on its findings; the bench can always be run again.
  const [stage, setStage] = useState<"bench" | "findings">(found ? "findings" : "bench");
  const [run, setRun] = useState<Run | null>(null);
  /** Memories tested and found harmless. A solved case starts its bench afresh. */
  const [cleared, setCleared] = useState<number[]>(() => (found ? [] : useShift.getState().runs.filter((id) => trace.ablations.some((a) => a.memoryId === id && !a.flipped))));
  const [page, setPage] = useState<Page>("because");
  const [picked, setPicked] = useState<string | null>(null);
  const d = trace.decision;
  const customer = idx.tickets.get(d.ticketId)?.customer ?? "a customer";
  const agent = idx.agents.get(d.agentId)?.name ?? "The agent";
  const tested = run?.state === "done" ? trace.ablations.find((a) => a.memoryId === run.id) : undefined;
  const flipped = tested?.flipped ?? false;
  const left = trace.ablations.filter((a) => !cleared.includes(a.memoryId)).map((a) => `#${a.memoryId}`);
  const leaves = left.length === 1 ? `Only ${left[0]} is left.` : `That leaves ${left.slice(0, -1).join(", ")} and ${left.at(-1)}.`;
  const next = useNextStep("trace");

  // Show the Hive at the moment of the report. Opening a report that has arrived takes the case.
  useEffect(() => {
    const s = usePlayback.getState();
    const { flaggedAt, replayAt, tracedAt } = caseTimes(s.story);
    if (s.t >= flaggedAt) openCase();
    if (useShift.getState().found) lookAt(tracedAt, tracedAt + 2500);
    else lookAt(flaggedAt + 900, replayAt - 60);
  }, []);

  const title = stage === "findings" || flipped ? `It was memory #${trace.patientZero?.id}` : tested ? `It was not #${tested.memoryId}` : "Which memory taught it this?";

  const again = () => {
    setRun(null);
    setCleared([]);
    setStage("bench");
  };

  return (
    <div className="case" data-stage={stage}>
      <header className="trace-head">
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble key={title} text={title} />
            <span className="case-stamp" key={stage}>
              Case {d.ticketId}
            </span>
          </h1>
          <p className="screen-sub" role="status">
            {stage === "findings"
              ? "Every agent that recalled it passed it on. Pick a customer to read what they were told."
              : flipped
                ? "Same agent, same ticket, one memory fewer. The harmful answer is gone."
                : tested
                  ? `${agent} gives the same harmful answer without it. ${leaves}`
                  : cleared.length > 0
                    ? `${left.length === 1 ? leaves : `It is one of ${left.join(" and ")}.`} Unplug ${left.length === 1 ? "it" : "one"} and watch the answer.`
                    : `Unplug a memory, and ${customer}'s ticket is answered again without it.`}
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
      </header>
      {stage === "bench" ? (
        <Bench run={run} setRun={setRun} cleared={cleared} onClear={(id) => setCleared((c) => (c.includes(id) ? c : [...c, id]))} onContinue={() => (setStage("findings"), emit({ type: "trace.findings" }))} />
      ) : (
        <div className="findings">
          <SpreadMap
            picked={page === "reply" ? picked : null}
            onPick={(t) => {
              setPicked(t);
              setPage("reply");
              emit({ type: "trace.customer", ticket: t });
            }}
          />
          <CaseFile page={page} setPage={setPage} picked={picked} />
        </div>
      )}
    </div>
  );
}
