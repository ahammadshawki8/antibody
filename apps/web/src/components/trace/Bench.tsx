"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import type { Ablation } from "@antibody/contracts";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { QFlag } from "@/components/shell/Brand";
import { AgentPlace, Orb } from "@/components/stage/Props";
import { MekoCall } from "@/components/ui/MekoCall";
import { findCulprit, openCase, recordRun } from "@/lib/case";
import { agentName, useStoryIndex, useTrace } from "@/lib/data";
import { useShift } from "@/lib/shift";
import { play } from "@/lib/sound";
import { useWire, type Mood } from "@/lib/stage";
import { usePlayback } from "@/lib/store";

const RUN_MS = 1050;

type Run = { id: number; state: "running" | "done" };

/**
 * The counterfactual replay, by hand, on the same stage as the Desk. The reported reply stands with the
 * memories that fed it still plugged in; take one out and the same ticket is answered again without it.
 * When the answer changes, that memory was the cause.
 */
export function Bench({ onFound, onContinue }: { onFound: () => void; onContinue: () => void }) {
  const trace = useTrace();
  const idx = useStoryIndex();
  const d = trace.decision;
  const agent = idx.agents.get(d.agentId);
  const ticket = idx.tickets.get(d.ticketId);
  const events = usePlayback((s) => s.story.events);
  const flag = events.find((e) => e.type === "decision.flagged" && e.decisionId === d.id);
  const tried = useShift((s) => s.runs);
  const [run, setRun] = useState<Run | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const out = run?.id ?? null;
  const ablation = trace.ablations.find((a) => a.memoryId === out);
  const running = run?.state === "running";
  const flipped = run?.state === "done" && !!ablation?.flipped;
  const state = !run ? "original" : running ? "running" : flipped ? "flipped" : "same";
  const reply = run?.state === "done" && ablation ? ablation.outcome : d.reply;
  const mood: Mood = flipped ? "healthy" : "infected";

  const toggle = (a: Ablation) => {
    window.clearTimeout(timer.current);
    if (out === a.memoryId) return setRun(null);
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

  const asks = useWire<HTMLDivElement>("case-ask", { into: true, on: true, tone: "healthy", busy: running });
  const says = useWire<HTMLDivElement>("case-say", { into: false, on: !running, tone: mood });
  const hits = events.flatMap((e) => (e.type === "memory.retrieved" && e.conversationId === d.conversationId ? [`#${e.memoryId} (${e.score.toFixed(2)})`] : []));

  return (
    <section className="turn turn-case" data-state={state} aria-label="The reported reply">
      <div className="turn-in">
        <div ref={asks} className="ask">
          <div className="turn-who">
            <b>{ticket?.customer} asked</b>
            <MekoCall
              tool="context_search"
              args={{ query: ticket?.message ?? "", conversation_id: d.conversationId, agent_id: d.agentId, datapack_id: "antibody-live", limit: 5 }}
              returns={`Returned ${hits.join(", ")}`}
            />
          </div>
          <p className="ask-words">{ticket?.message}</p>
        </div>
        <ul className="recalled" aria-label="Memories that fed the reply">
          {trace.ablations.map((a) => {
            const id = a.memoryId;
            const m = idx.memories.get(id);
            const isOut = out === id;
            const culprit = isOut && flipped;
            const note = isOut ? (running ? "unplugged" : culprit ? "this is the one" : "not this one") : tried.includes(id) && !a.flipped ? "made no difference" : m ? `by ${agentName(idx, m.authorAgentId)}` : "";
            return (
              <li key={id} className="recalled-row" data-out={isOut && !culprit} data-culprit={culprit} data-spent={flipped && !isOut}>
                <span className="recalled-text">
                  <span className="recalled-top">
                    <b className="pixel" data-tone={culprit ? "infected" : "healthy"}>
                      #{id}
                    </b>
                    <span>{note}</span>
                  </span>
                  <span className="recalled-words" title={m?.text}>{m?.text}</span>
                </span>
                <Orb
                  name={`case-${id}`}
                  memoryId={id}
                  look={{ tone: culprit ? "infected" : "healthy", strain: culprit ? m?.strain : null, lit: culprit, dim: flipped && !isOut }}
                  plugged={!isOut || culprit}
                  wired={!isOut}
                  busy={running}
                  onToggle={flipped && !isOut ? undefined : () => toggle(a)}
                  label={`${isOut ? "Plug memory" : "Unplug memory"} #${id} ${isOut ? "back in" : "and answer again"}`}
                />
              </li>
            );
          })}
        </ul>
      </div>

      <AgentPlace agentId={d.agentId} mood={mood} busy={running}>
        {agent && <RoleGlyph role={agent.role} />}
        <b>{agent?.name}</b>
        <span role="status">{running ? `answering without #${out}` : flipped ? "answers safely" : "sent the reported reply"}</span>
      </AgentPlace>

      <div ref={says} className="turn-out">
        <div className="say-card" data-mood={mood} data-running={running} aria-live="polite">
          <p className="turn-who">
            <b>{state === "original" ? "The reply as it was sent" : running ? `Without #${out}` : flipped ? `Without #${out}: a safe answer` : `Without #${out}: the same answer`}</b>
          </p>
          <p className="case-words" key={`${state}-${out}`}>
            {reply.split(" ").map((w, i) => (
              <span key={i} style={{ animationDelay: `${i * 22}ms` }}>
                {w}{" "}
              </span>
            ))}
          </p>
          <i className="case-scan" aria-hidden />
        </div>
        {flipped ? (
          <motion.div className="case-next" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.7, ease: [0.16, 1, 0.3, 1] }}>
            <button type="button" className="go-button" onClick={onContinue}>
              See everything #{out} touched
              <ArrowRight size={16} aria-hidden />
            </button>
          </motion.div>
        ) : (
          flag?.type === "decision.flagged" && (
            <p className="case-flag">
              <QFlag /> {flag.reason}
            </p>
          )
        )}
      </div>
    </section>
  );
}
