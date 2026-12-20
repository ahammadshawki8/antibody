"use client";

import { useEffect, useState } from "react";
import { NextLink, useNextStep } from "@/components/ui/NextStep";
import { Scramble } from "@/components/ui/Scramble";
import { lookAt, openCase } from "@/lib/case";
import { useStoryIndex, useTrace } from "@/lib/data";
import { caseTimes, useShift } from "@/lib/shift";
import { usePlayback } from "@/lib/store";
import { Bench } from "./Bench";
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
  const [flipped, setFlipped] = useState(false);
  const [page, setPage] = useState<Page>("because");
  const [picked, setPicked] = useState<string | null>(null);
  const d = trace.decision;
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
    <div className="case" data-stage={stage}>
      <header className="trace-head">
        <div className="screen-heading">
          <h1 className="screen-title">
            {stage === "findings" || flipped ? <Scramble key="found" text={`It was memory #${trace.patientZero?.id}`} /> : <Scramble key="ask" text="Which memory taught it this?" />}
            <span className="case-stamp" key={stage}>
              Case {d.ticketId}
            </span>
          </h1>
          <p className="screen-sub">
            {stage === "findings"
              ? "Every agent that recalled it passed it on. Pick a customer to read what they were told."
              : flipped
                ? "Same agent, same ticket, one memory fewer. The harmful answer is gone."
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
        <Bench onFound={() => setFlipped(true)} onContinue={() => setStage("findings")} />
      ) : (
        <div className="findings">
          <SpreadMap
            picked={page === "reply" ? picked : null}
            onPick={(t) => {
              setPicked(t);
              setPage("reply");
            }}
          />
          <CaseFile page={page} setPage={setPage} picked={picked} />
        </div>
      )}
    </div>
  );
}
