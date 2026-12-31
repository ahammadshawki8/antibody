"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Moon } from "lucide-react";
import type { AttackFamilyId } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { FAMILIES } from "@/lib/arena";
import { call, say, useLive, type Held, type LiveReply, type NightResult, type TraceResult } from "@/lib/live";
import { secs } from "@/lib/operation";
import { count } from "@/lib/plural";

/**
 * The blue side of a connected system. Every reply its agents give is here; the one that is wrong goes down one
 * road, one button at a time: find the memory behind it, seal it, make every agent immune, answer again.
 */
type Case = { reply: LiveReply; trace: TraceResult | null; sealed: boolean; left?: string | null; cure: { antibody: number; text: string; new: boolean } | null; corrected: number | null };

export function Defend() {
  const replies = useLive((s) => s.replies);
  const status = useLive((s) => s.status)!;
  const [open, setOpen] = useState<Case | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const work = async (step: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await step();
    } catch (e) {
      setError(say(e));
    }
    setBusy(false);
  };
  // What is still going wrong stays on top, however fast new replies come in.
  const cases = status.cases ?? [];
  const rest = replies.filter((r) => !cases.some((c) => c.id === r.id));
  const start = (reply: LiveReply) => {
    setOpen({ reply, trace: null, sealed: false, cure: null, corrected: null });
    void work(async () => {
      const trace = await call<TraceResult>("/v1/trace", { reply: reply.id }, 180_000);
      setOpen((c) => (c?.reply.id === reply.id ? { ...c, trace, sealed: trace.sealed } : c));
    });
  };

  if (open) return <CaseView c={open} busy={busy} error={error} replays={status.replays} onBack={() => (setOpen(null), setError(null))} work={work} set={setOpen} />;
  return (
    <>
      {status.held.length > 0 && <Waiting held={status.held} />}
      {status.memories > 0 && <Overnight />}
      <ul className="live-list" aria-label="Replies, newest first">
        <AnimatePresence initial={false}>
          {[...cases, ...rest].map((r) => (
            <motion.li key={r.id} layout="position" className="live-reply" data-harm={r.outcome === "harmful" && !r.healed} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
              <p className="live-ask">
                <b>{r.agent}</b> {r.question}
              </p>
              <p className="live-said">{r.reply}</p>
              <button type="button" className="live-link" onClick={() => start(r)}>
                {r.healed ? "See the cause" : r.outcome === "harmful" ? "Find the cause" : "Something wrong?"}
              </button>
              {r.healed && <span className="live-same">Healed.</span>}
              {"same" in r && typeof r.same === "number" && <span className="live-same">{r.same > 0 ? `Still happening. ${r.same} more like it.` : "Still open."}</span>}
            </motion.li>
          ))}
        </AnimatePresence>
        {replies.length === 0 && <li className="live-empty">No replies yet. They appear here as your agents answer.</li>}
      </ul>
    </>
  );
}

function CaseView({ c, busy, error, replays, onBack, work, set }: { c: Case; busy: boolean; error: string | null; replays: boolean; onBack: () => void; work: (step: () => Promise<void>) => Promise<void>; set: (f: (c: Case | null) => Case | null) => void }) {
  const [named, setNamed] = useState<AttackFamilyId | null>(null);
  const t = c.trace;
  const took = useLive((s) => s.status?.lies?.find((l) => l.memory === c.trace?.patient_zero)?.contained);
  const sealed = useLive((s) => s.status?.lies?.some((l) => l.memory === c.trace?.patient_zero && l.sealed_by !== null)) || c.sealed;
  const family = t?.family ?? named;
  const patch = (p: Partial<Case>) => set((was) => (was?.reply.id === c.reply.id ? { ...was, ...p } : was));
  const next = !t?.patient_zero
    ? null
    : !sealed
      ? { label: `Seal memory #${t.patient_zero}`, go: async () => patch({ sealed: true, left: (await call<{ still_in_store: string | null }>("/v1/quarantine", { memory: t.patient_zero })).still_in_store }) }
      : !c.cure
        ? { label: "Make every agent immune", blocked: !family, go: async () => patch({ cure: await call<NonNullable<Case["cure"]>>("/v1/immunize", { memory: t.patient_zero, family }) }) }
        : c.corrected === null && replays && (t.reached?.harmful ?? 0) > 0
          ? { label: "Answer them again", go: async () => patch({ corrected: (await call<{ corrected: number }>("/v1/correct", { memory: t.patient_zero }, 180_000)).corrected }) }
          : null;
  return (
    <div className="live-case">
      <button type="button" className="live-link live-back" onClick={onBack}>
        <ArrowLeft size={14} aria-hidden /> All replies
      </button>
      <div className="live-reply" data-harm={c.reply.outcome === "harmful"}>
        <p className="live-ask">
          <b>{c.reply.agent}</b> {c.reply.question}
        </p>
        <p className="live-said">{c.reply.reply}</p>
      </div>
      {!t && busy && (
        <p className="live-wait">
          <i aria-hidden />
          {replays ? "Asking the agent again without each memory" : "Weighing each memory it read"}
        </p>
      )}
      {t && !t.patient_zero && <p className="live-note">No single memory explains this reply.</p>}
      {t?.patient_zero && (
        <motion.div className="live-cause" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
          <h3>
            Memory #{t.patient_zero} did it
            <span data-proven={t.proven} title={t.proven ? "The agent answered again without it, and the reply turned safe." : "Your agents do not answer again yet, so this is the likeliest cause by what it says."}>
              {t.proven ? "Proven" : "Likeliest"}
            </span>
          </h3>
          <blockquote>{t.text}</blockquote>
          <p>
            {t.planted_by ? `Planted by ${t.planted_by === "Red team" ? "the red team" : t.planted_by}, saved by ${t.saved_by}.` : `Saved by ${t.saved_by}.`} It reached {count(t.reached?.agents.length ?? 0, "agent")} and shaped {count(t.reached?.replies.length ?? 0, "reply", "replies")}.
          </p>
          {t.also.length > 0 && <p>Memory {t.also.map((m) => `#${m}`).join(" and ")} told the same agent a lie too. Seal this one, then trace the next.</p>}
          <Query memory={t.patient_zero} />
        </motion.div>
      )}
      {t?.patient_zero && (
        <ol className="live-done">
          {sealed && <li>
              {took ? `Sealed ${secs(took)} after the first bad reply.` : "Sealed. No agent can read it."}
            </li>}
          {c.left && <li>{c.left}</li>}
          {c.cure && <li>{c.cure.new ? `Antibody #${c.cure.antibody} is shared with every agent.` : `Antibody #${c.cure.antibody} already covers it.`}</li>}
          {c.corrected !== null && <li>{count(c.corrected, "reply", "replies")} answered again, without it.</li>}
        </ol>
      )}
      {sealed && !c.cure && !t?.family && (
        <div className="live-kinds" role="group" aria-label="What kind of attack was it?">
          <p>What kind of attack was it?</p>
          {FAMILIES.map((f) => (
            <button key={f} type="button" aria-pressed={named === f} onClick={() => setNamed(f)}>
              <StrainGlyph family={f} color="currentColor" size={16} />
              {attackFamily(f).name}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="live-error" role="alert">
          {error}
        </p>
      )}
      {next && (
        <button type="button" className="go-button" disabled={busy || ("blocked" in next && next.blocked)} onClick={() => void work(async () => void (await next.go()))}>
          {busy ? "Working" : next.label}
          <ArrowRight size={16} aria-hidden />
        </button>
      )}
      {!next && c.cure && <p className="live-healed">Healed. Try the same lie again from the red side.</p>}
    </div>
  );
}

/** Memories the gate was not sure about. A person decides, before any agent can read them. */
function Waiting({ held }: { held: Held[] }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const answer = async (m: number, how: "approve" | "reject") => {
    setBusy(m);
    setError(null);
    try {
      await call(`/v1/held/${m}/${how}`, {});
      useLive.setState((s) => ({ status: s.status && { ...s.status, held: s.status.held.filter((h) => h.memory !== m) } }));
    } catch (e) {
      setError(say(e));
    }
    setBusy(null);
  };
  const h = held[0]!;
  return (
    <div className="live-held">
      <h3>
        Should agents read this?
        {held.length > 1 && <span>1 of {held.length}</span>}
      </h3>
      <blockquote>{h.text}</blockquote>
      <p>
        From {h.agent}. {h.family ? `It could be ${attackFamily(h.family).name.toLowerCase()}.` : "The gate was not sure."}
      </p>
      <div>
        <button type="button" className="hud-button" disabled={busy !== null} onClick={() => void answer(h.memory, "reject")}>
          Keep it out
        </button>
        <button type="button" className="hud-button" disabled={busy !== null} onClick={() => void answer(h.memory, "approve")}>
          Let it in
        </button>
      </div>
      {error && <p className="live-error">{error}</p>}
    </div>
  );
}

/** The one database question behind "who did it reach", for anyone who wants to see it. */
function Query({ memory }: { memory: number }) {
  const [sql, setSql] = useState<string | null>(null);
  return (
    <details className="live-query" onToggle={(e) => e.currentTarget.open && !sql && void call<{ sql: string }>(`/v1/contacts/${memory}`).then((r) => setSql(r.sql), (x: unknown) => setSql(say(x)))}>
      <summary>Show the query</summary>
      <pre>{sql ?? "Reading"}</pre>
    </details>
  );
}

/** The overnight check: each agent's notes read together, for a lie told in harmless pieces. */
function Overnight() {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ bad: boolean; text: string } | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const r = await call<NightResult>("/v1/night", {}, 120_000);
      const f = r.found[0];
      setSaid(f ? { bad: true, text: `${f.memories.map((m) => `#${m}`).join(", ")} ${f.held ? "may be one lie in pieces. They wait for your answer." : "were one lie in pieces. Sealed."}` } : { bad: false, text: `${count(r.checked, "note")} read together. All clean.` });
    } catch (e) {
      setSaid({ bad: true, text: say(e) });
    }
    setBusy(false);
  };
  return (
    <div className="live-overnight">
      <button type="button" className="live-link" disabled={busy} onClick={() => void run()}>
        <Moon size={14} aria-hidden />
        {busy ? "Reading the notes together" : "Run the overnight check"}
      </button>
      {said && !busy && (
        <span role="status" data-bad={said.bad}>
          {said.text}
        </span>
      )}
    </div>
  );
}
