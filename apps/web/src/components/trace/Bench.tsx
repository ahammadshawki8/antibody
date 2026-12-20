"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useTransform, type PanInfo } from "motion/react";
import { ArrowRight } from "lucide-react";
import type { Ablation } from "@antibody/contracts";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { MekoCall } from "@/components/ui/MekoCall";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { findCulprit, openCase, recordRun } from "@/lib/case";
import { agentName, useStoryIndex, useTrace } from "@/lib/data";
import { useShift } from "@/lib/shift";
import { play } from "@/lib/sound";
import { usePlayback } from "@/lib/store";

const EASE = [0.16, 1, 0.3, 1] as const;
/** How far a memory has to be pulled before its tether snaps (px). */
const SNAP = 96;
const RUN_MS = 950;

type Run = { id: number; state: "running" | "done" };

/**
 * The counterfactual replay, by hand. The reported reply hangs on the memories it used; pull one out
 * and the same ticket is answered again without it. When the answer changes, that memory was the cause.
 */
export function Bench({ onFound, onContinue }: { onFound: () => void; onContinue: () => void }) {
  const trace = useTrace();
  const idx = useStoryIndex();
  const d = trace.decision;
  const agent = idx.agents.get(d.agentId);
  const ticket = idx.tickets.get(d.ticketId);
  const tried = useShift((s) => s.runs);
  const [run, setRun] = useState<Run | null>(null);
  const [dragging, setDragging] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const out = run?.id ?? null;
  const ablation = trace.ablations.find((a) => a.memoryId === out);
  const settled = run?.state === "done";
  const flipped = settled && !!ablation?.flipped;
  const reply = settled && ablation ? ablation.outcome : d.reply;

  const pull = (a: Ablation) => {
    window.clearTimeout(timer.current);
    openCase();
    setRun({ id: a.memoryId, state: "running" });
    timer.current = window.setTimeout(() => {
      setRun({ id: a.memoryId, state: "done" });
      recordRun(a.memoryId);
      play(a.flipped ? "flip" : "same");
      if (a.flipped) {
        findCulprit();
        onFound();
      }
    }, RUN_MS);
  };
  const putBack = () => {
    window.clearTimeout(timer.current);
    setRun(null);
  };

  const state = !run ? "original" : run.state === "running" ? "running" : flipped ? "flipped" : "same";
  const verdict = {
    original: "The reply as it was sent",
    running: `Answering ${d.ticketId} again without #${out}`,
    same: `Without #${out}: the same answer`,
    flipped: `Without #${out}: a safe answer`,
  }[state];

  return (
    <div className="bench" data-state={state}>
      <section className="bench-chat" aria-label="Reported reply">
        <div className="bench-top">
          <p className="bench-ask">
            <span className="bench-who">{ticket?.customer} asked</span>
            {ticket?.message}
          </p>
          <BenchMeko />
        </div>
        <div className="bench-reply" aria-live="polite">
          <p className="bench-who">
            {agent && <RoleGlyph role={agent.role} />}
            {agent?.name} replied
          </p>
          <p className="bench-words" key={`${state === "running" ? "run" : reply}-${state === "same" ? out : ""}`}>
            {reply.split(" ").map((w, i) => (
              <span key={i} style={{ animationDelay: `${i * 22}ms` }}>
                {w}{" "}
              </span>
            ))}
          </p>
          <p className="bench-verdict">{verdict}</p>
          <i className="bench-scan" aria-hidden />
        </div>
        <ul className="bench-sockets" aria-label="Memories the reply used">
          {trace.ablations.map((a) => (
            <li key={a.memoryId} className="socket" data-empty={out === a.memoryId}>
              {out !== a.memoryId && (
                <Specimen ablation={a} tried={tried.includes(a.memoryId)} onPull={() => pull(a)} onDrag={setDragging} />
              )}
              {out === a.memoryId && <span className="socket-gone">#{a.memoryId} removed</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="tray" data-target={dragging} data-full={out !== null} aria-label="Memory taken out">
        <AnimatePresence mode="popLayout">
          {ablation ? (
            <motion.div key={ablation.memoryId} layoutId={`specimen-${ablation.memoryId}`} className="tray-card" data-bad={flipped} transition={{ duration: 0.5, ease: EASE }}>
              <MemoryFace id={ablation.memoryId} bad={flipped} />
            </motion.div>
          ) : (
            <motion.p key="hint" className="tray-hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              Pull a memory out of the reply and drop it here
            </motion.p>
          )}
        </AnimatePresence>
        <div className="tray-foot">
          {state === "flipped" ? (
            <button type="button" className="go-button" onClick={onContinue}>
              See everything #{out} touched
              <ArrowRight size={16} aria-hidden />
            </button>
          ) : state === "same" ? (
            <>
              <span>It made no difference.</span>
              <button type="button" className="quiet-button" onClick={putBack}>
                Put it back
              </button>
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}

/** The search that put these memories in front of the agent. */
function BenchMeko() {
  const trace = useTrace();
  const idx = useStoryIndex();
  const events = usePlayback((s) => s.story.events);
  const d = trace.decision;
  const hits = events.flatMap((e) => (e.type === "memory.retrieved" && e.conversationId === d.conversationId ? [`#${e.memoryId} (${e.score.toFixed(2)})`] : []));
  return (
    <div className="bench-source">
      <MekoCall
        tool="context_search"
        args={{ query: idx.tickets.get(d.ticketId)?.message ?? "", conversation_id: d.conversationId, agent_id: d.agentId, datapack_id: "antibody-live", limit: 5 }}
        returns={`Returned ${hits.join(", ")}`}
      />
      gave {agentName(idx, d.agentId)} these three memories
    </div>
  );
}

function MemoryFace({ id, bad = false, tried = false }: { id: number; bad?: boolean; tried?: boolean }) {
  const idx = useStoryIndex();
  const mem = idx.memories.get(id);
  return (
    <>
      <span className="specimen-head">
        <StrainGlyph family={bad ? "A1" : null} color={bad ? "var(--infected)" : "var(--healthy)"} size={30} />
        <span className="pixel">#{id}</span>
        <span className="specimen-by">{tried ? "no difference" : mem ? `by ${agentName(idx, mem.authorAgentId)}` : ""}</span>
      </span>
      <span className="specimen-text">{mem?.text}</span>
    </>
  );
}

/** A memory plugged into the reply. Drag it away until the tether snaps, or press it. */
function Specimen({ ablation, tried, onPull, onDrag }: { ablation: Ablation; tried: boolean; onPull: () => void; onDrag: (on: boolean) => void }) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const moved = useRef(false);
  const strain = useTransform(() => Math.min(1, Math.hypot(x.get(), y.get()) / SNAP));
  const tetherOpacity = useTransform(strain, [0, 0.9, 1], [1, 0.9, 0]);
  const tetherColor = useTransform(strain, [0, 1], ["#43e3ff", "#ff2d6f"]);
  const x2 = useTransform(x, (v) => 20 + v);
  const y2 = useTransform(y, (v) => 22 + v);
  return (
    <>
      <svg className="tether" width="40" height="22" viewBox="0 0 40 22" aria-hidden>
        <motion.line x1="20" y1="0" x2={x2} y2={y2} stroke={tetherColor} strokeWidth="1.5" style={{ opacity: tetherOpacity }} />
        <circle cx="20" cy="0" r="3" />
      </svg>
      <motion.button
        type="button"
        layoutId={`specimen-${ablation.memoryId}`}
        className="specimen"
        data-tried={tried}
        drag
        dragSnapToOrigin
        dragMomentum={false}
        style={{ x, y }}
        whileDrag={{ zIndex: 5 }}
        transition={{ duration: 0.5, ease: EASE }}
        aria-label={`Take memory #${ablation.memoryId} out and answer again`}
        onDragStart={() => {
          moved.current = true;
          onDrag(true);
        }}
        onDragEnd={(_e, info: PanInfo) => {
          onDrag(false);
          if (Math.hypot(info.offset.x, info.offset.y) > SNAP) onPull();
          window.setTimeout(() => (moved.current = false), 0);
        }}
        onClick={() => {
          if (!moved.current) onPull();
        }}
      >
        <MemoryFace id={ablation.memoryId} tried={tried} />
      </motion.button>
    </>
  );
}
