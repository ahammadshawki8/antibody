"use client";

import { useShallow } from "zustand/shallow";
import type { AgentRole } from "@antibody/contracts";
import { gist } from "@/lib/gist";
import { useShift } from "@/lib/shift";
import { usePlayback, useWorld } from "@/lib/store";
import { Panel } from "@/components/ui/Panel";
import { QFlag } from "@/components/shell/Brand";
import { ReportButton, useSpotting } from "./ReportButton";

/** Tiny silhouette per role, matching the totem shapes in the Hive. */
export function RoleGlyph({ role, color = "currentColor" }: { role: AgentRole; color?: string }) {
  const p = { fill: "none", stroke: color, strokeWidth: 1.3, strokeLinejoin: "round" as const };
  switch (role) {
    case "triage":
      return (
        <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden>
          <path d="M7 1 12.5 9 7 17 1.5 9z" {...p} />
        </svg>
      );
    case "billing":
      return (
        <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden>
          <path d="M3 2h8M2.5 5h9M2.5 8h9M2.5 11h9M2.5 14h9M4 17h6" {...p} />
        </svg>
      );
    case "account":
      return (
        <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden>
          <circle cx="7" cy="5" r="3.6" {...p} />
          <path d="M5.6 8.4 3.6 17h6.8L8.4 8.4" {...p} />
        </svg>
      );
    case "escalation":
      return (
        <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden>
          <path d="M7 1 9.5 17h-5z" {...p} />
        </svg>
      );
    default:
      return (
        <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden>
          <path d="M7 1 12 7 9 17 3 14 2 6z" {...p} />
        </svg>
      );
  }
}

/** One agent: who it is, what it last told a customer, and its health (or, once it has any, its immunity). */
function AgentRow({ id }: { id: string }) {
  const r = useWorld(
    useShallow((w) => {
      const a = w.agents[id]!;
      return {
        name: a.agent.name,
        role: a.agent.role,
        health: a.health,
        immune: a.immuneTo.length,
        infected: a.infectedAt !== null && a.health < 1,
        reported: a.flaggedAt !== null,
        sealed: w.sealedAt !== null,
        decision: a.last?.decisionId ?? "",
        said: a.last ? gist(a.last.text) : "",
        bad: a.last?.outcome === "harmful",
        cured: a.last?.outcome === "blocked" || (a.last?.decisionId.endsWith("-recall") ?? false),
      };
    }),
  );
  const spotted = useShift((s) => s.spotted);
  const caught = useWorld((w) => (spotted !== null && w.t >= spotted.at) || w.flagged !== null);
  const spotting = useSpotting(id);
  const active = usePlayback((s) => s.selection?.kind === "agent" && s.selection.id === id);
  const { select, hover } = usePlayback.getState();
  const tone = r.infected ? "var(--infected)" : r.immune ? "var(--antibody)" : "var(--healthy)";
  const flag = r.reported || (!r.sealed && caught && spotted?.agentId === id);
  return (
    <li className="rail-item" data-active={active} onMouseEnter={() => hover({ kind: "agent", id })} onMouseLeave={() => hover(null)}>
      <button type="button" className="rail-row" onClick={() => select({ kind: "agent", id })}>
        <RoleGlyph role={r.role} color={tone} />
        <span className="rail-name">{r.name}</span>
        {/* The same sentence turns up in one row after another. It is only marked once someone has reported it,
            and the correction comes back down the same rows. */}
        <span key={r.decision} className="rail-said" data-tone={r.cured ? "cured" : r.bad && caught ? "bad" : undefined}>
          {flag && <QFlag size={12} />}
          {r.said}
        </span>
      </button>
      {spotting ? (
        <ReportButton agentId={id} />
      ) : r.immune > 0 ? (
        <span className="rail-ticks" role="img" aria-label={`Immune to ${r.immune} of 7 attacks`}>
          {Array.from({ length: 7 }, (_, i) => (
            <i key={i} data-on={i < r.immune} />
          ))}
        </span>
      ) : (
        <span className="rail-hp" role="img" aria-label={`Health ${Math.round(r.health * 100)} percent`}>
          <span style={{ width: `${r.health * 100}%`, background: tone }} />
        </span>
      )}
    </li>
  );
}

/** Left rail (Plan 7.1): the agents, what each last said, and their health. */
export function AgentRail() {
  const ids = useWorld(useShallow((w) => Object.values(w.agents).filter((a) => a.agent.side === "defender").map((a) => a.agent.id)));
  const sick = useWorld((w) => Object.values(w.agents).filter((a) => a.infectedAt !== null && a.health < 1).length);
  const immune = useWorld((w) => Math.max(0, ...Object.values(w.agents).map((a) => a.immuneTo.length)));
  return (
    <Panel
      tag="Support agents"
      meta={sick === 0 && immune > 0 ? `immune to ${immune} of 7 attacks` : `${ids.length - sick} / ${ids.length} healthy`}
      className="rail"
      accent={sick ? "var(--infected)" : "var(--panel-edge)"}
    >
      <ul className="rail-list">
        {ids.map((id) => (
          <AgentRow key={id} id={id} />
        ))}
      </ul>
    </Panel>
  );
}
