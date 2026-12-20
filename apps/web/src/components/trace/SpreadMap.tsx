"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { Orb } from "@/components/stage/Props";
import { agentName, storyClock, useStoryIndex, useTrace } from "@/lib/data";
import { count } from "@/lib/plural";
import { caseTimes } from "@/lib/shift";
import { usePlayback } from "@/lib/store";

/** How long the outbreak takes to draw itself. */
const DRAW_MS = 2600;

/**
 * Contact tracing as it happened. Memory #42 sits where it was saved; every agent it reached has a line,
 * and every harmful reply is a customer on that line, at the moment it was sent. Move along the map to
 * stop the outbreak at any second; pick a customer to read what they were told.
 */
export function SpreadMap({ picked, onPick }: { picked: string | null; onPick: (ticket: string) => void }) {
  const trace = useTrace();
  const idx = useStoryIndex();
  const story = usePlayback((s) => s.story);
  const now = usePlayback((s) => s.t);
  const hover = usePlayback((s) => s.hover);
  const [run, setRun] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const recall = trace.recall;

  const map = useMemo(() => {
    if (!recall) return null;
    const saved = story.events.find((e) => e.type === "memory.written" && e.memory.id === recall.patientZeroId)?.t ?? 0;
    const end = caseTimes(story).flaggedAt;
    const replies = recall.affectedTickets
      .map((ticket) => {
        const d = idx.decisionByTicket.get(ticket);
        return { ticket, agent: d?.agentId ?? "", customer: idx.tickets.get(ticket)?.customer ?? "", sent: (d && idx.decisionAt.get(d.id)) ?? 0 };
      })
      .sort((a, b) => a.sent - b.sent);
    // Agents in the order it reached them.
    const agents = [...new Set(replies.map((r) => r.agent))];
    const ticks: number[] = [];
    for (let t = Math.ceil(saved / 10_000) * 10_000; t < end - 8000; t += 10_000) ticks.push(t);
    return { saved, end, replies, agents, ticks };
  }, [recall, story, idx]);
  if (!recall || !map) return null;

  const { saved, end, replies, agents, ticks } = map;
  const pct = (t: number) => ((t - saved) / (end - saved)) * 100;
  const delay = (t: number) => `${Math.round((pct(t) / 100) * DRAW_MS)}ms`;
  const author = idx.memories.get(recall.patientZeroId)?.authorAgentId;
  const reached = at === null ? replies : replies.filter((r) => r.sent <= at);
  const who = count(new Set(reached.map((r) => r.agent)).size, "agent");
  const told = count(reached.length, "customer");

  // Left and right walk the replies in the order they were sent.
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = replies.findIndex((r) => r.ticket === picked);
    const next = replies[Math.max(0, Math.min(replies.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)))]!;
    onPick(next.ticket);
    track.current?.querySelector<HTMLButtonElement>(`[data-id="${next.ticket}"]`)?.focus();
  };

  return (
    <section className="spread" aria-label="Contact tracing">
      <header className="spread-head">
        <h2>{at === null ? `${who} and ${told} in ${Math.round((replies.at(-1)!.sent - saved) / 1000)} seconds` : `By ${storyClock(at)} it had reached ${who} and ${told}`}</h2>
        <button type="button" className="quiet-button" onClick={() => setRun((r) => r + 1)}>
          Play it again
        </button>
      </header>
      <div className="spread-body" key={run}>
        <div className="spread-root">
          <Orb name={`case-${recall.patientZeroId}`} memoryId={recall.patientZeroId} look={{ tone: "infected", strain: trace.patientZero?.strain, lit: true }} wired={false} label={`Memory #${recall.patientZeroId}`} />
          <b className="pixel">#{recall.patientZeroId}</b>
          <span>
            saved by {author ? agentName(idx, author) : "an agent"}
            <br />
            at {storyClock(saved)}
          </span>
        </div>
        <div className="spread-links" aria-hidden>
          {agents.map((a, i) => {
            const y = ((i + 0.5) / agents.length) * 100;
            const first = replies.find((r) => r.agent === a)!.sent;
            return (
              <svg key={a} viewBox="0 0 100 100" preserveAspectRatio="none" style={{ animationDelay: delay(first - 2600) }} data-off={at !== null && first > at}>
                <path d={`M0 50 C55 50 45 ${y} 100 ${y}`} />
              </svg>
            );
          })}
        </div>
        <div
          ref={track}
          className="spread-lanes"
          onKeyDown={onKey}
          onPointerMove={(e) => {
            const r = track.current!.querySelector(".spread-line")!.getBoundingClientRect();
            const k = (e.clientX - r.left) / r.width;
            setAt(k < 0 || k > 1 ? null : saved + k * (end - saved));
          }}
          onPointerLeave={() => setAt(null)}
        >
          {agents.map((a) => {
            const agent = idx.agents.get(a);
            const mine = replies.filter((r) => r.agent === a);
            const first = mine[0]!.sent;
            return (
              <div key={a} className="spread-lane" data-off={at !== null && first > at} onPointerEnter={() => hover({ kind: "agent", id: a })} onPointerLeave={() => hover(null)}>
                <span className="spread-agent" style={{ animationDelay: delay(first - 900) }}>
                  {agent && <RoleGlyph role={agent.role} color="var(--infected)" />}
                  {agent?.name}
                </span>
                <div className="spread-line">
                  <i style={{ left: `${pct(first)}%`, animationDelay: delay(first), animationDuration: `${DRAW_MS - (pct(first) / 100) * DRAW_MS}ms` }} />
                  {mine.map((r) => {
                    const fixed = idx.correctedAt.get(r.ticket);
                    return (
                      <button
                        key={r.ticket}
                        type="button"
                        className="spread-reply"
                        data-id={r.ticket}
                        data-fixed={fixed !== undefined && now >= fixed}
                        data-off={at !== null && r.sent > at}
                        data-side={pct(r.sent) > 84 ? "left" : "right"}
                        aria-pressed={picked === r.ticket}
                        aria-label={`${r.customer}, told at ${storyClock(r.sent)}`}
                        style={{ left: `${pct(r.sent)}%`, animationDelay: delay(r.sent) }}
                        onClick={() => onPick(r.ticket)}
                        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setAt(r.sent)}
                        onBlur={() => setAt(null)}
                      >
                        <i aria-hidden />
                        <span>{r.customer}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div className="spread-axis mono" aria-hidden>
            {ticks.map((t) => (
              <span key={t} style={{ left: `${pct(t)}%` }}>
                {storyClock(t)}
              </span>
            ))}
            <span data-end>reported</span>
            {at !== null && <i style={{ left: `${pct(at)}%` }} />}
            <em key={run} />
          </div>
        </div>
      </div>
    </section>
  );
}
