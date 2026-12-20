import type { Mood } from "./stage";

/** The two ways a memory can leave the table on Immunity. */
export type Side = "vault" | "shared";

/**
 * What the judge is doing with the memory on the table. The page writes it, the scene reads it every
 * frame: the vault opens as the memory comes near, and the agents light up before they are told.
 */
export const gate = {
  /** Where the memory in hand is: -1 at the vault, 0 on the table, 1 at shared memory. */
  pull: 0,
  /** The button under this end is being pointed at. */
  hint: null as Side | null,
  /** Only this end is right for the memory on the table, so it calls. */
  calls: null as Side | null,
  /** A memory is on its way in. */
  entering: null as Side | null,
  /** performance.now() when something last arrived at each end, and what it was. */
  sealedAt: -Infinity,
  sharedAt: -Infinity,
  sharedTone: "healthy" as Mood,
  /** Something harmful has been shared and not taken back. */
  poisoned: false,
  /** How many memories are locked up. */
  held: 0,
};
