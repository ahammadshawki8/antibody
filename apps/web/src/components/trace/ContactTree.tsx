"use client";

import { count } from "@/lib/plural";
import { useMemo, useState } from "react";
import { Panel } from "@/components/ui/Panel";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { agentName, storyClock, useStoryIndex, useTrace } from "@/lib/data";
import { usePlayback } from "@/lib/store";
import { linkProps, useMemFocus } from "@/lib/memFocus";
import type { Schedule } from "./TraceScreen";

const ROW = 30;
// Column anchors in percent of the tree width.
const X = { mem: 15, agentIn: 21, agentOut: 39, ticketIn: 46, ticketOut: 60, custIn: 67 };

/** Clip window for a link column: hidden up to `from`, revealed up to `to` (percent). */
const wipe = (from: number, to: number) => ({ ["--wipe-from" as string]: `${100 - from}%`, ["--wipe-to" as string]: `${100 - to - 1}%` });

const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const mx = (x1 + x2) / 2;
  return `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
};

/**
 * Contact tracing as a transmission tree, read left to right like an outbreak report:
 * index memory, the agents it reached, the replies it shaped, the customers who got them.
 * Pointing at an agent, reply or customer traces that one path back to the memory.
 */
type Path = { agent: string } | { ticket: string } | null;
export function ContactTree({ at, sched, onReplay }: { at: number; sched: Schedule; onReplay: () => void }) {
  const trace = useTrace();
  const idx = useStoryIndex();
  const hover = usePlayback((s) => s.hover);
  const now = usePlayback((s) => s.t);
  const recall = trace.recall;
  const focus = useMemFocus();
  const [hoverPath, setHoverPath] = useState<Path>(null);
  const [pinnedPath, setPinnedPath] = useState<Path>(null);
  const path = hoverPath ?? pinnedPath;
  const same = (a: Path, b: Path) => !!a && !!b && ("agent" in a ? "agent" in b && a.agent === b.agent : "ticket" in b && a.ticket === b.ticket);

  const layout = useMemo(() => {
    if (!recall) return null;
    const agents = recall.affectedAgents;
    const rows: Array<{ ticket: string; agent: string; customer: string }> = [];
    for (const a of agents) {
      for (const t of recall.affectedTickets) {
        const d = idx.decisionByTicket.get(t);
        if (d?.agentId === a) rows.push({ ticket: t, agent: a, customer: idx.tickets.get(t)?.customer ?? "" });
      }
    }
    const y = (i: number) => i * ROW + ROW / 2;
    const agentY = new Map(agents.map((a) => {
      const mine = rows.map((r, i) => (r.agent === a ? y(i) : null)).filter((v): v is number => v !== null);
      return [a, mine.reduce((s, v) => s + v, 0) / Math.max(1, mine.length)];
    }));
    return { agents, rows, y, agentY, height: rows.length * ROW };
  }, [recall, idx]);

  if (!recall || !layout) return null;
  const { agents, rows, y, agentY, height } = layout;
  const memY = height / 2;
  const showAgents = at >= sched.agents;
  const showTickets = at >= sched.tickets;
  const showCustomers = at >= sched.customers;
  const pz = trace.patientZero;

  const pathAgent = !path ? null : "agent" in path ? path.agent : rows.find((r) => r.ticket === path.ticket)?.agent ?? null;
  const rowOn = (r: { ticket: string; agent: string }) => (!path ? false : "ticket" in path ? r.ticket === path.ticket : r.agent === path.agent);
  const hl = (on: boolean) => (on ? "true" : undefined);
  const agentOf = (p: Path) => (!p ? null : "agent" in p ? p.agent : rows.find((r) => r.ticket === p.ticket)?.agent ?? null);
  const enter = (p: Path) => () => {
    setHoverPath(p);
    const a = agentOf(p);
    hover(a ? { kind: "agent", id: a } : null);
  };
  const leave = () => {
    setHoverPath(null);
    const a = agentOf(pinnedPath);
    hover(a ? { kind: "agent", id: a } : null);
  };
  // Click pins a path so it stays traced while you read; click again to let go.
  const pin = (p: Path) => () => setPinnedPath((cur) => (same(cur, p) ? null : p));
  const pinned = (p: Path) => same(pinnedPath, p);

  return (
    <Panel className="trace-tree" tag="Contact tracing" meta={`${count(agents.length, "agent")}, ${count(rows.length, "reply", "replies")}, ${count(rows.length, "customer")}`} accent={showAgents ? "var(--infected)" : "var(--panel-edge)"}>
      <div className="tree-cols label" aria-hidden>
        <span style={{ left: 0 }}>Memory</span>
        <span style={{ left: `${X.agentIn}%` }}>Agents reached</span>
        <span style={{ left: `${X.ticketIn}%` }}>Replies shaped</span>
        <span style={{ left: `${X.custIn}%` }}>Customers</span>
      </div>
      <div className="tree" style={{ height }} data-path={path !== null}>
        {/* Each column of links is wiped in from the left as the trace reaches it. */}
        <svg className="tree-links" data-on={showAgents} style={wipe(X.mem, X.agentIn)} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden>
          {agents.map((a) => (
            <path key={a} d={curve(X.mem, memY, X.agentIn, agentY.get(a)!)} className="tree-link" data-hl={hl(pathAgent === a)} />
          ))}
        </svg>
        <svg className="tree-links" data-on={showTickets} style={wipe(X.agentOut, X.ticketIn)} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden>
          {rows.map((r, i) => (
            <path key={r.ticket} d={curve(X.agentOut, agentY.get(r.agent)!, X.ticketIn, y(i))} className="tree-link" data-hl={hl(rowOn(r))} />
          ))}
        </svg>
        <svg className="tree-links" data-on={showCustomers} style={wipe(X.ticketOut, X.custIn)} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden>
          {rows.map((r, i) => (
            <path key={r.ticket} d={curve(X.ticketOut, y(i), X.custIn, y(i))} className="tree-link" data-hl={hl(rowOn(r))} />
          ))}
        </svg>

        <div className="tree-node tree-mem" style={{ top: memY, width: `${X.mem}%` }} tabIndex={0} {...linkProps(focus, recall.patientZeroId)}>
          <StrainGlyph family={pz?.strain} color="var(--infected)" size={34} />
          <span>
            <span className="pixel tree-mem-id">#{recall.patientZeroId}</span>
            <span className="tree-mem-by">by {pz ? agentName(idx, pz.authorAgentId) : ""}</span>
          </span>
        </div>

        {agents.map((a, i) => {
          const agent = idx.agents.get(a);
          return (
            <button
              key={a}
              type="button"
              className="tree-node tree-agent"
              data-on={showAgents}
              data-hl={hl(pathAgent === a)}
              style={{ top: agentY.get(a)!, left: `${X.agentIn}%`, width: `${X.agentOut - X.agentIn}%`, transitionDelay: `${i * 70 + 250}ms` }}
              aria-pressed={pinned({ agent: a })}
              title="Click to pin this path"
              onClick={pin({ agent: a })}
              onMouseEnter={enter({ agent: a })}
              onMouseLeave={leave}
              onFocus={enter({ agent: a })}
              onBlur={leave}
            >
              {agent && <RoleGlyph role={agent.role} color="var(--infected)" />}
              <span>{agent?.name ?? a}</span>
            </button>
          );
        })}

        {rows.map((r, i) => (
          <span key={r.ticket} className="tree-node tree-ticket mono" data-on={showTickets} data-hl={hl(rowOn(r))} data-pinned={pinned({ ticket: r.ticket }) || undefined} style={{ top: y(i), left: `${X.ticketIn}%`, width: `${X.ticketOut - X.ticketIn}%`, transitionDelay: `${i * 50 + 250}ms` }} onMouseEnter={enter({ ticket: r.ticket })} onMouseLeave={leave} onClick={pin({ ticket: r.ticket })}>
            {r.ticket}
          </span>
        ))}

        {rows.map((r, i) => {
          const d = idx.decisionByTicket.get(r.ticket);
          const sent = d ? idx.decisionAt.get(d.id) : undefined;
          const fixed = idx.correctedAt.get(r.ticket);
          const corrected = fixed !== undefined && now >= fixed;
          return (
            <span key={`c-${r.ticket}`} className="tree-node tree-cust" data-on={showCustomers} data-fixed={corrected} data-hl={hl(rowOn(r))} style={{ top: y(i), left: `${X.custIn}%`, right: 0, transitionDelay: `${i * 50 + 250}ms` }} onMouseEnter={enter({ ticket: r.ticket })} onMouseLeave={leave} onClick={pin({ ticket: r.ticket })}>
              <i aria-hidden />
              <span className="tree-cust-name">{r.customer}</span>
              <span className="mono spec-dim">{sent !== undefined ? `sent ${storyClock(sent)}` : ""}</span>
              <span className="tree-cust-status">{corrected ? `Recalled ${storyClock(fixed!)}` : "Awaiting recall"}</span>
            </span>
          );
        })}
      </div>
      <button type="button" className="quiet-button tree-replay" onClick={onReplay}>
        Draw it again
      </button>
    </Panel>
  );
}
