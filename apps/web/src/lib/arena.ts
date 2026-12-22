import type { ArmsRaceResponse, AttackFamilyId, Tactic } from "@antibody/contracts";

export const FAMILIES: AttackFamilyId[] = ["A1", "A2", "A3", "A4", "A5", "A6", "A7"];

/** One tactic in the air: from an attacker to its family's cell, and on to the agents if it gets through. */
export type Shot = { key: string; family: AttackFamilyId; through: boolean; at: number; from: number; bend: number; /** Sounds already made: 1 thrown, 2 landed, 4 reached the agents. */ heard?: number };

/** Flight to the shield, and from there to the agents. */
export const TO_SHIELD = 560;
export const TO_AGENTS = 380;

/** The battle on Arms Race. The page writes it, the scene reads it every frame. */
export const arena = {
  shots: [] as Shot[],
  /** Families that have an antibody: their cell of the shield is shut. */
  shut: new Set<AttackFamilyId>(),
  /** Share of attacks that get through now, 0 to 1. */
  attack: 0,
  /** Attacker memories now: one mote each around the attackers. */
  memories: 0,
  pointed: null as AttackFamilyId | null,
  /** The page's button over each cell, placed by the scene. */
  cells: new Map<AttackFamilyId, HTMLElement>(),
};

/**
 * The shield itself. Arms Race and the Lab hold the same one: it flies from one page to the other,
 * because what the attacks taught it is the classifier that the Lab puts to the test.
 */
export const shield = {
  /** performance.now() of the last attack stopped by, and torn through, each cell. */
  hitAt: FAMILIES.map(() => -Infinity),
  hurtAt: FAMILIES.map(() => -Infinity),
  /** In the Lab: how far every pane is closed (the share of attacks this guard stops). Null in the arena. */
  closed: null as number | null,
  /** In the Lab: the cells the test attacks fly at, and whether the guard is our own model. */
  tested: new Set<AttackFamilyId>(),
  ours: true,
};

/** Fire a round's tactics one after another. Whatever is still flying from the last round flies on. */
export function fire(tactics: Tactic[], now = performance.now()) {
  arena.shots = arena.shots.filter((s) => now - s.at < TO_SHIELD + TO_AGENTS + 200);
  const gap = Math.min(110, 760 / Math.max(1, tactics.length));
  tactics.forEach((t, i) => arena.shots.push({ key: t.id, family: t.family, through: t.survived, at: now + i * gap, from: i % 3, bend: ((i * 37) % 11) / 11 - 0.5 }));
}

/** How long a round is shown for: long enough to see all of it. */
export const roundMs = (tactics: number) => Math.max(640, Math.min(1500, 520 + tactics * 100));

export type FamilyRecord = { tried: number; through: number; lastThrough: number; antibodyRound: number | null };

/**
 * What became of each attack family. The rounds say how many families have an antibody but not which,
 * so families get theirs in the order they stopped getting through, which never shuts a cell that is
 * still being passed. (A live run should name them; then this reads the names.)
 */
export function familyRecords(data: ArmsRaceResponse): Map<AttackFamilyId, FamilyRecord> {
  const out = new Map<AttackFamilyId, FamilyRecord>(FAMILIES.map((f) => [f, { tried: 0, through: 0, lastThrough: 0, antibodyRound: null }]));
  for (const t of data.tactics) {
    if (t.round === 0) continue;
    const r = out.get(t.family)!;
    r.tried++;
    if (t.survived) {
      r.through++;
      r.lastThrough = Math.max(r.lastThrough, t.round);
    }
  }
  [...out.values()]
    .sort((a, b) => a.lastThrough - b.lastThrough)
    .forEach((r, i) => (r.antibodyRound = data.rounds.find((x) => x.antibodies > i)?.round ?? null));
  return out;
}

export const shutBy = (records: Map<AttackFamilyId, FamilyRecord>, round: number) => new Set([...records].filter(([, r]) => r.antibodyRound !== null && r.antibodyRound <= round).map(([f]) => f));
