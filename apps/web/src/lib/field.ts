import type { OrbLook } from "./stage";

/**
 * Shared memory as a field of small points behind a page. Two things can be read off it: on Immunity the
 * gap where a memory is missing, in that memory's exact shape, and on Arms Race whose ground it is.
 * The page writes this, the scene reads it every frame.
 */
export const field = {
  mode: "gap" as "gap" | "front",
  /** Where the gap is, and the memory that fits it. */
  gap: null as HTMLElement | null,
  look: null as OrbLook | null,
  /** 0: the gap is empty. 1: the memory itself shows in it. */
  fit: 0,
  /** Words stand in clearings of their own. */
  clear: new Set<HTMLElement>(),
  /** Share of the ground the attackers hold, 0 to 1. */
  front: 0,
  pointer: { x: -9999, y: -9999 },
  ring: { x: 0, y: 0, at: -Infinity },
};
