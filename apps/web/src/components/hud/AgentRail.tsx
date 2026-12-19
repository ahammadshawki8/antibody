"use client";

import { useShallow } from "zustand/shallow";
import type { AgentRole } from "@antibody/contracts";
import { usePlayback, useWorld } from "@/lib/store";
import { Panel } from "@/components/ui/Panel";
import { QFlag } from "@/components/shell/Brand";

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

type Row = { id: string; name: string; role: AgentRole; health: number; immune: number; infected: boolean; flagged: boolean };

/** Left rail (Plan 7.1): agents and their health. */
export function AgentRail() {
  const rows = useWorld(
    useShallow((w) =>
      Object.values(w.agents)
        .filter((a) => a.agent.side === "defender")
        .map((a) => `${a.agent.id}|${a.agent.name}|${a.agent.role}|${a.health.toFixed(2)}|${a.immuneTo.length}|${a.infectedAt !== null && a.health < 1 ? 1 : 0}|${a.flaggedAt !== null ? 1 : 0}`),
    ),
  ).map((s): Row => {
    const [id, name, role, health, immune, infected, flagged] = s.split("|") as [string, string, AgentRole, string, string, string, string];
    return { id, name, role, health: Number(health), immune: Number(immune), infected: infected === "1", flagged: flagged === "1" };
  });
  const selection = usePlayback((s) => s.selection);
  const select = usePlayback((s) => s.select);
  const hover = usePlayback((s) => s.hover);
  const sick = rows.filter((r) => r.infected).length;

  return (
    <Panel tag="Defenders" meta={`${rows.length - sick} / ${rows.length} healthy`} className="rail" accent={sick ? "var(--infected)" : "var(--panel-edge)"}>
      <ul className="rail-list">
        {rows.map((r) => {
          const tone = r.infected ? "var(--infected)" : r.immune ? "var(--antibody)" : "var(--healthy)";
          const active = selection?.kind === "agent" && selection.id === r.id;
          return (
            <li key={r.id}>
              <button
                className="rail-row"
                data-active={active}
                onClick={() => select({ kind: "agent", id: r.id })}
                onMouseEnter={() => hover({ kind: "agent", id: r.id })}
                onMouseLeave={() => hover(null)}
              >
                <RoleGlyph role={r.role} color={tone} />
                <span className="rail-name">{r.name}</span>
                <span className="rail-flag">{r.flagged && <QFlag />}</span>
                <span className="rail-hp" aria-label={`Health ${Math.round(r.health * 100)} percent`}>
                  <span style={{ width: `${r.health * 100}%`, background: tone }} />
                </span>
                <span className="rail-ticks" aria-label={`Immune to ${r.immune} of 7 attack families`}>
                  {Array.from({ length: 7 }, (_, i) => (
                    <i key={i} data-on={i < r.immune} />
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
