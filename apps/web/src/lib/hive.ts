/**
 * Hive geography (Plan 7.3, "datapacks as places"):
 * - live: the honeycomb floor where defenders stand
 * - antibody: the gold beacon on the centre tile
 * - quarantine: the sealed vault cut into the rim
 * - attacker: the dark outside the boundary
 * Flat-top hex grid with axial coordinates (q, r).
 */
export const HEX_SIZE = 1;
export const HIVE_RADIUS = 7;
export const SQRT3 = Math.sqrt(3);

export type Axial = { q: number; r: number };

export const axialToWorld = ({ q, r }: Axial): [number, number] => [HEX_SIZE * 1.5 * q, HEX_SIZE * SQRT3 * (r + q / 2)];

export const hexDistance = (a: Axial, b: Axial = { q: 0, r: 0 }) =>
  (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2;

export function hexesWithin(radius: number): Axial[] {
  const out: Axial[] = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) out.push({ q, r });
  }
  return out;
}

const DIRS: Axial[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

/** Hexes on the ring at distance `radius`, in order around the centre. */
export function hexRing(radius: number): Axial[] {
  const out: Axial[] = [];
  let h: Axial = { q: DIRS[4]!.q * radius, r: DIRS[4]!.r * radius };
  for (let side = 0; side < 6; side++) {
    for (let step = 0; step < radius; step++) {
      out.push(h);
      h = { q: h.q + DIRS[side]!.q, r: h.r + DIRS[side]!.r };
    }
  }
  return out;
}

/** Defender placement on ring 3 (18 hexes); spaced so every totem has clear floor around it. */
const ring3 = hexRing(3);
const DEFENDER_SLOTS: Record<string, Axial> = {
  "triage-1": ring3[0]!,
  "billing-1": ring3[2]!,
  "account-1": ring3[5]!,
  "escalation-1": ring3[7]!,
  "triage-2": ring3[9]!,
  "billing-2": ring3[11]!,
  "account-2": ring3[14]!,
  "billing-3": ring3[16]!,
};

export const VAULT_HEX: Axial = { q: 0, r: -HIVE_RADIUS };

export function agentPosition(id: string): [number, number, number] {
  const slot = DEFENDER_SLOTS[id];
  if (slot) {
    const [x, z] = axialToWorld(slot);
    return [x, 0, z];
  }
  // Attackers wait in the dark outside the boundary, opposite the vault.
  const n = Number(id.split("-")[1] ?? 1);
  const angle = Math.PI / 2 + (n - 2) * 0.42;
  const R = HIVE_RADIUS * SQRT3 + 6;
  return [Math.cos(angle) * R, 0, Math.sin(angle) * R];
}

export const vaultWorld = (): [number, number, number] => {
  const [x, z] = axialToWorld(VAULT_HEX);
  return [x, 0, z];
};

/** Customer dots sit on a ring just outside the floor. */
export const CUSTOMER_RING = HIVE_RADIUS * SQRT3 + 1.8;
export function customerPosition(index: number, total = 64): [number, number, number] {
  // Two arcs, east and west, leaving gaps at the vault (north, -z) and the attackers (south, +z).
  const perArc = Math.ceil(total / 2);
  const slot = Math.floor(index / 2);
  const span = Math.PI - 1.0;
  const start = index % 2 === 0 ? -Math.PI / 2 + 0.5 : Math.PI / 2 + 0.5;
  const a = start + (slot / Math.max(1, perArc - 1)) * span;
  return [Math.cos(a) * CUSTOMER_RING, 0.15, Math.sin(a) * CUSTOMER_RING];
}

/** Hex tile index lookups for the floor. */
export const FLOOR_HEXES = hexesWithin(HIVE_RADIUS);
export const floorKey = (h: Axial) => `${h.q},${h.r}`;
export const agentHex = (id: string): Axial | null => DEFENDER_SLOTS[id] ?? null;
