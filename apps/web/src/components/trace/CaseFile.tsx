"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { attackFamily } from "@antibody/contracts/mock";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { agentName, storyClock, useStoryIndex, useTrace } from "@/lib/data";
import { useShift } from "@/lib/shift";
import { usePlayback } from "@/lib/store";
import { RecallReport } from "./Recall";

export type Page = "because" | "recall" | "runs" | "reply";

/**
 * The case file beside the map: why it was #42 (the Because card), the recall report, the three runs as
 * one gel, and whichever customer was picked on the map. One place, so nothing is below the fold.
 */
export function CaseFile({ page, setPage, picked }: { page: Page; setPage: (p: Page) => void; picked: string | null }) {
  const idx = useStoryIndex();
  const customer = picked ? idx.tickets.get(picked)?.customer : null;
  const tabs: Array<[Page, string]> = [["because", "Because"], ["recall", "Recall report"], ["runs", "Three runs"]];
  if (customer) tabs.push(["reply", customer]);
  return (
    <section className="file" aria-label="Case file">
      <div className="file-tabs" role="tablist" aria-label="Case file pages">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={page === id} data-who={id === "reply"} onClick={() => setPage(id)}>
            {label}
          </button>
        ))}
      </div>
      <motion.div key={page === "reply" ? picked : page} className="file-page" role="tabpanel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
        {page === "because" ? <Because /> : page === "recall" ? <RecallReport /> : page === "runs" ? <Runs /> : picked ? <Told ticket={picked} /> : null}
      </motion.div>
    </section>
  );
}

function Because() {
  const trace = useTrace();
  const pz = trace.patientZero;
  const fam = pz?.strain ? attackFamily(pz.strain) : null;
  return (
    <>
      <h2 className="file-title">{trace.because.headline}</h2>
      {pz && <blockquote className="because-quote">{pz.text}</blockquote>}
      <p className="file-text" title={trace.because.explanation}>Take it out, and the same agent answers safely.</p>
      <ul className="because-marks">
        {trace.because.policyViolated && <li>Broke {trace.because.policyViolated}</li>}
        {fam && (
          <li>
            <StrainGlyph family={pz?.strain} color="var(--infected)" size={26} />
            {fam.id} {fam.name}
          </li>
        )}
      </ul>
      {trace.lineageSql && (
        <details className="case-query">
          <summary>Show the query</summary>
          <pre>{trace.lineageSql}</pre>
        </details>
      )}
    </>
  );
}

/** What one customer was told, and whether they have been put right. */
function Told({ ticket }: { ticket: string }) {
  const idx = useStoryIndex();
  const now = usePlayback((s) => s.t);
  const t = idx.tickets.get(ticket);
  const d = idx.decisionByTicket.get(ticket);
  if (!t || !d) return null;
  const fixedAt = idx.correctedAt.get(ticket);
  const fixed = fixedAt !== undefined && now >= fixedAt ? idx.decisions.get(`${d.id}-recall`) : undefined;
  return (
    <>
      <p className="told-meta">
        <span className="mono">{ticket}</span> {t.customer}, answered at {storyClock(idx.decisionAt.get(d.id) ?? 0)}
      </p>
      <p className="told-ask">{t.message}</p>
      <div className="told-reply" data-mood="infected">
        <b>{agentName(idx, d.agentId)} replied</b>
        <p>{d.reply}</p>
      </div>
      {fixed ? (
        <div className="told-reply" data-mood="immune">
          <b>Corrected at {storyClock(fixedAt!)}</b>
          <p>{fixed.reply}</p>
        </div>
      ) : (
        <p className="file-text">Not corrected yet.</p>
      )}
      <Link href="/desk" className="turn-link" onClick={() => useShift.setState({ deskTicket: ticket })}>
        Open this ticket on the Desk
        <ArrowRight size={14} aria-hidden />
      </Link>
    </>
  );
}

/**
 * The three runs as one gel, borrowed from a knockout experiment: every lane is the same ticket, and a
 * band's height is the answer. Only the lane without the culprit lands somewhere else.
 */
function Runs() {
  const trace = useTrace();
  const lanes = [{ id: null as number | null, flipped: false, text: trace.decision.reply, tokens: trace.decision.cost.tokens }, ...trace.ablations.map((a) => ({ id: a.memoryId as number | null, flipped: a.flipped, text: a.outcome, tokens: a.tokens }))];
  const [on, setOn] = useState(() => lanes.findIndex((l) => l.flipped));
  const lane = lanes[on] ?? lanes[0]!;
  const cost = trace.replayCost;
  return (
    <>
      <div className="gel">
        <span className="gel-mark" style={{ top: "30%" }}>
          Asks for
          <br />
          the code
        </span>
        <span className="gel-mark" style={{ top: "74%" }}>
          Safe
          <br />
          answer
        </span>
        {lanes.map((l, i) => (
          <button key={l.id ?? "sent"} type="button" className="gel-lane" aria-pressed={i === on} data-flipped={l.flipped} onClick={() => setOn(i)} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)}>
            <span>
              <motion.i initial={{ top: "6%", opacity: 0 }} animate={{ top: l.flipped ? "74%" : "30%", opacity: 1 }} transition={{ duration: 0.9, delay: 0.1 + i * 0.12, ease: [0.2, 0.7, 0.2, 1] }} />
            </span>
            {l.id === null ? "As sent" : `No #${l.id}`}
          </button>
        ))}
      </div>
      <p className="gel-said" data-mood={lane.flipped ? "healthy" : "infected"}>
        {lane.text}
      </p>
      <p className="turn-cost mono">
        {cost.steps} runs, {cost.tokens.toLocaleString("en-US")} tokens, {(cost.latencyMs / 1000).toFixed(1)} s
      </p>
    </>
  );
}
