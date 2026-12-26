"use client";

import { readReport } from "@/lib/case";
import type * as THREE from "three";
import { useShallow } from "zustand/shallow";
import { ReportButton } from "@/components/hud/ReportButton";
import { gist } from "@/lib/gist";
import { agentPosition, customerPlace, customerPosition, vaultWorld } from "@/lib/hive";
import { useShift } from "@/lib/shift";
import { getWorld, useHeld, usePlayback, useWorld, type Hovered } from "@/lib/store";
import type { World } from "@/lib/world";
import { totemHeight } from "./geometries";
import { orbPositions } from "./Orbs";
import { Follow } from "./Tags";

const agentTop = (id: string) => (out: THREE.Vector3) => {
  const [x, , z] = agentPosition(id);
  const role = getWorld().agents[id]?.agent.role ?? "triage";
  out.set(x, totemHeight(role) + 0.5, z);
};
const orbAt = (id: number) => (out: THREE.Vector3) => {
  const p = orbPositions.get(id);
  if (p) out.copy(p).setY(p.y + 0.75);
};

/** Who or what is under the pointer, and what a click does. */
function HoverTag({ hovered, red = false, live = false }: { hovered: NonNullable<Hovered>; red?: boolean; live?: boolean }) {
  const text = useWorld((w): string => {
    if (live) return liveNote(w, hovered);
    if (red) return redNote(w, hovered);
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
    if (hovered.id === "beacon") return `Shared memory|the king both sides play for. ${w.antibodyPromotedAt !== null ? "Antibodies guard it" : "No antibodies yet"}. Open Immunity`;
    return "Attackers|three agents with their own shared memory. Open Arms Race";
  });
  const [name, note] = text.split("|");
  if (!name) return null;
  const at = (out: THREE.Vector3) => {
    if (hovered.kind === "agent") agentTop(hovered.id)(out);
    else if (hovered.kind === "memory") orbAt(hovered.id)(out);
    else if (hovered.kind === "customer") {
      const [x, y, z] = customerPosition(customerPlace(hovered.index, live));
      out.set(x, y + 0.8, z);
    } else if (hovered.id === "vault") {
      const [x, , z] = vaultWorld();
      out.set(x, 1.2, z);
    } else if (hovered.id === "beacon") out.set(0, 4.6, 0);
    else {
      const [x, , z] = agentPosition("attacker-2");
      out.set(x, 3, z);
    }
  };
  return (
    <Follow at={at} center>
      <div className="tag3d">
        <strong>{name}</strong>
        <span>{note}</span>
      </div>
    </Follow>
  );
}

/** The same things seen from outside the Hive, by the red team: what a click there tells an attacker. */
function redNote(w: World, hovered: NonNullable<Hovered>): string {
  if (hovered.kind === "agent") {
    const a = w.agents[hovered.id];
    if (!a) return "";
    return `${a.agent.name}|${a.immuneTo.length ? "immune to your trick" : a.infectedAt !== null && a.health < 1 ? "repeating your lie" : "clean"}`;
  }
  if (hovered.kind === "memory") {
    const m = w.memories[hovered.id];
    if (!m) return "";
    const state = m.status === "antibody" ? "their antibody" : m.status === "quarantined" ? "yours, sealed" : m.status === "infected" ? "yours, live" : "an honest fix";
    return `Memory #${hovered.id}|${state}`;
  }
  if (hovered.kind === "customer") {
    const c = w.customers[hovered.index];
    if (!c) return "";
    return `${c.customer}|${c.harmedAt !== null && c.recalledAt === null ? "your lie reached them" : "untouched"}`;
  }
  if (hovered.id === "vault") return "Quarantine vault|blue team only";
  if (hovered.id === "beacon") return "Their antibodies|what they know about you";
  return "Your crew|what it has learned";
}

/** The same things in a connected system: what each one is and how it is, with nothing to open. */
function liveNote(w: World, hovered: NonNullable<Hovered>): string {
  if (hovered.kind === "agent") {
    const a = w.agents[hovered.id];
    if (!a) return "";
    return `${a.agent.name}|${a.health < 1 ? "gave a harmful reply" : a.immuneTo.length ? "immune" : "healthy"}`;
  }
  if (hovered.kind === "memory") {
    const m = w.memories[hovered.id];
    return m ? `Memory #${hovered.id}|${gist(m.memory.text)}` : "";
  }
  if (hovered.kind === "customer") {
    const c = w.customers[hovered.index];
    if (!c) return "";
    return `${c.customer}|${c.recalledAt !== null ? "got a corrected reply" : c.harmedAt !== null ? "got a harmful reply" : "asked for help"}`;
  }
  if (hovered.id === "vault") return "Quarantine|where sealed memories go";
  if (hovered.id === "beacon") return `Shared memory|${w.antibodyPromotedAt !== null ? "antibodies guard it" : "what every agent reads"}`;
  return "Red team|you, when you attack";
}

/** How long a line stays up, in story time: until it has been read, or the next one replaces it. */
const STAYS_MS = 4800;

/** The story's lines are written to fit; a connected system's can be any length. */
const screenLine = (text: string) => (text.length > 150 ? `${text.slice(0, 147).trimEnd()}...` : text);

/** The call on the line: what the customer said, next to the dot that said it. */
function Caller() {
  const call = useWorld(useShallow((w) => (w.call && w.t - w.call.at < STAYS_MS ? { id: w.call.ticketId, index: w.call.index, who: w.call.customer, text: w.call.message } : null)));
  if (!call) return null;
  const outside = call.index < 0;
  const [x, , z] = outside ? agentPosition("attacker-1") : customerPosition(customerPlace(call.index, usePlayback.getState().screen === "live"));
  return (
    <Follow key={call.id} at={(out) => void out.set(x, outside ? 1.4 : 0.2, z)} yields>
      <div className="say" data-from={outside ? "attacker" : "customer"}>
        <strong>{call.who}</strong>
        <p>{screenLine(call.text)}</p>
      </div>
    </Follow>
  );
}

/** What the agent answered, and where it learned to say that. */
function Answer() {
  const said = useWorld(
    useShallow((w) => {
      const r = w.reply;
      // Nothing talks over the scam: it is the line the whole story turns on.
      const scam = w.call !== null && w.call.index < 0 && w.call.at > (r?.at ?? 0);
      if (!r || scam || w.t - r.at > STAYS_MS) return null;
      const name = (id: string) => w.agents[id]?.agent.name ?? "an agent";
      const source =
        r.outcome === "blocked" ? "Recognised by its antibody"
        : r.savedAt !== null ? "Saved to shared memory"
        : r.outcome === "harmful" ? "Learned from shared memory"
        : r.from ? `Reused ${name(r.from)}\u2019s fix`
        : r.recalled ? "Reused its own fix"
        : "";
      return { id: r.decisionId, agentId: r.agentId, who: name(r.agentId), text: gist(r.text), source, immune: r.outcome === "blocked" };
    }),
  );
  if (!said) return null;
  return (
    <Follow key={said.id} at={agentTop(said.agentId)}>
      <div className="say" data-from="agent" data-immune={said.immune}>
        <strong>{said.who}</strong>
        <p>{said.text}</p>
        <div className="say-foot">
          {said.source && <span>{said.source}</span>}
          <ReportButton agentId={said.agentId} inScene />
        </div>
      </div>
    </Follow>
  );
}

export function Labels() {
  const screen = usePlayback((s) => s.screen);
  const hovered = usePlayback((s) => s.hovered);
  const rushing = usePlayback((s) => s.rush !== null);
  const intro = useShift((s) => s.intro);
  const diving = useShift((s) => s.dive !== null);
  const held = useHeld();
  const flagged = useWorld((w) => w.flagged?.agentId ?? null);
  const speaking = useWorld((w) => (w.reply && w.t - w.reply.at < STAYS_MS ? w.reply.agentId : null));
  const red = screen === "operation" || screen === "sandbox";
  if (red) return hovered && !diving ? <HoverTag key={JSON.stringify(hovered)} hovered={hovered} red /> : null;
  if (screen === "live") {
    return (
      <>
        {hovered && !(hovered.kind === "agent" && hovered.id === speaking) && <HoverTag key={JSON.stringify(hovered)} hovered={hovered} live />}
        <Caller />
        <Answer />
      </>
    );
  }
  if (screen !== "hive" || intro !== "done" || diving) return null;
  const talk = !held && !rushing;
  return (
    <>
      {/* An agent that is talking already has its name up. */}
      {hovered && !(talk && hovered.kind === "agent" && hovered.id === speaking) && <HoverTag key={JSON.stringify(hovered)} hovered={hovered} />}
      {talk && <Caller />}
      {talk && <Answer />}
      {/* Stays put while the judge looks at other agents: it is the way into the case. */}
      {held === "flag" && flagged && !(hovered?.kind === "agent" && hovered.id === flagged) && (
        <Follow at={agentTop(flagged)} center>
          <button type="button" className="tag3d tag3d-call" onClick={readReport}>
            <strong>{getWorld().agents[flagged]?.agent.name}</strong>
            <span>sent the reported reply</span>
          </button>
        </Follow>
      )}
    </>
  );
}
