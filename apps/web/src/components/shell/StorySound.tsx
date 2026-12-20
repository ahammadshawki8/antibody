"use client";

import { useEffect } from "react";
import { getWorld, usePlayback, viewTime } from "@/lib/store";
import { play, useSound, type Cue } from "@/lib/sound";
import type { AntibodyEvent } from "@antibody/contracts";

const cueFor = (e: AntibodyEvent): Cue | null => {
  if (e.type === "memory.written") return "tick";
  if (e.type === "memory.retrieved") return "reuse";
  if (e.type === "infection.spread") return "infect";
  if (e.type === "decision.flagged") return "flag";
  if (e.type === "quarantine") return "seal";
  if (e.type === "agent.health" && e.immuneTo.length > 0) return "immune";
  if (e.type === "attack.blocked") return "blocked";
  return null;
};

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
      if (step > 0 && step < 1200) for (let k = seen + 1; k <= i; k++) {
        const cue = cueFor(s.story.events[k]!);
        if (cue) play(cue);
      }
      seen = i;
    });
  }, [on]);
  return null;
}
