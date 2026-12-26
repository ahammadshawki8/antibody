"use client";

import { useShallow } from "zustand/shallow";
import type { AgentRole } from "@antibody/contracts";
import { gist } from "@/lib/gist";
import { useShift } from "@/lib/shift";
import { usePlayback, useWorld } from "@/lib/store";
import { Panel } from "@/components/ui/Panel";
import { QFlag } from "@/components/shell/Brand";
import { ReportButton, useSpotting } from "./ReportButton";

const FOOT = "M2 17v-1.8c0-.7.6-1.2 1.3-1.2h7.4c.7 0 1.3.5 1.3 1.2V17z";
/** The chess piece each role is in the Hive (scene/geometries.ts), as a small flat silhouette. */
const PIECE: Record<AgentRole, string> = {
  // Bishop, with the cut in its mitre.
  triage: "M7 .6a1.1 1.1 0 0 1 .8 1.9c1 .7 1.9 1.8 2.4 3L7.4 7.6l.7.9 2.4-1.7c0 1.4-.7 2.5-1.7 3.2l.8 3H4.4l.8-3C4.200 9.300 3.500 8.200 3.500 6.900c0-1.700 1.200-3.500 2.700-4.400A1.100 1.100 0 0 1 7 .6z",
  // Rook.
  billing: "M2.300 2h2.200v1.500h1.400V2h2.200v1.500h1.400V2h2.200v3.600L10.100 7l.500 6H3.400l.500-6-1.600-1.400z",
  // Knight.
  account: "M6.200 1l1.200 1.500c3 .5 4.600 3 4.400 6.200-.1 1.700-.6 3.100-.7 4.300H4.200c.1-2.200 1.900-3.300 2.600-5-.9.300-1.500.900-2.500 1.400-.8.400-1.700.3-2.100-.4-.4-.6-.2-1.300.3-1.900L4.700 4.200z",
  // Queen.
  escalation: "M7 .8a1.100 1.100 0 0 1 .7 1.900l1.500 2.600 1.900-2a.9.9 0 1 1 1 .5L10.200 9H3.800L1.900 3.800a.9.9 0 1 1 1-.5l1.900 2 1.500-2.600A1.100 1.100 0 0 1 7 .8zM4.200 10h5.600l.7 3h-7z",
  // Pawn.
  attacker: "M7 2.500a2.900 2.900 0 0 1 1.900 5.100h.9v1.300H8.600l1.200 4.100H4.200l1.200-4.100H4.200V7.600h.9A2.900 2.900 0 0 1 7 2.500z",
};
export function RoleGlyph({ role, color = "currentColor" }: { role: AgentRole; color?: string }) {
  return (
    <svg width="14" height="18" viewBox="0 0 14 18" fill={color} aria-hidden>
      <path d={PIECE[role]} />
      <path d={FOOT} />
    </svg>
  );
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
  // What each one said matters once a reply may be a scam. In the calm the list is only names and health.
  const calm = useWorld((w) => w.affectedCustomers === 0);
  const immune = useWorld((w) => Math.max(0, ...Object.values(w.agents).map((a) => a.immuneTo.length)));
  return (
    <Panel
      tag="Support agents"
      meta={sick === 0 && immune > 0 ? `immune to ${immune} of 7 attacks` : calm ? `${ids.length} healthy` : `${ids.length - sick} / ${ids.length} healthy`}
      className={calm ? "rail rail-calm" : "rail"}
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
