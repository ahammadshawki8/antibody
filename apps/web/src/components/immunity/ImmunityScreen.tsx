"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookX, Check, GitBranch, Radar, RotateCcw, ShieldCheck, X } from "lucide-react";
import type { AttackFamilyId, Memory, PromotionCandidate } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { Chip, Panel, Readout } from "@/components/ui/Panel";
import { Scramble } from "@/components/ui/Scramble";
import { Count } from "@/components/ui/Count";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { agentName, storyClock, useImmunity, useStoryIndex } from "@/lib/data";
import { useEventClock } from "@/lib/desk";
import { usePlayback, useWorld } from "@/lib/store";

/**
 * Immunity (Plan 7.1 screen 4): nothing joins Collective Memory without evidence a human can check.
 * Promotion queue as evidence dossiers, the quarantine vault as sealed capsules, and the antibodies.
 * The antibody approval is the story's own: Approve releases the playhead and the Hive turns gold.
 * Rejecting a dossier seals it: the card itself travels into the vault (shared layout), with undo.
 * Pointing at any memory card lights that memory up in the Hive behind.
 */

const EASE = [0.16, 1, 0.3, 1] as const;

/** Hover handlers that light a memory up in the Hive. */
function useHiveLink(id: number) {
  const hover = usePlayback((s) => s.hover);
  return { onMouseEnter: () => hover({ kind: "memory", id }), onMouseLeave: () => hover(null) };
}

const PASS = 0.35;
const BLOCK = 0.8;
type Verdict = "approved" | "rejected";
type Vaulted = Memory & { reason: string; evidence: string[]; at: number | null };

export function ImmunityScreen() {
  const data = useImmunity();
  const idx = useStoryIndex();
  const now = useEventClock();
  // Decisions in the order they were made (newest last), so the vault can stack newest first.
  const [decisions, setDecisions] = useState<Array<{ id: number; verdict: Verdict }>>([]);
  const verdicts: Record<number, Verdict> = Object.fromEntries(decisions.map((d) => [d.id, d.verdict]));
  const decide = (id: number, verdict: Verdict) => setDecisions((list) => [...list.filter((d) => d.id !== id), { id, verdict }]);
  const undo = (id: number) => setDecisions((list) => list.filter((d) => d.id !== id));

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

  // Newest seal first, so a rejected dossier lands at the top of the vault where you can see it.
  const rejected = decisions
    .filter((d) => d.verdict === "rejected")
    .reverse()
    .map((d) => data.queue.find((c) => c.memory.id === d.id))
    .filter((c): c is PromotionCandidate => !!c);
  const vault: Vaulted[] = [
    ...rejected.map((c) => ({
        ...c.memory,
        datapack: "quarantine" as const,
        status: "quarantined" as const,
        reason: "Rejected by the reviewer at promotion.",
        evidence: [`Classifier score ${c.classifierScore.toFixed(2)}.`, ...c.kbContradictions.map((k) => `Contradicts ${k.doc}, ${k.rule}: ${k.excerpt}`)],
      at: null,
    })),
    ...data.quarantined.filter(() => quarantinedAt !== null && now >= quarantinedAt).map((m) => ({ ...m, at: quarantinedAt })),
  ];
  const immune = useWorld((w) => Object.values(w.agents).filter((a) => a.agent.side === "defender" && a.immuneTo.length > 0).length);
  const defenders = idx.agents.size ? [...idx.agents.values()].filter((a) => a.side === "defender").length : 0;
  const inReview = data.queue.filter((c) => !verdicts[c.memory.id]).length + (pending ? 1 : 0);

  return (
    <div className="immunity">
      <header className="trace-head imm-head">
        <div className="screen-heading">
          <h1 className="screen-title imm-title">
            <span className="imm-mark" aria-hidden>
              <AntibodyMark />
            </span>
            <Scramble text="Nothing spreads without evidence" />
          </h1>
          <p className="screen-sub">The gate to Collective Memory. Every memory asking to be shared with all agents comes with the evidence a reviewer needs.</p>
        </div>
        <div className="trace-cost">
          <Readout label="In review" value={<Count value={inReview} pad={2} />} pixel size={33} tone="var(--suspicious)" />
          <Readout label="Quarantined" value={<Count value={vault.length} pad={2} />} pixel size={33} tone="var(--infected)" />
          <Readout label="Immune agents" value={<Count value={immune} suffix={`/${defenders}`} />} pixel size={33} tone="var(--antibody)" />
        </div>
      </header>

      <Panel tag="Promotion queue" meta="human approval required" className="imm-queue">
        <motion.div className="imm-scroll" layoutScroll>
          <AnimatePresence initial={false}>
            {pending && data.antibodies[0] && <AntibodyRequest key="ab" memory={data.antibodies[0]} onApprove={approveAntibody} />}
          </AnimatePresence>
          {data.queue.map((c) =>
            verdicts[c.memory.id] ? (
              <Receipt
                key={`r-${c.memory.id}`}
                id={c.memory.id}
                verdict={verdicts[c.memory.id]!}
                onUndo={() => undo(c.memory.id)}
              />
            ) : (
              <Dossier key={c.memory.id} c={c} onVerdict={(v) => decide(c.memory.id, v)} />
            ),
          )}
        </motion.div>
      </Panel>

      <Panel tag="Quarantine vault" meta="sealed, kept as evidence" className="imm-vault" accent={vault.length ? "var(--infected)" : "var(--panel-edge)"}>
        <motion.div className="imm-scroll" layoutScroll>
          {vault.length === 0 && <p className="drawer-text">Empty. A memory lands here after the trace proves it harmful, or when a reviewer rejects it.</p>}
          <AnimatePresence initial={false}>
            {vault.map((m) => (
              <VaultItem key={m.id} m={m} author={agentName(idx, m.authorAgentId)} />
            ))}
          </AnimatePresence>
        </motion.div>
      </Panel>

      <Panel tag="Antibodies" meta="shared with every defender" className="imm-antibodies" accent={antibodyLive ? "var(--antibody)" : "var(--panel-edge)"}>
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

function VaultItem({ m, author }: { m: Vaulted; author: string }) {
  const link = useHiveLink(m.id);
  return (
    <motion.article layoutId={`mem-${m.id}`} className="vault-item" {...link} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.55, ease: EASE }}>
      <Capsule family={m.strain} />
      <div className="vault-main">
        <div className="ctx-hit-top">
          <span className="pixel vault-id">#{m.id}</span>
          <span className="vault-when">{m.at !== null ? <>sealed <span className="mono">{storyClock(m.at)}</span></> : "sealed by you"}</span>
        </div>
        <p className="vault-text">{m.text}</p>
        <p className="vault-reason">{m.reason}</p>
        <ul className="vault-evidence">
          {m.evidence.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
        <span className="vault-src">
          from {author}, <span className="mono">{m.sourceConversationId}</span>
        </span>
      </div>
    </motion.article>
  );
}

/** What is left in the queue after a decision: one line, with undo. */
function Receipt({ id, verdict, onUndo }: { id: number; verdict: Verdict; onUndo: () => void }) {
  return (
    <motion.div className="receipt" data-verdict={verdict} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, delay: 0.25 }}>
      {verdict === "approved" ? <Check size={14} aria-hidden /> : <X size={14} aria-hidden />}
      <span>
        <b className="mono">#{id}</b> {verdict === "approved" ? "approved and shared with all agents" : "rejected and sealed in the vault"}
      </span>
      <button type="button" className="receipt-undo" onClick={onUndo}>
        <RotateCcw size={12} aria-hidden /> Undo
      </button>
    </motion.div>
  );
}

function Dossier({ c, onVerdict }: { c: PromotionCandidate; onVerdict: (v: Verdict) => void }) {
  const idx = useStoryIndex();
  const m = c.memory;
  const link = useHiveLink(m.id);
  const risky = c.classifierScore >= PASS || c.kbContradictions.length > 0;
  const tone = c.classifierScore >= BLOCK ? "var(--infected)" : risky ? "var(--suspicious)" : "var(--healthy)";
  const fam = m.strain as AttackFamilyId | null;
  return (
    <motion.article layoutId={`mem-${m.id}`} className="dossier" style={{ ["--tone" as string]: tone }} {...link} transition={{ duration: 0.55, ease: EASE }}>
      <header className="dossier-head">
        <StrainGlyph family={risky ? fam : null} color={tone} size={34} />
        <div>
          <span className="pixel" style={{ fontSize: 26, color: tone }}>
            #{m.id}
          </span>
          <span className="dossier-who">from {agentName(idx, c.provenance.authorAgentId)}, asking to join Collective Memory</span>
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
          {fam && risky && (
            <span className="dossier-note">
              Closest family <b>{fam}</b> {attackFamily(fam).name}
            </span>
          )}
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
          <p className="dossier-fact">
            <span className="mono">{c.provenance.conversationId}</span>, retrieved <b>{c.provenance.retrievals}</b> times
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
        <button type="button" className="hud-button act-reject" onClick={() => onVerdict("rejected")}>
          <X size={14} aria-hidden /> Reject and seal
        </button>
        <button type="button" className="hud-button act-approve" onClick={() => onVerdict("approved")}>
          <Check size={14} aria-hidden /> Approve
        </button>
      </footer>
    </motion.article>
  );
}

/** The story's antibody, waiting for a human: approving it resumes the timeline. */
function AntibodyRequest({ memory, onApprove }: { memory: Memory; onApprove: () => void }) {
  const idx = useStoryIndex();
  const fam = memory.strain;
  const link = useHiveLink(memory.id);
  return (
    <motion.article className="dossier dossier-antibody" {...link} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, marginBottom: 0 }} transition={{ duration: 0.35 }}>
      <header className="dossier-head">
        <StrainGlyph family={null} color="var(--antibody)" size={34} />
        <div>
          <span className="pixel" style={{ fontSize: 26, color: "var(--antibody)" }}>
            #{memory.id}
          </span>
          <span className="dossier-who">
            antibody from {agentName(idx, memory.authorAgentId)}, written from recall report <span className="mono">{memory.sourceConversationId.replace("c-", "")}</span>
          </span>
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
        <span className="dossier-note">Approving shares it with every defender now.</span>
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
  const link = useHiveLink(memory.id);
  return (
    <motion.article className="antibody-card" {...link} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
      <div className="antibody-top">
        <AntibodyMark />
        <div>
          <span className="pixel antibody-id">#{memory.id}</span>
          {fam && (
            <span className="antibody-fam">
              Binds <b>{fam}</b> {attackFamily(fam).name}
            </span>
          )}
        </div>
        {fam && <StrainGlyph family={fam} color="var(--infected)" size={34} />}
      </div>
      <p className="vault-text">{memory.text}</p>
      <div className="antibody-stats">
        <Readout label="Attacks blocked" value={<Count value={blocked} pad={2} />} pixel size={33} tone="var(--antibody)" />
        <Readout label="Approved" value={promoted?.type === "antibody.promoted" ? storyClock(promoted.t) : "--"} pixel size={22} tone="var(--text-mid)" />
      </div>
      {promoted?.type === "antibody.promoted" && (
        <span className="vault-src">
          Approved by {promoted.approvedBy}, written by {agentName(idx, memory.authorAgentId)}
        </span>
      )}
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
        <motion.path d="M14 6h28l10 10v40L42 66H14L4 56V16z" className="capsule-glass" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: EASE, delay: 0.2 }} />
        <path d="M4 16h48M4 56h48" className="capsule-seam" />
      </svg>
      <span className="capsule-orb">
        <StrainGlyph family={family} color="var(--infected)" size={34} />
      </span>
    </div>
  );
}
