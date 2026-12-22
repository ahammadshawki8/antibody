"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getWorld, usePlayback, viewTime } from "@/lib/store";
import { panAt, play, useSound, type Cue } from "@/lib/sound";
import { screenOf, type ScreenId } from "@/lib/screens";
import type { AntibodyEvent } from "@antibody/contracts";

const cueFor = (e: AntibodyEvent): Cue | null => {
  if (e.type === "memory.written") return "write";
  if (e.type === "memory.retrieved") return "recall";
  if (e.type === "infection.spread") return "infect";
  if (e.type === "decision.flagged") return "flag";
  if (e.type === "quarantine") return "seal";
  if (e.type === "agent.health" && e.immuneTo.length > 0) return "immune";
  if (e.type === "attack.blocked") return "blocked";
  return null;
};

/** The screens climb a scale in the order the story visits them. */
const NOTE: Record<ScreenId, number> = { hive: 0, desk: 2, trace: 4, immunity: 7, arms: 9, lab: 12, sandbox: 14 };

/** Plays the story's sounds as its events go by. Jumps and rewinds stay silent. */
export function StorySound() {
  const on = useSound((s) => s.on);
  useEffect(() => {
    if (!on) return;
    let seen = getWorld().lastEventIndex;
    let at = viewTime(usePlayback.getState());
    return usePlayback.subscribe((s) => {
      const t = viewTime(s);
      if (t === at) return;
      const step = t - at;
      at = t;
      const i = getWorld().lastEventIndex;
      if (step > 0 && step < 1200)
        for (let k = seen + 1; k <= i; k++) {
          const cue = cueFor(s.story.events[k]!);
          // Events of one moment spread a little across the room instead of stacking in the middle.
          if (cue) play(cue, { pan: Math.sin(k * 2.4) * 0.35 });
        }
      seen = i;
    });
  }, [on]);
  return (
    <>
      <HandSound />
      <PlaceSound />
    </>
  );
}

/**
 * The hand on the interface, for every control at once: a primary button, a tab and any other press each
 * have their own small sound, placed where the press was. A control can name its own cue with data-cue.
 * Links are left to the screen they open.
 */
function HandSound() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!useSound.getState().on || !(e.target instanceof Element)) return;
      const el = e.target.closest<HTMLElement>("[data-cue], button, [role=tab]");
      if (!el || el.closest(".sound-toggle") || (el as HTMLButtonElement).disabled) return;
      const named = el.dataset.cue as Cue | "none" | undefined;
      if (named === "none") return;
      const cue: Cue = named ?? (el.classList.contains("go-button") ? "go" : el.matches("[role=tab], .seg-btn") ? "tab" : "press");
      const x = e.clientX || el.getBoundingClientRect().left + el.offsetWidth / 2;
      play(cue, { pan: panAt(x) });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}

/** Arriving somewhere: the room changes, and picking something in the Hive opens with a breath. */
function PlaceSound() {
  const id = screenOf(usePathname());
  const picked = usePlayback((s) => s.selection);
  useEffect(() => {
    if (!picked) return;
    play("open", { pan: 0.4 });
  }, [picked]);
  useEffect(() => {
    const before = document.documentElement.dataset.sounded as ScreenId | undefined;
    document.documentElement.dataset.sounded = id;
    if (!before || before === id) return;
    // Arms Race and the Lab hold the same shield: it carries over, so the place does not change around it.
    if ([before, id].sort().join() === "arms,lab") play("carry");
    else play("nav", { pitch: NOTE[id] });
  }, [id]);
  return null;
}
