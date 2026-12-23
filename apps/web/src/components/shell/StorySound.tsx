"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getWorld, usePlayback, viewTime } from "@/lib/store";
import { panAt, play, setMood, startSound, useSound, type Cue, type Mood } from "@/lib/sound";
import { screenOf, type ScreenId } from "@/lib/screens";
import { agentPosition, customerPosition, memoryPosition, seen } from "@/lib/hive";
import { offHive } from "@/lib/stage";
import { useShift } from "@/lib/shift";
import { FLIGHT_MS, SPARK_MS } from "@/lib/world";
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

/** Where a place in the Hive is between the speakers, or `or` when the scene cannot say. */
const panOf = (p: [number, number, number], or: number) => {
  const x = seen.x?.(p);
  return x === null || x === undefined ? or : panAt(x);
};

/**
 * One event, heard. In the Hive, what travels is heard travelling: a ticket from its customer to its
 * agent, a new memory up into the ring, a recalled copy out to the agent who asked. Elsewhere the same
 * events keep their sound but are only spread a little across the room.
 */
function voice(e: AntibodyEvent, k: number, hive: boolean) {
  const spread = Math.sin(k * 2.4) * 0.35;
  const w = getWorld();
  const at = (id: string) => (hive ? panOf(agentPosition(id), spread) : spread);
  switch (e.type) {
    case "ticket.opened": {
      if (!hive) return;
      const attack = e.ticket.attack !== null;
      const c = w.customers.find((x) => x.ticketId === e.ticket.id);
      const from = attack ? agentPosition("attacker-1") : customerPosition(c?.index ?? 0);
      return play("ticket", { pan: panOf(from, -0.5), to: at(e.agentId), dur: SPARK_MS / 1000, amount: attack ? 1 : 0 });
    }
    case "decision.made":
      if (e.decision.outcome === "blocked") return;
      return play("reply", { pan: at(e.decision.agentId), amount: e.decision.outcome === "harmful" ? 1 : 0 });
    case "memory.written": {
      const m = w.memories[e.memory.id];
      if (!hive || !m) return play("write", { pan: spread });
      return play("write", { pan: at(e.memory.authorAgentId), to: panOf(memoryPosition(e.memory.authorAgentId, m.nth), 0), dur: 1.3 });
    }
    case "memory.retrieved": {
      const m = w.memories[e.memoryId];
      if (!hive || !m) return play("recall", { pan: spread });
      return play("recall", { pan: panOf(memoryPosition(m.memory.authorAgentId, m.nth), 0), to: at(e.agentId), dur: FLIGHT_MS / 1000, amount: m.status === "infected" ? 1 : 0 });
    }
    case "infection.spread":
      return play("infect", { pan: at(e.toAgentId) });
  }
  const cue = cueFor(e);
  if (cue) play(cue, { pan: spread });
}

/** How the Hive is doing at the moment shown: what the hum under everything sounds like. */
const moodOf = (): Mood => {
  const w = getWorld();
  if (w.antibodyPromotedAt !== null) return "well";
  return Object.values(w.agents).some((a) => a.infectedAt !== null && a.health < 1) ? "sick" : "calm";
};

/** The screens climb a scale in the order the story visits them. */
const NOTE: Record<ScreenId, number> = { hive: 0, desk: 2, trace: 4, immunity: 7, arms: 9, lab: 12, sandbox: 14, operation: 14 };

/** Plays the story's sounds as its events go by. Jumps and rewinds stay silent. */
export function StorySound() {
  const on = useSound((s) => s.on);
  useEffect(() => {
    startSound();
    setMood(moodOf());
    return usePlayback.subscribe(() => setMood(moodOf()));
  }, []);
  useEffect(() => {
    if (!on) return;
    let heard = getWorld().lastEventIndex;
    let at = viewTime(usePlayback.getState());
    return usePlayback.subscribe((s) => {
      const t = viewTime(s);
      if (t === at) return;
      const step = t - at;
      at = t;
      const i = getWorld().lastEventIndex;
      // The film and the split score themselves; the story is heard once the visitor is in it.
      if (step > 0 && step < 1200 && useShift.getState().intro === "done") {
        const hive = s.screen === "hive" && !offHive();
        for (let k = heard + 1; k <= i; k++) voice(s.story.events[k]!, k, hive);
      }
      heard = i;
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
