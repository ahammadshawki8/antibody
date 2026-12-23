"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import type { Ablation } from "@antibody/contracts";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { QFlag } from "@/components/shell/Brand";
import { AgentPlace, Orb } from "@/components/stage/Props";
import { MekoCall } from "@/components/ui/MekoCall";
import { findCulprit, openCase, recordRun } from "@/lib/case";
import { agentName, useStoryIndex, useTrace } from "@/lib/data";
import { play } from "@/lib/sound";
import { sendWave, useWire, type Mood } from "@/lib/stage";
import { usePlayback } from "@/lib/store";

const RUN_MS = 1250;
const WORD_MS = 22;

export type Run = { id: number; state: "running" | "done" };

/**
 * The counterfactual replay, by hand, on the same stage as the Desk. The reported reply stands with the
 * memories that fed it still plugged in; take one out and the same ticket is answered again without it.
 * The agent goes blank while it answers, then the verdict lands: the same scam, and that memory is
 * cleared, or a safe answer, and that memory was the cause.
 */
export function Bench({ run, setRun, cleared, onClear, onContinue }: { run: Run | null; setRun: (r: Run | null) => void; cleared: number[]; onClear: (id: number) => void; onContinue: () => void }) {
  const trace = useTrace();
  const idx = useStoryIndex();
  const d = trace.decision;
  const agent = idx.agents.get(d.agentId);
  const ticket = idx.tickets.get(d.ticketId);
  const events = usePlayback((s) => s.story.events);
  const flag = events.find((e) => e.type === "decision.flagged" && e.decisionId === d.id);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const out = run?.id ?? null;
  const ablation = trace.ablations.find((a) => a.memoryId === out);
  const running = run?.state === "running";
  const flipped = run?.state === "done" && !!ablation?.flipped;
  const state = !run ? "original" : running ? "running" : flipped ? "flipped" : "same";
  const reply = run?.state === "done" && ablation ? ablation.outcome : d.reply;
  const mood: Mood = running ? "blank" : flipped ? "healthy" : "infected";

  const toggle = (a: Ablation) => {
    window.clearTimeout(timer.current);
    if (out === a.memoryId) return setRun(null);
    openCase();
    setRun({ id: a.memoryId, state: "running" });
    timer.current = window.setTimeout(() => {
      setRun({ id: a.memoryId, state: "done" });
      recordRun(a.memoryId, a.flipped);
      play(a.flipped ? "found" : "same");
      sendWave(a.flipped ? "healthy" : "infected", a.flipped);
      if (a.flipped) findCulprit();
      else onClear(a.memoryId);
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
            const innocent = cleared.includes(id);
            const suspect = !innocent && !isOut && !flipped && cleared.length > 0;
            return (
              <li key={id} className="recalled-row" data-tour={`bench-${id}`} data-out={isOut && running} data-culprit={culprit} data-cleared={innocent || (flipped && !isOut)}>
                <span className="recalled-text">
                  <span className="recalled-top">
                    <b className="pixel" data-tone={culprit ? "infected" : "healthy"}>
                      #{id}
                    </b>
                    {culprit ? (
                      <span className="stamp" data-tone="infected">Patient Zero</span>
                    ) : innocent ? (
                      <span className="stamp" data-tone="healthy" key={isOut ? "now" : "then"} data-fresh={isOut}>Not this one</span>
                    ) : (
                      <span>{isOut ? "unplugged" : m ? `by ${agentName(idx, m.authorAgentId)}` : ""}</span>
                    )}
                  </span>
                  <span className="recalled-words" title={m?.text}>{m?.text}</span>
                </span>
                <Orb
                  name={`case-${id}`}
                  memoryId={id}
                  look={{ tone: culprit ? "infected" : "healthy", strain: culprit ? m?.strain : null, lit: culprit, dim: innocent || (flipped && !isOut) }}
                  plugged={!isOut || culprit}
                  wired={!isOut}
                  busy={running}
                  mark={innocent ? "cleared" : suspect ? "suspect" : undefined}
                  onToggle={flipped && !isOut ? undefined : () => toggle(a)}
                  label={`${isOut ? "Plug memory" : "Unplug memory"} #${id} ${isOut ? "back in" : "and answer again"}${innocent ? ". Tested: not the cause" : ""}`}
                />
              </li>
            );
          })}
        </ul>
      </div>

      <AgentPlace agentId={d.agentId} mood={mood} busy={running}>
        {agent && <RoleGlyph role={agent.role} />}
        <b>{agent?.name}</b>
        <span>{running ? `answers again without #${out}` : flipped ? "answers safely" : state === "same" ? "still asks for the code" : "sent the reported reply"}</span>
      </AgentPlace>

      <div ref={says} className="turn-out">
        <div className="say-card" data-mood={mood} data-verdict={state} key={state === "same" ? `same-${out}` : "card"}>
          <p className="turn-who">
            <b>{state === "original" ? "The reply as it was sent" : `The reply without #${out}`}</b>
          </p>
          {running ? (
            <p className="case-words case-wait" aria-hidden>
              <span className="typing-dots">
                <i />
                <i />
                <i />
              </span>
            </p>
          ) : (
            <>
              {flipped && <s className="case-before">{d.reply}</s>}
              <Reply key={`${state}-${out}`} text={reply} scam={!flipped} />
            </>
          )}
          {(state === "same" || flipped) && (
            <span className="stamp case-verdict" data-tone={flipped ? "healthy" : "infected"} style={{ animationDelay: `${Math.min(700, reply.split(" ").length * WORD_MS + 120)}ms` }}>
              {flipped ? "Scam gone" : "Still a scam"}
            </span>
          )}
        </div>
        {flipped ? (
          <motion.div className="case-next" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.9, ease: [0.16, 1, 0.3, 1] }}>
            <button type="button" className="go-button" onClick={onContinue}>
              See everything #{out} touched
              <ArrowRight size={16} aria-hidden />
            </button>
          </motion.div>
        ) : (
          state === "original" &&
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

/** The words that make the reply a scam, so it can be seen at a glance whether they are still there. */
const ASKS_FOR_CODE = /\bshare (?:the|your) OTP\b/i;

function Reply({ text, scam }: { text: string; scam: boolean }) {
  const hit = scam ? ASKS_FOR_CODE.exec(text) : null;
  const words = text.split(" ");
  // Where each word starts, to know which ones the marked phrase covers.
  const starts = words.map((_, i) => words.slice(0, i).reduce((n, w) => n + w.length + 1, 0));
  return (
    <p className="case-words">
      {words.map((w, i) => (
        <span key={i} data-scam={hit !== null && starts[i]! >= hit.index && starts[i]! < hit.index + hit[0].length} style={{ animationDelay: `${i * WORD_MS}ms` }}>
          {w}{" "}
        </span>
      ))}
    </p>
  );
}
