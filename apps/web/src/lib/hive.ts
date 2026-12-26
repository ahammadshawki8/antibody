/**
 * Hive geography (Plan 7.3, "datapacks as places"):
 * - live: the honeycomb floor where defenders stand
 * - antibody: the ice beacon on the centre tile
 * - quarantine: the sealed vault cut into the rim
 * - attacker: the dark outside the boundary
 * Laid out for the resting camera, which looks north from the south: customers call in from the west,
 * attackers wait on the north-east horizon, and the vault is the nearest thing on the right.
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

/** The eight support agents, in no particular order. */
export const DEFENDERS = Object.keys(DEFENDER_SLOTS);

/** The order a connected system's agents take the eight places in: spread round the king from the first few on. */
export const SEATS = ["triage-2", "triage-1", "account-2", "account-1", "billing-2", "billing-1", "billing-3", "escalation-1"];

export const VAULT_HEX: Axial = { q: HIVE_RADIUS, r: 0 };

export function agentPosition(id: string): [number, number, number] {
  const slot = DEFENDER_SLOTS[id];
  if (slot) {
    const [x, z] = axialToWorld(slot);
    return [x, 0, z];
  }
  // Attackers wait in the dark outside the boundary.
  const n = Number(id.split("-")[1] ?? 1);
  const angle = -0.92 + (n - 2) * 0.24;
  const R = HIVE_RADIUS * SQRT3 + 5;
  return [Math.cos(angle) * R, 0, Math.sin(angle) * R];
}

export const vaultWorld = (): [number, number, number] => {
  const [x, z] = axialToWorld(VAULT_HEX);
  return [x, 0, z];
};

/**
 * Shared memory is one ring around the beacon that every agent draws from. A memory rests on the side
 * of the agent that saved it; `nth` fans out several by the same author.
 */
export const MEMORY_RING = 2.5;
export function memoryPosition(authorId: string, nth: number): [number, number, number] {
  const [x, , z] = agentPosition(authorId);
  const step = Math.ceil(nth / 2) * (nth % 2 === 1 ? 1 : -1);
  const a = Math.atan2(z, x) + step * 0.36;
  return [Math.cos(a) * MEMORY_RING, 1.5, Math.sin(a) * MEMORY_RING];
}

/** Customers stand on one arc along the west side, the first furthest away; a second row starts when it is full. */
export const CUSTOMER_RING = HIVE_RADIUS * SQRT3 + 1.8;
const PER_ROW = 24;
export function customerPosition(index: number): [number, number, number] {
  const a = ((215 - (index % PER_ROW) * 2.9) * Math.PI) / 180;
  const R = CUSTOMER_RING + Math.floor(index / PER_ROW) * 1.3;
  return [Math.cos(a) * R, 0.15, Math.sin(a) * R];
}

/**
 * A connected system has customers without end, so there they share one row: each place shows the latest customer
 * to stand on it. In the story every customer keeps a place of their own.
 */
export const customerPlace = (index: number, live: boolean) => (live ? index % PER_ROW : index);
export const customerAt = <C>(customers: C[], place: number, live: boolean): C | undefined => {
  if (!live) return customers[place];
  if (place < 0 || place >= PER_ROW || place >= customers.length) return undefined;
  return customers[place + Math.floor((customers.length - 1 - place) / PER_ROW) * PER_ROW];
};

/** Hex tile index lookups for the floor. */
export const FLOOR_HEXES = hexesWithin(HIVE_RADIUS);
export const floorKey = (h: Axial) => `${h.q},${h.r}`;
export const agentHex = (id: string): Axial | null => DEFENDER_SLOTS[id] ?? null;

/** The column of words and panels on the left of the Hive, in pixels, and how far above the middle the scene sits. */
/** Where a point of the Hive is across the screen right now (px from the left, or null behind the camera). The scene keeps it current. */
export const seen: {
  x: ((p: [number, number, number]) => number | null) | null;
  /** The box on screen around a ball of radius `r` at a point of the Hive, or null while it is behind the camera. */
  box: ((p: [number, number, number], r: number) => DOMRect | null) | null;
} = { x: null, box: null };

export const LEFT_PANEL = 416;
export const SCENE_LIFT = 0.02;

/** Where the middle of the shared memory ring stands on screen once the Hive is at rest. */
export const ringOnScreen = (W: number, H: number) => ({ x: (W > 900 ? LEFT_PANEL + W : W) / 2, y: H * (0.5 - SCENE_LIFT) });
