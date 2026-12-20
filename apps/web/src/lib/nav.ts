"use client";

import { caseTimes, useShift } from "./shift";
import { usePlayback } from "./store";

/** What is waiting on each screen right now, in two or three words for its tab. */
export type NavNote = { text: string; tone: string; call: boolean };

export function useNavNotes(): Record<string, NavNote | undefined> {
  const { found, sealed, approved, sketch } = useShift();
  const story = usePlayback((s) => s.story);
  const times = caseTimes(story);
  const flagged = usePlayback((s) => s.t >= times.flaggedAt);
  const repeat = usePlayback((s) => s.t >= times.blockedAt);
  // Customers who were misled and have not been corrected yet.
  const misled = usePlayback((s) => {
    let n = 0;
    for (const e of s.story.events) {
      if (e.t > s.t) break;
      if (e.type !== "decision.made") continue;
      if (e.decision.outcome === "harmful") n++;
      else if (e.decision.id.endsWith("-recall")) n--;
    }
    return n;
  });
  return {
    "/desk": misled > 0 ? { text: `${misled} misled`, tone: "var(--infected)", call: false } : undefined,
    "/trace": flagged && !found ? { text: "1 reported", tone: "var(--suspicious)", call: true } : undefined,
    "/immunity":
      found && !sealed
        ? { text: "1 to seal", tone: "var(--infected)", call: true }
        : sealed && !approved
          ? { text: "1 to approve", tone: "var(--antibody)", call: true }
          : undefined,
    "/arms-race": repeat && sketch === null ? { text: "Make a forecast", tone: "var(--text-hi)", call: false } : undefined,
  };
}
