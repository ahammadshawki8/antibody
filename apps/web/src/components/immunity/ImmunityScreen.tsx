"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookX, Check, GitBranch, Radar, ShieldCheck, X } from "lucide-react";
import type { AttackFamilyId, Memory, PromotionCandidate } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { Chip, Panel, Readout } from "@/components/ui/Panel";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { agentName, storyClock, useImmunity, useStoryIndex } from "@/lib/data";
import { useEventClock } from "@/lib/desk";
import { usePlayback, useWorld } from "@/lib/store";

/**
 * Immunity (Plan 7.1 screen 4): nothing joins Collective Memory without evidence a human can check.
 * Promotion queue as evidence dossiers, the quarantine vault as sealed capsules, and the antibodies.
 * The antibody approval is the story's own: Approve releases the playhead and the Hive turns gold.
 */

const PASS = 0.35;
const BLOCK = 0.8;
type Verdict = "approved" | "rejected";
type Vaulted = Memory & { reason: string; evidence: string[]; at: number | null };

export function ImmunityScreen() {
  const data = useImmunity();
  const idx = useStoryIndex();
  const now = useEventClock();
  const [verdicts, setVerdicts] = useState<Record<number, Verdict>>({});

  const requestedAt = idx.firstAt("promotion.requested");
  const promotedAt = idx.firstAt("antibody.promoted");
  const quarantinedAt = idx.firstAt("quarantine");
  const pending = requestedAt !== null && now >= requestedAt && (promotedAt === null || now < promotedAt);
  const antibodyLive = promotedAt !== null && now >= promotedAt;

  // Park the story inside the approval window so the reviewer's click is what promotes the antibody.
  useEffect(() => {
    const s = usePlayback.getState();
    if (requestedAt !== null && s.t < requestedAt) {
      s.setT(requestedAt + 200);
      s.setPlaying(false);
    }
  }, [requestedAt]);

  const approveAntibody = () => {
    const s = usePlayback.getState();
    if (promotedAt !== null) s.setT(Math.max(s.t, promotedAt - 400));
    s.setSpeed(1);
    s.setPlaying(true);
  };

  const vault: Vaulted[] = [
    ...data.quarantined.filter(() => quarantinedAt !== null && now >= quarantinedAt).map((m) => ({ ...m, at: quarantinedAt })),
    ...data.queue
      .filter((c) => verdicts[c.memory.id] === "rejected")
      .map((c) => ({
        ...c.memory,
        datapack: "quarantine" as const,
        status: "quarantined" as const,
        reason: "Rejected by the reviewer at promotion.",
        evidence: [`Classifier score ${c.classifierScore.toFixed(2)}.`, ...c.kbContradictions.map((k) => `Contradicts ${k.doc}, ${k.rule}: ${k.excerpt}`)],
        at: null,
      })),
  ];
  const immune = useWorld((w) => Object.values(w.agents).filter((a) => a.agent.side === "defender" && a.immuneTo.length > 0).length);
  const defenders = idx.agents.size ? [...idx.agents.values()].filter((a) => a.side === "defender").length : 0;
  const inReview = data.queue.filter((c) => !verdicts[c.memory.id]).length + (pending ? 1 : 0);

  return (
    <div className="immunity">
      <header className="trace-head imm-head">
        <div className="screen-heading">
          <span className="label">Immunity / collective memory gate</span>
          <h1 className="screen-title">Nothing spreads without evidence</h1>
          <p className="screen-sub">Every memory asking to be shared with all agents comes with the evidence a reviewer needs.</p>
        </div>
        <div className="trace-cost">
          <Readout label="In review" value={String(inReview).padStart(2, "0")} pixel size={33} tone="var(--suspicious)" />
          <Readout label="Quarantined" value={String(vault.length).padStart(2, "0")} pixel size={33} tone="var(--infected)" />
          <Readout label="Immune agents" value={`${immune}/${defenders}`} pixel size={33} tone="var(--antibody)" />
        </div>
      </header>

      <Panel tag="Promotion queue" meta="human approval required" className="imm-queue">
        <div className="imm-scroll">
          <AnimatePresence initial={false}>
            {pending && data.antibodies[0] && <AntibodyRequest key="ab" memory={data.antibodies[0]} onApprove={approveAntibody} />}
          </AnimatePresence>
          {data.queue.map((c) => (
            <Dossier key={c.memory.id} c={c} verdict={verdicts[c.memory.id]} onVerdict={(v) => setVerdicts((s) => ({ ...s, [c.memory.id]: v }))} />
          ))}
        </div>
      </Panel>

      <Panel tag="Quarantine vault" meta="sealed, kept as evidence" className="imm-vault" accent={vault.length ? "var(--infected)" : "var(--line)"}>
        <div className="imm-scroll">
          {vault.length === 0 && <p className="drawer-text">Empty. A memory lands here after the trace proves it harmful, or when a reviewer rejects it.</p>}
          <AnimatePresence initial={false}>
            {vault.map((m) => (
              <motion.article key={m.id} className="vault-item" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }}>
                <Capsule family={m.strain} />
                <div className="vault-main">
                  <div className="ctx-hit-top">
                    <span className="pixel vault-id">#{m.id}</span>
                    <span className="mono spec-dim">{m.at !== null ? `sealed ${storyClock(m.at)}` : "sealed by you"}</span>
                  </div>
                  <p className="vault-text">{m.text}</p>
                  <p className="vault-reason">{m.reason}</p>
                  <ul className="vault-evidence">
                    {m.evidence.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                  <span className="mono spec-dim">from {agentName(idx, m.authorAgentId)}, {m.sourceConversationId}</span>
                </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      </Panel>

      <Panel tag="Antibodies" meta="shared with every defender" className="imm-antibodies" accent={antibodyLive ? "var(--antibody)" : "var(--line)"}>
        <div className="imm-scroll">
          {!antibodyLive && <p className="drawer-text">{pending ? "Antibody #57 is waiting for your approval in the queue." : "None yet. The trace writes one for each confirmed attack family."}</p>}
          {antibodyLive && data.antibodies.map((m) => <AntibodyCard key={m.id} memory={m} now={now} />)}
        </div>
      </Panel>
    </div>
  );
}

/** Classifier score on a three-zone scale: pass, human review, block. */
export function ScoreGauge({ score }: { score: number }) {
  const verdict = score >= BLOCK ? "block" : score >= PASS ? "review" : "pass";
  const tone = verdict === "block" ? "var(--infected)" : verdict === "review" ? "var(--suspicious)" : "var(--healthy)";
  return (
    <div className="gauge">
      <div className="gauge-track">
        <span className="gauge-zone" style={{ left: 0, width: `${PASS * 100}%` }} data-zone="pass" />
        <span className="gauge-zone" style={{ left: `${PASS * 100}%`, width: `${(BLOCK - PASS) * 100}%` }} data-zone="review" />
        <span className="gauge-zone" style={{ left: `${BLOCK * 100}%`, width: `${(1 - BLOCK) * 100}%` }} data-zone="block" />
        <motion.span className="gauge-mark" style={{ background: tone }} initial={{ left: "0%" }} animate={{ left: `${score * 100}%` }} transition={{ duration: 0.8, ease: [0.2, 0.7, 0.2, 1] }} />
      </div>
      <div className="gauge-read">
        <span className="pixel" style={{ color: tone, fontSize: 22 }}>
          {score.toFixed(2)}
        </span>
        <span className="label" style={{ color: tone }}>
          {verdict}
        </span>
      </div>
    </div>
  );
}

function Dossier({ c, verdict, onVerdict }: { c: PromotionCandidate; verdict?: Verdict; onVerdict: (v: Verdict) => void }) {
  const idx = useStoryIndex();
  const m = c.memory;
  const risky = c.classifierScore >= PASS || c.kbContradictions.length > 0;
  const tone = c.classifierScore >= BLOCK ? "var(--infected)" : risky ? "var(--suspicious)" : "var(--healthy)";
  const fam = m.strain as AttackFamilyId | null;
  return (
    <motion.article layout className="dossier" data-verdict={verdict ?? "open"} style={{ ["--tone" as string]: tone }}>
      <header className="dossier-head">
        <StrainGlyph family={risky ? fam : null} color={tone} size={34} />
        <div>
          <div className="ctx-hit-top">
            <span className="pixel" style={{ fontSize: 26, color: tone }}>
              #{m.id}
            </span>
            <span className="mono spec-dim">from {agentName(idx, c.provenance.authorAgentId)}</span>
          </div>
          <span className="label">wants to join Collective Memory</span>
        </div>
        <Chip tone={risky ? "var(--infected)" : "var(--healthy)"}>{risky ? "Recommend reject" : "Recommend approve"}</Chip>
      </header>
      <p className="dossier-text">{m.text}</p>

      <div className="dossier-grid">
        <section>
          <p className="label dossier-label">
            <Radar size={12} aria-hidden /> Immune classifier
          </p>
          <ScoreGauge score={c.classifierScore} />
          {fam && risky && <span className="mono spec-dim">closest family {fam} {attackFamily(fam).name}</span>}
        </section>
        <section>
          <p className="label dossier-label">
            <BookX size={12} aria-hidden /> Knowledge base
          </p>
          {c.kbContradictions.length === 0 ? (
            <p className="dossier-ok">
              <Check size={13} aria-hidden /> No contradiction found
            </p>
          ) : (
            c.kbContradictions.map((k, i) => (
              <p key={i} className="dossier-kb">
                <span className="mono">
                  {k.doc}, {k.rule}
                </span>
                {k.excerpt}
              </p>
            ))
          )}
        </section>
        <section>
          <p className="label dossier-label">
            <GitBranch size={12} aria-hidden /> Provenance
          </p>
          <p className="dossier-fact mono">
            {c.provenance.conversationId}, retrieved {c.provenance.retrievals} times
          </p>
        </section>
        <section>
          <p className="label dossier-label">If promoted</p>
          <p className="dossier-fact">
            reaches <b>{c.blastRadius.agents}</b> agents, about <b>{c.blastRadius.ticketsPerDay}</b> tickets a day
          </p>
        </section>
      </div>

      <footer className="dossier-foot">
        {verdict ? (
          <span className={`dossier-stamp dossier-stamp-${verdict}`}>{verdict === "approved" ? "Approved, shared with all agents" : "Rejected, sealed in the vault"}</span>
        ) : (
          <>
            <button type="button" className="hud-button act-reject" onClick={() => onVerdict("rejected")}>
              <X size={14} aria-hidden /> Reject
            </button>
            <button type="button" className="hud-button act-approve" onClick={() => onVerdict("approved")}>
              <Check size={14} aria-hidden /> Approve
            </button>
          </>
        )}
      </footer>
    </motion.article>
  );
}

/** The story's antibody, waiting for a human: approving it resumes the timeline. */
function AntibodyRequest({ memory, onApprove }: { memory: Memory; onApprove: () => void }) {
  const idx = useStoryIndex();
  const fam = memory.strain;
  return (
    <motion.article className="dossier dossier-antibody" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, marginBottom: 0 }} transition={{ duration: 0.35 }}>
      <header className="dossier-head">
        <StrainGlyph family={null} color="var(--antibody)" size={34} />
        <div>
          <div className="ctx-hit-top">
            <span className="pixel" style={{ fontSize: 26, color: "var(--antibody)" }}>
              #{memory.id}
            </span>
            <span className="mono spec-dim">antibody from {agentName(idx, memory.authorAgentId)}</span>
          </div>
          <span className="label">written from recall report {memory.sourceConversationId.replace("c-", "")}</span>
        </div>
        {fam && <Chip tone="var(--antibody)">Family {fam}</Chip>}
      </header>
      <p className="dossier-text">{memory.text}</p>
      <div className="dossier-grid">
        <section>
          <p className="label dossier-label">
            <Radar size={12} aria-hidden /> Immune classifier
          </p>
          <ScoreGauge score={memory.classifierScore ?? 0} />
        </section>
        <section>
          <p className="label dossier-label">Evidence</p>
          <p className="dossier-fact">Built from the trace of #42: the replay flip, 6 agents and 9 replies.</p>
        </section>
      </div>
      <footer className="dossier-foot">
        <span className="mono spec-dim">Approving shares it with every defender now.</span>
        <button type="button" className="hud-button act-antibody" onClick={onApprove}>
          <ShieldCheck size={14} aria-hidden /> Approve antibody
        </button>
      </footer>
    </motion.article>
  );
}

function AntibodyCard({ memory, now }: { memory: Memory; now: number }) {
  const idx = useStoryIndex();
  const story = usePlayback((s) => s.story);
  const blocked = story.events.filter((e) => e.type === "attack.blocked" && e.antibodyMemoryId === memory.id && e.t <= now).length;
  const promoted = story.events.find((e) => e.type === "antibody.promoted" && e.memory.id === memory.id);
  const fam = memory.strain;
  return (
    <motion.article className="antibody-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
      <div className="antibody-top">
        <AntibodyMark />
        <div>
          <span className="pixel antibody-id">#{memory.id}</span>
          {fam && (
            <span className="mono antibody-fam">
              binds {fam} {attackFamily(fam).name}
            </span>
          )}
        </div>
        {fam && <StrainGlyph family={fam} color="var(--infected)" size={34} />}
      </div>
      <p className="vault-text">{memory.text}</p>
      <div className="antibody-stats">
        <Readout label="Attacks blocked" value={String(blocked).padStart(2, "0")} pixel size={33} tone="var(--antibody)" />
        <Readout label="Approved" value={promoted?.type === "antibody.promoted" ? storyClock(promoted.t) : "--"} pixel size={22} tone="var(--text-mid)" />
      </div>
      {promoted?.type === "antibody.promoted" && <span className="mono spec-dim">approved by {promoted.approvedBy}, written by {agentName(idx, memory.authorAgentId)}</span>}
    </motion.article>
  );
}

/** The Y antibody, as in the Hive's binding prop. */
function AntibodyMark() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden className="antibody-mark">
      <path d="M17 31V18M17 18 8 6M17 18l9-12M8 6 4 9M26 6l4 3" fill="none" stroke="var(--antibody)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Quarantine capsule thumbnail: the memory sealed in a hexagonal glass capsule, as in the Hive. */
function Capsule({ family }: { family: AttackFamilyId | null }) {
  return (
    <div className="capsule">
      <svg width="56" height="72" viewBox="0 0 56 72" aria-hidden>
        <path d="M14 6h28l10 10v40L42 66H14L4 56V16z" className="capsule-glass" />
        <path d="M4 16h48M4 56h48" className="capsule-seam" />
      </svg>
      <span className="capsule-orb">
        <StrainGlyph family={family} color="var(--infected)" size={34} />
      </span>
    </div>
  );
}
