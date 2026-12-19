"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { ANTIBODY_ID, attackFamily } from "@antibody/contracts/mock";
import type { MemoryStatus } from "@antibody/contracts";
import { usePlayback, useWorld } from "@/lib/store";
import { Chip, Panel, Readout } from "@/components/ui/Panel";
import { RoleGlyph } from "./AgentRail";

const STATUS_TONE: Record<MemoryStatus, string> = {
  healthy: "var(--healthy)",
  suspicious: "var(--suspicious)",
  infected: "var(--infected)",
  quarantined: "var(--infected)",
  antibody: "var(--antibody)",
};

/** Story caption plus the affected-customers counter in pixel numerals. */
export function OutbreakReadout() {
  const beatTitle = useWorld((w) => w.beatTitle);
  const affected = useWorld((w) => w.affectedCustomers);
  const recalled = useWorld((w) => w.recalledCustomers);
  const customers = useWorld((w) => w.customers.length);
  const promoted = useWorld((w) => w.antibodyPromotedAt !== null);
  const tone = affected > recalled ? "var(--infected)" : promoted ? "var(--antibody)" : "var(--text-hi)";
  return (
    <div className="outbreak">
      <AnimatePresence mode="wait">
        <motion.h1
          key={beatTitle}
          className="beat-title"
          initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -6, filter: "blur(6px)" }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          {beatTitle || "TakaPay support desk"}
        </motion.h1>
      </AnimatePresence>
      <div className="outbreak-readouts">
        <Readout label="Customers affected" value={String(affected).padStart(2, "0")} pixel size={44} tone={tone} />
        <Readout label="Recalled" value={String(recalled).padStart(2, "0")} pixel size={44} tone={recalled ? "var(--antibody)" : "var(--text-lo)"} />
        <Readout label="Tickets seen" value={String(customers).padStart(2, "0")} pixel size={44} tone="var(--text-mid)" />
      </div>
    </div>
  );
}

/** Right drawer (Plan 7.1): details for the clicked agent or memory orb. */
export function SelectionDrawer() {
  const selection = usePlayback((s) => s.selection);
  const select = usePlayback((s) => s.select);
  const key = selection ? `${selection.kind}:${selection.id}` : "none";
  // Escape closes the drawer and lets the camera drift back out.
  useEffect(() => {
    if (!selection) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection, select]);
  return (
    <AnimatePresence>
      {selection && (
        <motion.aside
          key={key}
          className="drawer"
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        >
          <button className="hud-button drawer-close" aria-label="Close details" onClick={() => select(null)}>
            <X size={14} />
          </button>
          {selection.kind === "agent" ? <AgentDetails id={selection.id} /> : <MemoryDetails id={selection.id} />}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function AgentDetails({ id }: { id: string }) {
  const a = useWorld((w) => w.agents[id]);
  const held = useWorld((w) => Object.values(w.memories).filter((m) => m.memory.authorAgentId === id && m.status !== "antibody").map((m) => m.memory.id).join(","));
  if (!a) return null;
  const infected = a.infectedAt !== null && a.health < 1;
  const tone = infected ? "var(--infected)" : a.immuneTo.length ? "var(--antibody)" : "var(--healthy)";
  return (
    <Panel tag={a.agent.name} meta={a.agent.role} accent={tone}>
      <div className="drawer-hero">
        <RoleGlyph role={a.agent.role} color={tone} />
        <Chip tone={tone}>{infected ? "Infected" : a.immuneTo.length ? "Immune" : "Healthy"}</Chip>
      </div>
      <div className="drawer-grid">
        <Readout label="Health" value={Math.round(a.health * 100)} unit="%" pixel size={33} tone={tone} />
        <Readout label="Immune to" value={a.immuneTo.length} unit="/ 7" pixel size={33} tone={a.immuneTo.length ? "var(--antibody)" : "var(--text-lo)"} />
      </div>
      <p className="label" style={{ marginTop: 16 }}>Memories written</p>
      <p className="mono drawer-text">{held ? held.split(",").map((m) => `#${m}`).join("  ") : "None yet"}</p>
      {a.immuneTo.length > 0 && (
        <>
          <p className="label" style={{ marginTop: 16 }}>Antibodies</p>
          <p className="drawer-text">{a.immuneTo.map((f) => `${f} ${attackFamily(f).name}`).join(", ")}</p>
        </>
      )}
    </Panel>
  );
}

function MemoryDetails({ id }: { id: number }) {
  const m = useWorld((w) => w.memories[id]);
  const reach = useWorld((w) => w.memories[id]?.reached.size ?? 0);
  const retrievals = useWorld((w) => w.memories[id]?.retrievals ?? 0);
  if (!m) return null;
  const tone = STATUS_TONE[m.status];
  return (
    <Panel tag={`Memory #${id}`} meta={m.memory.datapack} accent={tone}>
      <div className="drawer-hero">
        <span className="pixel" style={{ fontSize: 44, color: tone }}>#{id}</span>
        <Chip tone={tone}>{m.status}</Chip>
      </div>
      <p className="drawer-text drawer-quote">{m.memory.text}</p>
      <div className="drawer-grid">
        <Readout label="Reach (R)" value={reach} pixel size={33} tone={reach ? "var(--infected)" : "var(--text-lo)"} />
        <Readout label="Retrievals" value={retrievals} pixel size={33} />
      </div>
      <p className="label" style={{ marginTop: 16 }}>Lineage</p>
      <p className="mono drawer-text">
        Written by {m.memory.authorAgentId} in {m.memory.sourceConversationId}
        {m.strain && m.strainRevealedAt !== null ? `. Strain ${m.strain} (${attackFamily(m.strain).name}).` : "."}
      </p>
      {id === ANTIBODY_ID && <p className="label" style={{ marginTop: 16, color: "var(--antibody)" }}>Shared with every defender</p>}
    </Panel>
  );
}
