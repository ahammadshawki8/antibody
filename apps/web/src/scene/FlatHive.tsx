"use client";

import { FLOOR_HEXES, agentPosition, axialToWorld, customerPosition, memoryPosition, vaultWorld } from "@/lib/hive";
import { FLIGHT_MS } from "@/lib/world";
import { usePlayback, useWorld } from "@/lib/store";

/**
 * The Hive from straight above, drawn flat, for a browser that cannot draw it in 3D: the same places and the same
 * state, so every screen still means what it says. Agents and memories answer to a click as they do in the scene.
 */
const HEX = Array.from({ length: 6 }, (_, i) => `${Math.cos((i * Math.PI) / 3) * 0.95},${Math.sin((i * Math.PI) / 3) * 0.95}`).join(" ");
const HEALTHY = "var(--text-read)";
const tone = (health: number, immune: boolean) => (health < 1 ? "var(--red)" : immune ? "var(--blue)" : HEALTHY);
const MEMORY: Record<string, string> = { infected: "var(--red)", quarantined: "var(--text-lo)", antibody: "var(--blue)" };

export function FlatHive() {
  const w = useWorld((x) => x);
  const picks = usePlayback((s) => s.screen === "hive");
  const picked = usePlayback((s) => s.selection);
  const select = usePlayback((s) => s.select);
  const agents = Object.values(w.agents);
  const [vx, , vz] = vaultWorld();
  return (
    <svg className="flat-hive" data-picks={picks} viewBox="-17.5 -18 35 34" role="img" aria-label="The Hive, seen from above">
      {FLOOR_HEXES.map((h) => {
        const [x, z] = axialToWorld(h);
        return <polygon key={`${h.q},${h.r}`} points={HEX} transform={`translate(${x} ${z})`} fill="var(--ink-1)" stroke="var(--line)" strokeWidth={0.04} />;
      })}
      <polygon points={HEX} transform={`translate(${vx} ${vz})`} fill="var(--ink-3)" stroke="var(--text-lo)" strokeWidth={0.08} />
      {Object.values(w.edges).map((e) => {
        const m = w.memories[e.memoryId];
        if (!m || !w.agents[e.to]) return null;
        const [x1, , y1] = memoryPosition(m.memory.authorAgentId, m.nth);
        const [x2, , y2] = agentPosition(e.to);
        return <line key={e.key} x1={x1} y1={y1} x2={x2} y2={y2} stroke={e.infected ? "var(--red)" : "var(--line)"} strokeWidth={e.infected ? 0.12 : 0.05} />;
      })}
      {w.flights.map((f) => {
        const m = w.memories[f.memoryId];
        if (!m) return null;
        const u = Math.min(1, Math.max(0, (w.t - f.start) / FLIGHT_MS));
        const [x1, , y1] = memoryPosition(m.memory.authorAgentId, m.nth);
        const [x2, , y2] = agentPosition(f.to);
        return <circle key={f.key} cx={x1 + (x2 - x1) * u} cy={y1 + (y2 - y1) * u} r={0.2} fill={f.infected ? "var(--red)" : HEALTHY} />;
      })}
      {w.customers.map((c) => {
        const [x, , y] = customerPosition(c.index);
        return <circle key={c.ticketId} cx={x} cy={y} r={0.24} fill={c.harmedAt !== null && c.recalledAt === null ? "var(--red)" : "var(--text-lo)"} />;
      })}
      {Object.values(w.memories).map((m) => {
        const [x, , y] = m.status === "quarantined" ? [vx, 0, vz] : memoryPosition(m.memory.authorAgentId, m.nth);
        const on = picked?.kind === "memory" && picked.id === m.memory.id;
        return (
          <circle key={m.memory.id} className="flat-pick" cx={x} cy={y} r={on ? 0.42 : 0.3} fill={MEMORY[m.status] ?? HEALTHY} onClick={() => picks && select({ kind: "memory", id: m.memory.id })}>
            <title>Memory #{m.memory.id}</title>
          </circle>
        );
      })}
      {/* The king: shared memory itself, in the middle. */}
      <circle r={0.75} fill="var(--ink-3)" stroke="var(--text-hi)" strokeWidth={0.1} />
      <path d="M-0.36 0.32L-0.44 -0.24L-0.18 0L0 -0.4L0.18 0L0.44 -0.24L0.36 0.32Z" fill="var(--text-hi)" />
      {agents.map(({ agent, health, immuneTo }) => {
        const [x, , y] = agentPosition(agent.id);
        const c = agent.side === "attacker" ? "var(--red)" : tone(health, immuneTo.length > 0);
        const on = picked?.kind === "agent" && picked.id === agent.id;
        return (
          <g key={agent.id} className="flat-pick" transform={`translate(${x} ${y})`} onClick={() => picks && select({ kind: "agent", id: agent.id })}>
            <circle r={0.72} fill="var(--ink-0)" stroke={c} strokeWidth={on ? 0.26 : 0.16} />
            <circle r={0.3} fill={c} />
            <text y={1.42}>{agent.name}</text>
          </g>
        );
      })}
    </svg>
  );
}
