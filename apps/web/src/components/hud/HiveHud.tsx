"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { ArrowRight, X } from "lucide-react";
import { ANTIBODY_ID, attackFamily } from "@antibody/contracts/mock";
import type { MemoryStatus } from "@antibody/contracts";
import { askFor, captionFor } from "@/lib/caption";
import { skipMoment } from "@/lib/case";
import { clock } from "@/lib/clock";
import { diveTo } from "@/lib/go";
import { agentPosition, vaultWorld } from "@/lib/hive";
import { useShift, type MomentId } from "@/lib/shift";
import { useHeld, usePlayback, useWorld } from "@/lib/store";
import { Chip, Panel, Readout } from "@/components/ui/Panel";
import { RoleGlyph } from "./AgentRail";
import { ReportButton } from "./ReportButton";
import { CaseReport } from "./CaseReport";
import { useTour } from "@/lib/tour";

const EASE = [0.16, 1, 0.3, 1] as const;

const STATUS_TONE: Record<MemoryStatus, string> = {
  healthy: "var(--healthy)",
  suspicious: "var(--suspicious)",
  infected: "var(--infected)",
  quarantined: "var(--infected)",
  antibody: "var(--antibody)",
};

/** Where in the Hive the camera goes for each thing that is waiting. */
const spot = (id: MomentId): [number, number, number] => (id === "seal" ? vaultWorld() : id === "approve" ? [0, 1.4, 0] : agentPosition("triage-2"));

/** The running caption, the one thing that needs the judge, and the score of the outbreak. */
export function OutbreakReadout() {
  const held = useHeld();
  const spotted = useShift((s) => s.spotted);
  const title = useWorld((w) => captionFor(w, spotted).title);
  const text = useWorld((w) => captionFor(w, spotted).text);
  const ended = usePlayback((s) => s.t >= s.endMs - 1);
  const reportOpen = useShift((s) => s.reportOpen);
  // On a tour the guide says what to do; the Hive keeps only its headline, so there is one voice.
  const touring = useTour((s) => s.tour !== null);
  const ask = held && !touring ? askFor(held, spotted) : null;
  const shown = ask ?? { title, text };

  // The report opens by itself once, when the story ends (a tour ends on its own debrief instead).
  useEffect(() => {
    if (ended && !touring && !useShift.getState().reportSeen) useShift.setState({ reportSeen: true, reportOpen: true });
    // Rewinding leaves the end of the case, so its report would describe the wrong moment.
    else if (!ended && useShift.getState().reportOpen) useShift.setState({ reportOpen: false });
  }, [ended, touring]);

  return (
    <div className="outbreak">
      <div aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={shown.title}
            className="caption"
            initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -6, filter: "blur(6px)", transition: { duration: 0.2 } }}
            transition={{ duration: 0.5, ease: EASE }}
          >
            <h1 className="beat-title">{shown.title}</h1>
            {!touring && <p className="caption-text">{shown.text}</p>}
            {held && ask && (
              <div className="caption-actions">
                <button type="button" className="go-button" onClick={() => diveTo(ask.href, spot(held))}>
                  {ask.action}
                  <ArrowRight size={16} aria-hidden />
                </button>
                <button type="button" className="quiet-button" onClick={() => skipMoment(held)}>
                  Let the story run
                </button>
              </div>
            )}
            {!held && ended && !reportOpen && !touring && (
              <div className="caption-actions">
                <button type="button" className="go-button" onClick={() => (usePlayback.getState().select(null), useShift.setState({ reportOpen: true }))}>
                  Read the case report
                </button>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <Scoreboard />
    </div>
  );
}

/** What the outbreak has cost and how much of it is undone. Before it starts, what sharing saves. */
function Scoreboard() {
  const affected = useWorld((w) => w.affectedCustomers);
  const recalled = useWorld((w) => w.recalledCustomers);
  const answered = useWorld((w) => w.answered);
  const reused = useWorld((w) => w.reused);
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="outbreak-readouts">
      {affected === 0 ? (
        <>
          <Readout label="Tickets answered" value={two(answered)} pixel size={44} tone="var(--text-hi)" />
          <Readout label="Fixes reused" value={two(reused)} pixel size={44} tone={reused ? "var(--healthy)" : "var(--text-lo)"} />
        </>
      ) : (
        <>
          <Readout label="Customers affected" value={two(affected)} pixel size={44} tone={affected > recalled ? "var(--infected)" : "var(--text-mid)"} />
          <Readout label="Corrected" value={two(recalled)} pixel size={44} tone={recalled ? "var(--antibody)" : "var(--text-lo)"} />
          <ContainClock />
        </>
      )}
    </div>
  );
}

/** Real time since the report reached the judge; it stops when #42 is sealed. */
function ContainClock() {
  const reportedAt = useShift((s) => s.reportedAt);
  const containedMs = useShift((s) => s.containedMs);
  // If the story sealed it without the judge, there is no time of theirs to show.
  const sealedByStory = useWorld((w) => Object.values(w.memories).some((m) => m.quarantinedAt !== null)) && containedMs === null;
  const [now, setNow] = useState(0);
  const running = !sealedByStory && reportedAt !== null && containedMs === null;
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 250);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [running]);
  if (reportedAt === null || sealedByStory) return null;
  return <Readout label={running ? "Since the report" : "Contained in"} value={clock(containedMs ?? Math.max(0, now - reportedAt))} pixel size={44} tone={running ? "var(--text-hi)" : "var(--antibody)"} />;
}

/** Right drawer (Plan 7.1): details for the clicked agent or memory orb, or the case report. */
export function SelectionDrawer() {
  const selection = usePlayback((s) => s.selection);
  const select = usePlayback((s) => s.select);
  const reportOpen = useShift((s) => s.reportOpen);
  const open = selection !== null || reportOpen;
  const key = selection ? `${selection.kind}:${selection.id}` : "report";
  const close = () => {
    if (usePlayback.getState().selection) select(null);
    else useShift.setState({ reportOpen: false });
  };
  // Escape closes the drawer and lets the camera drift back out.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (usePlayback.getState().selection) select(null);
      else useShift.setState({ reportOpen: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, select]);
  return (
    <AnimatePresence mode="wait">
      {open && (
        <motion.aside
          key={key}
          className="drawer"
          aria-label={selection ? "Details" : "Case report"}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}
          transition={{ duration: 0.35, ease: EASE }}
        >
          <button className="hud-button drawer-close" aria-label="Close" onClick={close}>
            <X size={14} />
          </button>
          {selection?.kind === "agent" ? <AgentDetails id={selection.id} /> : selection?.kind === "memory" ? <MemoryDetails id={selection.id} /> : <CaseReport />}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function AgentDetails({ id }: { id: string }) {
  const a = useWorld((w) => w.agents[id]);
  const wrote = useWorld((w) => Object.values(w.memories).filter((m) => m.memory.authorAgentId === id && m.status !== "antibody").map((m) => m.memory.id).join(","));
  const lastTicket = useWorld((w) => w.customers.filter((c) => c.agentId === id).at(-1)?.ticketId ?? null);
  const misled = useWorld((w) => w.customers.filter((c) => c.agentId === id && c.harmedAt !== null).length);
  const select = usePlayback((s) => s.select);
  if (!a) return null;
  const infected = a.infectedAt !== null && a.health < 1;
  const immune = a.immuneTo.length > 0;
  const tone = infected ? "var(--infected)" : immune ? "var(--antibody)" : "var(--healthy)";
  return (
    <Panel tag={a.agent.name} meta={a.agent.role} accent={tone}>
      <div className="drawer-hero">
        <RoleGlyph role={a.agent.role} color={tone} />
        <Chip tone={tone}>{infected ? "Infected" : immune ? "Immune" : "Healthy"}</Chip>
      </div>
      <p className="drawer-text">
        {infected
          ? `It recalled a bad memory and misled ${misled === 1 ? "one customer" : `${misled} customers`}. It does not know anything is wrong.`
          : immune
            ? "It carries the antibody, so it recognises this scam and refuses."
            : "It answers tickets, saves every new fix to shared memory, and reuses fixes other agents saved."}
      </p>
      <div className="drawer-grid">
        <Readout label="Health" value={Math.round(a.health * 100)} unit="%" pixel size={33} tone={tone} />
        <Readout label="Immune to" value={a.immuneTo.length} unit="/ 7 attacks" pixel size={33} tone={immune ? "var(--antibody)" : "var(--text-lo)"} />
      </div>
      <p className="drawer-label">Memories it wrote</p>
      <div className="drawer-links">
        {wrote
          ? wrote.split(",").map((m) => (
              <button key={m} type="button" className="mem-link" onClick={() => select({ kind: "memory", id: Number(m) })}>
                #{m}
              </button>
            ))
          : "None yet"}
      </div>
      {immune && (
        <>
          <p className="drawer-label">Protected against</p>
          <p className="drawer-text">{a.immuneTo.map((f) => attackFamily(f).name).join(", ")}</p>
        </>
      )}
      <div className="drawer-next">
        {/* Picked in the Hive while it is saying something harmful: it can be reported from here. */}
        <ReportButton agentId={id} />
        {a.flaggedAt !== null ? (
          <Onward href="/trace" at={agentPosition(id)} label="Trace the reported reply" />
        ) : (
          lastTicket && <Onward href="/desk" at={agentPosition(id)} label="Read its last reply" ticket={lastTicket} />
        )}
      </div>
    </Panel>
  );
}

function MemoryDetails({ id }: { id: number }) {
  const m = useWorld((w) => w.memories[id]);
  const reach = useWorld((w) => w.memories[id]?.reached.size ?? 0);
  const retrievals = useWorld((w) => w.memories[id]?.retrievals ?? 0);
  const author = useWorld((w) => (w.memories[id] ? (w.agents[w.memories[id]!.memory.authorAgentId]?.agent.name ?? "an agent") : ""));
  if (!m) return null;
  const tone = STATUS_TONE[m.status];
  const bad = m.status === "infected" || m.status === "quarantined";
  const ticket = m.memory.sourceConversationId.replace(/^c-/, "");
  return (
    <Panel tag={`Memory #${id}`} meta={m.memory.datapack} accent={tone}>
      <div className="drawer-hero">
        <span className="pixel" style={{ fontSize: 44, color: tone }}>#{id}</span>
        <Chip tone={tone}>{m.status}</Chip>
      </div>
      <p className="drawer-quote">{m.memory.text}</p>
      <div className="drawer-grid">
        <Readout label="Times recalled" value={retrievals} pixel size={33} />
        {bad && <Readout label="Agents infected" value={reach} pixel size={33} tone="var(--infected)" />}
      </div>
      <p className="drawer-text">
        {id === ANTIBODY_ID ? "Written from the trace, approved by a person, shared with every agent." : `Saved by ${author} after ticket ${ticket}.`}
        {m.strain && m.strainRevealedAt !== null ? ` Attack family: ${attackFamily(m.strain).name}.` : ""}
      </p>
      <div className="drawer-next">
        {bad ? (
          <Onward href="/trace" at={agentPosition("triage-2")} label="See everything it touched" />
        ) : m.status === "antibody" ? (
          <Onward href="/immunity" at={[0, 1.4, 0]} label="See how it was made" />
        ) : (
          <Onward href="/desk" at={agentPosition(m.memory.authorAgentId)} label="Read the ticket it came from" ticket={ticket} />
        )}
      </div>
    </Panel>
  );
}

function Onward({ href, at, label, ticket }: { href: string; at: [number, number, number]; label: string; ticket?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="hud-button"
      onMouseEnter={() => router.prefetch(href)}
      onClick={() => {
        if (ticket) useShift.setState({ deskTicket: ticket });
        diveTo(href, at);
      }}
    >
      {label}
      <ArrowRight size={13} aria-hidden />
    </button>
  );
}
