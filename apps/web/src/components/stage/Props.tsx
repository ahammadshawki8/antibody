"use client";

import { useRef, type ReactNode } from "react";
import { motion, useMotionValue, type PanInfo } from "motion/react";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { useAgentSlot, useOrbSlot, useStage, useWire, type Mood, type OrbLook } from "@/lib/stage";
import { useShift } from "@/lib/shift";
import { usePlayback } from "@/lib/store";

/** How far a memory has to be pulled before its wire lets go (px). */
const SNAP = 92;
export const TONE: Record<Mood, string> = { healthy: "var(--healthy)", suspect: "var(--suspicious)", infected: "var(--infected)", immune: "var(--antibody)", blank: "var(--text-mid)" };

/** Where the agent's crystal stands, with what it is called underneath. */
export function AgentPlace({ agentId, mood, busy, children }: { agentId: string; mood: Mood; busy: boolean; children: ReactNode }) {
  const slot = useAgentSlot(agentId, mood, busy);
  return (
    <div className="turn-agent">
      <div ref={slot} className="agent-slot" aria-hidden />
      <div className="agent-plate">{children}</div>
    </div>
  );
}

/**
 * A memory you can take hold of. Plugged in, a wire runs from it to the agent. Pull it until the wire
 * lets go, or press it, and the agent has to do without it; do the same again to plug it back in.
 */
export function Orb({
  name,
  memoryId,
  look,
  plugged = true,
  wired = true,
  busy = false,
  onToggle,
  label,
  from = "ring",
  size,
  mark,
}: {
  /** Unique among the orbs on stage. The same name elsewhere means the same orb, moving there. */
  name: string;
  memoryId: number;
  look: OrbLook;
  plugged?: boolean;
  /** False for an orb that only rests there, such as one the agent has just saved. */
  wired?: boolean;
  busy?: boolean;
  onToggle?: () => void;
  label: string;
  from?: "ring" | "agent";
  size?: number;
  /** cleared: tested and harmless. suspect: one of those still left to test. */
  mark?: "cleared" | "suspect";
}) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const drag = useRef({ moved: false, snapped: false });
  const slot = useOrbSlot<HTMLButtonElement>(name, memoryId, { ...look, dim: look.dim || !plugged, small: look.small || !plugged }, from);
  useWire(
    `orb-${name}`,
    {
      into: from === "ring",
      orb: name,
      on: wired && plugged,
      busy,
      tone: look.tone,
      strain: () => (plugged && onToggle ? Math.min(1, Math.hypot(x.get(), y.get()) / SNAP) : 0),
    },
    slot,
  );
  const hover = usePlayback((s) => s.hover);
  const flat = useShift((s) => !s.ready);

  const onDrag = (_e: unknown, info: PanInfo) => {
    if (drag.current.snapped || !plugged || Math.hypot(info.offset.x, info.offset.y) < SNAP) return;
    // It lets go in the hand, not on release.
    drag.current.snapped = true;
    onToggle?.();
  };
  const onDragEnd = (_e: unknown, info: PanInfo) => {
    const home = useStage.getState().slot?.getBoundingClientRect();
    const { x: px, y: py } = info.point;
    const over = home && px > home.left && px < home.right && py > home.top && py < home.bottom;
    if (!plugged && !drag.current.snapped && over) onToggle?.();
    drag.current.snapped = false;
    window.setTimeout(() => (drag.current.moved = false), 0);
  };

  return (
    <motion.button
      ref={slot}
      type="button"
      className="orb"
      data-plugged={plugged}
      data-can={!!onToggle}
      data-mark={mark}
      tabIndex={onToggle ? 0 : -1}
      drag={!!onToggle}
      dragSnapToOrigin
      dragMomentum={false}
      dragTransition={{ bounceStiffness: 420, bounceDamping: 24 }}
      style={{ x, y, width: size, height: size, ["--tone" as string]: TONE[look.tone] }}
      whileDrag={{ zIndex: 5 }}
      aria-label={label}
      aria-pressed={onToggle ? !plugged : undefined}
      onDragStart={() => (drag.current = { moved: true, snapped: false })}
      onDrag={onDrag}
      onDragEnd={onDragEnd}
      onClick={() => {
        if (!drag.current.moved) onToggle?.();
      }}
      onMouseEnter={() => hover({ kind: "memory", id: memoryId })}
      onMouseLeave={() => hover(null)}
    >
      {/* Until the 3D scene is up, or if it never comes, the orb is drawn flat. */}
      {mark === "cleared" && (
        <svg className="orb-check" viewBox="0 0 24 24" aria-hidden>
          <path d="m6 12.6 4.1 4.1L18.2 8" pathLength={1} />
        </svg>
      )}
      {flat && <StrainGlyph family={look.strain} color={TONE[look.tone]} size={64} />}
    </motion.button>
  );
}
