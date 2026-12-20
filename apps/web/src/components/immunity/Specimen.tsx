"use client";

import { useEffect, useRef } from "react";
import { motion, useMotionValue, type PanInfo } from "motion/react";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { TONE } from "@/components/stage/Props";
import { gate, type Side } from "@/lib/gate";
import { heldProps, useOrbSlot, type OrbLook } from "@/lib/stage";
import { useShift } from "@/lib/shift";

/** Past this share of the way to one end, letting go sends it there. */
const THROW = 0.5;

const mid = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.left + r.width / 2;
};
const flatOrb = (look: OrbLook, size: number) => <StrainGlyph family={look.strain} color={TONE[look.tone]} size={size} />;

/**
 * The memory on the table. Carry it left to lock it in the vault or right to share it with every agent;
 * the arrow keys do the same. Both ends react to how near it is.
 */
export function Specimen({ id, look, can, label, onSend, onToward }: { id: number; look: OrbLook; can: Side[]; label: string; onSend: (side: Side) => void; onToward: (side: Side | null) => void }) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const slot = useOrbSlot<HTMLButtonElement>(`mem-${id}`, id, look);
  const home = useRef(0);
  const flat = useShift((s) => !s.ready);

  const aim = (pull: number) => {
    gate.pull = pull;
    const side: Side | null = Math.abs(pull) > THROW ? (pull < 0 ? "vault" : "shared") : null;
    onToward(side);
    slot.current?.closest<HTMLElement>(".gate")?.style.setProperty("--pull", pull.toFixed(3));
  };
  // It may leave the table while it is still being aimed.
  useEffect(() => {
    const root = slot.current?.closest<HTMLElement>(".gate");
    return () => {
      gate.pull = 0;
      root?.style.setProperty("--pull", "0");
    };
  }, [slot]);

  const pullOf = (info: PanInfo) => {
    const side: Side = info.offset.x < 0 ? "vault" : "shared";
    const end = heldProps.get(side)?.el;
    if (!end || !can.includes(side)) return 0;
    return Math.max(-1, Math.min(1, info.offset.x / Math.max(1, Math.abs(mid(end) - home.current))));
  };

  return (
    <motion.button
      ref={slot}
      type="button"
      className="orb gate-orb"
      data-can="true"
      drag
      dragSnapToOrigin
      dragMomentum={false}
      dragTransition={{ bounceStiffness: 420, bounceDamping: 24 }}
      style={{ x, y, ["--tone" as string]: TONE[look.tone] }}
      whileDrag={{ zIndex: 5 }}
      aria-label={label}
      onDragStart={() => (home.current = mid(slot.current!) - x.get())}
      onDrag={(_e, info) => aim(pullOf(info))}
      onDragEnd={(_e, info) => {
        const pull = pullOf(info);
        aim(0);
        if (Math.abs(pull) > THROW) onSend(pull < 0 ? "vault" : "shared");
      }}
      onKeyDown={(e) => {
        const side: Side | null = e.key === "ArrowLeft" ? "vault" : e.key === "ArrowRight" ? "shared" : null;
        if (!side || !can.includes(side)) return;
        e.preventDefault();
        onSend(side);
      }}
    >
      {flat && flatOrb(look, 96)}
    </motion.button>
  );
}

/** A memory lying somewhere else: waiting in the tray, or on the shelf of the end it went to. */
export function Socket({ id, look, current, label, onPick, onPoint }: { id: number; look: OrbLook; current: boolean; label: string; onPick: () => void; onPoint?: (on: boolean) => void }) {
  const point = (on: boolean) => () => onPoint?.(on);
  return (
    <button type="button" className="socket" data-current={current} aria-pressed={current} aria-label={label} onClick={onPick} onPointerEnter={point(true)} onPointerLeave={point(false)} onFocus={point(true)} onBlur={point(false)} style={{ ["--tone" as string]: TONE[look.tone] }}>
      <span className="socket-cup">
        <Resting id={id} look={look} />
      </span>
      <span className="pixel">#{id}</span>
    </button>
  );
}

/** Where an orb lies when no hand is on it. */
export function Resting({ id, look, className = "socket-orb" }: { id: number; look: OrbLook; className?: string }) {
  const slot = useOrbSlot<HTMLSpanElement>(`mem-${id}`, id, look);
  const flat = useShift((s) => !s.ready);
  return (
    <span ref={slot} className={className} aria-hidden>
      {flat && flatOrb(look, 34)}
    </span>
  );
}
