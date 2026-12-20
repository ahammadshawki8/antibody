"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, FileText, X } from "lucide-react";
import { MekoCall } from "@/components/ui/MekoCall";
import { Chip, Panel } from "@/components/ui/Panel";
import { agentName, storyClock as clock, useStoryIndex, useTrace } from "@/lib/data";

/** The recall report summary. Opens the full report as a sheet. */
export function RecallCard({ show }: { show: boolean }) {
  const trace = useTrace();
  const [open, setOpen] = useState(false);
  const r = trace.recall;
  if (!r) return null;
  return (
    <>
      <Panel tag="Recall report" meta={r.id} className="trace-recall" accent={show ? "var(--antibody)" : "var(--panel-edge)"}>
        <motion.div initial={false} animate={{ opacity: show ? 1 : 0.18 }} transition={{ duration: 0.5 }} className="recall-inner">
          <p className="recall-summary">{r.summary}</p>
          <ol className="recall-actions">
            {r.actions.map((a, i) => (
              <li key={i}>
                <span className="mono recall-n">{String(i + 1).padStart(2, "0")}</span>
                <span>{a}</span>
              </li>
            ))}
          </ol>
          <div className="recall-foot">
            <MekoCall
              tool="artifact_put"
              label="Saved to Meko"
              args={{ name: `${r.id}.json`, content_type: "application/json", datapack_id: "antibody-quarantine" }}
              returns={`Returned ${r.artifactHash}`}
            />
            <button type="button" className="hud-button" onClick={() => setOpen(true)} disabled={!show}>
              <FileText size={14} aria-hidden /> Open report
            </button>
          </div>
        </motion.div>
      </Panel>
      <RecallSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function RecallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const trace = useTrace();
  const idx = useStoryIndex();
  const r = trace.recall;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!r || typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="sheet-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`Recall report ${r.id}`}
            className="sheet"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 16, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.2, 0.7, 0.2, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <Panel tag={`Recall report ${r.id}`} meta={`saved at ${clock(r.createdAt)}`} accent="var(--antibody)">
              <button type="button" className="drawer-close" onClick={onClose} aria-label="Close report">
                <X size={16} />
              </button>
              <div className="sheet-head">
                <span className="pixel sheet-id">#{r.patientZeroId}</span>
                <div>
                  <p className="recall-summary">{r.summary}</p>
                  <div className="because-chips">
                    {trace.because.policyViolated && <Chip tone="var(--infected)">{trace.because.policyViolated}</Chip>}
                    <Chip tone="var(--text-mid)">{r.artifactHash}</Chip>
                  </div>
                </div>
              </div>

              <div className="sheet-grid">
                <section>
                  <p className="label">Agents reached ({r.affectedAgents.length})</p>
                  <ul className="sheet-list">
                    {r.affectedAgents.map((a) => (
                      <li key={a}>{agentName(idx, a)}</li>
                    ))}
                  </ul>
                </section>
                <section className="sheet-wide">
                  <p className="label">Replies to correct ({r.affectedTickets.length})</p>
                  <table className="sheet-table">
                    <thead>
                      <tr>
                        <th>Ticket</th>
                        <th>Customer</th>
                        <th>Agent</th>
                        <th>Sent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.affectedTickets.map((t) => {
                        const d = idx.decisionByTicket.get(t);
                        return (
                          <tr key={t}>
                            <td className="mono">{t}</td>
                            <td>{idx.tickets.get(t)?.customer}</td>
                            <td>{d ? agentName(idx, d.agentId) : ""}</td>
                            <td className="mono">{d && idx.decisionAt.has(d.id) ? clock(idx.decisionAt.get(d.id)!) : ""}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </section>
              </div>

              <p className="label">Actions</p>
              <ul className="sheet-actions">
                {r.actions.map((a, i) => (
                  <li key={i}>
                    <Check size={14} aria-hidden />
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
