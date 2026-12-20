"use client";

import { useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { diveTo } from "@/lib/go";
import { agentPosition, customerPosition, vaultWorld } from "@/lib/hive";
import { useShift } from "@/lib/shift";
import { getWorld, useHeld, usePlayback, useWorld, type Hovered } from "@/lib/store";
import { orbPositions } from "./Orbs";

/** Follows `at()` every frame, so a label stays on a moving orb. */
function Follow({ at, children }: { at: (out: THREE.Vector3) => void; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    if (group.current) at(group.current.position);
  });
  return (
    <group ref={group}>
      <Html center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
        {children}
      </Html>
    </group>
  );
}

const agentTop = (id: string) => (out: THREE.Vector3) => {
  const [x, , z] = agentPosition(id);
  out.set(x, 3.5, z);
};
const orbAt = (id: number) => (out: THREE.Vector3) => {
  const p = orbPositions.get(id);
  if (p) out.copy(p).setY(p.y + 0.75);
};

/** Who or what is under the pointer, and what a click does. */
function HoverTag({ hovered }: { hovered: NonNullable<Hovered> }) {
  const text = useWorld((w): string => {
    if (hovered.kind === "agent") {
      const a = w.agents[hovered.id];
      if (!a) return "";
      const state = a.flaggedAt !== null ? "sent the reported reply. Open the trace" : a.infectedAt !== null && a.health < 1 ? "giving harmful replies" : a.immuneTo.length ? "immune" : "healthy";
      return `${a.agent.name}|${state}`;
    }
    if (hovered.kind === "memory") {
      const m = w.memories[hovered.id];
      if (!m) return "";
      const state = m.status === "antibody" ? "antibody, shared with every agent" : m.status === "quarantined" ? "sealed in the vault" : m.status === "infected" ? "poisoned" : `written by ${w.agents[m.memory.authorAgentId]?.agent.name ?? "an agent"}`;
      return `Memory #${hovered.id}|${state}`;
    }
    if (hovered.kind === "customer") {
      const c = w.customers[hovered.index];
      if (!c) return "";
      return `${c.customer}|${c.recalledAt !== null ? "got a corrected reply" : c.harmedAt !== null ? "was asked for their code" : "asked for help"}. Read the ticket`;
    }
    if (hovered.id === "vault") return "Quarantine vault|where poisoned memories are sealed. Open Immunity";
    if (hovered.id === "beacon") return `Antibody store|${w.antibodyPromotedAt !== null ? "every agent reads from it" : "empty until you approve one"}. Open Immunity`;
    return "Attackers|three agents with their own shared memory. Open Arms Race";
  });
  const [name, note] = text.split("|");
  if (!name) return null;
  const at = (out: THREE.Vector3) => {
    if (hovered.kind === "agent") agentTop(hovered.id)(out);
    else if (hovered.kind === "memory") orbAt(hovered.id)(out);
    else if (hovered.kind === "customer") {
      const [x, y, z] = customerPosition(hovered.index);
      out.set(x, y + 0.8, z);
    } else if (hovered.id === "vault") {
      const [x, , z] = vaultWorld();
      out.set(x, 1.2, z);
    } else if (hovered.id === "beacon") out.set(0, 4.2, 0);
    else {
      const [x, , z] = agentPosition("attacker-2");
      out.set(x, 3, z);
    }
  };
  return (
    <Follow at={at}>
      <div className="tag3d">
        <strong>{name}</strong>
        <span>{note}</span>
      </div>
    </Follow>
  );
}

/** A label that teaches one gesture and leaves for good once it has been used. */
function Hint({ at, children }: { at: (out: THREE.Vector3) => void; children: ReactNode }) {
  return (
    <Follow at={at}>
      <div className="hint3d">{children}</div>
    </Follow>
  );
}

export function Labels() {
  const screen = usePlayback((s) => s.screen);
  const hovered = usePlayback((s) => s.hovered);
  const selection = usePlayback((s) => s.selection);
  const intro = useShift((s) => s.intro);
  const used = useShift((s) => s.used);
  const diving = useShift((s) => s.dive !== null);
  const held = useHeld();
  const firstOrb = useWorld((w) => {
    const m = Object.values(w.memories).find((m) => m.status === "healthy" && w.t - m.writtenAt > 900);
    return m ? m.memory.id : null;
  });
  const flagged = useWorld((w) => w.flagged?.agentId ?? null);
  if (screen !== "hive" || intro !== "done" || diving) return null;
  // Only before anything goes wrong: later, the story has better things to point at.
  const calm = !held && !selection && !hovered && !flagged;
  return (
    <>
      {hovered && <HoverTag key={JSON.stringify(hovered)} hovered={hovered} />}
      {/* Stays put while the judge looks at other agents: it is the way into the case. */}
      {held === "flag" && flagged && !(hovered?.kind === "agent" && hovered.id === flagged) && (
        <Follow at={agentTop(flagged)}>
          <button type="button" className="tag3d tag3d-call" onClick={() => diveTo("/trace", agentPosition(flagged))}>
            <strong>{getWorld().agents[flagged]?.agent.name}</strong>
            <span>sent the reported reply. Trace it</span>
          </button>
        </Follow>
      )}
      {calm && !used.memory && firstOrb !== null && <Hint at={orbAt(firstOrb)}>A shared memory. Click to read it</Hint>}
      {calm && used.memory && !used.agent && <Hint at={agentTop("account-1")}>An AI agent. Click to look inside</Hint>}
      {calm && used.memory && used.agent && !used.orbit && (
        <Hint at={(out) => void out.set(0, 0.2, 7.5)}>Drag to look around</Hint>
      )}
    </>
  );
}
