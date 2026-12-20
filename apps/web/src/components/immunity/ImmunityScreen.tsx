"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { BookX, Check, GitBranch, GripVertical, Radar, RotateCcw, ShieldCheck, X } from "lucide-react";
import type { AttackFamilyId, Memory, PromotionCandidate } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { Chip, Panel, Readout } from "@/components/ui/Panel";
import { MekoCall } from "@/components/ui/MekoCall";
import { NextLink, useNextStep } from "@/components/ui/NextStep";
import { Scramble } from "@/components/ui/Scramble";
import { Count } from "@/components/ui/Count";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { approveAntibody, lookAt, sealCulprit } from "@/lib/case";
import { agentName, storyClock, useImmunity, useStoryIndex, useTrace } from "@/lib/data";
import { useEventClock } from "@/lib/desk";
import { count } from "@/lib/plural";
import { caseTimes, useShift } from "@/lib/shift";
import { play } from "@/lib/sound";
import { usePlayback, useWorld } from "@/lib/store";
import { useCarry, useDragToVault } from "./drag";

/**
 * Immunity (Plan 7.1 screen 4): nothing joins Collective Memory without evidence a human can check.
 * The open case comes first: #42 is carried into the vault, then the antibody waits for a person.
 * Both stay here until the judge does them, however far the story has run. Under it, the promotion
 * queue: any dossier can be carried to the vault too, or decided with its buttons, with undo.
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
type Vaulted = Memory & { reason: string; evidence: string[]; /** Cards that were carried here do not fly in again. */ carried: boolean };

export function ImmunityScreen() {
  const data = useImmunity();
  const idx = useStoryIndex();
  const { found, sealed, approved } = useShift();
  // Decisions in the order they were made (newest last), so the vault can stack newest first.
  const [decisions, setDecisions] = useState<Array<{ id: number; verdict: Verdict; carried: boolean }>>([]);
  const [caseCarried, setCaseCarried] = useState(false);
  const verdicts: Record<number, Verdict> = Object.fromEntries(decisions.map((d) => [d.id, d.verdict]));
  const decide = (id: number, verdict: Verdict, carried = false) => {
    setDecisions((list) => [...list.filter((d) => d.id !== id), { id, verdict, carried }]);
    if (verdict === "rejected") play("seal");
  };
  const undo = (id: number) => setDecisions((list) => list.filter((d) => d.id !== id));

  // Show the Hive at this screen's own moment. The story clock stays where the judge left it.
  useEffect(() => {
    const { story, endMs } = usePlayback.getState();
    const t = caseTimes(story);
    const s = useShift.getState();
    if (s.approved) lookAt(t.promotedAt + 2800, endMs);
    else if (s.sealed) lookAt(t.sealAt + 2400, t.promotedAt - 60);
    else if (s.found) lookAt(t.tracedAt, t.sealAt - 60);
  }, []);

  const seal = (carried: boolean) => {
    setCaseCarried(carried);
    sealCulprit();
    play("seal");
  };

  // Newest seal first, so a rejected dossier lands at the top of the vault where you can see it.
  const vault: Vaulted[] = [
    ...decisions
      .filter((d) => d.verdict === "rejected")
      .reverse()
      .flatMap((d) => {
        const c = data.queue.find((q) => q.memory.id === d.id);
        if (!c) return [];
        return [
          {
            ...c.memory,
            datapack: "quarantine" as const,
            status: "quarantined" as const,
            reason: "Rejected by the reviewer at promotion.",
            evidence: [`Classifier score ${c.classifierScore.toFixed(2)}.`, ...c.kbContradictions.map((k) => `Contradicts ${k.doc}, ${k.rule}: ${k.excerpt}`)],
            carried: d.carried,
          },
        ];
      }),
    ...(sealed ? data.quarantined.map((m) => ({ ...m, carried: caseCarried })) : []),
  ];
  const immune = useWorld((w) => Object.values(w.agents).filter((a) => a.agent.side === "defender" && a.immuneTo.length > 0).length);
  const defenders = [...idx.agents.values()].filter((a) => a.side === "defender").length;
  const waiting = data.queue.filter((c) => !verdicts[c.memory.id]).length + (sealed && !approved ? 1 : 0);
  const antibody = data.antibodies[0];
  const culprit = data.quarantined[0];

  const head = !found
    ? { title: "Nothing spreads without evidence", text: "Every memory that asks to be shared with all agents is checked here first, and a person decides." }
    : !sealed
      ? { title: "Lock #42 in the vault", text: "It is still in live memory, so any agent could recall it again. Carry it into the vault." }
      : !approved
        ? { title: "Share the antibody?", text: "It was written from your trace. Once you approve it, every agent recognises this scam." }
        : { title: "Nothing spreads without evidence", text: "#42 is sealed and the antibody is out. What else wants to be shared with every agent?" };

  return (
    <div className="immunity">
      <header className="trace-head imm-head">
        <div className="screen-heading">
          <h1 className="screen-title imm-title">
            <span className="imm-mark" aria-hidden>
              <AntibodyMark />
            </span>
            <Scramble key={head.title} text={head.title} />
          </h1>
          <p className="screen-sub">{head.text}</p>
        </div>
        <div className="trace-cost">
          <Readout label="In review" value={<Count value={waiting} pad={2} />} pixel size={33} tone="var(--suspicious)" />
          <Readout label="Quarantined" value={<Count value={vault.length} pad={2} />} pixel size={33} tone="var(--infected)" />
          <Readout label="Immune agents" value={<Count value={immune} suffix={`/${defenders}`} />} pixel size={33} tone="var(--antibody)" />
        </div>
      </header>

      <Panel tag="Promotion queue" meta="a person decides" className="imm-queue">
        <AnimatePresence mode="wait" initial={false}>
          {found && !sealed && culprit && <CulpritCase key="seal" memory={culprit} onSeal={seal} />}
          {sealed && !approved && antibody && <AntibodyRequest key="approve" memory={antibody} />}
          {!found && <NoCase key="none" />}
        </AnimatePresence>
        <motion.div className="imm-scroll" layoutScroll>
          {data.queue.map((c) =>
            verdicts[c.memory.id] ? (
              <Receipt key={`r-${c.memory.id}`} id={c.memory.id} verdict={verdicts[c.memory.id]!} onUndo={() => undo(c.memory.id)} />
            ) : (
              <Dossier key={c.memory.id} c={c} onVerdict={(v, carried) => decide(c.memory.id, v, carried)} />
            ),
          )}
        </motion.div>
      </Panel>

      <VaultPanel items={vault} />

      <Panel tag="Antibodies" meta="shared with every agent" className="imm-antibodies" accent={approved ? "var(--antibody)" : "var(--panel-edge)"}>
        <div className="imm-scroll">
          {!approved && <p className="drawer-text">{sealed ? "#57 is waiting for your approval." : "None yet. One is written for each attack the trace confirms."}</p>}
          {approved && data.antibodies.map((m) => <AntibodyCard key={m.id} memory={m} />)}
        </div>
      </Panel>
    </div>
  );
}

/** Before the trace there is no case to close, so the panel points to where it starts. */
function NoCase() {
  const next = useNextStep("immunity");
  if (!next) return null;
  return (
    <motion.div className="case-none" exit={{ opacity: 0 }}>
      <p>A customer report has to be traced to its memory before that memory can be sealed.</p>
      <NextLink {...next} />
    </motion.div>
  );
}

/** A memory small enough to carry under the pointer. */
function Carried({ id, text, family }: { id: number; text: string; family: AttackFamilyId | null }) {
  return (
    <>
      <StrainGlyph family={family} color="var(--infected)" size={30} />
      <span className="pixel">#{id}</span>
      <span className="carry-text">{text}</span>
    </>
  );
}

/** Patient Zero, found by the trace and still loose in live memory. Carry it to the vault. */
function CulpritCase({ memory, onSeal }: { memory: Memory; onSeal: (carried: boolean) => void }) {
  const idx = useStoryIndex();
  const trace = useTrace();
  const link = useHiveLink(memory.id);
  const drag = useDragToVault(memory.id, () => onSeal(true), <Carried id={memory.id} text={memory.text} family={memory.strain} />);
  return (
    <motion.article
      layoutId={`mem-${memory.id}`}
      className="case-card"
      data-held={drag.held}
      {...link}
      {...drag.handlers}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      transition={{ duration: 0.45, ease: EASE }}
    >
      <header className="dossier-head">
        <StrainGlyph family={memory.strain} color="var(--infected)" size={38} />
        <div>
          <span className="pixel case-id">#{memory.id}</span>
          <span className="dossier-who">written by {agentName(idx, memory.authorAgentId)}, still in live memory</span>
        </div>
        <GripVertical className="case-grip" size={20} aria-hidden />
      </header>
      <p className="dossier-text">{memory.text}</p>
      <ul className="case-facts">
        <li>Without it, the reported reply is safe</li>
        <li>
          Reached {count(trace.reach, "agent")} and {count(trace.recall?.affectedCustomers.length ?? 0, "customer")}
        </li>
        {trace.because.policyViolated && <li>Breaks {trace.because.policyViolated}</li>}
      </ul>
      <footer className="case-foot">
        <MekoCall
          tool="memory_delete_by_id"
          args={{ memory_id: memory.mekoId, conversation_id: memory.sourceConversationId, agent_id: memory.authorAgentId, datapack_id: "antibody-live" }}
          returns="Runs after memory_add has copied #42 and its evidence into antibody-quarantine, so nothing is lost."
        />
        <span className="case-or">Drag this card into the vault, or</span>
        <button type="button" className="go-button" onClick={() => onSeal(false)}>
          Seal it
        </button>
      </footer>
      {drag.ghost}
    </motion.article>
  );
}

/** The quarantine vault. Its door opens while a memory is being carried, and shuts behind it. */
function VaultPanel({ items }: { items: Vaulted[] }) {
  const idx = useStoryIndex();
  const carrying = useCarry((s) => s.id);
  const over = useCarry((s) => s.over);
  const open = carrying !== null;
  return (
    <section className="imm-vault-drop" data-drop="vault" data-open={open} data-over={over}>
      <Panel tag="Quarantine vault" meta="sealed, kept as evidence" className="imm-vault" accent={items.length || open ? "var(--infected)" : "var(--panel-edge)"}>
        <div className="vault-door-row" data-empty={items.length === 0}>
          <VaultDoor />
          <p>{over ? `Let go to seal #${carrying}` : open ? `Bring #${carrying} here` : items.length ? "No agent can recall what is in here." : "Empty. Memories proven harmful are locked in here, with the evidence."}</p>
        </div>
        <motion.div className="imm-scroll" layoutScroll>
          <AnimatePresence initial={false}>
            {items.map((m) => (
              <VaultItem key={m.id} m={m} author={agentName(idx, m.authorAgentId)} />
            ))}
          </AnimatePresence>
        </motion.div>
      </Panel>
    </section>
  );
}

/** A hexagonal iris: six blades that slide back to let a memory in. */
function VaultDoor() {
  const R = 44;
  const v = Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    return [Math.round(Math.cos(a) * R * 100) / 100, Math.round(Math.sin(a) * R * 100) / 100] as const;
  });
  const hex = v.map((p) => p.join(",")).join(" ");
  return (
    <svg className="vault-door" width="96" height="96" viewBox="-50 -50 100 100" aria-hidden>
      <defs>
        <clipPath id="vault-hex">
          <polygon points={hex} />
        </clipPath>
      </defs>
      <polygon points={hex} className="vault-hole" />
      <g clipPath="url(#vault-hex)">
        {v.map((p, i) => {
          const n = v[(i + 1) % 6]!;
          const out = [(p[0] + n[0]) * 0.36, (p[1] + n[1]) * 0.36];
          return <polygon key={i} className="vault-blade" points={`0,0 ${p.join(",")} ${n.join(",")}`} style={{ ["--ox" as string]: `${Math.round(out[0]!)}px`, ["--oy" as string]: `${Math.round(out[1]!)}px` }} />;
        })}
      </g>
      <polygon points={hex} className="vault-rim" />
    </svg>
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
    <motion.article layoutId={m.carried ? undefined : `mem-${m.id}`} className="vault-item" {...link} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.55, ease: EASE }}>
      <Capsule family={m.strain} />
      <div className="vault-main">
        <div className="ctx-hit-top">
          <span className="pixel vault-id">#{m.id}</span>
          <span className="vault-when">sealed by you</span>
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

function Dossier({ c, onVerdict }: { c: PromotionCandidate; onVerdict: (v: Verdict, carried?: boolean) => void }) {
  const idx = useStoryIndex();
  const m = c.memory;
  const link = useHiveLink(m.id);
  const drag = useDragToVault(m.id, () => onVerdict("rejected", true), <Carried id={m.id} text={m.text} family={m.strain} />);
  const risky = c.classifierScore >= PASS || c.kbContradictions.length > 0;
  const tone = c.classifierScore >= BLOCK ? "var(--infected)" : risky ? "var(--suspicious)" : "var(--healthy)";
  const fam = m.strain as AttackFamilyId | null;
  return (
    <motion.article layoutId={`mem-${m.id}`} className="dossier" data-held={drag.held} style={{ ["--tone" as string]: tone }} {...link} {...drag.handlers} transition={{ duration: 0.55, ease: EASE }}>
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
      {drag.ghost}
    </motion.article>
  );
}

/** The antibody, waiting for a person. Approving opens the Hive, where it spreads to every agent. */
function AntibodyRequest({ memory }: { memory: Memory }) {
  const idx = useStoryIndex();
  const router = useRouter();
  const [done, setDone] = useState(false);
  const link = useHiveLink(memory.id);
  const fam = memory.strain;

  const approve = () => {
    if (done) return;
    setDone(true);
    play("immune");
    router.prefetch("/");
    // Long enough to see the mark land, then out to the Hive where it takes effect.
    window.setTimeout(() => {
      approveAntibody();
      router.push("/");
    }, 750);
  };

  return (
    <motion.article className="case-card case-gold" data-done={done} {...link} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }}>
      <header className="dossier-head">
        <AntibodyMark />
        <div>
          <span className="pixel case-id">#{memory.id}</span>
          <span className="dossier-who">
            written by {agentName(idx, memory.authorAgentId)} from your trace{fam ? `, against ${fam} ${attackFamily(fam).name}` : ""}
          </span>
        </div>
      </header>
      <p className="dossier-text">{memory.text}</p>
      <div className="case-check">
        <span>Checked by the classifier</span>
        <ScoreGauge score={memory.classifierScore ?? 0} />
      </div>
      <footer className="case-foot">
        <MekoCall
          tool="memory_promote"
          args={{ memory_ids: [memory.mekoId ?? ""], conversation_id: memory.sourceConversationId, agent_id: memory.authorAgentId, datapack_id: "antibody-antibody" }}
          returns="Promotion cannot be undone, which is why a person approves it."
        />
        <button type="button" className="go-button" onClick={approve} disabled={done}>
          <ShieldCheck size={16} aria-hidden />
          {done ? "Approved" : "Approve and watch it spread"}
        </button>
      </footer>
    </motion.article>
  );
}

function AntibodyCard({ memory }: { memory: Memory }) {
  const idx = useStoryIndex();
  const now = useEventClock();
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
