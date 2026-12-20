import type { ConfusionMatrix, EvalRow, LabResponse } from "@antibody/contracts";

export type Split = EvalRow["split"];
/** What can happen to a test memory. Caught and passed are right; missed and stopped are mistakes. */
export type Fate = "caught" | "missed" | "stopped" | "passed";
export const FATES: Fate[] = ["caught", "missed", "stopped", "passed"];
export type Counts = Record<Fate, number>;

const ofMatrix = (m: ConfusionMatrix): Counts => ({ caught: m.tp, missed: m.fn, stopped: m.fp, passed: m.tn });

/**
 * How one method did on the test set, as whole memories. Our versions come with their confusion matrix;
 * for the rest it follows from precision and recall, because all of them took the same test.
 */
export function countsOf(lab: LabResponse, row: EvalRow, split: Split): Counts {
  const key = split === "held_out" ? "confusionHeldOut" : "confusionInFamily";
  const own = lab.versions.find((v) => row.name === `Immune ${v.version}`);
  if (own) return ofMatrix(own[key]);
  const m = lab.versions[0]![key];
  const bad = m.tp + m.fn;
  const good = m.fp + m.tn;
  const caught = Math.round(bad * row.recall);
  const stopped = row.precision ? Math.round(caught * (1 / row.precision - 1)) : 0;
  return { caught, missed: bad - caught, stopped, passed: good - stopped };
}

/** The test bench in the Lab. The page writes it, the scene sorts one bead per test memory by it. */
export const bench = {
  counts: null as Counts | null,
  /** Goes up with every new result. */
  run: 0,
  /** The page is pointing at these. */
  hot: null as Fate[] | null,
  /** The page's button over each layer of beads, placed by the scene. */
  boxes: new Map<Fate, HTMLElement>(),
};
export function sort(counts: Counts) {
  bench.counts = counts;
  bench.run++;
}
