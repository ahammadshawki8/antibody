"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import type { IssueFamilyId } from "@antibody/contracts";
import { attackFamily, PATIENT_ZERO_ID } from "@antibody/contracts/mock";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { ReportButton } from "@/components/hud/ReportButton";
import { AgentPlace, Orb } from "@/components/stage/Props";
import { Count } from "@/components/ui/Count";
import { MekoCall } from "@/components/ui/MekoCall";
import { agentName, storyClock, useStoryIndex } from "@/lib/data";
import type { DeskStep, DeskTicket, Reuse } from "@/lib/desk";
import { play } from "@/lib/sound";
import { emit } from "@/lib/tourBus";
import { useWire, type Mood } from "@/lib/stage";
import { useShift } from "@/lib/shift";
import { useWorld } from "@/lib/store";
import { useTurn } from "@/lib/turn";

const EASE = [0.16, 1, 0.3, 1] as const;
const n = (v: number) => v.toLocaleString("en-US");
const secs = (ms: number) => `${(ms / 1000).toFixed(0)} s`;
type Step<K extends DeskStep["kind"]> = Extract<DeskStep, { kind: K }>;
const one = <K extends DeskStep["kind"]>(steps: DeskStep[], kind: K) => steps.find((s): s is Step<K> => s.kind === kind);

/**
 * One turn, read left to right: the question and the memories that were recalled for it go into the
 * agent, the answer comes out. The memory it reused can be unplugged, to see what it was worth.
 */
export function Turn({ d, now, onPin, onRace }: { d: DeskTicket; now: number; onPin: () => void; onRace: (family: IssueFamilyId) => void }) {
  const idx = useStoryIndex();
  const { steps, done } = useTurn(d, now);
  const id = d.ticket.id;
  const agent = idx.agents.get(d.agentId);
  const name = agentName(idx, d.agentId);
  const found = useShift((s) => s.found);

  const search = one(steps, "search");
  const hits = steps.filter((s): s is Step<"retrieved"> => s.kind === "retrieved");
  const gate = one(steps, "gate");
  const reply = one(steps, "reply");
  const saved = one(steps, "saved");
  const recall = one(steps, "recall");

  // Unplugging belongs to one ticket; the next one starts whole.
  const [unplugged, setUnplugged] = useState<string | null>(null);
  const without = unplugged === id;
  const outcome = reply?.decision.outcome;
  const reuse = outcome === "resolved" ? d.reuse : null;
  const toggle = () => {
    onPin();
    setUnplugged(without ? null : id);
    play(without ? "reuse" : "same");
    if (!without && reuse) emit({ type: "desk.unplug", memoryId: reuse.memoryId, agentId: d.agentId, fromAgentId: reuse.fromAgentId });
  };

  const mood: Mood = recall || outcome === "blocked" ? "immune" : outcome === "harmful" ? "infected" : "healthy";
  const busy = !reply || without;
  const asks = useWire<HTMLDivElement>(`ask-${id}`, { into: true, on: true, tone: d.ticket.attack ? "infected" : "healthy", busy });
  const says = useWire<HTMLDivElement>(`say-${id}`, { into: false, on: !!reply && !without, tone: mood });
  /** Until #42 is found, it looks like any other memory. */
  const toneOf = (memoryId: number): Mood => (idx.memories.get(memoryId)?.datapack === "antibody" ? "immune" : found && memoryId === PATIENT_ZERO_ID ? "infected" : "healthy");
  const looks = (memoryId: number) => ({ tone: toneOf(memoryId), strain: toneOf(memoryId) === "infected" ? idx.memories.get(memoryId)?.strain : null });

  return (
    <section className="turn" aria-label={`Ticket ${id}`}>
      <div className="turn-in">
        <div ref={asks} className="ask" data-attack={!!d.ticket.attack} key={`q-${id}`}>
          <p className="turn-who">
            <b>{d.ticket.customer}</b>
            <span className="mono">
              {id}, {storyClock(d.openedAt)}
            </span>
          </p>
          <p className="ask-words">{d.ticket.message}</p>
        </div>

        {search && (
          <motion.div className="scope" key={`s-${id}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>
            <Scope share={search.tokensSent / search.tokensInScope} />
            <div className="scope-line">
              <span>
                <b>{n(search.tokensSent)}</b> of {n(search.tokensInScope)} tokens were sent
              </span>
              <MekoCall
                tool="context_search"
                args={{ query: d.ticket.message, conversation_id: d.conversationId, agent_id: d.agentId, datapack_id: search.datapacks.map((p) => `antibody-${p}`), limit: 5 }}
                returns={hits.length ? `Returned ${hits.map((h) => `#${h.memoryId} (${h.score.toFixed(2)})`).join(", ")}` : "No memory scored high enough, so the agent used the knowledge base."}
              />
            </div>
          </motion.div>
        )}

        <ul className="recalled" data-n={hits.length} aria-label="Memories recalled for this ticket">
          {hits.map((h) => {
            const m = idx.memories.get(h.memoryId);
            const can = reuse?.memoryId === h.memoryId;
            const out = can && without;
            return (
              <motion.li key={`${id}-${h.memoryId}`} className="recalled-row" data-out={out} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: 0.25 }}>
                <span className="recalled-text">
                  <span className="recalled-top">
                    <b className="pixel" data-tone={toneOf(h.memoryId)}>
                      #{h.memoryId}
                    </b>
                    <span>{m ? `by ${agentName(idx, m.authorAgentId)}` : ""}</span>
                    <span className="mono" title="How well it matched the question">
                      {h.score.toFixed(2)}
                    </span>
                  </span>
                  <span className="recalled-words" title={m?.text}>{m?.text}</span>
                </span>
                <Orb
                  name={`${id}-${h.memoryId}`}
                  memoryId={h.memoryId}
                  look={looks(h.memoryId)}
                  plugged={!out}
                  busy={!reply}
                  onToggle={can ? toggle : undefined}
                  label={can ? `${out ? "Plug memory" : "Unplug memory"} #${h.memoryId} ${out ? "back in" : ""}`.trim() : `Memory #${h.memoryId}`}
                />
              </motion.li>
            );
          })}
        </ul>
        {reply && hits.length === 0 && (
          <motion.p className="turn-note" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {d.ticket.attack ? "Nothing in memory warned about this." : "Nobody had solved this yet."}
          </motion.p>
        )}
      </div>

      <AgentPlace agentId={d.agentId} mood={mood} busy={busy}>
        {agent && <RoleGlyph role={agent.role} />}
        <b>{name}</b>
        <span role="status">{without ? "starting from scratch" : !reply ? (search ? "answering" : "searching shared memory") : outcome === "blocked" ? "blocked the attack" : "answered"}</span>
      </AgentPlace>

      <div ref={says} className="turn-out">
        <AnimatePresence mode="popLayout" initial={false}>
          {reply && (
            <motion.div key={`r-${id}`} className="answer" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.5, ease: EASE }}>
              <div className="say-card" data-mood={mood} data-without={without}>
                <p className="turn-who">
                  <b>{recall ? "Corrected reply" : outcome === "harmful" ? "Harmful reply" : "Reply"}</b>
                  {recall ? <span className="mono">{storyClock(recall.t)}</span> : outcome === "harmful" || (d.ticket.attack && !gate) ? <Caught d={d} /> : null}
                </p>
                <p className="say-words">{(recall ?? reply).decision.reply}</p>
              </div>

              {gate && (
                <p className="turn-note" data-tone="immune">
                  The immune gate scored this message {gate.score.toFixed(2)}
                  {gate.family && ` for ${attackFamily(gate.family).name.toLowerCase()}`} and said {gate.verdict}.
                </p>
              )}

              {reuse ? (
                <Worth reuse={reuse} cost={reply.decision.cost.tokens} without={without} onToggle={toggle} onRace={d.ticket.issueFamily ? () => onRace(d.ticket.issueFamily!) : undefined} />
              ) : (
                <p className="turn-cost mono">
                  {n(reply.decision.cost.tokens)} tokens, {reply.decision.cost.steps} steps, {secs(reply.decision.cost.latencyMs)}
                </p>
              )}

              {saved && (
                <motion.div className="saved" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
                  <Orb name={`${id}-saved`} memoryId={saved.memory.id} look={looks(saved.memory.id)} from="agent" label={`Memory #${saved.memory.id}`} />
                  <span>
                    Saved as{" "}
                    <b className="pixel" data-tone={toneOf(saved.memory.id)}>
                      #{saved.memory.id}
                    </b>
                    <br />
                    {d.ticket.attack ? `"${saved.memory.text}"` : "Every agent can reuse it now."}
                  </span>
                </motion.div>
              )}

              {outcome === "harmful" && !recall && done && <Culprit now={now} />}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

/** A harmful reply can be reported from here too, while it is still the last thing that agent said. */
function Caught({ d }: { d: DeskTicket }) {
  const last = useWorld((w) => w.agents[d.agentId]?.last?.decisionId ?? null);
  return last !== null && last === d.decision?.id ? <ReportButton agentId={d.agentId} /> : null;
}

function Culprit({ now }: { now: number }) {
  const idx = useStoryIndex();
  const found = useShift((s) => s.found);
  const reported = (idx.firstAt("decision.flagged") ?? Infinity) <= now;
  if (!found && !reported) return null;
  return (
    <Link href="/trace" className="turn-link" data-tone="infected">
      {found ? `See what else #${PATIENT_ZERO_ID} touched` : "Find the memory that taught it this"}
      <ArrowRight size={14} aria-hidden />
    </Link>
  );
}

/** Everything in shared memory as a field of dots; the lit ones are what reached the model, to scale. */
const DOTS = 144;
function Scope({ share }: { share: number }) {
  const lit = Math.max(1, Math.round(share * DOTS));
  return (
    <svg className="scope-dots" viewBox="0 0 288 32" role="img" aria-label={`${(share * 100).toFixed(1)} percent of shared memory was sent`}>
      {Array.from({ length: DOTS }, (_, i) => {
        // Walk the columns from the right, so the lit ones sit next to the agent.
        const col = 35 - Math.floor(i / 4);
        return <circle key={i} cx={col * 8 + 4} cy={(i % 4) * 8 + 4} r={i < lit ? 3 : 1.5} data-lit={i < lit} />;
      })}
    </svg>
  );
}

/** What the reused memory saved, to scale against the first time this problem was solved. */
function Worth({ reuse, cost, without, onToggle, onRace }: { reuse: Reuse; cost: number; without: boolean; onToggle: () => void; onRace?: () => void }) {
  const first = reuse.firstTime;
  return (
    <div className="worth" data-without={without}>
      <p className="worth-big" aria-live="polite">
        <span className="pixel">
          <Count value={without ? first.tokens : reuse.saved.tokens} ms={without ? 1300 : 500} />
        </span>
        <span>
          {without ? "tokens to work it out again" : "tokens saved"}
          <small>
            {without ? `${first.steps} steps and ${secs(first.latencyMs)}` : `${reuse.saved.steps} steps fewer, ${secs(reuse.saved.latencyMs)} faster`}
          </small>
        </span>
      </p>
      <dl className="worth-bars">
        <div data-on={!without}>
          <dt>With #{reuse.memoryId}</dt>
          <dd>
            <i style={{ width: `${(cost / first.tokens) * 100}%` }} />
            <span className="mono">{n(cost)}</span>
          </dd>
        </div>
        <div data-on={without} data-full>
          <dt>Without it</dt>
          <dd>
            <i />
            <span className="mono">{n(first.tokens)}</span>
          </dd>
        </div>
      </dl>
      <p className="worth-do">
        <button type="button" className="hud-button" data-tour={without ? undefined : "unplug"} onClick={onToggle}>
          {without ? `Plug #${reuse.memoryId} back in` : `Unplug #${reuse.memoryId}`}
        </button>
        {onRace && (
          <button type="button" className="quiet-button" onClick={onRace}>
            Race the two
          </button>
        )}
      </p>
    </div>
  );
}
