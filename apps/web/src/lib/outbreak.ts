"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";

/**
 * The outbreak alarm (whole platform). It goes off once, the moment the first customer is misled, so
 * nobody can miss that an outbreak has begun; after that the screen's edges run a low fever until #42 is
 * sealed, when they clear in ice.
 */

/** How long the alarm has the screen. */
export const ALARM_MS = 2900;
/** How long the edges glow ice once the outbreak is sealed. */
export const HEAL_MS = 1900;

type AlarmState = {
  /** Wall clock (performance.now) when the alarm last went off, or null. */
  at: number | null;
  /** Where in the Hive it started: the agent that gave the first harmful reply. */
  agentId: string | null;
  /** Wall clock when the outbreak was sealed while the story played, or null. */
  healedAt: number | null;
};

export const useAlarm = create<AlarmState>(() => ({ at: null, agentId: null, healedAt: null }));

/** True for `ms` after the wall clock time `at`. */
function useFor(at: number | null, ms: number) {
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    if (at === null) return;
    const id = window.setTimeout(() => setOver(at), Math.max(0, ms - (performance.now() - at)));
    return () => window.clearTimeout(id);
  }, [at, ms]);
  return at !== null && over !== at;
}

/** True while the alarm has the screen. */
export const useSounding = () => useFor(useAlarm((s) => s.at), ALARM_MS);

/** True for a moment after the outbreak is sealed. */
export const useHealing = () => useFor(useAlarm((s) => s.healedAt), HEAL_MS);
